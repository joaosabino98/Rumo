import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trips } from "@/db/schema";
import {
  ORGANIZER_COOKIE,
  createSessionToken,
  verifyPin,
} from "@/lib/auth";
import { ensureSeeded } from "@/lib/trip-loader";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  await ensureSeeded();
  const { slug } = await context.params;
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

  const adminPin = (process.env.ADMIN_PIN || "2026").trim();
  const scope = pin.trim() === adminPin ? "*" : slug;
  const token = createSessionToken(scope);

  const res = NextResponse.json({ authenticated: true, scope });
  res.cookies.set(ORGANIZER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && req.url.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ORGANIZER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
