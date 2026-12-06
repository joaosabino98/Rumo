import { haversineMeters, formatDistance } from "./geo";
import type { Locale } from "./i18n";

export type MapProvider = "apple" | "google";

export function detectDefaultMapProvider(): MapProvider {
  if (typeof navigator === "undefined") return "google";
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod|Macintosh/i.test(ua)) {
    return "apple";
  }
  return "google";
}

export function preferredTravelMode(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): "walking" | "transit" {
  const straightMeters = haversineMeters(fromLat, fromLng, toLat, toLng);
  // Estimate urban walking distance (~1.25x straight-line); walk if under 1 km, public transit otherwise
  const estWalkMeters = Math.round(straightMeters * 1.25);
  return estWalkMeters < 1000 ? "walking" : "transit";
}

export function buildPlaceMapUrl(
  provider: MapProvider,
  place: {
    name: string;
    address?: string;
    lat: number;
    lng: number;
    destinationName?: string;
  }
): string {
  const cleanName =
    place.name
      .split(/\s*\(/)[0]
      ?.split(":")[0]
      ?.trim() || place.name.trim();

  if (provider === "apple") {
    const query = cleanName || place.address?.trim() || `${place.lat},${place.lng}`;
    return `https://maps.apple.com/?q=${encodeURIComponent(query)}&sll=${place.lat},${place.lng}&z=16`;
  }

  const parts = [cleanName];
  if (place.address?.trim()) {
    parts.push(place.address.trim());
  } else if (place.destinationName?.trim()) {
    parts.push(place.destinationName.trim());
  }
  const query = parts.filter(Boolean).join(", ") || `${place.lat},${place.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function buildNavigateUrl(
  provider: MapProvider,
  lat: number,
  lng: number,
  mode: "transit" | "walking" = "transit",
  origin?: { lat: number; lng: number } | null
): string {
  if (provider === "apple") {
    const dirflg = mode === "walking" ? "w" : "r";
    const saddr = origin ? `saddr=${origin.lat},${origin.lng}&` : "";
    return `https://maps.apple.com/?${saddr}daddr=${lat},${lng}&dirflg=${dirflg}`;
  }
  const originParam = origin
    ? `&origin=${encodeURIComponent(`${origin.lat},${origin.lng}`)}`
    : "";
  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${lat},${lng}&travelmode=${mode}`;
}

export function buildFullDayRouteUrl(
  stay: { lat: number; lng: number } | null,
  stops: { lat: number; lng: number }[]
): string | null {
  if (stops.length === 0) return null;
  const originPoint = stay ?? stops[0];
  const destPoint = stops[stops.length - 1];
  const origin = `${originPoint.lat},${originPoint.lng}`;
  const destination = `${destPoint.lat},${destPoint.lng}`;
  const middle = stay ? stops.slice(0, -1) : stops.slice(1, -1);

  // If the entire sequence is a short neighborhood walk (< 1 km total), open walking mode; otherwise public transit
  let totalWalkEst = 0;
  const chain = [originPoint, ...middle, destPoint];
  for (let i = 0; i < chain.length - 1; i++) {
    totalWalkEst += Math.round(
      haversineMeters(chain[i].lat, chain[i].lng, chain[i + 1].lat, chain[i + 1].lng) * 1.25
    );
  }
  const travelMode = totalWalkEst > 0 && totalWalkEst < 1000 ? "walking" : "transit";

  const waypointsParam =
    middle.length > 0
      ? `&waypoints=${encodeURIComponent(middle.map((s) => `${s.lat},${s.lng}`).join("|"))}`
      : "";
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${waypointsParam}&travelmode=${travelMode}`;
}

const KNOWN_VIENNA_TRANSIT_HINTS: Record<string, { pt: string; en: string }> = {
  "stop-d1-1->stop-d1-2": {
    pt: "Metro U1 direto (Altes Landgut → Stephansplatz, ~12 min)",
    en: "Direct U1 metro (Altes Landgut → Stephansplatz, ~12 min)",
  },
  "stay->stop-d2-1": {
    pt: "Metro U1 até Karlsplatz + U4 até Schönbrunn (~30 min)",
    en: "U1 metro to Karlsplatz + U4 to Schönbrunn (~30 min)",
  },
  "stop-d2-1->stop-d2-2": {
    pt: "Metro U4 direto até Kettenbrückengasse (~10 min)",
    en: "Direct U4 metro to Kettenbrückengasse (~10 min)",
  },
  "stop-d2-1a->stop-d2-2": {
    pt: "Metro U4 direto (Hietzing / Schönbrunn → Kettenbrückengasse, ~10 min)",
    en: "Direct U4 metro (Hietzing / Schönbrunn → Kettenbrückengasse, ~10 min)",
  },
  "stop-d2-1b->stop-d2-2": {
    pt: "Metro U4 direto (Schönbrunn → Kettenbrückengasse, ~10 min)",
    en: "Direct U4 metro (Schönbrunn → Kettenbrückengasse, ~10 min)",
  },
  "stop-d2-3->stop-d2-4": {
    pt: "Metro U1 direto (Karlsplatz → Praterstern, ~8 min)",
    en: "Direct U1 metro (Karlsplatz → Praterstern, ~8 min)",
  },
  "stop-d2-3a->stop-d2-4": {
    pt: "Metro U2/U1 até Praterstern (~14 min)",
    en: "U2/U1 metro to Praterstern (~14 min)",
  },
  "stay->stop-d3-1a": {
    pt: "Metro U1 direção Oberlaa (2 paragens, ~6 min)",
    en: "U1 metro toward Oberlaa (2 stops, ~6 min)",
  },
  "stop-d3-1a->stop-d3-2": {
    pt: "Metro U1 direto desde Oberlaa até Karlsplatz / Museumsquartier (~22 min)",
    en: "Direct U1 metro from Oberlaa to Karlsplatz / Museumsquartier (~22 min)",
  },
  "stay->stop-d3-1": {
    pt: "Metro U1 até Stephansplatz + U3 até Volkstheater (~20 min)",
    en: "U1 metro to Stephansplatz + U3 to Volkstheater (~20 min)",
  },
  "stop-d3-2->stop-d3-3": {
    pt: "Elétrico 46 desde Volkstheater (~12 min)",
    en: "Tram 46 from Volkstheater (~12 min)",
  },
  "stop-d3-3->stop-d3-4": {
    pt: "Elétrico 43 ou 44 até Schottentor (~10 min)",
    en: "Tram 43 or 44 to Schottentor (~10 min)",
  },
  "stay->stop-d4-1": {
    pt: "Metro U1 direto até Karlsplatz / Stephansplatz (~15 min)",
    en: "Direct U1 metro to Karlsplatz / Stephansplatz (~15 min)",
  },
  "stop-d4-4->stop-d4-5": {
    pt: "Elétrico D até Schloss Belvedere (~12 min)",
    en: "Tram D to Schloss Belvedere (~12 min)",
  },
  "stay->stop-d5-1": {
    pt: "Metro U1 + Autocarro VAL 1 (05:15) ou ÖBB Railjet (~35 min)",
    en: "U1 metro + VAL 1 airport bus (05:15) or ÖBB Railjet (~35 min)",
  },
};

export interface LegConnectionInfo {
  mode: "walking" | "transit";
  distanceMeters: number;
  summary: string;
  url: string;
}

export function describeLegConnection(params: {
  fromId?: string;
  fromLat: number;
  fromLng: number;
  toId?: string;
  toLat: number;
  toLng: number;
  locale: Locale;
  provider: MapProvider;
}): LegConnectionInfo | null {
  const straight = haversineMeters(
    params.fromLat,
    params.fromLng,
    params.toLat,
    params.toLng
  );
  if (straight < 35) return null;

  const walkMeters = Math.round((straight * 1.25) / 10) * 10;
  const mode: "walking" | "transit" = walkMeters < 1000 ? "walking" : "transit";
  const url = buildNavigateUrl(
    params.provider,
    params.toLat,
    params.toLng,
    mode,
    { lat: params.fromLat, lng: params.fromLng }
  );

  if (mode === "walking") {
    const walkMins = Math.max(2, Math.round(walkMeters / 75));
    const summary =
      params.locale === "pt-PT"
        ? `A pé · ${formatDistance(walkMeters)} (~${walkMins} min)`
        : `Walk · ${formatDistance(walkMeters)} (~${walkMins} min)`;
    return { mode, distanceMeters: walkMeters, summary, url };
  }

  const key = `${params.fromId || ""}->${params.toId || ""}`;
  const known = KNOWN_VIENNA_TRANSIT_HINTS[key];
  if (known) {
    return {
      mode,
      distanceMeters: straight,
      summary: params.locale === "pt-PT" ? known.pt : known.en,
      url,
    };
  }

  const estTransitMins = Math.max(8, Math.round(straight / 320) + 5);
  const summary =
    params.locale === "pt-PT"
      ? `Transportes públicos · ${formatDistance(straight)} (~${estTransitMins} min)`
      : `Public transit · ${formatDistance(straight)} (~${estTransitMins} min)`;
  return { mode, distanceMeters: straight, summary, url };
}
