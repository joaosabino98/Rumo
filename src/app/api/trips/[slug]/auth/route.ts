import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import {
  ORGANIZER_COOKIE,
  createSessionToken,
  getAdminPin,
  verifyPin,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  isSameOriginRequest,
  shouldUseSecureCookie,
} from "@/lib/security";
import { ensureSeeded } from "@/lib/trip-loader";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const { slug } = await context.params;
  const ip = getClientIp(req);
  const rl = checkRateLimit(`pin:${ip}:${slug}`, {
    limit: 8,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many PIN attempts. Please try again shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  await ensureSeeded();
  const body = (await req.json().catch(() => ({}))) as { pin?: string };
  const pin = typeof body.pin === "string" ? body.pin : "";

  const [trip] = await db
    .select()
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);

  if (!verifyPin(pin, trip?.organizerPinHash)) {
    return NextResponse.json({ error: "Invalid PIN" }, { status: 401 });
  }

  const adminPin = getAdminPin();
  const scope = adminPin && pin.trim() === adminPin ? "*" : slug;
  const token = createSessionToken(scope);

  const res = NextResponse.json({ authenticated: true, scope });
  res.cookies.set(ORGANIZER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}

export async function DELETE(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ORGANIZER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 0,
  });
  return res;
}
