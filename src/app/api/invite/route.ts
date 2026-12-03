import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { trips } from "@/db/schema";
import {
  TRIP_ACCESS_COOKIE,
  createTripAccessToken,
  getUnlockedSlugs,
  normalizeInviteCode,
  verifyInviteCode,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  isSameOriginRequest,
  shouldUseSecureCookie,
} from "@/lib/security";
import { ensureSeeded } from "@/lib/trip-loader";

const inviteSchema = z.object({
  code: z.string().min(1).max(32),
  slug: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`invite:${ip}`, {
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  await ensureSeeded();
  const body = await req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid invitation code" },
      { status: 400 }
    );
  }

  const normalized = normalizeInviteCode(parsed.data.code);
  const targetSlug = parsed.data.slug?.trim();

  if (normalized.length < 4) {
    return NextResponse.json(
      { error: "Invalid invitation code" },
      { status: 401 }
    );
  }

  const candidates = targetSlug
    ? await db
        .select()
        .from(trips)
        .where(
          and(
            eq(trips.slug, targetSlug),
            sql`UPPER(REPLACE(REPLACE(COALESCE(${trips.inviteCode}, ''), ' ', ''), '-', '')) = ${normalized}`
          )
        )
        .limit(1)
    : await db
        .select()
        .from(trips)
        .where(
          sql`UPPER(REPLACE(REPLACE(COALESCE(${trips.inviteCode}, ''), ' ', ''), '-', '')) = ${normalized}`
        )
        .limit(1);

  const matched = candidates.find((t) =>
    verifyInviteCode(normalized, t.inviteCode)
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
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return res;
}
