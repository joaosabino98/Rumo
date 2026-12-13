import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  clusters,
  days,
  itineraryOptions,
  stays,
  stops,
  trips,
  weatherCache,
} from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runAiJob } from "@/lib/ai";
import { isSameOriginRequest } from "@/lib/security";
import {
  GUIDE_SYSTEM_PROMPT,
  buildTripContextSummary,
  enrichPlaceCandidates,
  type RawAiPlaceCandidate,
} from "@/lib/trip-context";

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1600),
      })
    )
    .min(1)
    .max(20),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
  focusDayId: z.string().nullable().optional(),
});

interface TripChatAiResult {
  reply: string;
  places: RawAiPlaceCandidate[];
  followUps: string[];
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
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { locale, focusDayId } = parsed.data;
  // Keep recent session turns bounded for speed and token efficiency
  const recentMessages = parsed.data.messages.slice(-10);

  const [
    tripDays,
    tripClusters,
    tripStops,
    tripStays,
    tripOptions,
    tripWeather,
  ] = await Promise.all([
    db.select().from(days).where(eq(days.tripId, trip.id)),
    db.select().from(clusters).where(eq(clusters.tripId, trip.id)),
    db.select().from(stops).where(eq(stops.tripId, trip.id)),
    db.select().from(stays).where(eq(stays.tripId, trip.id)),
    db
      .select()
      .from(itineraryOptions)
      .where(eq(itineraryOptions.tripId, trip.id)),
    db.select().from(weatherCache).where(eq(weatherCache.tripId, trip.id)),
  ]);

  const contextSummary = buildTripContextSummary({
    trip,
    days: tripDays,
    stops: tripStops,
    stays: tripStays,
    itineraryOptions: tripOptions,
    weather: tripWeather,
    locale,
    focusDayId: focusDayId ?? null,
  });

  try {
    const { jobId, data } = await runAiJob<TripChatAiResult>({
      tripId: trip.id,
      jobType: "trip_chat",
      schemaName: "trip_local_guide_response",
      maxTokens: 2000,
      temperature: 0.4,
      systemPrompt: GUIDE_SYSTEM_PROMPT,
      userPrompt: contextSummary,
      messages: recentMessages,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["reply", "places", "followUps"],
        properties: {
          reply: { type: "string" },
          followUps: {
            type: "array",
            items: { type: "string" },
          },
          places: {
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
                "suggestedDayIndex",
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
                suggestedDayIndex: { type: ["integer", "null"] },
              },
            },
          },
        },
      },
    });

    const verifiedPlaces = await enrichPlaceCandidates({
      rawCandidates: data.places ?? [],
      trip,
      days: tripDays,
      clusters: tripClusters,
      stops: tripStops,
      stay: tripStays[0] ?? null,
      focusDayId: focusDayId ?? null,
    });

    const followUps = (data.followUps ?? [])
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);

    return NextResponse.json({
      jobId,
      reply: (data.reply ?? "").trim(),
      places: verifiedPlaces,
      followUps,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          locale === "pt-PT"
            ? "O guia local não está disponível neste momento."
            : "The local guide is unavailable right now.",
      },
      { status: 503 }
    );
  }
}
