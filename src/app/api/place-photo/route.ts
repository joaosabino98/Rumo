import { NextResponse } from "next/server";
import { isOrganizerAuthenticated } from "@/lib/auth";
import {
  persistPlacePhotoLocally,
  resolvePlacePhoto,
} from "@/lib/place-photos";

export async function GET(req: Request) {
  if (!(await isOrganizerAuthenticated())) {
    return NextResponse.json(
      { error: "Organizer PIN required" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") || "").trim().slice(0, 120);
  const context = (searchParams.get("context") || "").trim().slice(0, 160);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (!query || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ imageUrl: "", attribution: "" });
  }

  const destinationName = context ? `${query}, ${context}` : query;

  try {
    const resolved = await Promise.race([
      resolvePlacePhoto({
        name: query,
        destinationName,
        lat,
        lng,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);

    if (!resolved?.imageUrl) {
      return NextResponse.json({ imageUrl: "", attribution: "" });
    }

    const localUrl = await Promise.race([
      persistPlacePhotoLocally(resolved.imageUrl),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve(resolved.imageUrl), 3500)
      ),
    ]);

    return NextResponse.json({
      imageUrl: localUrl || resolved.imageUrl,
      attribution: resolved.attribution || "",
    });
  } catch {
    return NextResponse.json({ imageUrl: "", attribution: "" });
  }
}
