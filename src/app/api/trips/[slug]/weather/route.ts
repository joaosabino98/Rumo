import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { hasTripAccess } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  isSameOriginRequest,
} from "@/lib/security";
import { syncWeatherForTrip } from "@/lib/weather";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug } = await context.params;
  const ip = getClientIp(req);
  const rl = checkRateLimit(`weather:${ip}:${slug}`, {
    limit: 10,
    windowMs: 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many weather refresh requests" },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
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
  if (!(await hasTripAccess(trip.slug, trip.isPublic))) {
    return NextResponse.json(
      { error: "Invitation code required" },
      { status: 403 }
    );
  }

  if (trip.datesFlexible || !trip.startDate || !trip.endDate) {
    return NextResponse.json({ updated: false, source: "cache" });
  }

  const result = await syncWeatherForTrip({
    tripId: trip.id,
    lat: trip.centerLat,
    lng: trip.centerLng,
    timezone: trip.timezone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    force: true,
  });

  return NextResponse.json(result);
}
