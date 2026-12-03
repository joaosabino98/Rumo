import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { searchPhotonPlaces } from "@/lib/photon";
import {
  persistPlacePhotoLocally,
  resolvePlacePhoto,
} from "@/lib/place-photos";
import {
  getPrimaryClusterForDay,
  resequenceDayStops,
} from "@/lib/resequence";
import {
  isSameOriginRequest,
  safeHttpUrlSchema,
  safeImageUrlSchema,
} from "@/lib/security";

const singleStopSchema = z.object({
  dayId: z.string().nullable().optional(),
  clusterId: z.string().nullable().optional(),
  name: z.string().min(1).max(160),
  category: z
    .enum([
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
    ])
    .default("palace"),
  address: z.string().default(""),
  lat: z.number(),
  lng: z.number(),
  plannedStart: z.string().default(""),
  plannedEnd: z.string().default(""),
  durationMinutes: z.number().int().min(10).max(480).default(60),
  isLocked: z.boolean().default(false),
  isIndoor: z.boolean().default(true),
  bookingStatus: z
    .enum(["required_online", "recommended_online", "on_site", "free"])
    .default("free"),
  optionKey: z.string().nullable().optional(),
  estimatedCostEur: z.number().min(0).max(2000).default(0),
  priceInfoPt: z.string().default(""),
  priceInfoEn: z.string().default(""),
  openingHoursNotePt: z.string().default(""),
  openingHoursNoteEn: z.string().default(""),
  notesPt: z.string().default(""),
  notesEn: z.string().default(""),
  externalUrl: safeHttpUrlSchema.default(""),
  imageUrl: safeImageUrlSchema.optional(),
  imageAttribution: z.string().max(240).optional(),
  source: z
    .enum(["user", "ai_recommended", "group_suggestion"])
    .default("user"),
});

const batchSchema = z.object({
  batchLines: z.array(z.string().min(1)).min(1).max(20),
  dayId: z.string().nullable().optional(),
});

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

  // Batch import mode
  const batchParsed = batchSchema.safeParse(body);
  if (batchParsed.success) {
    const created = [];
    for (const rawLine of batchParsed.data.batchLines) {
      const line = rawLine.trim();
      if (!line) continue;
      const matches = await searchPhotonPlaces({
        query: `${line} ${trip.destinationName}`,
        centerLat: trip.centerLat,
        centerLng: trip.centerLng,
        limit: 1,
      });
      const hit = matches[0];
      const stopRow = {
        id: `stop-${crypto.randomUUID().slice(0, 10)}`,
        tripId: trip.id,
        dayId: batchParsed.data.dayId ?? null,
        clusterId: null,
        sortOrder: 99,
        name: hit?.name || line,
        category: "palace",
        address: hit?.address || trip.destinationName,
        lat: hit?.lat ?? trip.centerLat,
        lng: hit?.lng ?? trip.centerLng,
        plannedStart: "",
        plannedEnd: "",
        durationMinutes: 60,
        isLocked: false,
        isIndoor: true,
        bookingStatus: "on_site",
        optionKey: null,
        estimatedCostEur: 0,
        priceInfoPt: "",
        priceInfoEn: "",
        openingHoursNotePt: "",
        openingHoursNoteEn: "",
        notesPt: "",
        notesEn: "",
        externalUrl: "",
        source: "user",
      };
      await db.insert(stops).values(stopRow);
      created.push(stopRow);
    }
    return NextResponse.json({ created }, { status: 201 });
  }

  const parsed = singleStopSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid stop payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const existingOnDay = data.dayId
    ? await db
        .select({ sortOrder: stops.sortOrder })
        .from(stops)
        .where(and(eq(stops.tripId, trip.id), eq(stops.dayId, data.dayId)))
    : [];
  const nextOrder =
    existingOnDay.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1;

  const resolvedClusterId =
    data.clusterId !== undefined
      ? data.clusterId
      : await getPrimaryClusterForDay(trip.id, data.dayId ?? null);

  let finalImageUrl = (data.imageUrl || "").trim();
  let finalAttribution = (data.imageAttribution || "").trim();
  if (!finalImageUrl) {
    const resolvedPhoto = await resolvePlacePhoto({
      name: data.name,
      destinationName: trip.destinationName,
      lat: data.lat,
      lng: data.lng,
    });
    if (resolvedPhoto) {
      finalImageUrl = resolvedPhoto.imageUrl;
      finalAttribution = resolvedPhoto.attribution;
    }
  }
  if (finalImageUrl) {
    finalImageUrl = await persistPlacePhotoLocally(finalImageUrl);
  }

  const newStop = {
    id: `stop-${crypto.randomUUID().slice(0, 10)}`,
    tripId: trip.id,
    dayId: data.dayId ?? null,
    clusterId: resolvedClusterId,
    sortOrder: nextOrder,
    name: data.name,
    category: data.category,
    address: data.address,
    lat: data.lat,
    lng: data.lng,
    plannedStart: data.plannedStart,
    plannedEnd: data.plannedEnd,
    durationMinutes: data.durationMinutes,
    isLocked: data.isLocked,
    isIndoor: data.isIndoor,
    bookingStatus: data.bookingStatus,
    optionKey: data.optionKey || null,
    estimatedCostEur: data.estimatedCostEur,
    priceInfoPt: data.priceInfoPt,
    priceInfoEn: data.priceInfoEn || data.priceInfoPt,
    openingHoursNotePt: data.openingHoursNotePt,
    openingHoursNoteEn: data.openingHoursNoteEn || data.openingHoursNotePt,
    notesPt: data.notesPt,
    notesEn: data.notesEn || data.notesPt,
    externalUrl: data.externalUrl,
    imageUrl: finalImageUrl,
    imageAttribution: finalAttribution,
    source: data.source,
  };

  await db.insert(stops).values(newStop);
  if (newStop.dayId) {
    await resequenceDayStops(trip.id, newStop.dayId);
  }
  return NextResponse.json({ stop: newStop }, { status: 201 });
}
