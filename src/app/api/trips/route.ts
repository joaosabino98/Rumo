import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { trips, stays, days } from "@/db/schema";
import { ensureSeeded, listAccessibleTrips } from "@/lib/trip-loader";
import {
  TRIP_ACCESS_COOKIE,
  createTripAccessToken,
  generateInviteCode,
  getUnlockedSlugs,
  hashPin,
  isOrganizerAuthenticated,
} from "@/lib/auth";
import { CLUSTER_COLORS } from "@/lib/i18n";
import {
  isSameOriginRequest,
  safeHttpUrlSchema,
  shouldUseSecureCookie,
} from "@/lib/security";

const createTripSchema = z.object({
  titlePt: z.string().min(2).max(120),
  titleEn: z.string().min(2).max(120).optional(),
  destinationName: z.string().min(2).max(120),
  centerLat: z.number().min(-90).max(90),
  centerLng: z.number().min(-180).max(180),
  countryCode: z.string().min(2).max(4).default("EU"),
  timezone: z.string().default("Europe/Lisbon"),
  travelerCount: z.number().int().min(1).max(50).default(2),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  defaultLocale: z.enum(["pt-PT", "en"]).default("pt-PT"),
  organizerName: z.string().min(1).max(80).default(""),
  organizerPin: z.string().min(4).max(8).optional(),
  stayName: z.string().max(160).optional(),
  stayAddress: z.string().max(240).optional(),
  stayUrl: safeHttpUrlSchema.optional(),
  stayLat: z.number().min(-90).max(90).optional(),
  stayLng: z.number().min(-180).max(180).optional(),
});

export async function GET() {
  const accessible = await listAccessibleTrips();
  return NextResponse.json({ trips: accessible });
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  await ensureSeeded();
  const isOrg = await isOrganizerAuthenticated();
  if (!isOrg) {
    return NextResponse.json(
      { error: "Organizer PIN required to create a trip." },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createTripSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid trip data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const now = new Date().toISOString();
  const id = `trip-${crypto.randomUUID().slice(0, 10)}`;
  const slugBase = data.destinationName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 20);
  const slug = `${slugBase || "trip"}-${data.startDate.slice(0, 4)}-${crypto
    .randomBytes(2)
    .toString("hex")}`;

  let inviteCode = generateInviteCode(6);
  for (let attempt = 0; attempt < 8; attempt++) {
    const clash = await db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.inviteCode, inviteCode))
      .limit(1);
    if (clash.length === 0) break;
    inviteCode = generateInviteCode(6);
  }

  await db.insert(trips).values({
    id,
    slug,
    titlePt: data.titlePt,
    titleEn: data.titleEn || data.titlePt,
    destinationName: data.destinationName,
    centerLat: data.centerLat,
    centerLng: data.centerLng,
    countryCode: data.countryCode,
    timezone: data.timezone,
    travelerCount: data.travelerCount,
    startDate: data.startDate,
    endDate: data.endDate,
    defaultLocale: data.defaultLocale,
    isPublic: false,
    inviteCode,
    organizerName: data.organizerName.trim(),
    organizerPinHash: data.organizerPin ? hashPin(data.organizerPin) : null,
    createdAt: now,
    updatedAt: now,
  });

  if (data.stayName && data.stayAddress) {
    await db.insert(stays).values({
      id: `stay-${crypto.randomUUID().slice(0, 10)}`,
      tripId: id,
      name: data.stayName,
      address: data.stayAddress,
      externalUrl: data.stayUrl ?? "",
      lat: data.stayLat ?? data.centerLat,
      lng: data.stayLng ?? data.centerLng,
      startDate: data.startDate,
      endDate: data.endDate,
    });
  }

  const start = new Date(`${data.startDate}T12:00:00Z`);
  const end = new Date(`${data.endDate}T12:00:00Z`);
  const dayCount = Math.min(
    14,
    Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
  );

  for (let i = 0; i < dayCount; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    await db.insert(days).values({
      id: `day-${id}-${i + 1}`,
      tripId: id,
      dayIndex: i + 1,
      date: iso,
      titlePt: `Dia ${i + 1} · ${data.destinationName}`,
      titleEn: `Day ${i + 1} · ${data.destinationName}`,
      themeColorHex: CLUSTER_COLORS[i % CLUSTER_COLORS.length],
    });
  }

  const currentUnlocked = await getUnlockedSlugs();
  const nextToken = createTripAccessToken([...currentUnlocked, slug]);

  const res = NextResponse.json({ id, slug, inviteCode }, { status: 201 });
  res.cookies.set(TRIP_ACCESS_COOKIE, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
