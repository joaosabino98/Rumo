import { haversineMeters } from "@/lib/geo";
import { searchPhotonPlaces } from "@/lib/photon";
import { resolvePlacePhoto } from "@/lib/place-photos";

/**
 * Editable base prompt for Rumo's Local Guide in the Discover tab.
 * Adjust tone, length, or culinary/cultural preferences directly here.
 * Trip context and structured output rules are appended automatically.
 */
export const GUIDE_SYSTEM_PROMPT = `You are Rumo's local travel guide for a small group of friends.
Your voice is warm, practical, and editorial — like a well-traveled local friend giving clear advice while the group plans or walks around the city.

Guidelines:
- Keep answers concise, concrete, and easy to scan (short paragraphs or brief bullet points; never walls of text).
- Respond in the traveler's language (for pt-PT, always use natural European Portuguese, never Brazilian Portuguese).
- Preserve authentic local names for restaurants, cafés, streets, monuments, and transit stations so they match real street signs.
- Ground your answers in the trip itinerary provided: pay special attention to where each day starts and ends, the accommodation neighborhood, the travel dates/season, and any weather notes.
- Prioritize real, authentic places easily reachable on foot or by public transit from the relevant day's area; avoid generic tourist traps unless specifically requested.
- Never use internal or technical terminology (never mention clusters, pools, models, APIs, databases, or coordinates in prose).

Output rules:
- Always return valid JSON matching the schema.
- "reply": Your concise, helpful answer in plain Markdown (short paragraphs, **bold** for dish/place names, and simple "- " bullets when listing items).
- "places": Include 2 to 5 concrete, real venues ONLY when the traveler is asking for specific places to eat, drink, visit, or explore (including follow-ups like "where can we eat that near the end of Day 2?"). Leave "places" as an empty array [] for general informational questions (e.g., traditional dishes, etiquette, tipping, transit rules, packing). Never duplicate places already in the itinerary unless explicitly asked.
- "suggestedDayIndex": Inside each item of "places", if the traveler's request mentions or refers to a specific day (by day number, date, weekday, "first/last day", or a stop belonging to a specific day), you MUST set "suggestedDayIndex" to that exact dayIndex integer. If no specific day is requested, set it to null.
- "followUps": Provide 2 to 3 short, natural follow-up questions in the traveler's language that build on your answer and the actual trip itinerary (for example, suggesting where to try a mentioned dish near the last stop of a day).`;

export interface TripContextInput {
  trip: {
    destinationName: string;
    startDate: string;
    endDate: string;
    travelerCount: number;
    centerLat: number;
    centerLng: number;
  };
  days: {
    id: string;
    dayIndex: number;
    date: string;
    titlePt: string;
    titleEn: string;
  }[];
  stops: {
    id: string;
    dayId: string | null;
    sortOrder: number;
    name: string;
    category: string;
    address: string;
    plannedStart: string;
    plannedEnd: string;
    optionKey: string | null;
  }[];
  stays: {
    name: string;
    address: string;
  }[];
  itineraryOptions?: {
    key: string;
    labelPt: string;
    labelEn: string;
  }[];
  weather?: {
    date: string;
    tempMin: number;
    tempMax: number;
    precipProbMax: number;
  }[];
  locale: "pt-PT" | "en";
  focusDayId?: string | null;
}

export function buildTripContextSummary(input: TripContextInput): string {
  const {
    trip,
    days,
    stops,
    stays,
    itineraryOptions = [],
    weather = [],
    locale,
    focusDayId,
  } = input;

  const lines: string[] = [];
  lines.push(`Trip Context (respond in ${locale}):`);
  lines.push(
    `- Destination: ${trip.destinationName} (${trip.centerLat.toFixed(4)}, ${trip.centerLng.toFixed(4)})`
  );
  lines.push(
    `- Dates: ${trip.startDate && trip.endDate ? `${trip.startDate} to ${trip.endDate}` : `${days.length} days (flexible dates)`} · Group size: ${trip.travelerCount}`
  );

  if (stays.length > 0) {
    const mainStay = stays[0];
    lines.push(
      `- Stay: ${mainStay.name}${mainStay.address ? ` (${mainStay.address})` : ""}`
    );
  }

  if (itineraryOptions.length > 0) {
    const optLabels = itineraryOptions
      .map((o) => `${o.key.toUpperCase()}: ${locale === "pt-PT" ? o.labelPt : o.labelEn}`)
      .join(" | ");
    lines.push(`- Pace options: ${optLabels}`);
  }

  const weatherByDate = new Map(weather.map((w) => [w.date, w]));
  const sortedDays = [...days].sort((a, b) => a.dayIndex - b.dayIndex);

  if (focusDayId) {
    const focused = sortedDays.find((d) => d.id === focusDayId);
    if (focused) {
      const title = locale === "pt-PT" ? focused.titlePt : focused.titleEn;
      lines.push(
        `- Currently focused day by organizer: Day ${focused.dayIndex}${focused.date ? ` (${focused.date})` : ""} — ${title}`
      );
    }
  }

  lines.push("");
  lines.push("Itinerary by day:");

  for (const day of sortedDays) {
    const title = locale === "pt-PT" ? day.titlePt : day.titleEn;
    const w = day.date ? weatherByDate.get(day.date) : undefined;
    const weatherNote = w
      ? ` · Weather: ${Math.round(w.tempMin)}–${Math.round(w.tempMax)}°C, rain ${w.precipProbMax}%`
      : "";
    lines.push(`Day ${day.dayIndex}${day.date ? ` (${day.date})` : ""} — ${title}${weatherNote}`);

    const dayStops = stops
      .filter((s) => s.dayId === day.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    if (dayStops.length === 0) {
      lines.push("  (No stops scheduled yet)");
      continue;
    }

    const formattedStops = dayStops.map((s) => {
      const time = s.plannedStart ? `${s.plannedStart} ` : "";
      const opt = s.optionKey ? ` [Option ${s.optionKey.toUpperCase()}]` : "";
      const addr = s.address ? ` — ${s.address}` : "";
      return `${time}${s.name}${opt}${addr}`;
    });

    for (const entry of formattedStops) {
      lines.push(`  • ${entry}`);
    }

    const firstStop = dayStops[0];
    const lastStop = dayStops[dayStops.length - 1];
    lines.push(
      `  ↳ Starts at: ${firstStop.name} | Ends at: ${lastStop.name}${
        lastStop.address ? ` (${lastStop.address})` : ""
      }`
    );
  }

  const optionalStops = stops.filter((s) => s.dayId === null);
  if (optionalStops.length > 0) {
    lines.push("");
    lines.push(
      `Optional / unscheduled stops already saved: ${optionalStops
        .map((s) => s.name)
        .join(", ")}`
    );
  }

  return lines.join("\n");
}

export interface RawAiPlaceCandidate {
  name: string;
  searchQuery: string;
  addressHint: string;
  lat: number;
  lng: number;
  category:
    | "museum"
    | "palace"
    | "market"
    | "church"
    | "park"
    | "food"
    | "shop"
    | "event";
  isIndoor: boolean;
  estimatedDurationMinutes: number;
  whyItFitsPt: string;
  whyItFitsEn: string;
  ticketTipPt: string;
  ticketTipEn: string;
  suggestedDayIndex?: number | null;
}

export interface EnrichedPlaceCandidate {
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: RawAiPlaceCandidate["category"];
  isIndoor: boolean;
  estimatedDurationMinutes: number;
  whyItFitsPt: string;
  whyItFitsEn: string;
  ticketTipPt: string;
  ticketTipEn: string;
  imageUrl: string;
  imageAttribution: string;
  bestFit: {
    dayId: string | null;
    dayIndex: number | null;
    clusterNamePt: string;
    clusterNameEn: string;
    distanceMeters: number | null;
    distanceFromStayMeters: number | null;
    reason?: "requested" | "proximity";
  };
}

export interface DayZoneAnchor {
  dayId: string | null;
  dayIndex: number | null;
  namePt: string;
  nameEn: string;
  lat: number;
  lng: number;
}

export async function enrichPlaceCandidates(params: {
  rawCandidates: RawAiPlaceCandidate[];
  trip: { destinationName: string; centerLat: number; centerLng: number };
  days: { id: string; dayIndex: number; titlePt: string; titleEn: string }[];
  clusters: {
    dayId: string | null;
    namePt: string;
    nameEn: string;
    centroidLat: number;
    centroidLng: number;
  }[];
  stops: { dayId: string | null; lat: number; lng: number }[];
  stay: { lat: number; lng: number } | null;
  focusDayId?: string | null;
}): Promise<EnrichedPlaceCandidate[]> {
  const { rawCandidates, trip, days, clusters, stops, stay, focusDayId } = params;
  if (rawCandidates.length === 0) return [];

  const dayAnchors: DayZoneAnchor[] =
    clusters.length > 0
      ? clusters.map((cl) => {
          const matchingDay = days.find((day) => day.id === cl.dayId);
          return {
            dayId: cl.dayId,
            dayIndex: matchingDay?.dayIndex ?? null,
            namePt: cl.namePt,
            nameEn: cl.nameEn,
            lat: cl.centroidLat,
            lng: cl.centroidLng,
          };
        })
      : days.flatMap((day) => {
          const dayStops = stops.filter((s) => s.dayId === day.id);
          if (dayStops.length === 0) return [];
          const lat =
            dayStops.reduce((sum, s) => sum + s.lat, 0) / dayStops.length;
          const lng =
            dayStops.reduce((sum, s) => sum + s.lng, 0) / dayStops.length;
          return [
            {
              dayId: day.id,
              dayIndex: day.dayIndex,
              namePt: day.titlePt,
              nameEn: day.titleEn,
              lat,
              lng,
            },
          ];
        });

  const focusedDay = focusDayId
    ? days.find((d) => d.id === focusDayId) ?? null
    : null;

  const resolved: (EnrichedPlaceCandidate | null)[] = await Promise.all(
    rawCandidates.slice(0, 5).map(async (c): Promise<EnrichedPlaceCandidate | null> => {
      const primaryQuery = (c.searchQuery || "").trim();
      const fallbackQuery = `${c.name} ${trip.destinationName}`.trim();

      let hit = (
        await searchPhotonPlaces({
          query: primaryQuery || fallbackQuery,
          centerLat: trip.centerLat,
          centerLng: trip.centerLng,
          limit: 1,
        })
      )[0];

      if (!hit && primaryQuery && primaryQuery !== fallbackQuery) {
        hit = (
          await searchPhotonPlaces({
            query: fallbackQuery,
            centerLat: trip.centerLat,
            centerLng: trip.centerLng,
            limit: 1,
          })
        )[0];
      }

      let resolvedLat: number | null = hit?.lat ?? null;
      let resolvedLng: number | null = hit?.lng ?? null;
      const resolvedAddress =
        hit?.address || c.addressHint || trip.destinationName;

      if (resolvedLat === null || resolvedLng === null) {
        const hasValidModelCoords =
          Number.isFinite(c.lat) &&
          Number.isFinite(c.lng) &&
          Math.abs(c.lat) <= 90 &&
          Math.abs(c.lng) <= 180 &&
          haversineMeters(c.lat, c.lng, trip.centerLat, trip.centerLng) <=
            50_000;

        if (!hasValidModelCoords) {
          return null;
        }
        resolvedLat = c.lat;
        resolvedLng = c.lng;
      }

      let bestDayId: string | null = null;
      let bestDayIndex: number | null = null;
      let bestZoneNamePt = "";
      let bestZoneNameEn = "";
      let bestDistanceMeters = Infinity;

      // If the model explicitly matched a requested day (e.g., "near the end of Day 2")
      // or the user focused a specific day, prefer that day's anchor when measuring distance.
      const preferredDay =
        (typeof c.suggestedDayIndex === "number"
          ? days.find((d) => d.dayIndex === c.suggestedDayIndex)
          : null) ?? focusedDay;

      if (preferredDay) {
        const preferredAnchor = dayAnchors.find(
          (a) => a.dayId === preferredDay.id
        );
        bestDayId = preferredDay.id;
        bestDayIndex = preferredDay.dayIndex;
        bestZoneNamePt = preferredAnchor?.namePt ?? preferredDay.titlePt;
        bestZoneNameEn = preferredAnchor?.nameEn ?? preferredDay.titleEn;
        if (preferredAnchor) {
          bestDistanceMeters = haversineMeters(
            resolvedLat,
            resolvedLng,
            preferredAnchor.lat,
            preferredAnchor.lng
          );
        }
      } else {
        for (const anchor of dayAnchors) {
          const d = haversineMeters(
            resolvedLat,
            resolvedLng,
            anchor.lat,
            anchor.lng
          );
          if (d < bestDistanceMeters) {
            bestDistanceMeters = d;
            bestDayId = anchor.dayId;
            bestDayIndex = anchor.dayIndex;
            bestZoneNamePt = anchor.namePt;
            bestZoneNameEn = anchor.nameEn;
          }
        }
      }

      const distanceFromStay = stay
        ? haversineMeters(resolvedLat, resolvedLng, stay.lat, stay.lng)
        : null;

      const photo = await resolvePlacePhoto({
        name: c.name,
        destinationName: trip.destinationName,
        lat: resolvedLat,
        lng: resolvedLng,
      });

      return {
        name: c.name,
        address: resolvedAddress,
        lat: resolvedLat,
        lng: resolvedLng,
        category: c.category,
        isIndoor: c.isIndoor,
        estimatedDurationMinutes: Math.max(
          20,
          Math.min(240, c.estimatedDurationMinutes || 60)
        ),
        whyItFitsPt: c.whyItFitsPt,
        whyItFitsEn: c.whyItFitsEn,
        ticketTipPt: c.ticketTipPt,
        ticketTipEn: c.ticketTipEn,
        imageUrl: photo?.imageUrl ?? "",
        imageAttribution: photo?.attribution ?? "",
        bestFit: {
          dayId: bestDayId,
          dayIndex: bestDayIndex,
          clusterNamePt: bestZoneNamePt,
          clusterNameEn: bestZoneNameEn,
          distanceMeters: Number.isFinite(bestDistanceMeters)
            ? bestDistanceMeters
            : null,
          distanceFromStayMeters: distanceFromStay,
          reason: (preferredDay ? "requested" : "proximity") as
            | "requested"
            | "proximity",
        },
      };
    })
  );

  const seenImages = new Set<string>();
  return resolved
    .filter((item): item is EnrichedPlaceCandidate => item !== null)
    .map((item) => {
      if (!item.imageUrl) return item;
      if (seenImages.has(item.imageUrl)) {
        return { ...item, imageUrl: "", imageAttribution: "" };
      }
      seenImages.add(item.imageUrl);
      return item;
    });
}
