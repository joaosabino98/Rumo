import { NextResponse } from "next/server";
import { searchDestinations, searchPhotonPlaces } from "@/lib/photon";
import { checkRateLimit, getClientIp } from "@/lib/security";

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`geocode:${ip}`, {
    limit: 60,
    windowMs: 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many search requests" },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const mode = searchParams.get("mode") || "places";
  const lang = searchParams.get("lang") === "en" ? "en" : "pt";
  const city = (searchParams.get("city") || "").trim();
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");

  if (q.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }

  if (mode === "destination") {
    const results = await searchDestinations({
      query: q,
      language: lang,
      limit: 6,
    });
    return NextResponse.json({ results });
  }

  const centerLat = latParam ? Number(latParam) : undefined;
  const centerLng = lngParam ? Number(lngParam) : undefined;

  const results = await searchPhotonPlaces({
    query: q,
    cityName: city || undefined,
    centerLat: Number.isFinite(centerLat) ? centerLat : undefined,
    centerLng: Number.isFinite(centerLng) ? centerLng : undefined,
    limit: 6,
  });

  return NextResponse.json({ results });
}
