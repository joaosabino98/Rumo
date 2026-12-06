import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groupSuggestions, suggestionVotes, trips } from "@/db/schema";
import { hasPrivateTripAccess } from "@/lib/auth";
import { getInitials } from "@/lib/i18n";
import { isSameOriginRequest } from "@/lib/security";

const voteSchema = z.object({
  voterToken: z.string().min(4).max(100),
  voterName: z.string().min(1).max(80),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; suggestionId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug, suggestionId } = await context.params;
  const [trip] = await db.select().from(trips).where(eq(trips.slug, slug)).limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }
  if (!(await hasPrivateTripAccess(trip.slug))) {
    return NextResponse.json(
      { error: "Invitation code required" },
      { status: 403 }
    );
  }
  if (trip.status === "archived") {
    return NextResponse.json(
      { error: "Trip suggestions are closed" },
      { status: 403 }
    );
  }

  const [suggestion] = await db
    .select()
    .from(groupSuggestions)
    .where(
      and(
        eq(groupSuggestions.id, suggestionId),
        eq(groupSuggestions.tripId, trip.id)
      )
    )
    .limit(1);
  if (!suggestion) {
    return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = voteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid vote" }, { status: 400 });
  }

  const { voterToken, voterName } = parsed.data;

  const existing = await db
    .select()
    .from(suggestionVotes)
    .where(
      and(
        eq(suggestionVotes.suggestionId, suggestionId),
        eq(suggestionVotes.voterToken, voterToken)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    await db
      .delete(suggestionVotes)
      .where(eq(suggestionVotes.id, existing[0].id));
    return NextResponse.json({ voted: false });
  }

  await db.insert(suggestionVotes).values({
    id: `vote-${crypto.randomUUID().slice(0, 10)}`,
    suggestionId,
    voterToken,
    voterName: voterName.trim(),
    voterInitials: getInitials(voterName),
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ voted: true });
}
