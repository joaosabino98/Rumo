import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { apiUsageCounters, placePhotoCache } from "@/db/schema";
import { haversineMeters } from "@/lib/geo";

export interface ResolvedPlacePhoto {
  imageUrl: string;
  attribution: string;
  source: "wikimedia" | "google_places";
}

const CACHE_HIT_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const CACHE_MISS_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const MAX_LOCAL_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

// Card containers are 16:9 (~1.78) in Discover and 16:10 (1.60) in Timeline
const TARGET_ASPECT_RATIO = 1.68;
const MIN_ASPECT_RATIO = 1.2;
const MAX_ASPECT_RATIO = 2.35;

function scoreAspectRatio(width: number, height: number): number | null {
  if (width < 480 || height < 280) return null;
  const ratio = width / height;
  if (ratio < MIN_ASPECT_RATIO || ratio > MAX_ASPECT_RATIO) return null;
  return Math.abs(ratio - TARGET_ASPECT_RATIO);
}

const BAD_FILENAME_RE =
  /\.svg(\?|$)|map|locator|flag|coat_of_arms|wappen|logo|icon|symbol|plan|floorplan|diagram|signature|portrait|autograph|emblem|seal_of/i;

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|webp)(\?|$)/i;

function getMediaCacheDir(): string {
  const dir = path.resolve(process.cwd(), "data", "media-cache");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getGooglePlacesApiKey(): string {
  return (process.env.GOOGLE_PLACES_API_KEY || "").trim();
}

function getGooglePlacesDailyCap(): number {
  const raw = Number(process.env.GOOGLE_PLACES_DAILY_CAP);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return 30;
}

function todayKey(): string {
  return `google_places:${new Date().toISOString().slice(0, 10)}`;
}

async function consumeGooglePlacesQuota(): Promise<boolean> {
  const cap = getGooglePlacesDailyCap();
  const key = todayKey();
  try {
    ensureSchema();
    const [existing] = await db
      .select()
      .from(apiUsageCounters)
      .where(eq(apiUsageCounters.counterKey, key))
      .limit(1);
    const current = existing?.count ?? 0;
    if (current >= cap) return false;

    const now = new Date().toISOString();
    if (existing) {
      await db
        .update(apiUsageCounters)
        .set({ count: current + 1, updatedAt: now })
        .where(eq(apiUsageCounters.counterKey, key));
    } else {
      await db.insert(apiUsageCounters).values({
        counterKey: key,
        count: 1,
        updatedAt: now,
      });
    }
    return true;
  } catch {
    return true;
  }
}

interface WikiPage {
  title?: string;
  thumbnail?: {
    source?: string;
    width?: number;
    height?: number;
  };
  coordinates?: { lat: number; lon: number }[];
}

function isGoodWikimediaThumbnail(
  page: WikiPage,
  targetLat: number,
  targetLng: number
): string | null {
  const thumb = page.thumbnail;
  if (!thumb?.source) return null;
  const src = thumb.source;
  if (!ALLOWED_IMAGE_EXT_RE.test(src) || BAD_FILENAME_RE.test(src)) {
    return null;
  }
  const w = thumb.width ?? 0;
  const h = thumb.height ?? 0;
  if (scoreAspectRatio(w, h) === null) return null;

  if (!page.coordinates || page.coordinates.length === 0) {
    return null; // require verified geographic coordinates so homonyms (e.g. Lotus Evora car) are never matched
  }
  const coord = page.coordinates[0];
  const dist = haversineMeters(targetLat, targetLng, coord.lat, coord.lon);
  if (dist > 25_000) return null; // avoid matching same-named landmark in another city

  return src;
}

function significantTokens(text: string, destinationName = ""): string[] {
  const destTokens = new Set(
    destinationName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 3)
  );
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(
      (tok) =>
        tok.length >= 4 &&
        !destTokens.has(tok) &&
        !["museum", "palace", "church", "cafe", "hotel"].includes(tok)
    );
}

async function fetchWikimediaPhoto(params: {
  name: string;
  destinationName: string;
  lat: number;
  lng: number;
}): Promise<ResolvedPlacePhoto | null> {
  const city = params.destinationName.split(",")[0]?.trim() || "";
  const cleanName = params.name.split(/\s*\(/)[0]?.trim() || params.name;
  const searchPhrase =
    cleanName.toLowerCase() === city.toLowerCase()
      ? params.destinationName.trim() || cleanName
      : `${cleanName} ${city}`.trim();

  // 1. Title search on English Wikipedia (best coverage for international landmarks & museums)
  try {
    const searchUrl = new URL("https://en.wikipedia.org/w/api.php");
    searchUrl.searchParams.set("action", "query");
    searchUrl.searchParams.set("generator", "search");
    searchUrl.searchParams.set("gsrsearch", searchPhrase);
    searchUrl.searchParams.set("gsrlimit", "6");
    searchUrl.searchParams.set("prop", "pageimages|coordinates");
    searchUrl.searchParams.set("piprop", "thumbnail");
    searchUrl.searchParams.set("pithumbsize", "960");
    searchUrl.searchParams.set("format", "json");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(searchUrl.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "RumoTravelCompanion/1.0" },
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        query?: { pages?: Record<string, WikiPage> };
      };
      const pages = Object.values(json.query?.pages ?? {});
      const nameTokens = significantTokens(cleanName);

      // Prefer pages whose title overlaps with the venue's distinctive words
      const scored = pages
        .map((page) => {
          const titleLower = (page.title || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
          const tokenHits = nameTokens.filter((tok) =>
            titleLower.includes(tok)
          ).length;
          return { page, tokenHits };
        })
        .filter((item) => nameTokens.length === 0 || item.tokenHits > 0)
        .sort((a, b) => b.tokenHits - a.tokenHits);

      for (const { page } of scored) {
        const src = isGoodWikimediaThumbnail(page, params.lat, params.lng);
        if (src) {
          return {
            imageUrl: src,
            attribution: page.title
              ? `${page.title} · Wikimedia`
              : "Wikimedia Commons",
            source: "wikimedia",
          };
        }
      }
    }
  } catch {
    // continue to geosearch / Google fallback
  }

  // 2. Tight coordinate geosearch (250m) requiring title overlap
  try {
    const geoUrl = new URL("https://en.wikipedia.org/w/api.php");
    geoUrl.searchParams.set("action", "query");
    geoUrl.searchParams.set("generator", "geosearch");
    geoUrl.searchParams.set("ggscoord", `${params.lat}|${params.lng}`);
    geoUrl.searchParams.set("ggsradius", "250");
    geoUrl.searchParams.set("ggslimit", "5");
    geoUrl.searchParams.set("prop", "pageimages|coordinates");
    geoUrl.searchParams.set("piprop", "thumbnail");
    geoUrl.searchParams.set("pithumbsize", "960");
    geoUrl.searchParams.set("format", "json");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(geoUrl.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "RumoTravelCompanion/1.0" },
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        query?: { pages?: Record<string, WikiPage> };
      };
      const pages = Object.values(json.query?.pages ?? {});
      const nameTokens = significantTokens(cleanName);

      for (const page of pages) {
        const titleLower = (page.title || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        if (
          nameTokens.length > 0 &&
          !nameTokens.some((tok) => titleLower.includes(tok))
        ) {
          continue;
        }
        const src = isGoodWikimediaThumbnail(page, params.lat, params.lng);
        if (src) {
          return {
            imageUrl: src,
            attribution: page.title
              ? `${page.title} · Wikimedia`
              : "Wikimedia Commons",
            source: "wikimedia",
          };
        }
      }
    }
  } catch {
    // fall through
  }

  return null;
}

interface GooglePlacePhotoEntry {
  name?: string;
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: { displayName?: string }[];
}

async function fetchGooglePlacesPhoto(params: {
  name: string;
  destinationName: string;
  lat: number;
  lng: number;
}): Promise<ResolvedPlacePhoto | null> {
  const apiKey = getGooglePlacesApiKey();
  if (!apiKey) return null;

  const allowed = await consumeGooglePlacesQuota();
  if (!allowed) return null;

  const city = params.destinationName.split(",")[0]?.trim() || "";
  const textQuery = `${params.name}${city ? `, ${city}` : ""}`.trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const searchRes = await fetch(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "places.id,places.displayName,places.photos",
        },
        body: JSON.stringify({
          textQuery,
          maxResultCount: 1,
          locationBias: {
            circle: {
              center: { latitude: params.lat, longitude: params.lng },
              radius: 2500.0,
            },
          },
        }),
      }
    );
    clearTimeout(timer);

    if (!searchRes.ok) return null;
    const searchJson = (await searchRes.json()) as {
      places?: { photos?: GooglePlacePhotoEntry[] }[];
    };
    const photos = searchJson.places?.[0]?.photos ?? [];
    if (photos.length === 0) return null;

    // Rank photos by how closely their aspect ratio matches our 16:9 / 16:10 cards
    const ranked = photos
      .map((p) => {
        if (!p.name) return null;
        const w = p.widthPx ?? 0;
        const h = p.heightPx ?? 0;
        const score = scoreAspectRatio(w, h);
        if (score === null) return null;
        // Slight preference for higher-resolution originals when aspect scores tie
        const resBonus = w >= 1000 ? 0 : 0.08;
        return { photo: p, score: score + resBonus };
      })
      .filter((x): x is { photo: GooglePlacePhotoEntry; score: number } => x !== null)
      .sort((a, b) => a.score - b.score);

    const best = ranked[0]?.photo ?? null;
    if (!best?.name) return null;

    const mediaController = new AbortController();
    const mediaTimer = setTimeout(() => mediaController.abort(), 6000);
    const mediaRes = await fetch(
      `https://places.googleapis.com/v1/${best.name}/media?maxWidthPx=1000&skipHttpRedirect=true`,
      {
        signal: mediaController.signal,
        headers: {
          "X-Goog-Api-Key": apiKey,
        },
      }
    );
    clearTimeout(mediaTimer);

    if (!mediaRes.ok) return null;
    const mediaJson = (await mediaRes.json()) as { photoUri?: string };
    if (!mediaJson.photoUri) return null;

    const author = best.authorAttributions?.[0]?.displayName;
    return {
      imageUrl: mediaJson.photoUri,
      attribution: author ? `${author} · Google` : "Google Places",
      source: "google_places",
    };
  } catch {
    return null;
  }
}

export async function resolvePlacePhoto(params: {
  name: string;
  destinationName: string;
  lat: number;
  lng: number;
}): Promise<ResolvedPlacePhoto | null> {
  const cleanName = params.name.trim();
  if (!cleanName) return null;

  const cacheKey = `${cleanName.toLowerCase()}|${params.lat.toFixed(3)}|${params.lng.toFixed(3)}`;
  const hasGoogleKey = Boolean(getGooglePlacesApiKey());

  try {
    ensureSchema();
    const [cached] = await db
      .select()
      .from(placePhotoCache)
      .where(eq(placePhotoCache.cacheKey, cacheKey))
      .limit(1);

    if (cached) {
      const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
      if (cached.imageUrl && ageMs < CACHE_HIT_TTL_MS) {
        return {
          imageUrl: cached.imageUrl,
          attribution: cached.attribution,
          source:
            cached.source === "google_places" ? "google_places" : "wikimedia",
        };
      }
      // If cached as a miss and no Google key is available (or miss is fresh), skip re-fetching
      if (!cached.imageUrl && ageMs < CACHE_MISS_TTL_MS && !hasGoogleKey) {
        return null;
      }
    }
  } catch {
    // continue if cache read fails
  }

  // Layer 1: Wikimedia / Wikipedia (free, unlimited)
  let resolved = await fetchWikimediaPhoto(params);

  // Layer 2: Google Places API (New) fallback
  if (!resolved && hasGoogleKey) {
    resolved = await fetchGooglePlacesPhoto(params);
  }

  try {
    await db
      .insert(placePhotoCache)
      .values({
        cacheKey,
        imageUrl: resolved?.imageUrl ?? "",
        attribution: resolved?.attribution ?? "",
        source: resolved?.source ?? "none",
        fetchedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: placePhotoCache.cacheKey,
        set: {
          imageUrl: resolved?.imageUrl ?? "",
          attribution: resolved?.attribution ?? "",
          source: resolved?.source ?? "none",
          fetchedAt: new Date().toISOString(),
        },
      });
  } catch {
    // ignore cache write errors
  }

  return resolved;
}

function isTrustedRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "upload.wikimedia.org" ||
      host === "thumb.wikimedia.org" ||
      host === "places.googleapis.com" ||
      host.endsWith(".googleusercontent.com")
    );
  } catch {
    return false;
  }
}

export async function persistPlacePhotoLocally(
  rawImageUrl: string | null | undefined
): Promise<string> {
  const url = (rawImageUrl || "").trim();
  if (!url) return "";
  if (url.startsWith("/api/media/") || url.startsWith("/images/")) {
    return url;
  }
  if (!isTrustedRemoteImageUrl(url)) {
    return "";
  }

  try {
    const hash = crypto
      .createHash("sha256")
      .update(url)
      .digest("hex")
      .slice(0, 16);
    const cacheDir = getMediaCacheDir();

    for (const ext of ["jpg", "webp", "png"]) {
      const existingPath = path.join(cacheDir, `${hash}.${ext}`);
      if (fs.existsSync(existingPath)) {
        return `/api/media/${hash}.${ext}`;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "error",
      headers: { "User-Agent": "RumoTravelCompanion/1.0" },
    });
    clearTimeout(timer);

    if (!res.ok) return url;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/")) return url;

    const declaredLength = Number(res.headers.get("content-length") || "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_LOCAL_IMAGE_BYTES) {
      return url;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_LOCAL_IMAGE_BYTES) return url;

    const ext = contentType.includes("webp")
      ? "webp"
      : contentType.includes("png")
      ? "png"
      : "jpg";
    const fileName = `${hash}.${ext}`;
    fs.writeFileSync(path.join(cacheDir, fileName), buf);
    return `/api/media/${fileName}`;
  } catch {
    return url;
  }
}
