import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groupSuggestions, stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";

const actionSchema = z.object({
  action: z.enum(["approve", "archive"]),
  dayId: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; suggestionId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }
  const { slug, suggestionId } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const [suggestion] = await db
    .select()
    .from(groupSuggestions)
    .where(
      and(
        eq(groupSuggestions.id, suggestionId),
        eq(groupSuggestions.tripId, trip.id)
      )
    )
    .limit(1);

  if (!suggestion) {
    return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  if (parsed.data.action === "archive") {
    await db
      .update(groupSuggestions)
      .set({ status: "archived" })
      .where(eq(groupSuggestions.id, suggestionId));
    return NextResponse.json({ status: "archived" });
  }

  const targetDayId = parsed.data.dayId ?? suggestion.suggestedDayId ?? null;
  const existingOnDay = targetDayId
    ? await db
        .select({ sortOrder: stops.sortOrder })
        .from(stops)
        .where(and(eq(stops.tripId, trip.id), eq(stops.dayId, targetDayId)))
    : [];
  const nextOrder =
    existingOnDay.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1;

  const stopId = `stop-${crypto.randomUUID().slice(0, 10)}`;
  await db.insert(stops).values({
    id: stopId,
    tripId: trip.id,
    dayId: targetDayId,
    clusterId: null,
    sortOrder: nextOrder,
    name: suggestion.placeName,
    category: "food",
    address: suggestion.address || trip.destinationName,
    lat: suggestion.lat ?? trip.centerLat,
    lng: suggestion.lng ?? trip.centerLng,
    plannedStart: "",
    plannedEnd: "",
    durationMinutes: 60,
    isLocked: false,
    isIndoor: true,
    bookingStatus: "on_site",
    priceInfoPt: "",
    priceInfoEn: "",
    openingHoursNotePt: "",
    openingHoursNoteEn: "",
    notesPt: suggestion.note
      ? `${suggestion.note} (Sugerido por ${suggestion.authorName})`
      : `Sugerido por ${suggestion.authorName}`,
    notesEn: suggestion.note
      ? `${suggestion.note} (Suggested by ${suggestion.authorName})`
      : `Suggested by ${suggestion.authorName}`,
    externalUrl: "",
    imageUrl: suggestion.imageUrl || "",
    imageAttribution: suggestion.imageAttribution || "",
    source: "group_suggestion",
  });

  await db
    .update(groupSuggestions)
    .set({ status: "approved", suggestedDayId: targetDayId })
    .where(eq(groupSuggestions.id, suggestionId));

  return NextResponse.json({ status: "approved", stopId });
}
