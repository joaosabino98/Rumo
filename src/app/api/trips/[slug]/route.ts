import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { days, groupSuggestions, stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";
import { checkTripGate, loadTripBySlug } from "@/lib/trip-loader";
import { syncWeatherForTrip } from "@/lib/weather";

const SAFE_LOCAL_MEDIA_RE = /^\/api\/media\/([a-f0-9]{16}\.(?:jpg|jpeg|png|webp))$/;

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const gate = await checkTripGate(slug);
  if (gate === "not_found") {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }
  if (gate === "locked") {
    return NextResponse.json(
      { error: "Invitation code required", locked: true },
      { status: 403 }
    );
  }

  const payload = await loadTripBySlug(slug);
  if (!payload) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  if (!payload.trip.datesFlexible && payload.trip.startDate && payload.trip.endDate) {
    void syncWeatherForTrip({
      tripId: payload.trip.id,
      lat: payload.trip.centerLat,
      lng: payload.trip.centerLng,
      timezone: payload.trip.timezone,
      startDate: payload.trip.startDate,
      endDate: payload.trip.endDate,
    });
  }

  return NextResponse.json(payload);
}

export async function DELETE(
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
    .select({ id: trips.id, coverImageUrl: trips.coverImageUrl })
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);

  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  // Collect candidate local media filenames owned by this trip before cascade delete
  const [tripDays, tripStops, tripSuggestions] = await Promise.all([
    db
      .select({ url: days.coverImageUrl })
      .from(days)
      .where(eq(days.tripId, trip.id)),
    db
      .select({ url: stops.imageUrl })
      .from(stops)
      .where(eq(stops.tripId, trip.id)),
    db
      .select({ url: groupSuggestions.imageUrl })
      .from(groupSuggestions)
      .where(eq(groupSuggestions.tripId, trip.id)),
  ]);

  const candidateFiles = new Set<string>();
  for (const raw of [
    trip.coverImageUrl,
    ...tripDays.map((r) => r.url),
    ...tripStops.map((r) => r.url),
    ...tripSuggestions.map((r) => r.url),
  ]) {
    const match = (raw || "").trim().match(SAFE_LOCAL_MEDIA_RE);
    if (match?.[1]) candidateFiles.add(match[1]);
  }

  await db.delete(trips).where(eq(trips.id, trip.id));

  // Remove orphaned files from data/media-cache/ no longer referenced by any remaining trip
  if (candidateFiles.size > 0) {
    try {
      const [remTrips, remDays, remStops, remSugs] = await Promise.all([
        db.select({ url: trips.coverImageUrl }).from(trips),
        db.select({ url: days.coverImageUrl }).from(days),
        db.select({ url: stops.imageUrl }).from(stops),
        db.select({ url: groupSuggestions.imageUrl }).from(groupSuggestions),
      ]);

      const stillReferenced = new Set<string>();
      for (const raw of [
        ...remTrips.map((r) => r.url),
        ...remDays.map((r) => r.url),
        ...remStops.map((r) => r.url),
        ...remSugs.map((r) => r.url),
      ]) {
        const match = (raw || "").trim().match(SAFE_LOCAL_MEDIA_RE);
        if (match?.[1]) stillReferenced.add(match[1]);
      }

      const cacheDir = path.resolve(process.cwd(), "data", "media-cache");
      for (const file of candidateFiles) {
        if (!stillReferenced.has(file)) {
          const fullPath = path.join(cacheDir, file);
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        }
      }
    } catch {
      // Best-effort media cleanup
    }
  }

  return NextResponse.json({ deleted: true, slug });
}
