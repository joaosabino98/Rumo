import { NextResponse } from "next/server";
import { searchPhotonPlaces } from "@/lib/photon";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");

  if (q.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }

  const centerLat = latParam ? Number(latParam) : undefined;
  const centerLng = lngParam ? Number(lngParam) : undefined;

  const results = await searchPhotonPlaces({
    query: q,
    centerLat: Number.isFinite(centerLat) ? centerLat : undefined,
    centerLng: Number.isFinite(centerLng) ? centerLng : undefined,
    limit: 6,
  });

  return NextResponse.json({ results });
}
