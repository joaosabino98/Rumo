import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { weatherCache } from "@/db/schema";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

interface OpenMeteoResponse {
  timezone?: string;
  daily?: {
    time: string[];
    sunrise: string[];
    sunset: string[];
    temperature_2m_min: number[];
    temperature_2m_max: number[];
    precipitation_probability_max: number[];
    weather_code: number[];
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
    wind_speed_10m: number[];
  };
}

export async function resolveTimezoneForCoords(
  lat: number,
  lng: number
): Promise<string> {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(lat));
    url.searchParams.set("longitude", String(lng));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("forecast_days", "1");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) return "Europe/Lisbon";
    const data = (await res.json()) as { timezone?: string };
    const tz = (data.timezone || "").trim();
    return tz && tz !== "GMT" ? tz : "Europe/Lisbon";
  } catch {
    return "Europe/Lisbon";
  }
}

export async function syncWeatherForTrip(params: {
  tripId: string;
  lat: number;
  lng: number;
  timezone: string;
  startDate: string;
  endDate: string;
  force?: boolean;
}): Promise<{ updated: boolean; source: "open-meteo" | "cache" }> {
  const { tripId, lat, lng, timezone, startDate, endDate, force } = params;

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
  ) {
    return { updated: false, source: "cache" };
  }

  if (!force) {
    const existing = await db
      .select()
      .from(weatherCache)
      .where(eq(weatherCache.tripId, tripId));
    if (existing.length > 0) {
      const latestFetch = Math.max(
        ...existing.map((r) => new Date(r.fetchedAt).getTime() || 0)
      );
      if (Date.now() - latestFetch < TWO_HOURS_MS) {
        return { updated: false, source: "cache" };
      }
    }
  }

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lng));
  url.searchParams.set("timezone", timezone || "auto");
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  url.searchParams.set(
    "hourly",
    "temperature_2m,precipitation_probability,weather_code,wind_speed_10m"
  );
  url.searchParams.set(
    "daily",
    "sunrise,sunset,temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code"
  );

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return { updated: false, source: "cache" };
    }

    const data = (await res.json()) as OpenMeteoResponse;
    if (!data.daily?.time?.length) {
      return { updated: false, source: "cache" };
    }

    const fetchedAt = new Date().toISOString();

    for (let i = 0; i < data.daily.time.length; i++) {
      const date = data.daily.time[i];
      const sunriseRaw = data.daily.sunrise?.[i] || `${date}T07:30`;
      const sunsetRaw = data.daily.sunset?.[i] || `${date}T16:15`;
      const sunrise = sunriseRaw.includes("T") ? sunriseRaw.split("T")[1].slice(0, 5) : sunriseRaw;
      const sunset = sunsetRaw.includes("T") ? sunsetRaw.split("T")[1].slice(0, 5) : sunsetRaw;

      const hourlyPoints = [];
      if (data.hourly?.time) {
        for (let h = 0; h < data.hourly.time.length; h++) {
          const t = data.hourly.time[h];
          if (t.startsWith(date)) {
            hourlyPoints.push({
              time: t,
              temp: Math.round((data.hourly.temperature_2m?.[h] ?? 0) * 10) / 10,
              precipProb: Math.round(data.hourly.precipitation_probability?.[h] ?? 0),
              weatherCode: data.hourly.weather_code?.[h] ?? 3,
              windSpeed: Math.round(data.hourly.wind_speed_10m?.[h] ?? 0),
            });
          }
        }
      }

      const row = {
        id: `w-${tripId}-${date}`,
        tripId,
        date,
        hourlyJson: JSON.stringify(hourlyPoints),
        sunrise,
        sunset,
        tempMin: Math.round((data.daily.temperature_2m_min?.[i] ?? 0) * 10) / 10,
        tempMax: Math.round((data.daily.temperature_2m_max?.[i] ?? 0) * 10) / 10,
        precipProbMax: Math.round(data.daily.precipitation_probability_max?.[i] ?? 0),
        weatherCode: data.daily.weather_code?.[i] ?? 3,
        fetchedAt,
      };

      const existing = await db
        .select({ id: weatherCache.id })
        .from(weatherCache)
        .where(and(eq(weatherCache.tripId, tripId), eq(weatherCache.date, date)));

      if (existing.length > 0) {
        await db
          .update(weatherCache)
          .set(row)
          .where(eq(weatherCache.id, existing[0].id));
      } else {
        await db.insert(weatherCache).values(row);
      }
    }

    return { updated: true, source: "open-meteo" };
  } catch {
    return { updated: false, source: "cache" };
  }
}
