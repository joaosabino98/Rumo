import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  days,
  itineraryOptions,
  stays,
  stops,
  transportLegs,
  tripAlerts,
  trips,
  weatherCache,
} from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runAiJob } from "@/lib/ai";
import { kMeansClusters } from "@/lib/geo";
import { isSameOriginRequest } from "@/lib/security";

interface DichotomySide {
  labelPt: string;
  labelEn: string;
  taglinePt: string;
  taglineEn: string;
}

interface FullPlanOutput {
  optionsDichotomy: {
    a: DichotomySide;
    b: DichotomySide;
  };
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
    optionKey: "shared" | "a" | "b";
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
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  const { slug } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const [tripDays, tripStops, tripStays, tripLegs, tripWeather, existingOptions] =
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
      db
        .select()
        .from(itineraryOptions)
        .where(eq(itineraryOptions.tripId, trip.id))
        .orderBy(asc(itineraryOptions.sortOrder)),
    ]);

  const clustered = kMeansClusters(
    tripStops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng })),
    Math.max(1, tripDays.length)
  );

  try {
    const { jobId, data } = await runAiJob<FullPlanOutput>({
      tripId: trip.id,
      jobType: "full_plan",
      schemaName: "full_trip_plan",
      maxTokens: 2800,
      temperature: 0.3,
      systemPrompt:
        "You are Rumo's trip planner. Group nearby stops into days so travelers move between places on foot (under 1 km) or by public transit (metro, tram, bus, train). Keep major anchors, meals, and evening highlights as optionKey='shared', and where stops diverge in pace, theme, or intensity, schedule parallel split windows with optionKey='a' vs optionKey='b' before regrouping. Generate a sharp, natural contrasting dichotomy in optionsDichotomy (short human titles in pt-PT and en, max 4 words each, never generic 'Option A/B' alone — e.g. 'Museus, Palácios e Carruagens' vs 'Ritmo Leve', or 'Arte e História' vs 'Mercados e Cafés'). Respect weekday closures, weather/sunset, arrival/departure windows, and NEVER move stops with isLocked=true. In day titles, summaries, and alerts, refer to the stay generically as 'alojamento' (pt-PT) or 'accommodation' (en) instead of repeating the hotel/apartment name or street address, and mention only general transport modes (plane, train, metro, bus) without flight numbers or specific bus/metro line numbers tied to the stay. Never use technical words like 'cluster' or 'pool'.",
      userPrompt: `Trip: ${trip.destinationName} (${trip.datesFlexible || !trip.startDate || !trip.endDate ? `${tripDays.length} days, flexible dates` : `${trip.startDate} to ${trip.endDate}`}, ${trip.travelerCount} travelers)
Stay: ${JSON.stringify(tripStays[0] ?? null)}
Current options: ${JSON.stringify(existingOptions)}
Transport legs: ${JSON.stringify(tripLegs)}
Days: ${JSON.stringify(tripDays.map((d) => ({ dayId: d.id, dayIndex: d.dayIndex, date: d.date })))}
Weather: ${JSON.stringify(tripWeather.map((w) => ({ date: w.date, tempMin: w.tempMin, tempMax: w.tempMax, sunset: w.sunset })))}
Stops: ${JSON.stringify(
        tripStops.map((s) => ({
          stopId: s.id,
          name: s.name,
          category: s.category,
          estimatedCostEur: s.estimatedCostEur,
          optionKey: s.optionKey ?? "shared",
          zoneIdx: clustered.assignments[s.id] ?? 0,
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
        required: ["optionsDichotomy", "daySummaries", "assignments", "alerts"],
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
              required: [
                "stopId",
                "dayId",
                "sortOrder",
                "plannedStart",
                "plannedEnd",
                "optionKey",
              ],
              properties: {
                stopId: { type: "string" },
                dayId: { type: "string" },
                sortOrder: { type: "integer" },
                plannedStart: { type: "string" },
                plannedEnd: { type: "string" },
                optionKey: { type: "string", enum: ["shared", "a", "b"] },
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
          optionKey: a.optionKey === "shared" ? null : a.optionKey,
        })
        .where(eq(stops.id, a.stopId));
    }

    // Persist dynamically generated contrasting option dichotomy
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

    for (const alert of data.alerts.slice(0, 3)) {
      await db.insert(tripAlerts).values({
        id: `alert-ai-${crypto.randomUUID().slice(0, 8)}`,
        tripId: trip.id,
        dayId: null,
        ...alert,
      });
    }

    return NextResponse.json({
      jobId,
      updated: true,
      optionsDichotomy: data.optionsDichotomy,
    });
  } catch {
    return NextResponse.json(
      {
        error: "As sugestões automáticas não estão disponíveis neste momento.",
      },
      { status: 503 }
    );
  }
}
