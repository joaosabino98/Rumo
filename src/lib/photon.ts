import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { geocodeCache } from "@/db/schema";

export interface GeocodedPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  osmType?: string;
  countryCode?: string;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    country?: string;
    countrycode?: string;
    osm_value?: string;
  };
}

export async function searchPhotonPlaces(params: {
  query: string;
  centerLat?: number;
  centerLng?: number;
  limit?: number;
}): Promise<GeocodedPlace[]> {
  ensureSchema();
  const q = params.query.trim();
  if (!q) return [];

  const limit = Math.min(params.limit ?? 6, 10);
  const latKey = params.centerLat ? params.centerLat.toFixed(2) : "none";
  const lngKey = params.centerLng ? params.centerLng.toFixed(2) : "none";
  const cacheKey = `${q.toLowerCase()}|${latKey}|${lngKey}|${limit}`;

  const cached = await db
    .select()
    .from(geocodeCache)
    .where(eq(geocodeCache.queryKey, cacheKey))
    .limit(1);

  if (cached.length > 0) {
    const ageMs = Date.now() - new Date(cached[0].fetchedAt).getTime();
    if (ageMs < 1000 * 60 * 60 * 24 * 14) {
      try {
        return JSON.parse(cached[0].resultsJson) as GeocodedPlace[];
      } catch {
        // continue to live query
      }
    }
  }

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", String(limit));
  if (params.centerLat !== undefined && params.centerLng !== undefined) {
    url.searchParams.set("lat", String(params.centerLat));
    url.searchParams.set("lon", String(params.centerLng));
    // ~35km bounding box around destination center
    const dLat = 0.32;
    const dLng = 0.45;
    url.searchParams.set(
      "bbox",
      `${params.centerLng - dLng},${params.centerLat - dLat},${params.centerLng + dLng},${params.centerLat + dLat}`
    );
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "RumoTripPlanner/1.0" },
    });
    clearTimeout(timeout);

    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = data.features ?? [];

    const results: GeocodedPlace[] = [];
    for (const f of features) {
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const [lng, lat] = coords;
      const p = f.properties ?? {};
      const streetPart = [p.street, p.housenumber].filter(Boolean).join(" ");
      const cityPart = [p.postcode, p.city].filter(Boolean).join(" ");
      const address = [streetPart, cityPart, p.country].filter(Boolean).join(", ");
      const name = p.name || streetPart || q;

      results.push({
        name,
        address: address || name,
        lat,
        lng,
        osmType: p.osm_value,
        countryCode: p.countrycode,
      });
    }

    await db
      .insert(geocodeCache)
      .values({
        queryKey: cacheKey,
        resultsJson: JSON.stringify(results),
        fetchedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: geocodeCache.queryKey,
        set: {
          resultsJson: JSON.stringify(results),
          fetchedAt: new Date().toISOString(),
        },
      });

    return results;
  } catch {
    return [];
  }
}
