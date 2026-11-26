import { NextResponse } from "next/server";
import { loadTripBySlug } from "@/lib/trip-loader";
import { syncWeatherForTrip } from "@/lib/weather";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const payload = await loadTripBySlug(slug);
  if (!payload) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  // Background best-effort 2-hour weather check (does not block response if slow)
  void syncWeatherForTrip({
    tripId: payload.trip.id,
    lat: payload.trip.centerLat,
    lng: payload.trip.centerLng,
    timezone: payload.trip.timezone,
    startDate: payload.trip.startDate,
    endDate: payload.trip.endDate,
  });

  return NextResponse.json(payload);
}
