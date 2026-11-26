import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { aiJobs } from "@/db/schema";
import { checkBonsaiHealth } from "@/lib/bonsai";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tripId = searchParams.get("tripId");
  const health = await checkBonsaiHealth();

  const recentJobs = tripId
    ? await db
        .select()
        .from(aiJobs)
        .where(eq(aiJobs.tripId, tripId))
        .orderBy(desc(aiJobs.createdAt))
        .limit(8)
    : [];

  return NextResponse.json({
    ...health,
    recentJobs,
  });
}
