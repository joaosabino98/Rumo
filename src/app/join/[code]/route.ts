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

function getPublicOrigin(req: Request): string {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim();
  if (host) {
    const forwardedProto = req.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const proto =
      forwardedProto === "https" || forwardedProto === "http"
        ? forwardedProto
        : req.url.startsWith("https://")
        ? "https"
        : "http";
    return `${proto}://${host}`;
  }
  return new URL(req.url).origin;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const publicOrigin = getPublicOrigin(req);
  const ip = getClientIp(req);
  const rl = checkRateLimit(`join:${ip}`, {
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.redirect(new URL("/?invalid=1", publicOrigin));
  }

  await ensureSeeded();
  const { code } = await context.params;
  const normalized = normalizeInviteCode(decodeURIComponent(code || ""));

  if (normalized.length < 4) {
    return NextResponse.redirect(new URL("/?invalid=1", publicOrigin));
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
    return NextResponse.redirect(new URL("/?invalid=1", publicOrigin));
  }

  const currentUnlocked = await getUnlockedSlugs();
  const nextToken = createTripAccessToken([...currentUnlocked, matched.slug]);

  const res = NextResponse.redirect(new URL(`/t/${matched.slug}`, publicOrigin));
  res.cookies.set(TRIP_ACCESS_COOKIE, nextToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return res;
}
