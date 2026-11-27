import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { trips } from "@/db/schema";
import {
  TRIP_ACCESS_COOKIE,
  createTripAccessToken,
  getUnlockedSlugs,
  verifyInviteCode,
} from "@/lib/auth";
import { ensureSeeded } from "@/lib/trip-loader";

const inviteSchema = z.object({
  code: z.string().min(1).max(32),
  slug: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid invitation code" },
      { status: 400 }
    );
  }

  const candidate = parsed.data.code.trim();
  const targetSlug = parsed.data.slug?.trim();

  const candidates = targetSlug
    ? await db.select().from(trips).where(eq(trips.slug, targetSlug)).limit(1)
    : await db.select().from(trips);

  const matched = candidates.find((t) =>
    verifyInviteCode(candidate, t.inviteCode)
  );

  if (!matched) {
    return NextResponse.json(
      { error: "Invalid invitation code" },
      { status: 401 }
    );
  }

  const currentUnlocked = await getUnlockedSlugs();
  const nextToken = createTripAccessToken([...currentUnlocked, matched.slug]);

  const res = NextResponse.json({
    unlocked: true,
    slug: matched.slug,
  });
  res.cookies.set(TRIP_ACCESS_COOKIE, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" && req.url.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return res;
}
