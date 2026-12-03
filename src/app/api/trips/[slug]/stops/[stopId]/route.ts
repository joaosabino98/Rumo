import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import {
  getPrimaryClusterForDay,
  resequenceDayStops,
} from "@/lib/resequence";
import { isSameOriginRequest, safeHttpUrlSchema } from "@/lib/security";

const updateStopSchema = z.object({
  dayId: z.string().nullable().optional(),
  clusterId: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
  name: z.string().min(1).max(160).optional(),
  category: z.string().optional(),
  address: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  plannedStart: z.string().optional(),
  plannedEnd: z.string().optional(),
  durationMinutes: z.number().int().min(10).max(480).optional(),
  isLocked: z.boolean().optional(),
  isIndoor: z.boolean().optional(),
  bookingStatus: z.string().optional(),
  optionKey: z.string().nullable().optional(),
  estimatedCostEur: z.number().min(0).max(2000).optional(),
  priceInfoPt: z.string().optional(),
  priceInfoEn: z.string().optional(),
  openingHoursNotePt: z.string().optional(),
  openingHoursNoteEn: z.string().optional(),
  notesPt: z.string().optional(),
  notesEn: z.string().optional(),
  externalUrl: safeHttpUrlSchema.optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string; stopId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug, stopId } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateStopSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select()
    .from(stops)
    .where(and(eq(stops.id, stopId), eq(stops.tripId, trip.id)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Stop not found" }, { status: 404 });
  }

  const updatePayload: Record<string, unknown> = { ...parsed.data };
  const nextDayId =
    parsed.data.dayId !== undefined ? parsed.data.dayId : existing.dayId;

  // Keep clusterId aligned when moving a stop to a different day
  if (
    parsed.data.dayId !== undefined &&
    parsed.data.dayId !== existing.dayId &&
    parsed.data.clusterId === undefined
  ) {
    updatePayload.clusterId = await getPrimaryClusterForDay(trip.id, nextDayId);
  }

  await db
    .update(stops)
    .set(updatePayload)
    .where(and(eq(stops.id, stopId), eq(stops.tripId, trip.id)));

  // Re-sequence affected day(s) chronologically when day, time, or track changed
  const scheduleTouched =
    parsed.data.dayId !== undefined ||
    parsed.data.plannedStart !== undefined ||
    parsed.data.plannedEnd !== undefined ||
    parsed.data.optionKey !== undefined;

  if (scheduleTouched) {
    if (existing.dayId && existing.dayId !== nextDayId) {
      await resequenceDayStops(trip.id, existing.dayId);
    }
    if (nextDayId) {
      await resequenceDayStops(trip.id, nextDayId);
    }
  }

  const [updated] = await db
    .select()
    .from(stops)
    .where(and(eq(stops.id, stopId), eq(stops.tripId, trip.id)))
    .limit(1);

  return NextResponse.json({ stop: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ slug: string; stopId: string }> }
) {
  const { slug, stopId } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const [existing] = await db
    .select({ dayId: stops.dayId })
    .from(stops)
    .where(and(eq(stops.id, stopId), eq(stops.tripId, trip.id)))
    .limit(1);

  await db
    .delete(stops)
    .where(and(eq(stops.id, stopId), eq(stops.tripId, trip.id)));

  if (existing?.dayId) {
    await resequenceDayStops(trip.id, existing.dayId);
  }

  return NextResponse.json({ deleted: true });
}
