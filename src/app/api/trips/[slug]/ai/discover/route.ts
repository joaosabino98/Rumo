import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, days, stays, stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runAiJob } from "@/lib/ai";
import { searchPhotonPlaces } from "@/lib/photon";
import { haversineMeters } from "@/lib/geo";
import { resolvePlacePhoto } from "@/lib/place-photos";
import { isSameOriginRequest } from "@/lib/security";

const discoverSchema = z.object({
  prompt: z.string().min(3).max(400),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface PlaceDiscoveryResult {
  candidates: {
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
  }[];
}

interface DayZoneAnchor {
  dayId: string | null;
  dayIndex: number | null;
  namePt: string;
  nameEn: string;
  lat: number;
  lng: number;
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

  const body = await req.json().catch(() => null);
  const parsed = discoverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid prompt" }, { status: 400 });
  }

  const [tripDays, tripClusters, tripStops, tripStays] = await Promise.all([
    db.select().from(days).where(eq(days.tripId, trip.id)),
    db.select().from(clusters).where(eq(clusters.tripId, trip.id)),
    db.select().from(stops).where(eq(stops.tripId, trip.id)),
    db.select().from(stays).where(eq(stays.tripId, trip.id)),
  ]);

  const existingNames = tripStops.map((s) => s.name).join(", ");

  // Build daily anchors from explicit neighborhood rows, or derive dynamically from scheduled stops
  const dayAnchors: DayZoneAnchor[] =
    tripClusters.length > 0
      ? tripClusters.map((cl) => {
          const matchingDay = tripDays.find((day) => day.id === cl.dayId);
          return {
            dayId: cl.dayId,
            dayIndex: matchingDay?.dayIndex ?? null,
            namePt: cl.namePt,
            nameEn: cl.nameEn,
            lat: cl.centroidLat,
            lng: cl.centroidLng,
          };
        })
      : tripDays.flatMap((day) => {
          const dayStops = tripStops.filter((s) => s.dayId === day.id);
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

  try {
    const { jobId, data } = await runAiJob<PlaceDiscoveryResult>({
      tripId: trip.id,
      jobType: "discover_places",
      schemaName: "place_discovery_candidates",
      maxTokens: 1600,
      temperature: 0.4,
      systemPrompt:
        "You are Rumo's local travel scout. Suggest 3 to 5 real, specific places in the trip destination matching the organizer's request. Prioritize places easily reachable by public transit (metro, tram, bus, train) or within a 1 km walk of the group's daily areas. Keep authentic local venue names and accurate street addresses and WGS84 coordinates. Never use internal technical terms in explanations. Provide concise bilingual explanations (pt-PT and en).",
      userPrompt: `Destination: ${trip.destinationName} (${trip.centerLat}, ${trip.centerLng})
Dates: ${trip.datesFlexible || !trip.startDate || !trip.endDate ? `${tripDays.length} days (flexible dates)` : `${trip.startDate} to ${trip.endDate}`} · Group size: ${trip.travelerCount}
Existing itinerary stops (do not duplicate): ${existingNames || "none"}
Organizer query (${parsed.data.locale}): "${parsed.data.prompt}"`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["candidates"],
        properties: {
          candidates: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "name",
                "searchQuery",
                "addressHint",
                "lat",
                "lng",
                "category",
                "isIndoor",
                "estimatedDurationMinutes",
                "whyItFitsPt",
                "whyItFitsEn",
                "ticketTipPt",
                "ticketTipEn",
              ],
              properties: {
                name: { type: "string" },
                searchQuery: { type: "string" },
                addressHint: { type: "string" },
                lat: { type: "number" },
                lng: { type: "number" },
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
                  ],
                },
                isIndoor: { type: "boolean" },
                estimatedDurationMinutes: { type: "integer" },
                whyItFitsPt: { type: "string" },
                whyItFitsEn: { type: "string" },
                ticketTipPt: { type: "string" },
                ticketTipEn: { type: "string" },
              },
            },
          },
        },
      },
    });

    const stay = tripStays[0] ?? null;
    const rawCandidates = (data.candidates ?? []).slice(0, 5);

    const resolvedCandidates = await Promise.all(
      rawCandidates.map(async (c) => {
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
        let resolvedAddress = hit?.address || c.addressHint || trip.destinationName;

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
            Math.min(240, c.estimatedDurationMinutes)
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
          },
        };
      })
    );

    const seenImages = new Set<string>();
    const verified = resolvedCandidates
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .map((item) => {
        if (!item.imageUrl) return item;
        if (seenImages.has(item.imageUrl)) {
          return { ...item, imageUrl: "", imageAttribution: "" };
        }
        seenImages.add(item.imageUrl);
        return item;
      });

    return NextResponse.json({ jobId, candidates: verified });
  } catch {
    return NextResponse.json(
      {
        error:
          parsed.data.locale === "pt-PT"
            ? "As sugestões automáticas não estão disponíveis neste momento."
            : "Automatic suggestions are unavailable right now.",
      },
      { status: 503 }
    );
  }
}
