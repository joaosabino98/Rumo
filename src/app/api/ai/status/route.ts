import { NextResponse } from "next/server";
import { checkAiHealth } from "@/lib/ai";
import { isOrganizerAuthenticated } from "@/lib/auth";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") || undefined;

  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const health = await checkAiHealth("discover_places");
  return NextResponse.json({
    online: health.online,
  });
}
