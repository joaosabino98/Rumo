import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, days, stays, stops, trips } from "@/db/schema";
import { generateInviteCode, isOrganizerAuthenticated } from "@/lib/auth";
import { CLUSTER_COLORS } from "@/lib/i18n";
import { isSameOriginRequest, safeImageUrlSchema } from "@/lib/security";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const settingsSchema = z.object({
  regenerateInviteCode: z.boolean().optional(),
  organizerName: z.string().min(1).max(80).optional(),
  titlePt: z.string().min(2).max(120).optional(),
  titleEn: z.string().min(2).max(120).optional(),
  isPublic: z.boolean().optional(),
  status: z.enum(["active", "archived"]).optional(),
  closingNote: z.string().max(600).optional(),
  coverImageUrl: safeImageUrlSchema.optional(),
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
});

export async function PATCH(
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
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const data = parsed.data;
  if ((data.startDate && !data.endDate) || (!data.startDate && data.endDate)) {
    return NextResponse.json(
      { error: "Provide both startDate and endDate together" },
      { status: 400 }
    );
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    return NextResponse.json(
      { error: "endDate must be on or after startDate" },
      { status: 400 }
    );
  }

  let nextInviteCode = trip.inviteCode;
  if (data.regenerateInviteCode) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateInviteCode(6);
      const clash = await db
        .select({ id: trips.id })
        .from(trips)
        .where(eq(trips.inviteCode, candidate))
        .limit(1);
      if (clash.length === 0) {
        nextInviteCode = candidate;
        break;
      }
    }
  }

  const nextOrganizerName =
    data.organizerName !== undefined
      ? data.organizerName.trim()
      : trip.organizerName;
  const nextTitlePt =
    data.titlePt !== undefined ? data.titlePt.trim() : trip.titlePt;
  const nextTitleEn =
    data.titleEn !== undefined
      ? data.titleEn.trim()
      : data.titlePt !== undefined && trip.titleEn === trip.titlePt
      ? data.titlePt.trim()
      : trip.titleEn;
  const nextIsPublic =
    data.isPublic !== undefined ? data.isPublic : trip.isPublic;
  const nextStatus = data.status !== undefined ? data.status : trip.status;
  const nextClosingNote =
    data.closingNote !== undefined ? data.closingNote.trim() : trip.closingNote;
  const nextCoverImageUrl =
    data.coverImageUrl !== undefined
      ? data.coverImageUrl.trim()
      : trip.coverImageUrl;

  const updatingDates = Boolean(data.startDate && data.endDate);
  const nextStartDate = updatingDates ? data.startDate! : trip.startDate;
  const nextEndDate = updatingDates ? data.endDate! : trip.endDate;
  const nextDatesFlexible = updatingDates ? false : trip.datesFlexible;

  await db
    .update(trips)
    .set({
      inviteCode: nextInviteCode,
      organizerName: nextOrganizerName,
      titlePt: nextTitlePt,
      titleEn: nextTitleEn,
      isPublic: nextIsPublic,
      status: nextStatus,
      closingNote: nextClosingNote,
      coverImageUrl: nextCoverImageUrl,
      startDate: nextStartDate,
      endDate: nextEndDate,
      datesFlexible: nextDatesFlexible,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(trips.id, trip.id));

  if (updatingDates) {
    const start = new Date(`${nextStartDate}T12:00:00Z`);
    const end = new Date(`${nextEndDate}T12:00:00Z`);
    const targetDayCount = Math.min(
      14,
      Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
    );

    const existingDays = await db
      .select()
      .from(days)
      .where(eq(days.tripId, trip.id))
      .orderBy(asc(days.dayIndex));

    for (let i = 0; i < targetDayCount; i++) {
      const iso = new Date(start.getTime() + i * 86400000)
        .toISOString()
        .slice(0, 10);
      const existing = existingDays[i];
      if (existing) {
        await db
          .update(days)
          .set({ date: iso, dayIndex: i + 1 })
          .where(eq(days.id, existing.id));
      } else {
        await db.insert(days).values({
          id: `day-${trip.id}-${i + 1}`,
          tripId: trip.id,
          dayIndex: i + 1,
          date: iso,
          titlePt: `Dia ${i + 1} · ${trip.destinationName}`,
          titleEn: `Day ${i + 1} · ${trip.destinationName}`,
          themeColorHex: CLUSTER_COLORS[i % CLUSTER_COLORS.length],
        });
      }
    }

    // If the new date span is shorter than before, preserve stops as optional places
    // and remove the orphaned trailing days & their zones
    const excessDays = existingDays.slice(targetDayCount);
    if (excessDays.length > 0) {
      const excessIds = excessDays.map((d) => d.id);
      await db
        .update(stops)
        .set({ dayId: null, clusterId: null })
        .where(inArray(stops.dayId, excessIds));
      await db.delete(clusters).where(inArray(clusters.dayId, excessIds));
      await db.delete(days).where(inArray(days.id, excessIds));
    }

    // Update stays that didn't have explicit dates yet
    const tripStays = await db
      .select()
      .from(stays)
      .where(eq(stays.tripId, trip.id));
    for (const stay of tripStays) {
      if (!stay.startDate || !stay.endDate) {
        await db
          .update(stays)
          .set({ startDate: nextStartDate, endDate: nextEndDate })
          .where(eq(stays.id, stay.id));
      }
    }
  }

  return NextResponse.json({
    inviteCode: nextInviteCode,
    organizerName: nextOrganizerName,
    titlePt: nextTitlePt,
    titleEn: nextTitleEn,
    isPublic: nextIsPublic,
    status: nextStatus,
    closingNote: nextClosingNote,
    coverImageUrl: nextCoverImageUrl,
    startDate: nextStartDate,
    endDate: nextEndDate,
    datesFlexible: nextDatesFlexible,
  });
}
