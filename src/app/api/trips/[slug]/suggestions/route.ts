import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groupSuggestions, suggestionVotes, trips } from "@/db/schema";
import { hasTripAccess } from "@/lib/auth";
import { getInitials } from "@/lib/i18n";
import { searchPhotonPlaces } from "@/lib/photon";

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
  const { slug } = await context.params;
  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }
  if (!(await hasTripAccess(trip.slug, trip.isPublic))) {
    return NextResponse.json(
      { error: "Invitation code required" },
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
    status: "open",
    suggestedDayId: data.suggestedDayId || null,
    createdAt: now,
  });

  void suggestionVotes;

  return NextResponse.json({ id }, { status: 201 });
}
