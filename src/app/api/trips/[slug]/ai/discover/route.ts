import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, days, stays, stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runBonsaiJob } from "@/lib/bonsai";
import { searchPhotonPlaces } from "@/lib/photon";
import { haversineMeters } from "@/lib/geo";

const discoverSchema = z.object({
  prompt: z.string().min(3).max(400),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface BonsaiDiscoveryResult {
  candidates: {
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
      | "event";
    isIndoor: boolean;
    estimatedDurationMinutes: number;
    whyItFitsPt: string;
    whyItFitsEn: string;
    ticketTipPt: string;
    ticketTipEn: string;
  }[];
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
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

  try {
    const { jobId, data } = await runBonsaiJob<BonsaiDiscoveryResult>({
      tripId: trip.id,
      jobType: "discover_places",
      schemaName: "place_discovery_candidates",
      maxTokens: 1400,
      temperature: 0.4,
      systemPrompt:
        "You are Rumo's local travel scout. Suggest 3 to 5 real, specific places in the trip destination matching the organizer's request. Prioritize places easily reachable by public transit (metro, tram, bus, train) or within a 1 km walk of the group's daily areas. Keep authentic local venue names. Never use internal terms like 'cluster' or 'pool' in explanations. Provide concise bilingual explanations (pt-PT and en).",
      userPrompt: `Destination: ${trip.destinationName} (${trip.centerLat}, ${trip.centerLng})
Dates: ${trip.startDate} to ${trip.endDate} · Group size: ${trip.travelerCount}
Existing itinerary stops (do not duplicate): ${existingNames}
Organizer query (${parsed.data.locale}): "${parsed.data.prompt}"`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["candidates"],
        properties: {
          candidates: {
            type: "array",
            minItems: 1,
            maxItems: 5,
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "name",
                "searchQuery",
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
    const verified = [];

    for (const c of data.candidates) {
      const hits = await searchPhotonPlaces({
        query: c.searchQuery || `${c.name} ${trip.destinationName}`,
        centerLat: trip.centerLat,
        centerLng: trip.centerLng,
        limit: 1,
      });
      const hit = hits[0];
      if (!hit) continue;

      // Find closest day cluster
      let bestDayId: string | null = null;
      let bestDayIndex: number | null = null;
      let bestClusterNamePt = "";
      let bestClusterNameEn = "";
      let bestDistanceMeters = Infinity;

      for (const cl of tripClusters) {
        const d = haversineMeters(hit.lat, hit.lng, cl.centroidLat, cl.centroidLng);
        if (d < bestDistanceMeters) {
          bestDistanceMeters = d;
          bestDayId = cl.dayId;
          const matchingDay = tripDays.find((day) => day.id === cl.dayId);
          bestDayIndex = matchingDay?.dayIndex ?? null;
          bestClusterNamePt = cl.namePt;
          bestClusterNameEn = cl.nameEn;
        }
      }

      const distanceFromStay = stay
        ? haversineMeters(hit.lat, hit.lng, stay.lat, stay.lng)
        : null;

      verified.push({
        name: c.name,
        address: hit.address,
        lat: hit.lat,
        lng: hit.lng,
        category: c.category,
        isIndoor: c.isIndoor,
        estimatedDurationMinutes: Math.max(20, Math.min(240, c.estimatedDurationMinutes)),
        whyItFitsPt: c.whyItFitsPt,
        whyItFitsEn: c.whyItFitsEn,
        ticketTipPt: c.ticketTipPt,
        ticketTipEn: c.ticketTipEn,
        bestFit: {
          dayId: bestDayId,
          dayIndex: bestDayIndex,
          clusterNamePt: bestClusterNamePt,
          clusterNameEn: bestClusterNameEn,
          distanceMeters: Number.isFinite(bestDistanceMeters)
            ? bestDistanceMeters
            : null,
          distanceFromStayMeters: distanceFromStay,
        },
      });
    }

    return NextResponse.json({ jobId, candidates: verified });
  } catch (err) {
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
