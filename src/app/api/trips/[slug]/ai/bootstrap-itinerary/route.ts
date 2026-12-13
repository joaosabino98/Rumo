import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  clusters,
  days,
  itineraryOptions,
  stays,
  stops,
  transportLegs,
  tripAlerts,
  trips,
} from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runAiJob } from "@/lib/ai";
import { haversineMeters } from "@/lib/geo";
import { CLUSTER_COLORS } from "@/lib/i18n";
import { searchPhotonPlaces } from "@/lib/photon";
import { isSameOriginRequest } from "@/lib/security";

const bootstrapSchema = z.object({
  experienceStyles: z.array(z.string().max(40)).max(10).default([]),
  pace: z.enum(["relaxed", "balanced", "intense"]).default("balanced"),
  parallelTracks: z.boolean().default(false),
  wishlistNote: z.string().max(800).default(""),
  seasonHint: z.string().max(80).default(""),
  arrivalTime: z.string().max(10).default(""),
  departureTime: z.string().max(10).default(""),
  preferredAreaName: z.string().max(120).default(""),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface AiStopProposal {
  existingStopId: string;
  name: string;
  searchQuery: string;
  category:
    | "museum"
    | "palace"
    | "market"
    | "church"
    | "park"
    | "food"
    | "shop"
    | "event"
    | "transit"
    | "stay";
  addressHint: string;
  lat: number;
  lng: number;
  plannedStart: string;
  plannedEnd: string;
  durationMinutes: number;
  isIndoor: boolean;
  bookingStatus: "required_online" | "recommended_online" | "on_site" | "free";
  optionKey: "shared" | "a" | "b";
  estimatedCostEur: number;
  priceInfoPt: string;
  priceInfoEn: string;
  notesPt: string;
  notesEn: string;
  transitHintPt: string;
  transitHintEn: string;
}

interface AiDayDraft {
  dayIndex: number;
  titlePt: string;
  titleEn: string;
  summaryPt: string;
  summaryEn: string;
  zoneNamePt: string;
  zoneNameEn: string;
  zoneTransitHintPt: string;
  zoneTransitHintEn: string;
  stops: AiStopProposal[];
}

interface BootstrapItineraryOutput {
  optionsDichotomy?: {
    a: {
      labelPt: string;
      labelEn: string;
      taglinePt: string;
      taglineEn: string;
    };
    b: {
      labelPt: string;
      labelEn: string;
      taglinePt: string;
      taglineEn: string;
    };
  };
  days: AiDayDraft[];
  alerts: {
    severity: "critical" | "warning" | "tip";
    category: "transit" | "closure" | "weather" | "booking";
    titlePt: string;
    titleEn: string;
    bodyPt: string;
    bodyEn: string;
  }[];
}

const VALID_CATEGORIES = new Set([
  "museum",
  "palace",
  "market",
  "church",
  "park",
  "food",
  "shop",
  "event",
  "transit",
  "stay",
]);

function normalizeTime(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json(
      { error: "Organizer PIN required" },
      { status: 401 }
    );
  }

  const [trip] = await db
    .select()
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = bootstrapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const prefs = parsed.data;

  const [tripDays, existingStops, tripStays, tripLegs] = await Promise.all([
    db
      .select()
      .from(days)
      .where(eq(days.tripId, trip.id))
      .orderBy(asc(days.dayIndex)),
    db.select().from(stops).where(eq(stops.tripId, trip.id)),
    db.select().from(stays).where(eq(stays.tripId, trip.id)),
    db.select().from(transportLegs).where(eq(transportLegs.tripId, trip.id)),
  ]);

  const useParallel = prefs.parallelTracks && trip.travelerCount >= 3;
  const stopsPerDayGuide =
    prefs.pace === "relaxed"
      ? "3 to 4 unhurried stops per full day, leaving generous free breathing windows for spontaneous cafés or group ideas"
      : prefs.pace === "intense"
      ? "5 to 6 rich stops per full day, tightly grouped by neighborhood"
      : "4 to 5 well-paced stops per full day with realistic walking/transit breaks";

  const arrivalConstraint =
    prefs.arrivalTime ||
    tripLegs.find((l) => l.direction === "arrival")?.arrivalTime ||
    "";
  const departureConstraint =
    prefs.departureTime ||
    tripLegs.find((l) => l.direction === "departure")?.departureTime ||
    "";

  const existingStopMap = new Map(existingStops.map((s) => [s.id, s]));

  try {
    const { jobId, data } = await runAiJob<BootstrapItineraryOutput>({
      tripId: trip.id,
      jobType: "bootstrap_itinerary",
      schemaName: "bootstrap_trip_itinerary",
      maxTokens: Math.min(7200, 1400 + tripDays.length * 950),
      temperature: 0.35,
      systemPrompt: `You are Rumo's editorial travel planner. Create a realistic, joyful, geographically coherent first-draft itinerary for a real trip.

Core rules:
- Use REAL, well-known and authentic local places in the destination (preserve authentic local spelling for monuments, squares, cafés, markets, and stations).
- Group each day in a coherent walkable neighborhood/corridor so travelers minimize backtracking.
- Pace rule: ${stopsPerDayGuide}.
- Include EVERY user must-visit stop provided (referencing its exact existingStopId so we place it without duplicating it; for brand-new stops set existingStopId to "").
- Also weave in any specific places or wishes mentioned in the user's freeform wishlist note.
- Respect arrival time on Day 1 (allow ~60-90 min after arrival before the first sightseeing stop) and departure time on the last day (keep the final day light or empty of sightseeing if departure is early morning).
- ${
        useParallel
          ? "Parallel rhythms ENABLED: create a clear, appetizing dichotomy in optionsDichotomy (max 4 words per side in pt-PT and en, e.g. 'Arte e História' vs 'Cafés e Bairros'). On 1 or 2 middle days, schedule one parallel split window (optionKey='a' vs optionKey='b' at overlapping times) while keeping major highlights and meals optionKey='shared'."
          : "Single unified itinerary: set optionKey='shared' on EVERY stop (do not split into a/b)."
      }
- Write concise, evocative, human copy in both European Portuguese (pt-PT) and English (en):
  - Day titles: short & editorial (max 7 words).
  - Day summaries & stop notes: 1 crisp sentence, never walls of text.
  - Never mention the hotel/apartment name or street address in day titles, summaries, or alerts (say 'alojamento' / 'accommodation').
  - Never use internal/technical terms like 'cluster', 'pool', 'JSON', or 'AI'.`,
      userPrompt: `Destination: ${trip.destinationName} (center ${trip.centerLat.toFixed(4)}, ${trip.centerLng.toFixed(4)})
Days (${tripDays.length}): ${JSON.stringify(
        tripDays.map((d) => ({
          dayIndex: d.dayIndex,
          date: d.date || "flexible",
        }))
      )}
Season / month hint: ${prefs.seasonHint || (trip.startDate ? trip.startDate.slice(0, 7) : "not specified")}
Travelers: ${trip.travelerCount}
Preferred experience styles: ${prefs.experienceStyles.length > 0 ? prefs.experienceStyles.join(", ") : "balanced highlights, local food & neighborhoods"}
Pace: ${prefs.pace}
Arrival constraint (Day 1): ${arrivalConstraint || "flexible"}
Departure constraint (Last day): ${departureConstraint || "flexible"}
Stay / basecamp area: ${tripStays[0]?.name ? `${tripStays[0].name} (${tripStays[0].lat.toFixed(4)}, ${tripStays[0].lng.toFixed(4)})` : prefs.preferredAreaName || "central area"}
User must-visit stops (MUST include all of them with their exact existingStopId): ${JSON.stringify(
        existingStops.map((s) => ({
          existingStopId: s.id,
          name: s.name,
          address: s.address,
          lat: s.lat,
          lng: s.lng,
        }))
      )}
User wishlist / notes: ${prefs.wishlistNote || "none"}`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: useParallel
          ? ["optionsDichotomy", "days", "alerts"]
          : ["days", "alerts"],
        properties: {
          optionsDichotomy: {
            type: "object",
            additionalProperties: false,
            required: ["a", "b"],
            properties: {
              a: {
                type: "object",
                additionalProperties: false,
                required: ["labelPt", "labelEn", "taglinePt", "taglineEn"],
                properties: {
                  labelPt: { type: "string" },
                  labelEn: { type: "string" },
                  taglinePt: { type: "string" },
                  taglineEn: { type: "string" },
                },
              },
              b: {
                type: "object",
                additionalProperties: false,
                required: ["labelPt", "labelEn", "taglinePt", "taglineEn"],
                properties: {
                  labelPt: { type: "string" },
                  labelEn: { type: "string" },
                  taglinePt: { type: "string" },
                  taglineEn: { type: "string" },
                },
              },
            },
          },
          days: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "dayIndex",
                "titlePt",
                "titleEn",
                "summaryPt",
                "summaryEn",
                "zoneNamePt",
                "zoneNameEn",
                "zoneTransitHintPt",
                "zoneTransitHintEn",
                "stops",
              ],
              properties: {
                dayIndex: { type: "integer" },
                titlePt: { type: "string" },
                titleEn: { type: "string" },
                summaryPt: { type: "string" },
                summaryEn: { type: "string" },
                zoneNamePt: { type: "string" },
                zoneNameEn: { type: "string" },
                zoneTransitHintPt: { type: "string" },
                zoneTransitHintEn: { type: "string" },
                stops: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: [
                      "existingStopId",
                      "name",
                      "searchQuery",
                      "category",
                      "addressHint",
                      "lat",
                      "lng",
                      "plannedStart",
                      "plannedEnd",
                      "durationMinutes",
                      "isIndoor",
                      "bookingStatus",
                      "optionKey",
                      "estimatedCostEur",
                      "priceInfoPt",
                      "priceInfoEn",
                      "notesPt",
                      "notesEn",
                      "transitHintPt",
                      "transitHintEn",
                    ],
                    properties: {
                      existingStopId: { type: "string" },
                      name: { type: "string" },
                      searchQuery: { type: "string" },
                      category: {
                        type: "string",
                        enum: [
                          "museum",
                          "palace",
                          "market",
                          "church",
                          "park",
                          "food",
                          "shop",
                          "event",
                          "transit",
                          "stay",
                        ],
                      },
                      addressHint: { type: "string" },
                      lat: { type: "number" },
                      lng: { type: "number" },
                      plannedStart: { type: "string" },
                      plannedEnd: { type: "string" },
                      durationMinutes: { type: "integer" },
                      isIndoor: { type: "boolean" },
                      bookingStatus: {
                        type: "string",
                        enum: [
                          "required_online",
                          "recommended_online",
                          "on_site",
                          "free",
                        ],
                      },
                      optionKey: {
                        type: "string",
                        enum: ["shared", "a", "b"],
                      },
                      estimatedCostEur: { type: "number" },
                      priceInfoPt: { type: "string" },
                      priceInfoEn: { type: "string" },
                      notesPt: { type: "string" },
                      notesEn: { type: "string" },
                      transitHintPt: { type: "string" },
                      transitHintEn: { type: "string" },
                    },
                  },
                },
              },
            },
          },
          alerts: {
            type: "array",
            maxItems: 3,
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "severity",
                "category",
                "titlePt",
                "titleEn",
                "bodyPt",
                "bodyEn",
              ],
              properties: {
                severity: { type: "string", enum: ["critical", "warning", "tip"] },
                category: {
                  type: "string",
                  enum: ["transit", "closure", "weather", "booking"],
                },
                titlePt: { type: "string" },
                titleEn: { type: "string" },
                bodyPt: { type: "string" },
                bodyEn: { type: "string" },
              },
            },
          },
        },
      },
    });

    // Save itinerary options if parallel tracks enabled
    if (useParallel && data.optionsDichotomy) {
      for (const key of ["a", "b"] as const) {
        const side = data.optionsDichotomy[key];
        await db.insert(itineraryOptions).values({
          id: `opt-${trip.id}-${key}`,
          tripId: trip.id,
          key,
          labelPt: side.labelPt.trim() || (key === "a" ? "Ritmo A" : "Ritmo B"),
          labelEn: side.labelEn.trim() || (key === "a" ? "Pace A" : "Pace B"),
          taglinePt: side.taglinePt.trim(),
          taglineEn: side.taglineEn.trim(),
          sortOrder: key === "a" ? 1 : 2,
        });
      }
    }

    const dayByIndex = new Map(tripDays.map((d) => [d.dayIndex, d]));
    const placedExistingIds = new Set<string>();

    // Collect all new stops to geocode in parallel (capped for speed)
    const allNewProposals: {
      dayIndex: number;
      idx: number;
      proposal: AiStopProposal;
    }[] = [];
    for (const dayDraft of data.days || []) {
      dayDraft.stops.forEach((p, idx) => {
        if (!p.existingStopId || !existingStopMap.has(p.existingStopId)) {
          allNewProposals.push({ dayIndex: dayDraft.dayIndex, idx, proposal: p });
        }
      });
    }

    const geocodedMap = new Map<
      string,
      { lat: number; lng: number; address: string }
    >();

    // Geocode in parallel batches of 3 to avoid public geocoder rate limits
    const batchSize = 3;
    for (let i = 0; i < allNewProposals.length; i += batchSize) {
      const batch = allNewProposals.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async ({ dayIndex, idx, proposal }) => {
          const mapKey = `${dayIndex}:${idx}`;
          const hits = await searchPhotonPlaces({
            query: proposal.searchQuery || proposal.name,
            cityName: trip.destinationName,
            centerLat: trip.centerLat,
            centerLng: trip.centerLng,
            limit: 2,
          }).catch(() => []);

          if (hits.length > 0) {
            const d = haversineMeters(
              trip.centerLat,
              trip.centerLng,
              hits[0].lat,
              hits[0].lng
            );
            if (d <= 35_000) {
              geocodedMap.set(mapKey, {
                lat: hits[0].lat,
                lng: hits[0].lng,
                address: hits[0].address || proposal.addressHint || "",
              });
              return;
            }
          }

          const fallbackValid =
            Number.isFinite(proposal.lat) &&
            Number.isFinite(proposal.lng) &&
            haversineMeters(
              trip.centerLat,
              trip.centerLng,
              proposal.lat,
              proposal.lng
            ) <= 35_000;

          geocodedMap.set(mapKey, {
            lat: fallbackValid ? proposal.lat : trip.centerLat,
            lng: fallbackValid ? proposal.lng : trip.centerLng,
            address: proposal.addressHint || trip.destinationName,
          });
        })
      );
    }

    let createdStopsCount = 0;

    for (const dayDraft of data.days || []) {
      const dayRow = dayByIndex.get(dayDraft.dayIndex);
      if (!dayRow) continue;

      await db
        .update(days)
        .set({
          titlePt: dayDraft.titlePt.trim() || dayRow.titlePt,
          titleEn: dayDraft.titleEn.trim() || dayRow.titleEn,
          summaryPt: dayDraft.summaryPt.trim(),
          summaryEn: dayDraft.summaryEn.trim(),
        })
        .where(eq(days.id, dayRow.id));

      // Compute zone centroid from stops on this day
      const resolvedCoords: { lat: number; lng: number }[] = [];
      dayDraft.stops.forEach((p, idx) => {
        const existing = p.existingStopId
          ? existingStopMap.get(p.existingStopId)
          : undefined;
        if (existing) {
          resolvedCoords.push({ lat: existing.lat, lng: existing.lng });
        } else {
          const geo = geocodedMap.get(`${dayDraft.dayIndex}:${idx}`);
          if (geo) resolvedCoords.push({ lat: geo.lat, lng: geo.lng });
        }
      });

      const centroidLat =
        resolvedCoords.length > 0
          ? resolvedCoords.reduce((sum, c) => sum + c.lat, 0) /
            resolvedCoords.length
          : trip.centerLat;
      const centroidLng =
        resolvedCoords.length > 0
          ? resolvedCoords.reduce((sum, c) => sum + c.lng, 0) /
            resolvedCoords.length
          : trip.centerLng;

      const clusterId = `cluster-${trip.id}-${dayRow.dayIndex}`;
      await db.insert(clusters).values({
        id: clusterId,
        tripId: trip.id,
        dayId: dayRow.id,
        namePt: dayDraft.zoneNamePt.trim() || dayDraft.titlePt.trim(),
        nameEn: dayDraft.zoneNameEn.trim() || dayDraft.titleEn.trim(),
        colorHex:
          dayRow.themeColorHex ||
          CLUSTER_COLORS[(dayRow.dayIndex - 1) % CLUSTER_COLORS.length],
        transitHintPt: dayDraft.zoneTransitHintPt.trim(),
        transitHintEn: dayDraft.zoneTransitHintEn.trim(),
        centroidLat,
        centroidLng,
      });

      for (let idx = 0; idx < dayDraft.stops.length; idx++) {
        const p = dayDraft.stops[idx];
        const optionKey =
          useParallel && (p.optionKey === "a" || p.optionKey === "b")
            ? p.optionKey
            : null;
        const category = VALID_CATEGORIES.has(p.category)
          ? p.category
          : "palace";
        const plannedStart = normalizeTime(p.plannedStart);
        const plannedEnd = normalizeTime(p.plannedEnd);
        const duration = Math.min(360, Math.max(20, Math.round(p.durationMinutes || 75)));
        const estCost = Math.max(0, Math.round((p.estimatedCostEur || 0) * 100) / 100);

        const existing =
          p.existingStopId && !placedExistingIds.has(p.existingStopId)
            ? existingStopMap.get(p.existingStopId)
            : undefined;

        if (existing) {
          placedExistingIds.add(existing.id);
          await db
            .update(stops)
            .set({
              dayId: dayRow.id,
              clusterId,
              sortOrder: idx + 1,
              category,
              plannedStart,
              plannedEnd,
              durationMinutes: duration,
              isIndoor: p.isIndoor,
              bookingStatus: p.bookingStatus || "on_site",
              optionKey,
              estimatedCostEur: estCost,
              priceInfoPt: p.priceInfoPt.trim(),
              priceInfoEn: p.priceInfoEn.trim(),
              notesPt: p.notesPt.trim(),
              notesEn: p.notesEn.trim(),
              transitHintPt: p.transitHintPt.trim(),
              transitHintEn: p.transitHintEn.trim(),
            })
            .where(eq(stops.id, existing.id));
          createdStopsCount++;
        } else {
          const geo = geocodedMap.get(`${dayDraft.dayIndex}:${idx}`);
          await db.insert(stops).values({
            id: `stop-${crypto.randomUUID().slice(0, 10)}`,
            tripId: trip.id,
            dayId: dayRow.id,
            clusterId,
            sortOrder: idx + 1,
            name: p.name.trim(),
            category,
            address: geo?.address || p.addressHint || "",
            lat: geo?.lat ?? trip.centerLat,
            lng: geo?.lng ?? trip.centerLng,
            plannedStart,
            plannedEnd,
            durationMinutes: duration,
            isLocked: false,
            isIndoor: p.isIndoor,
            bookingStatus: p.bookingStatus || "on_site",
            optionKey,
            estimatedCostEur: estCost,
            priceInfoPt: p.priceInfoPt.trim(),
            priceInfoEn: p.priceInfoEn.trim(),
            notesPt: p.notesPt.trim(),
            notesEn: p.notesEn.trim(),
            transitHintPt: p.transitHintPt.trim(),
            transitHintEn: p.transitHintEn.trim(),
            source: "ai_recommended",
          });
          createdStopsCount++;
        }
      }
    }

    for (const alert of (data.alerts || []).slice(0, 3)) {
      await db.insert(tripAlerts).values({
        id: `alert-${crypto.randomUUID().slice(0, 10)}`,
        tripId: trip.id,
        dayId: null,
        severity: alert.severity,
        category: alert.category,
        titlePt: alert.titlePt.trim(),
        titleEn: alert.titleEn.trim(),
        bodyPt: alert.bodyPt.trim(),
        bodyEn: alert.bodyEn.trim(),
      });
    }

    return NextResponse.json({
      jobId,
      stopsCount: createdStopsCount,
      daysCount: (data.days || []).length,
      hasParallelOptions: useParallel,
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível gerar o rascunho agora." },
      { status: 503 }
    );
  }
}
