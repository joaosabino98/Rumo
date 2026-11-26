import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { syncWeatherForTrip } from "@/lib/weather";

export async function POST(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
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
