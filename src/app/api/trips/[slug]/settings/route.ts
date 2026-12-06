import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { trips } from "@/db/schema";
import { generateInviteCode, isOrganizerAuthenticated } from "@/lib/auth";
import { isSameOriginRequest, safeImageUrlSchema } from "@/lib/security";

const settingsSchema = z.object({
  regenerateInviteCode: z.boolean().optional(),
  organizerName: z.string().min(1).max(80).optional(),
  isPublic: z.boolean().optional(),
  status: z.enum(["active", "archived"]).optional(),
  closingNote: z.string().max(600).optional(),
  coverImageUrl: safeImageUrlSchema.optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug } = await context.params;
  if (!(await isOrganizerAuthenticated(slug))) {
    return NextResponse.json(
      { error: "Organizer PIN required" },
      { status: 401 }
    );
  }

  const [trip] = await db
    .select()
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const data = parsed.data;
  let nextInviteCode = trip.inviteCode;
  if (data.regenerateInviteCode) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateInviteCode(6);
      const clash = await db
        .select({ id: trips.id })
        .from(trips)
        .where(eq(trips.inviteCode, candidate))
        .limit(1);
      if (clash.length === 0) {
        nextInviteCode = candidate;
        break;
      }
    }
  }

  const nextOrganizerName =
    data.organizerName !== undefined
      ? data.organizerName.trim()
      : trip.organizerName;
  const nextIsPublic =
    data.isPublic !== undefined ? data.isPublic : trip.isPublic;
  const nextStatus = data.status !== undefined ? data.status : trip.status;
  const nextClosingNote =
    data.closingNote !== undefined ? data.closingNote.trim() : trip.closingNote;
  const nextCoverImageUrl =
    data.coverImageUrl !== undefined
      ? data.coverImageUrl.trim()
      : trip.coverImageUrl;

  await db
    .update(trips)
    .set({
      inviteCode: nextInviteCode,
      organizerName: nextOrganizerName,
      isPublic: nextIsPublic,
      status: nextStatus,
      closingNote: nextClosingNote,
      coverImageUrl: nextCoverImageUrl,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(trips.id, trip.id));

  return NextResponse.json({
    inviteCode: nextInviteCode,
    organizerName: nextOrganizerName,
    isPublic: nextIsPublic,
    status: nextStatus,
    closingNote: nextClosingNote,
    coverImageUrl: nextCoverImageUrl,
  });
}
