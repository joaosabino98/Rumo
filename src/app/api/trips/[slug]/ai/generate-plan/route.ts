import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  days,
  stays,
  stops,
  transportLegs,
  tripAlerts,
  trips,
  weatherCache,
} from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runBonsaiJob } from "@/lib/bonsai";
import { kMeansClusters } from "@/lib/geo";

interface FullPlanOutput {
  daySummaries: {
    dayId: string;
    titlePt: string;
    titleEn: string;
    summaryPt: string;
    summaryEn: string;
  }[];
  assignments: {
    stopId: string;
    dayId: string;
    sortOrder: number;
    plannedStart: string;
    plannedEnd: string;
  }[];
  alerts: {
    severity: "critical" | "warning" | "tip";
    category: "transit" | "closure" | "weather" | "booking";
    titlePt: string;
    titleEn: string;
    bodyPt: string;
    bodyEn: string;
  }[];
}

export async function POST(
  _req: Request,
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

  const [tripDays, tripStops, tripStays, tripLegs, tripWeather] =
    await Promise.all([
      db
        .select()
        .from(days)
        .where(eq(days.tripId, trip.id))
        .orderBy(asc(days.dayIndex)),
      db.select().from(stops).where(eq(stops.tripId, trip.id)),
      db.select().from(stays).where(eq(stays.tripId, trip.id)),
      db.select().from(transportLegs).where(eq(transportLegs.tripId, trip.id)),
      db.select().from(weatherCache).where(eq(weatherCache.tripId, trip.id)),
    ]);

  const clustered = kMeansClusters(
    tripStops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng })),
    Math.max(1, tripDays.length)
  );

  try {
    const { jobId, data } = await runBonsaiJob<FullPlanOutput>({
      tripId: trip.id,
      jobType: "full_plan",
      schemaName: "full_trip_plan",
      maxTokens: 2400,
      temperature: 0.3,
      systemPrompt:
        "You are Rumo's trip planner. Group nearby stops into days so travelers move between places on foot (under 1 km) or by public transit (metro, tram, bus, train). Respect weekday closures, weather/sunset, arrival/departure windows, and NEVER move stops with isLocked=true. Output concise, natural bilingual European Portuguese (pt-PT) and English (en) summaries without technical words like 'cluster' or 'pool'.",
      userPrompt: `Trip: ${trip.destinationName} (${trip.startDate} to ${trip.endDate}, ${trip.travelerCount} travelers)
Stay: ${JSON.stringify(tripStays[0] ?? null)}
Transport legs: ${JSON.stringify(tripLegs)}
Days: ${JSON.stringify(tripDays.map((d) => ({ dayId: d.id, dayIndex: d.dayIndex, date: d.date })))}
Weather: ${JSON.stringify(tripWeather.map((w) => ({ date: w.date, tempMin: w.tempMin, tempMax: w.tempMax, sunset: w.sunset })))}
Stops with K-Means cluster index: ${JSON.stringify(
        tripStops.map((s) => ({
          stopId: s.id,
          name: s.name,
          clusterIdx: clustered.assignments[s.id] ?? 0,
          dayId: s.dayId,
          isLocked: s.isLocked,
          plannedStart: s.plannedStart,
          plannedEnd: s.plannedEnd,
          durationMinutes: s.durationMinutes,
        }))
      )}`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["daySummaries", "assignments", "alerts"],
        properties: {
          daySummaries: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["dayId", "titlePt", "titleEn", "summaryPt", "summaryEn"],
              properties: {
                dayId: { type: "string" },
                titlePt: { type: "string" },
                titleEn: { type: "string" },
                summaryPt: { type: "string" },
                summaryEn: { type: "string" },
              },
            },
          },
          assignments: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["stopId", "dayId", "sortOrder", "plannedStart", "plannedEnd"],
              properties: {
                stopId: { type: "string" },
                dayId: { type: "string" },
                sortOrder: { type: "integer" },
                plannedStart: { type: "string" },
                plannedEnd: { type: "string" },
              },
            },
          },
          alerts: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["severity", "category", "titlePt", "titleEn", "bodyPt", "bodyEn"],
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

    const lockedIds = new Set(tripStops.filter((s) => s.isLocked).map((s) => s.id));
    const validDayIds = new Set(tripDays.map((d) => d.id));

    for (const ds of data.daySummaries) {
      if (!validDayIds.has(ds.dayId)) continue;
      await db
        .update(days)
        .set({
          titlePt: ds.titlePt,
          titleEn: ds.titleEn,
          summaryPt: ds.summaryPt,
          summaryEn: ds.summaryEn,
        })
        .where(eq(days.id, ds.dayId));
    }

    for (const a of data.assignments) {
      if (lockedIds.has(a.stopId) || !validDayIds.has(a.dayId)) continue;
      await db
        .update(stops)
        .set({
          dayId: a.dayId,
          sortOrder: a.sortOrder,
          plannedStart: a.plannedStart,
          plannedEnd: a.plannedEnd,
        })
        .where(eq(stops.id, a.stopId));
    }

    for (const alert of data.alerts.slice(0, 3)) {
      await db.insert(tripAlerts).values({
        id: `alert-ai-${crypto.randomUUID().slice(0, 8)}`,
        tripId: trip.id,
        dayId: null,
        ...alert,
      });
    }

    return NextResponse.json({ jobId, updated: true });
  } catch (err) {
    return NextResponse.json(
      {
        error: "As sugestões automáticas não estão disponíveis neste momento.",
      },
      { status: 503 }
    );
  }
}
