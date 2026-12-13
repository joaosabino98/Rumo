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
import { runAiJob } from "@/lib/ai";
import { resequenceDayStops } from "@/lib/resequence";
import { isSameOriginRequest } from "@/lib/security";

const reoptSchema = z.object({
  dayId: z.string().min(1),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
  anchorStopId: z.string().optional(),
});

function parseHHMMToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.min(23 * 60 + 55, Math.max(0, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getTripNowParts(timeZone: string): {
  dateIso: string;
  minutes: number;
  hhmm: string;
} {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const rawHour = Number(get("hour"));
    const hour = Number.isNaN(rawHour) ? now.getUTCHours() : rawHour % 24;
    const rawMin = Number(get("minute"));
    const minute = Number.isNaN(rawMin) ? now.getUTCMinutes() : rawMin;
    if (year && month && day) {
      const minutes = hour * 60 + minute;
      return {
        dateIso: `${year}-${month}-${day}`,
        minutes,
        hhmm: formatMinutesToHHMM(minutes),
      };
    }
  } catch {
    // Fallback to UTC
  }
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  return {
    dateIso: now.toISOString().slice(0, 10),
    minutes,
    hhmm: formatMinutesToHHMM(minutes),
  };
}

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
      day.date
        ? db
            .select()
            .from(weatherCache)
            .where(
              and(
                eq(weatherCache.tripId, trip.id),
                eq(weatherCache.date, day.date)
              )
            )
        : Promise.resolve([]),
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
  const tripNow = getTripNowParts(trip.timezone);
  const isToday = day.date === tripNow.dateIso;
  const earliestAllowedMinutes = Math.min(
    23 * 60 + 50,
    Math.ceil(tripNow.minutes / 5) * 5
  );
  const earliestAllowedHHMM = formatMinutesToHHMM(earliestAllowedMinutes);

  const lockedMap = new Map(
    dayStops.filter((s) => s.isLocked).map((s) => [s.id, s])
  );
  const anchorStop = parsed.data.anchorStopId
    ? dayStops.find((s) => s.id === parsed.data.anchorStopId) ?? null
    : null;

  // Stops that already started/passed earlier today are treated as immutable
  // unless the user explicitly just moved that stop.
  const pastImmutableMap = new Map(
    isToday
      ? dayStops
          .filter((s) => {
            if (anchorStop && s.id === anchorStop.id) return false;
            const startMins = parseHHMMToMinutes(s.plannedStart);
            return startMins !== null && startMins < tripNow.minutes;
          })
          .map((s) => [s.id, s])
      : []
  );

  const optionAStopsSummary = allTripStops
    .filter((s) => s.optionKey === "a" && s.dayId !== null)
    .map((s) => `${s.name} (${s.category}, €${s.estimatedCostEur})`);
  const optionBStopsSummary = allTripStops
    .filter((s) => s.optionKey === "b" && s.dayId !== null)
    .map((s) => `${s.name} (${s.category}, €${s.estimatedCostEur})`);

  try {
    const { jobId, data } = await runAiJob<ReoptimizeOutput>({
      tripId: trip.id,
      jobType: "reoptimize_day",
      schemaName: "single_day_reoptimization",
      maxTokens: 1500,
      temperature: 0.2,
      systemPrompt:
        "You optimize a single day of a travel itinerary. NEVER change plannedStart or plannedEnd of stops where isLocked=true (fixed times chosen by the traveler) OR alreadyPassed=true (events earlier today that already happened). When currentLocalTime is provided for today, NEVER schedule any flexible stop earlier than earliestAllowedTime — never send events into the past! Actively rearrange all remaining flexible stops (isLocked=false and alreadyPassed=false) before and after fixed stops so there are NO overlapping times on the same track, walking/transit transitions are realistic, opening hours and sunset are respected, and sortOrder is strictly chronological. Stops with optionKey='shared' are visited by everyone together; stops with optionKey='a' and optionKey='b' happen IN PARALLEL during split windows between shared regroup stops (so 'a' and 'b' may share overlapping times, while stops on the same track must not overlap). When parallel tracks exist across the trip, also generate optionsDichotomy with crisp, contrasting human names (2-4 words in pt-PT and en, e.g. 'Museus, Palácios e Carruagens' vs 'Ritmo Leve') that capture the true contrast between track 'a' and track 'b'; otherwise return null for optionsDichotomy. Keep rationalePt and rationaleEn ultra-short (max 12 words, 1 crisp sentence). Keep each item in conflictsPt and conflictsEn ultra-short (max 12 words, max 1 item, only for real closures or hard overlaps). Never use technical terms like 'cluster' or 'pool'.",
      userPrompt: `Destination: ${trip.destinationName} · Travelers: ${trip.travelerCount}
Date: ${day.date} · Stay anchor: ${stay ? `${stay.name} (${stay.lat}, ${stay.lng})` : "center"}
${isToday ? `Current local time: ${tripNow.hhmm} (${tripNow.dateIso}) · earliestAllowedTime for flexible stops: ${earliestAllowedHHMM}. NEVER place any flexible stop before ${earliestAllowedHHMM}.\n` : ""}Weather: ${weather ? `min ${weather.tempMin}°C, max ${weather.tempMax}°C, sunset ${weather.sunset}, precip ${weather.precipProbMax}%` : "unknown"}
${anchorStop ? `Recent user change: The traveler just updated "${anchorStop.name}" (${anchorStop.plannedStart ? `${anchorStop.plannedStart}${anchorStop.plannedEnd ? `–${anchorStop.plannedEnd}` : ""}` : "flexible"}, isLocked=${anchorStop.isLocked}). Rearrange the other flexible stops cleanly around it.\n` : ""}Trip-wide parallel tracks present: ${hasParallelTracks}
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
    alreadyPassed: pastImmutableMap.has(s.id),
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
    const changes: {
      stopId: string;
      name: string;
      oldStart: string;
      oldEnd: string;
      newStart: string;
      newEnd: string;
      isLocked: boolean;
    }[] = [];

    for (const item of data.schedule) {
      const immutable =
        lockedMap.get(item.stopId) ?? pastImmutableMap.get(item.stopId);
      const validStop = dayStops.find((s) => s.id === item.stopId);
      if (!validStop) continue;

      let nextStart = immutable ? immutable.plannedStart : item.plannedStart;
      let nextEnd = immutable ? immutable.plannedEnd : item.plannedEnd;

      // Deterministic guard: never allow AI to push a flexible stop into the past today
      if (!immutable && isToday) {
        const proposedStart = parseHHMMToMinutes(nextStart);
        if (proposedStart !== null && proposedStart < tripNow.minutes) {
          const origStart = parseHHMMToMinutes(validStop.plannedStart);
          if (origStart !== null && origStart >= tripNow.minutes) {
            nextStart = validStop.plannedStart;
            nextEnd = validStop.plannedEnd;
          } else {
            nextStart = earliestAllowedHHMM;
            nextEnd = formatMinutesToHHMM(
              earliestAllowedMinutes + Math.max(validStop.durationMinutes || 60, 15)
            );
          }
        }
      }

      if (
        validStop.plannedStart !== nextStart ||
        validStop.plannedEnd !== nextEnd ||
        (anchorStop && validStop.id === anchorStop.id)
      ) {
        changes.push({
          stopId: validStop.id,
          name: validStop.name,
          oldStart: validStop.plannedStart,
          oldEnd: validStop.plannedEnd,
          newStart: nextStart,
          newEnd: nextEnd,
          isLocked: validStop.isLocked,
        });
      }

      await db
        .update(stops)
        .set({
          sortOrder: item.sortOrder,
          plannedStart: nextStart,
          plannedEnd: nextEnd,
        })
        .where(and(eq(stops.id, item.stopId), eq(stops.tripId, trip.id)));
    }

    await resequenceDayStops(trip.id, day.id);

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
      changes,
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
