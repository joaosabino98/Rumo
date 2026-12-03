import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ORGANIZER_COOKIE = "rumo_org_session";
export const TRIP_ACCESS_COOKIE = "rumo_trip_access";

// Unambiguous uppercase A-Z0-9 alphabet (excludes 0, O, 1, I)
export const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let ephemeralDevSecret: string | null = null;

function getSecret(): string {
  const configured = (process.env.SESSION_SECRET || "").trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET must be set (at least 16 characters) in production."
    );
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}

export function getAdminPin(): string {
  return (process.env.ADMIN_PIN || "").trim();
}

export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export function formatInviteCodeDisplay(code: string): string {
  const clean = normalizeInviteCode(code);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

export function generateInviteCode(length = 6): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)];
  }
  return out;
}

export function verifyInviteCode(
  candidate: string,
  tripInviteCode?: string | null
): boolean {
  const aStr = normalizeInviteCode(candidate);
  const bStr = normalizeInviteCode(tripInviteCode ?? "");
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashPin(pin: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(pin.trim())
    .digest("hex");
}

export function verifyPin(
  candidatePin: string,
  tripPinHash?: string | null
): boolean {
  const trimmed = candidatePin.trim();
  if (!trimmed) return false;

  const adminPin = getAdminPin();
  if (adminPin) {
    const a = Buffer.from(trimmed);
    const b = Buffer.from(adminPin);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  if (tripPinHash) {
    const candidateHash = hashPin(trimmed);
    const a = Buffer.from(candidateHash);
    const b = Buffer.from(tripPinHash);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  return false;
}

export function createSessionToken(scopeSlug: string | "*"): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 14; // 14 days
  const payload = JSON.stringify({ scope: scopeSlug, exp });
  const encoded = Buffer.from(payload).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  requiredSlug?: string
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { scope: string; exp: number };
    if (Date.now() > payload.exp) return false;
    if (payload.scope === "*") return true;
    if (requiredSlug && payload.scope === requiredSlug) return true;
    return !requiredSlug;
  } catch {
    return false;
  }
}

export async function isOrganizerAuthenticated(
  requiredSlug?: string
): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ORGANIZER_COOKIE)?.value;
  return verifySessionToken(token, requiredSlug);
}

export function createTripAccessToken(slugs: string[]): string {
  const unique = Array.from(new Set(slugs.filter(Boolean))).slice(0, 30);
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 30; // 30 days
  const payload = JSON.stringify({ slugs: unique, exp });
  const encoded = Buffer.from(payload).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function parseTripAccessToken(token: string | undefined): string[] {
  if (!token) return [];
  const parts = token.split(".");
  if (parts.length !== 2) return [];
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return [];

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { slugs?: unknown; exp?: number };
    if (!payload.exp || Date.now() > payload.exp) return [];
    if (!Array.isArray(payload.slugs)) return [];
    return payload.slugs.filter((s): s is string => typeof s === "string");
  } catch {
    return [];
  }
}

export async function getUnlockedSlugs(): Promise<string[]> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TRIP_ACCESS_COOKIE)?.value;
  return parseTripAccessToken(token);
}

export async function hasPrivateTripAccess(slug: string): Promise<boolean> {
  if (await isOrganizerAuthenticated(slug)) return true;
  const unlocked = await getUnlockedSlugs();
  return unlocked.includes(slug);
}

export async function hasTripAccess(
  slug: string,
  isPublicTrip = false
): Promise<boolean> {
  if (isPublicTrip) return true;
  return hasPrivateTripAccess(slug);
}
