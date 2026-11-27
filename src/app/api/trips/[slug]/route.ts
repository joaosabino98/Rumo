import { NextResponse } from "next/server";
import { checkTripGate, loadTripBySlug } from "@/lib/trip-loader";
import { syncWeatherForTrip } from "@/lib/weather";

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
