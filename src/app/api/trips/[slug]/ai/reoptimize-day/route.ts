import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  days,
  itineraryOptions,
  stays,
  stops,
  trips,
  weatherCache,
} from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runBonsaiJob } from "@/lib/bonsai";

const reoptSchema = z.object({
  dayId: z.string().min(1),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface DichotomySide {
  labelPt: string;
  labelEn: string;
  taglinePt: string;
  taglineEn: string;
}

interface ReoptimizeOutput {
  schedule: {
    stopId: string;
    sortOrder: number;
    plannedStart: string;
    plannedEnd: string;
  }[];
  optionsDichotomy: {
    a: DichotomySide;
    b: DichotomySide;
  } | null;
  conflictsPt: string[];
  conflictsEn: string[];
  rationalePt: string;
  rationaleEn: string;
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
  const parsed = reoptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "dayId is required" }, { status: 400 });
  }

  const [day] = await db
    .select()
    .from(days)
    .where(and(eq(days.id, parsed.data.dayId), eq(days.tripId, trip.id)))
    .limit(1);
  if (!day) {
    return NextResponse.json({ error: "Day not found" }, { status: 404 });
  }

  const [allTripStops, tripStays, dayWeatherRows, existingOptions] =
    await Promise.all([
      db
        .select()
        .from(stops)
        .where(eq(stops.tripId, trip.id))
        .orderBy(asc(stops.sortOrder)),
      db.select().from(stays).where(eq(stays.tripId, trip.id)),
      db
        .select()
        .from(weatherCache)
        .where(
          and(eq(weatherCache.tripId, trip.id), eq(weatherCache.date, day.date))
        ),
      db
        .select()
        .from(itineraryOptions)
        .where(eq(itineraryOptions.tripId, trip.id))
        .orderBy(asc(itineraryOptions.sortOrder)),
    ]);

  const dayStops = allTripStops.filter((s) => s.dayId === day.id);
  if (dayStops.length === 0) {
    return NextResponse.json({ error: "No stops on this day" }, { status: 400 });
  }

  const hasParallelTracks = allTripStops.some(
    (s) => s.optionKey === "a" || s.optionKey === "b"
  );

  const stay = tripStays[0];
  const weather = dayWeatherRows[0];
  const lockedMap = new Map(
    dayStops.filter((s) => s.isLocked).map((s) => [s.id, s])
  );

  const optionAStopsSummary = allTripStops
    .filter((s) => s.optionKey === "a" && s.dayId !== null)
    .map((s) => `${s.name} (${s.category}, €${s.estimatedCostEur})`);
  const optionBStopsSummary = allTripStops
    .filter((s) => s.optionKey === "b" && s.dayId !== null)
    .map((s) => `${s.name} (${s.category}, €${s.estimatedCostEur})`);

  try {
    const { jobId, data } = await runBonsaiJob<ReoptimizeOutput>({
      tripId: trip.id,
      jobType: "reoptimize_day",
      schemaName: "single_day_reoptimization",
      maxTokens: 1500,
      temperature: 0.2,
      systemPrompt:
        "You optimize a single day of a travel itinerary. NEVER change plannedStart or plannedEnd of stops where isLocked=true. Stops with optionKey='shared' are visited by everyone together; stops with optionKey='a' and optionKey='b' happen IN PARALLEL during split windows between shared regroup stops (so 'a' and 'b' may share overlapping times, while stops on the same track must not overlap). When parallel tracks exist across the trip, also generate optionsDichotomy with crisp, contrasting human names (2-4 words in pt-PT and en, e.g. 'Museus, Palácios e Carruagens' vs 'Ritmo Leve') that capture the true contrast between track 'a' and track 'b'; otherwise return null for optionsDichotomy. Never use technical terms like 'cluster' or 'pool'.",
      userPrompt: `Destination: ${trip.destinationName} · Travelers: ${trip.travelerCount}
Date: ${day.date} · Stay anchor: ${stay ? `${stay.name} (${stay.lat}, ${stay.lng})` : "center"}
Weather: ${weather ? `min ${weather.tempMin}°C, max ${weather.tempMax}°C, sunset ${weather.sunset}, precip ${weather.precipProbMax}%` : "unknown"}
Trip-wide parallel tracks present: ${hasParallelTracks}
Track 'a' stops across trip: ${JSON.stringify(optionAStopsSummary)}
Track 'b' stops across trip: ${JSON.stringify(optionBStopsSummary)}
Current option labels: ${JSON.stringify(existingOptions)}
Stops on this day:
${JSON.stringify(
  dayStops.map((s) => ({
    stopId: s.id,
    name: s.name,
    category: s.category,
    optionKey: s.optionKey ?? "shared",
    estimatedCostEur: s.estimatedCostEur,
    lat: s.lat,
    lng: s.lng,
    isLocked: s.isLocked,
    isIndoor: s.isIndoor,
    durationMinutes: s.durationMinutes,
    plannedStart: s.plannedStart,
    plannedEnd: s.plannedEnd,
    openingHours: s.openingHoursNoteEn || s.openingHoursNotePt,
  })),
  null,
  2
)}`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "schedule",
          "optionsDichotomy",
          "conflictsPt",
          "conflictsEn",
          "rationalePt",
          "rationaleEn",
        ],
        properties: {
          schedule: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["stopId", "sortOrder", "plannedStart", "plannedEnd"],
              properties: {
                stopId: { type: "string" },
                sortOrder: { type: "integer" },
                plannedStart: { type: "string" },
                plannedEnd: { type: "string" },
              },
            },
          },
          optionsDichotomy: {
            anyOf: [
              { type: "null" },
              {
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
            ],
          },
          conflictsPt: { type: "array", items: { type: "string" } },
          conflictsEn: { type: "array", items: { type: "string" } },
          rationalePt: { type: "string" },
          rationaleEn: { type: "string" },
        },
      },
    });

    // Enforce locked stops immutability deterministically even if model drifted
    for (const item of data.schedule) {
      const locked = lockedMap.get(item.stopId);
      const validStop = dayStops.find((s) => s.id === item.stopId);
      if (!validStop) continue;

      await db
        .update(stops)
        .set({
          sortOrder: item.sortOrder,
          plannedStart: locked ? locked.plannedStart : item.plannedStart,
          plannedEnd: locked ? locked.plannedEnd : item.plannedEnd,
        })
        .where(and(eq(stops.id, item.stopId), eq(stops.tripId, trip.id)));
    }

    if (hasParallelTracks && data.optionsDichotomy) {
      for (const [idx, key] of (["a", "b"] as const).entries()) {
        const side = data.optionsDichotomy[key];
        const existing = existingOptions.find((o) => o.key === key);
        if (existing) {
          await db
            .update(itineraryOptions)
            .set({
              labelPt: side.labelPt,
              labelEn: side.labelEn,
              taglinePt: side.taglinePt,
              taglineEn: side.taglineEn,
            })
            .where(eq(itineraryOptions.id, existing.id));
        } else {
          await db.insert(itineraryOptions).values({
            id: `opt-${trip.id}-${key}`,
            tripId: trip.id,
            key,
            labelPt: side.labelPt,
            labelEn: side.labelEn,
            taglinePt: side.taglinePt,
            taglineEn: side.taglineEn,
            sortOrder: idx + 1,
          });
        }
      }
    }

    return NextResponse.json({
      jobId,
      schedule: data.schedule,
      optionsDichotomy: data.optionsDichotomy,
      conflictsPt: data.conflictsPt,
      conflictsEn: data.conflictsEn,
      rationalePt: data.rationalePt,
      rationaleEn: data.rationaleEn,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          parsed.data.locale === "pt-PT"
            ? "Não foi possível ajustar os horários automaticamente neste momento."
            : "Automatic schedule adjustment is unavailable right now.",
      },
      { status: 503 }
    );
  }
}
