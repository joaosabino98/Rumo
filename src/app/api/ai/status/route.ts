import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiJobs } from "@/db/schema";
import { checkAiHealth } from "@/lib/ai";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tripId = searchParams.get("tripId");
  const health = await checkAiHealth("discover_places");

  let recentJobs: (typeof aiJobs.$inferSelect)[] = [];
  if (tripId) {
    try {
      recentJobs = await db
        .select()
        .from(aiJobs)
        .where(eq(aiJobs.tripId, tripId))
        .orderBy(desc(aiJobs.createdAt))
        .limit(8);
    } catch {
      recentJobs = [];
    }
  }

  return NextResponse.json({
    ...health,
    recentJobs,
  });
}
