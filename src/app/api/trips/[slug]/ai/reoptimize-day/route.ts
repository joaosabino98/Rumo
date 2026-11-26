import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { days, stays, stops, trips, weatherCache } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runBonsaiJob } from "@/lib/bonsai";

const reoptSchema = z.object({
  dayId: z.string().min(1),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface ReoptimizeOutput {
  schedule: {
    stopId: string;
    sortOrder: number;
    plannedStart: string;
    plannedEnd: string;
  }[];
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

  const [dayStops, tripStays, dayWeatherRows] = await Promise.all([
    db
      .select()
      .from(stops)
      .where(and(eq(stops.tripId, trip.id), eq(stops.dayId, day.id)))
      .orderBy(asc(stops.sortOrder)),
    db.select().from(stays).where(eq(stays.tripId, trip.id)),
    db
      .select()
      .from(weatherCache)
      .where(and(eq(weatherCache.tripId, trip.id), eq(weatherCache.date, day.date))),
  ]);

  if (dayStops.length === 0) {
    return NextResponse.json({ error: "No stops on this day" }, { status: 400 });
  }

  const stay = tripStays[0];
  const weather = dayWeatherRows[0];
  const lockedMap = new Map(
    dayStops.filter((s) => s.isLocked).map((s) => [s.id, s])
  );

  try {
    const { jobId, data } = await runBonsaiJob<ReoptimizeOutput>({
      tripId: trip.id,
      jobType: "reoptimize_day",
      schemaName: "single_day_reoptimization",
      maxTokens: 1200,
      temperature: 0.2,
      systemPrompt:
        "You optimize a single day of a travel itinerary. NEVER change plannedStart or plannedEnd of stops where isLocked=true. Sequence unlocked stops around locked anchors to connect places via short walks under 1 km or direct public transit (metro, tram, bus, train), never relying on cars/taxis. Never use technical terms like 'cluster' or 'pool' in rationalePt/rationaleEn.",
      userPrompt: `Destination: ${trip.destinationName} · Travelers: ${trip.travelerCount}
Date: ${day.date} · Stay anchor: ${stay ? `${stay.name} (${stay.lat}, ${stay.lng})` : "center"}
Weather: ${weather ? `min ${weather.tempMin}°C, max ${weather.tempMax}°C, sunset ${weather.sunset}, precip ${weather.precipProbMax}%` : "unknown"}
Stops on this day:
${JSON.stringify(
  dayStops.map((s) => ({
    stopId: s.id,
    name: s.name,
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
        required: ["schedule", "conflictsPt", "conflictsEn", "rationalePt", "rationaleEn"],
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

    return NextResponse.json({
      jobId,
      schedule: data.schedule,
      conflictsPt: data.conflictsPt,
      conflictsEn: data.conflictsEn,
      rationalePt: data.rationalePt,
      rationaleEn: data.rationaleEn,
    });
  } catch (err) {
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
