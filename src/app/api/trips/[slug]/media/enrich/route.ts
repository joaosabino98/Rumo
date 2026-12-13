import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { days, stops, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import {
  persistPlacePhotoLocally,
  resolvePlacePhoto,
} from "@/lib/place-photos";
import { isSameOriginRequest } from "@/lib/security";

export async function POST(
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

  const [tripDays, tripStops] = await Promise.all([
    db
      .select()
      .from(days)
      .where(eq(days.tripId, trip.id))
      .orderBy(asc(days.dayIndex)),
    db
      .select()
      .from(stops)
      .where(eq(stops.tripId, trip.id))
      .orderBy(asc(stops.sortOrder)),
  ]);

  // Prioritize up to 2 highlight stops per day (max 12 total) without photos
  const candidates: typeof tripStops = [];
  const seenIds = new Set<string>();
  const nonTransitStops = tripStops.filter(
    (s) =>
      s.category !== "transit" &&
      s.category !== "stay" &&
      !(s.imageUrl || "").trim()
  );

  for (const day of tripDays) {
    const dayStops = nonTransitStops
      .filter((s) => s.dayId === day.id)
      .slice(0, 2);
    for (const s of dayStops) {
      if (!seenIds.has(s.id) && candidates.length < 12) {
        seenIds.add(s.id);
        candidates.push(s);
      }
    }
  }

  for (const s of nonTransitStops) {
    if (candidates.length >= 12) break;
    if (!seenIds.has(s.id)) {
      seenIds.add(s.id);
      candidates.push(s);
    }
  }

  let updatedStops = 0;
  const resolvedByDay = new Map<string, string>();
  let firstResolvedUrl = "";

  // Run in parallel batches of 4
  const batchSize = 4;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (stop) => {
        try {
          const photo = await resolvePlacePhoto({
            name: stop.name,
            destinationName: trip.destinationName,
            lat: stop.lat,
            lng: stop.lng,
          });
          if (!photo?.imageUrl) return;

          const localUrl = await persistPlacePhotoLocally(photo.imageUrl);
          const finalUrl = localUrl || photo.imageUrl;
          if (!finalUrl) return;

          await db
            .update(stops)
            .set({
              imageUrl: finalUrl,
              imageAttribution: photo.attribution || "",
            })
            .where(eq(stops.id, stop.id));

          updatedStops++;
          if (!firstResolvedUrl) firstResolvedUrl = finalUrl;
          if (stop.dayId && !resolvedByDay.has(stop.dayId)) {
            resolvedByDay.set(stop.dayId, finalUrl);
          }
        } catch {
          // Best-effort enrichment
        }
      })
    );
  }

  // Assign day covers where empty
  for (const day of tripDays) {
    if (!(day.coverImageUrl || "").trim()) {
      const cover = resolvedByDay.get(day.id);
      if (cover) {
        await db
          .update(days)
          .set({ coverImageUrl: cover })
          .where(eq(days.id, day.id));
      }
    }
  }

  // Assign trip cover if still empty
  if (!(trip.coverImageUrl || "").trim()) {
    let coverUrl = firstResolvedUrl;
    if (!coverUrl) {
      const destPhoto = await resolvePlacePhoto({
        name: trip.destinationName,
        destinationName: trip.destinationName,
        lat: trip.centerLat,
        lng: trip.centerLng,
      }).catch(() => null);
      if (destPhoto?.imageUrl) {
        coverUrl =
          (await persistPlacePhotoLocally(destPhoto.imageUrl)) ||
          destPhoto.imageUrl;
      }
    }
    if (coverUrl) {
      await db
        .update(trips)
        .set({ coverImageUrl: coverUrl, updatedAt: new Date().toISOString() })
        .where(eq(trips.id, trip.id));
    }
  }

  return NextResponse.json({
    updatedStops,
    updatedDays: resolvedByDay.size,
  });
}
