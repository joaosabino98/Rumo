import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { trips, stays, days, transportLegs, stops } from "@/db/schema";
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
  safeImageUrlSchema,
  shouldUseSecureCookie,
} from "@/lib/security";
import { resolveTimezoneForCoords } from "@/lib/weather";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const transportLegInputSchema = z.object({
  direction: z.enum(["arrival", "departure"]),
  mode: z.enum(["flight", "train", "bus", "other"]).default("flight"),
  code: z.string().max(40).default(""),
  departureTime: z.string().max(40).default(""),
  arrivalTime: z.string().max(40).default(""),
  terminalOrStation: z.string().max(160).default(""),
  transferSummaryPt: z.string().max(500).default(""),
  transferSummaryEn: z.string().max(500).default(""),
});

const mustVisitPlaceSchema = z.object({
  name: z.string().min(1).max(160),
  address: z.string().max(260).default(""),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: z.string().max(40).optional(),
});

const createTripSchema = z
  .object({
    titlePt: z.string().min(2).max(120),
    titleEn: z.string().min(2).max(120).optional(),
    destinationName: z.string().min(2).max(120),
    centerLat: z.number().min(-90).max(90),
    centerLng: z.number().min(-180).max(180),
    countryCode: z.string().min(2).max(4).default("EU"),
    timezone: z.string().max(64).optional(),
    travelerCount: z.number().int().min(1).max(50).default(2),
    datesFlexible: z.boolean().default(false),
    dayCount: z.number().int().min(1).max(14).optional(),
    startDate: z.string().default(""),
    endDate: z.string().default(""),
    defaultLocale: z.enum(["pt-PT", "en"]).default("pt-PT"),
    coverImageUrl: safeImageUrlSchema.optional(),
    organizerName: z.string().min(1).max(80).default(""),
    organizerPin: z.string().min(4).max(8).optional(),
    stayName: z.string().max(160).optional(),
    stayAddress: z.string().max(240).optional(),
    stayUrl: safeHttpUrlSchema.optional(),
    stayLat: z.number().min(-90).max(90).optional(),
    stayLng: z.number().min(-180).max(180).optional(),
    transportLegs: z.array(transportLegInputSchema).max(6).optional(),
    mustVisitPlaces: z.array(mustVisitPlaceSchema).max(20).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.datesFlexible) {
      if (!val.dayCount || val.dayCount < 1 || val.dayCount > 14) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "dayCount (1-14) is required when datesFlexible is true",
          path: ["dayCount"],
        });
      }
      return;
    }
    if (!isoDateRegex.test(val.startDate) || !isoDateRegex.test(val.endDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Valid startDate and endDate (YYYY-MM-DD) are required",
        path: ["startDate"],
      });
      return;
    }
    if (val.endDate < val.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "endDate must be on or after startDate",
        path: ["endDate"],
      });
    }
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
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 20);
  const yearSuffix =
    !data.datesFlexible && isoDateRegex.test(data.startDate)
      ? data.startDate.slice(0, 4)
      : String(new Date().getFullYear());
  const slug = `${slugBase || "trip"}-${yearSuffix}-${crypto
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

  const resolvedTimezone =
    data.timezone?.trim() ||
    (await resolveTimezoneForCoords(data.centerLat, data.centerLng));

  const storedStartDate = data.datesFlexible ? "" : data.startDate;
  const storedEndDate = data.datesFlexible ? "" : data.endDate;

  await db.insert(trips).values({
    id,
    slug,
    titlePt: data.titlePt,
    titleEn: data.titleEn || data.titlePt,
    destinationName: data.destinationName,
    centerLat: data.centerLat,
    centerLng: data.centerLng,
    countryCode: data.countryCode,
    timezone: resolvedTimezone,
    travelerCount: data.travelerCount,
    startDate: storedStartDate,
    endDate: storedEndDate,
    datesFlexible: data.datesFlexible,
    defaultLocale: data.defaultLocale,
    isPublic: false,
    coverImageUrl: (data.coverImageUrl || "").trim(),
    inviteCode,
    organizerName: data.organizerName.trim(),
    organizerPinHash: data.organizerPin ? hashPin(data.organizerPin) : null,
    createdAt: now,
    updatedAt: now,
  });

  if (data.stayName?.trim()) {
    await db.insert(stays).values({
      id: `stay-${crypto.randomUUID().slice(0, 10)}`,
      tripId: id,
      name: data.stayName.trim(),
      address: (data.stayAddress || data.stayName).trim(),
      externalUrl: data.stayUrl ?? "",
      lat: data.stayLat ?? data.centerLat,
      lng: data.stayLng ?? data.centerLng,
      startDate: storedStartDate,
      endDate: storedEndDate,
    });
  }

  if (data.transportLegs && data.transportLegs.length > 0) {
    for (const leg of data.transportLegs) {
      await db.insert(transportLegs).values({
        id: `leg-${crypto.randomUUID().slice(0, 10)}`,
        tripId: id,
        direction: leg.direction,
        mode: leg.mode,
        code: leg.code.trim(),
        departureTime: leg.departureTime.trim(),
        arrivalTime: leg.arrivalTime.trim(),
        terminalOrStation: leg.terminalOrStation.trim(),
        transferSummaryPt: leg.transferSummaryPt.trim(),
        transferSummaryEn: leg.transferSummaryEn.trim(),
      });
    }
  }

  let dayCount = 1;
  let startMs = 0;
  if (data.datesFlexible) {
    dayCount = Math.min(14, Math.max(1, data.dayCount ?? 4));
  } else {
    const start = new Date(`${data.startDate}T12:00:00Z`);
    const end = new Date(`${data.endDate}T12:00:00Z`);
    startMs = start.getTime();
    dayCount = Math.min(
      14,
      Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
    );
  }

  const createdDayIds: string[] = [];
  for (let i = 0; i < dayCount; i++) {
    const iso = data.datesFlexible
      ? ""
      : new Date(startMs + i * 86400000).toISOString().slice(0, 10);
    const dayId = `day-${id}-${i + 1}`;
    createdDayIds.push(dayId);
    await db.insert(days).values({
      id: dayId,
      tripId: id,
      dayIndex: i + 1,
      date: iso,
      titlePt: `Dia ${i + 1} · ${data.destinationName}`,
      titleEn: `Day ${i + 1} · ${data.destinationName}`,
      themeColorHex: CLUSTER_COLORS[i % CLUSTER_COLORS.length],
    });
  }

  if (data.mustVisitPlaces && data.mustVisitPlaces.length > 0) {
    for (let idx = 0; idx < data.mustVisitPlaces.length; idx++) {
      const p = data.mustVisitPlaces[idx];
      await db.insert(stops).values({
        id: `stop-${crypto.randomUUID().slice(0, 10)}`,
        tripId: id,
        dayId: null,
        sortOrder: idx + 1,
        name: p.name.trim(),
        category: p.category || "palace",
        address: p.address.trim(),
        lat: p.lat,
        lng: p.lng,
        durationMinutes: 75,
        isLocked: false,
        isIndoor: true,
        bookingStatus: "on_site",
        source: "user",
      });
    }
  }

  const currentUnlocked = await getUnlockedSlugs();
  const nextToken = createTripAccessToken([...currentUnlocked, slug]);

  const res = NextResponse.json(
    { id, slug, inviteCode, dayIds: createdDayIds, timezone: resolvedTimezone },
    { status: 201 }
  );
  res.cookies.set(TRIP_ACCESS_COOKIE, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return res;
}
