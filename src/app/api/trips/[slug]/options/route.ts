import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { itineraryOptions, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";

const updateOptionsSchema = z.object({
  options: z
    .array(
      z.object({
        key: z.enum(["a", "b"]),
        labelPt: z.string().min(2).max(80),
        labelEn: z.string().min(2).max(80),
        taglinePt: z.string().max(200).optional(),
        taglineEn: z.string().max(200).optional(),
      })
    )
    .min(1)
    .max(2),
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
  const parsed = updateOptionsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid options payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await db
    .select()
    .from(itineraryOptions)
    .where(eq(itineraryOptions.tripId, trip.id))
    .orderBy(asc(itineraryOptions.sortOrder));

  for (const item of parsed.data.options) {
    const match = existing.find((o) => o.key === item.key);
    if (match) {
      await db
        .update(itineraryOptions)
        .set({
          labelPt: item.labelPt,
          labelEn: item.labelEn,
          ...(item.taglinePt !== undefined ? { taglinePt: item.taglinePt } : {}),
          ...(item.taglineEn !== undefined ? { taglineEn: item.taglineEn } : {}),
        })
        .where(and(eq(itineraryOptions.id, match.id), eq(itineraryOptions.tripId, trip.id)));
    } else {
      await db.insert(itineraryOptions).values({
        id: `opt-${trip.id}-${item.key}`,
        tripId: trip.id,
        key: item.key,
        labelPt: item.labelPt,
        labelEn: item.labelEn,
        taglinePt: item.taglinePt ?? "",
        taglineEn: item.taglineEn ?? "",
        sortOrder: item.key === "a" ? 1 : 2,
      });
    }
  }

  const updated = await db
    .select()
    .from(itineraryOptions)
    .where(eq(itineraryOptions.tripId, trip.id))
    .orderBy(asc(itineraryOptions.sortOrder));

  return NextResponse.json({ itineraryOptions: updated });
}
