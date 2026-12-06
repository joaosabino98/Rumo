import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groupSuggestions, suggestionVotes, trips } from "@/db/schema";
import { hasPrivateTripAccess } from "@/lib/auth";
import { haversineMeters } from "@/lib/geo";
import { getInitials } from "@/lib/i18n";
import { searchPhotonPlaces } from "@/lib/photon";
import {
  persistPlacePhotoLocally,
  resolvePlacePhoto,
} from "@/lib/place-photos";
import { scoreTextMatch } from "@/lib/search";
import {
  checkRateLimit,
  getClientIp,
  isSameOriginRequest,
} from "@/lib/security";

const createSuggestionSchema = z.object({
  placeName: z.string().min(2).max(160),
  address: z.string().max(240).optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  authorName: z.string().min(1).max(80),
  voterToken: z.string().min(4).max(100),
  note: z.string().max(500).default(""),
  suggestedDayId: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`suggest:${ip}`, {
    limit: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many suggestions. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { slug } = await context.params;
  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }
  if (!(await hasPrivateTripAccess(trip.slug))) {
    return NextResponse.json(
      { error: "Invitation code required" },
      { status: 403 }
    );
  }
  if (trip.status === "archived") {
    return NextResponse.json(
      { error: "Trip suggestions are closed" },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createSuggestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid suggestion", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  let lat = data.lat ?? null;
  let lng = data.lng ?? null;
  let address = data.address ?? "";

  if (lat === null || lng === null) {
    const matches = await searchPhotonPlaces({
      query: `${data.placeName} ${trip.destinationName}`,
      centerLat: trip.centerLat,
      centerLng: trip.centerLng,
      limit: 1,
    });
    if (matches[0]) {
      lat = matches[0].lat;
      lng = matches[0].lng;
      address = address || matches[0].address;
    }
  }

  // Guard against duplicate open suggestions (strong name match or same coordinates <= 120m)
  const existingSuggestions = await db
    .select()
    .from(groupSuggestions)
    .where(eq(groupSuggestions.tripId, trip.id));

  const duplicate = existingSuggestions.find((sug) => {
    if (sug.status === "archived") return false;
    if (scoreTextMatch(data.placeName, sug.placeName, sug.address) >= 82) {
      return true;
    }
    if (
      lat !== null &&
      lng !== null &&
      sug.lat !== null &&
      sug.lng !== null &&
      haversineMeters(lat, lng, sug.lat, sug.lng) <= 120
    ) {
      return true;
    }
    return false;
  });

  if (duplicate) {
    return NextResponse.json(
      {
        error: "Duplicate suggestion",
        duplicateId: duplicate.id,
        duplicatePlaceName: duplicate.placeName,
        duplicateAuthorName: duplicate.authorName,
      },
      { status: 409 }
    );
  }

  const resolvedPhoto = await resolvePlacePhoto({
    name: data.placeName.trim(),
    destinationName: trip.destinationName,
    lat: lat ?? trip.centerLat,
    lng: lng ?? trip.centerLng,
  });
  const storedImageUrl = resolvedPhoto
    ? await persistPlacePhotoLocally(resolvedPhoto.imageUrl)
    : "";

  const id = `sug-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const initials = getInitials(data.authorName);

  await db.insert(groupSuggestions).values({
    id,
    tripId: trip.id,
    placeName: data.placeName.trim(),
    address,
    lat,
    lng,
    authorName: data.authorName.trim(),
    authorInitials: initials,
    note: data.note.trim(),
    imageUrl: storedImageUrl,
    imageAttribution: resolvedPhoto?.attribution ?? "",
    status: "open",
    suggestedDayId: data.suggestedDayId || null,
    createdAt: now,
  });

  void suggestionVotes;

  return NextResponse.json({ id }, { status: 201 });
}
