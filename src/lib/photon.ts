import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { geocodeCache } from "@/db/schema";

export interface GeocodedPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  osmType?: string;
  countryCode?: string;
  timezone?: string;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    country?: string;
    countrycode?: string;
    osm_value?: string;
  };
}

async function queryPhotonRaw(params: {
  query: string;
  centerLat?: number;
  centerLng?: number;
  limit: number;
}): Promise<GeocodedPlace[]> {
  const geocodeEndpoint = (
    process.env.GEOCODER_BASE_URL ||
    process.env.PHOTON_BASE_URL ||
    "https://photon.komoot.io/api/"
  ).trim();
  const url = new URL(geocodeEndpoint);
  url.searchParams.set("q", params.query);
  url.searchParams.set("limit", String(params.limit));
  if (params.centerLat !== undefined && params.centerLng !== undefined) {
    url.searchParams.set("lat", String(params.centerLat));
    url.searchParams.set("lon", String(params.centerLng));
    // ~35km bounding box around destination center
    const dLat = 0.32;
    const dLng = 0.45;
    url.searchParams.set(
      "bbox",
      `${params.centerLng - dLng},${params.centerLat - dLat},${params.centerLng + dLng},${params.centerLat + dLat}`
    );
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "RumoTripPlanner/1.0" },
    });
    clearTimeout(timeout);

    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = data.features ?? [];

    const results: GeocodedPlace[] = [];
    const seen = new Set<string>();
    for (const f of features) {
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const [lng, lat] = coords;
      const p = f.properties ?? {};
      const streetPart = [p.street, p.housenumber].filter(Boolean).join(" ");
      const cityPart = [p.postcode, p.city].filter(Boolean).join(" ");
      const address = [streetPart, cityPart, p.country].filter(Boolean).join(", ");
      const name = p.name || streetPart || params.query;
      const key = `${name.toLowerCase()}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({
        name,
        address: address || name,
        lat,
        lng,
        osmType: p.osm_value,
        countryCode: p.countrycode,
      });
    }
    return results;
  } catch {
    return [];
  }
}

interface NominatimHit {
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  address?: {
    road?: string;
    house_number?: string;
    postcode?: string;
    city?: string;
    town?: string;
    village?: string;
    country?: string;
    country_code?: string;
  };
}

async function queryNominatimFallback(params: {
  query: string;
  centerLat?: number;
  centerLng?: number;
  limit: number;
}): Promise<GeocodedPlace[]> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", params.query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", String(params.limit));
    if (params.centerLat !== undefined && params.centerLng !== undefined) {
      const dLat = 0.25;
      const dLng = 0.35;
      // Nominatim viewbox: left,top,right,bottom (minLon,maxLat,maxLon,minLat)
      url.searchParams.set(
        "viewbox",
        `${params.centerLng - dLng},${params.centerLat + dLat},${params.centerLng + dLng},${params.centerLat - dLat}`
      );
      url.searchParams.set("bounded", "1");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        "User-Agent": "RumoTravelCompanion/1.0 (https://rumo.app)",
        Accept: "application/json",
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const hits = (await res.json()) as NominatimHit[];
    const results: GeocodedPlace[] = [];
    const seen = new Set<string>();
    for (const h of hits) {
      const lat = Number(h.lat);
      const lng = Number(h.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const addr = h.address ?? {};
      const name =
        (h.name || "").trim() ||
        (h.display_name || "").split(",")[0]?.trim() ||
        params.query;
      const streetPart = [addr.road, addr.house_number].filter(Boolean).join(" ");
      const cityPart = [addr.postcode, addr.city || addr.town || addr.village]
        .filter(Boolean)
        .join(" ");
      const address =
        [streetPart, cityPart, addr.country].filter(Boolean).join(", ") ||
        h.display_name ||
        name;

      const key = `${name.toLowerCase()}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({
        name,
        address,
        lat,
        lng,
        osmType: h.type,
        countryCode: addr.country_code?.toUpperCase(),
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchPhotonPlaces(params: {
  query: string;
  cityName?: string;
  centerLat?: number;
  centerLng?: number;
  limit?: number;
}): Promise<GeocodedPlace[]> {
  const q = params.query.trim();
  if (!q) return [];

  try {
    ensureSchema();
  } catch {
    // Allow geocoding in stateless environments without writable SQLite
  }

  const limit = Math.min(params.limit ?? 6, 10);
  const city = (params.cityName || "").split(",")[0]?.trim() || "";
  const latKey = params.centerLat ? params.centerLat.toFixed(2) : "none";
  const lngKey = params.centerLng ? params.centerLng.toFixed(2) : "none";
  const cacheKey = `${q.toLowerCase()}|${city.toLowerCase()}|${latKey}|${lngKey}|${limit}`;

  try {
    const cached = await db
      .select()
      .from(geocodeCache)
      .where(eq(geocodeCache.queryKey, cacheKey))
      .limit(1);

    if (cached.length > 0) {
      const ageMs = Date.now() - new Date(cached[0].fetchedAt).getTime();
      if (ageMs < 1000 * 60 * 60 * 24 * 14) {
        const parsed = JSON.parse(cached[0].resultsJson) as GeocodedPlace[];
        if (parsed.length > 0) return parsed;
      }
    }
  } catch {
    // continue to live query if local SQLite cache is unavailable
  }

  const queryWithCity =
    city && !q.toLowerCase().includes(city.toLowerCase())
      ? `${q} ${city}`
      : q;

  // 1. Try Photon directly (fast autocomplete)
  let results = await queryPhotonRaw({
    query: q,
    centerLat: params.centerLat,
    centerLng: params.centerLng,
    limit,
  });

  // 2. If bare query missed (e.g. "Sé" or "Templo Romano"), retry Photon with city context
  if (results.length === 0 && queryWithCity !== q) {
    results = await queryPhotonRaw({
      query: queryWithCity,
      centerLat: params.centerLat,
      centerLng: params.centerLng,
      limit,
    });
  }

  // 3. Fallback to Nominatim bounded to the destination (handles Photon rate limits & local Portuguese monument names)
  if (results.length === 0) {
    results = await queryNominatimFallback({
      query: city ? `${q}, ${city}` : q,
      centerLat: params.centerLat,
      centerLng: params.centerLng,
      limit,
    });
  }

  if (results.length > 0) {
    try {
      await db
        .insert(geocodeCache)
        .values({
          queryKey: cacheKey,
          resultsJson: JSON.stringify(results),
          fetchedAt: new Date().toISOString(),
        })
        .onConflictDoUpdate({
          target: geocodeCache.queryKey,
          set: {
            resultsJson: JSON.stringify(results),
            fetchedAt: new Date().toISOString(),
          },
        });
    } catch {
      // Ignore cache persistence errors in read-only runtimes
    }
  }

  return results;
}

interface OpenMeteoGeoResult {
  id?: number;
  name?: string;
  latitude?: number;
  longitude?: number;
  country_code?: string;
  country?: string;
  admin1?: string;
  admin2?: string;
  population?: number;
  timezone?: string;
  feature_code?: string;
}

/**
 * Searches cities, towns, islands, and travel regions only — never streets or houses.
 * Uses Open-Meteo Geocoding (localized exonyms like "Praga" -> Prague, Czechia, ranked by
 * population/relevance) with a locality-filtered Photon fallback.
 */
export async function searchDestinations(params: {
  query: string;
  language?: "pt" | "en";
  limit?: number;
}): Promise<GeocodedPlace[]> {
  const q = params.query.trim();
  if (q.length < 2) return [];

  try {
    ensureSchema();
  } catch {
    // Allow stateless environments
  }

  const lang = params.language === "en" ? "en" : "pt";
  const limit = Math.min(params.limit ?? 6, 8);
  const cacheKey = `dest|${lang}|${q.toLowerCase()}|${limit}`;

  try {
    const cached = await db
      .select()
      .from(geocodeCache)
      .where(eq(geocodeCache.queryKey, cacheKey))
      .limit(1);

    if (cached.length > 0) {
      const ageMs = Date.now() - new Date(cached[0].fetchedAt).getTime();
      if (ageMs < 1000 * 60 * 60 * 24 * 14) {
        return JSON.parse(cached[0].resultsJson) as GeocodedPlace[];
      }
    }
  } catch {
    // continue live
  }

  const results: GeocodedPlace[] = [];
  const seenKeys = new Set<string>();

  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", q);
    url.searchParams.set("count", "12");
    url.searchParams.set("language", lang);
    url.searchParams.set("format", "json");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "RumoTripPlanner/1.0" },
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = (await res.json()) as { results?: OpenMeteoGeoResult[] };
      const raw = data.results ?? [];

      // Keep populated places, administrative regions, and islands; rank major destinations first
      const filtered = raw
        .filter((r) => {
          if (typeof r.latitude !== "number" || typeof r.longitude !== "number") {
            return false;
          }
          const fc = (r.feature_code || "").toUpperCase();
          // Exclude sub-neighborhoods/sections (PPLX) when better localities exist
          if (fc === "PPLX" && raw.some((o) => (o.feature_code || "").toUpperCase() !== "PPLX")) {
            return false;
          }
          return true;
        })
        .sort((a, b) => {
          const fcScore = (fc?: string) => {
            const code = (fc || "").toUpperCase();
            if (code === "PPLC") return 4; // national capital
            if (code === "PPLA" || code === "PPLA2") return 3; // major regional city
            if (code.startsWith("ADM1") || code === "ISL") return 2; // region / island
            if (code.startsWith("PPL")) return 1;
            return 0;
          };
          const scoreDiff = fcScore(b.feature_code) - fcScore(a.feature_code);
          if (scoreDiff !== 0) return scoreDiff;
          return (b.population ?? 0) - (a.population ?? 0);
        });

      for (const r of filtered) {
        const name = (r.name || "").trim();
        if (!name) continue;
        const countryCode = (r.country_code || "").toUpperCase();
        const admin =
          r.admin1 && r.admin1.toLowerCase() !== name.toLowerCase()
            ? r.admin1.trim()
            : "";
        const country = (r.country || "").trim();
        const dedupeKey = `${name.toLowerCase()}|${admin.toLowerCase()}|${countryCode}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        const address = [admin, country].filter(Boolean).join(", ") || name;
        results.push({
          name,
          address,
          lat: r.latitude!,
          lng: r.longitude!,
          osmType: r.feature_code,
          countryCode: countryCode || "EU",
          timezone: r.timezone,
        });
        if (results.length >= limit) break;
      }
    }
  } catch {
    // Fall through to Photon locality fallback
  }

  // Fallback to locality-filtered Photon if Open-Meteo returned nothing
  if (results.length === 0) {
    try {
      const geocodeEndpoint = (
        process.env.GEOCODER_BASE_URL ||
        process.env.PHOTON_BASE_URL ||
        "https://photon.komoot.io/api/"
      ).trim();
      const url = new URL(geocodeEndpoint);
      url.searchParams.set("q", q);
      url.searchParams.set("limit", String(limit * 2));
      url.searchParams.append("layer", "city");
      url.searchParams.append("layer", "state");
      url.searchParams.append("layer", "country");

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { "User-Agent": "RumoTripPlanner/1.0" },
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as { features?: PhotonFeature[] };
        for (const f of data.features ?? []) {
          const coords = f.geometry?.coordinates;
          if (!coords || coords.length < 2) continue;
          const [lng, lat] = coords;
          const p = f.properties ?? {};
          const name = (p.name || p.city || "").trim();
          if (!name) continue;
          const cc = (p.countrycode || "").toUpperCase();
          const dedupeKey = `${name.toLowerCase()}|${cc}`;
          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);

          results.push({
            name,
            address: [p.city && p.city !== name ? p.city : "", p.country]
              .filter(Boolean)
              .join(", ") || name,
            lat,
            lng,
            osmType: p.osm_value,
            countryCode: cc || "EU",
          });
          if (results.length >= limit) break;
        }
      }
    } catch {
      // ignore
    }
  }

  if (results.length > 0) {
    try {
      await db
        .insert(geocodeCache)
        .values({
          queryKey: cacheKey,
          resultsJson: JSON.stringify(results),
          fetchedAt: new Date().toISOString(),
        })
        .onConflictDoUpdate({
          target: geocodeCache.queryKey,
          set: {
            resultsJson: JSON.stringify(results),
            fetchedAt: new Date().toISOString(),
          },
        });
    } catch {
      // ignore cache errors
    }
  }

  return results;
}
