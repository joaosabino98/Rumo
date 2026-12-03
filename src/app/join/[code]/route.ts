import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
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
  shouldUseSecureCookie,
} from "@/lib/security";
import { ensureSeeded } from "@/lib/trip-loader";

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const baseUrl = new URL(req.url);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`join:${ip}`, {
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.redirect(new URL("/?invalid=1", baseUrl));
  }

  await ensureSeeded();
  const { code } = await context.params;
  const normalized = normalizeInviteCode(decodeURIComponent(code || ""));

  if (normalized.length < 4) {
    return NextResponse.redirect(new URL("/?invalid=1", baseUrl));
  }

  const candidates = await db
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
    return NextResponse.redirect(new URL("/?invalid=1", baseUrl));
  }

  const currentUnlocked = await getUnlockedSlugs();
  const nextToken = createTripAccessToken([...currentUnlocked, matched.slug]);

  const res = NextResponse.redirect(new URL(`/t/${matched.slug}`, baseUrl));
  res.cookies.set(TRIP_ACCESS_COOKIE, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return res;
}
