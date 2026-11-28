import { haversineMeters } from "./geo";
import { localizeVenueName } from "./media";
import type {
  DayRow,
  GroupSuggestionWithVotes,
  StayRow,
  StopRow,
} from "./types";

const STOPWORDS = new Set([
  "de",
  "do",
  "da",
  "dos",
  "das",
  "e",
  "a",
  "o",
  "os",
  "as",
  "em",
  "no",
  "na",
  "nos",
  "nas",
  "para",
  "com",
  "por",
  "the",
  "of",
  "and",
  "in",
  "at",
  "to",
  "on",
  "for",
  "der",
  "die",
  "das",
  "und",
  "im",
  "am",
  "zu",
  "zum",
  "zur",
  "von",
  "st",
  "sankt",
  "saint",
  "santo",
  "santa",
]);

const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["palacio", "palace", "palais", "schloss", "gartenpalais", "castle", "castelo"],
  ["museu", "museum"],
  ["carruagens", "carruagem", "carriage", "carriages", "wagenburg", "kutschen"],
  ["igreja", "church", "kirche", "catedral", "cathedral", "dom"],
  ["biblioteca", "library", "bibliothek"],
  ["mercado", "market", "markt", "christkindlmarkt", "weihnachtsmarkt", "wintermarkt"],
  ["jardim", "jardins", "garden", "gardens", "garten", "park", "parque"],
  ["cripta", "crypt", "gruft"],
  ["imperial", "imperiais", "kaiserliche", "kaiserlich"],
  ["cafe", "coffee", "kaffee", "kaffeehaus", "pastelaria", "bakery", "boulangerie"],
  ["restaurante", "restaurant", "cervejaria", "brewery", "brau"],
  ["livraria", "bookshop", "bookstore", "buchhandlung"],
  ["apartamento", "apartamentos", "apartment", "apartments", "hotel", "alojamento", "stay"],
  ["universidade", "university", "universitat"],
  ["natal", "christmas", "advento", "advent", "weihnachten"],
  ["arte", "art", "kunst"],
  ["historia", "history", "historisches", "natural", "naturhistorisches"],
];

const GENERIC_VENUE_WORDS = new Set([
  "palacio",
  "palace",
  "palais",
  "schloss",
  "castle",
  "castelo",
  "museu",
  "museum",
  "igreja",
  "church",
  "kirche",
  "catedral",
  "cathedral",
  "mercado",
  "market",
  "markt",
  "jardim",
  "jardins",
  "garden",
  "gardens",
  "garten",
  "park",
  "parque",
  "cafe",
  "coffee",
  "restaurante",
  "restaurant",
  "hotel",
  "apartamento",
  "apartamentos",
  "apartment",
  "apartments",
  "viena",
  "vienna",
  "wien",
]);

const SYNONYM_LOOKUP = new Map<string, Set<string>>();
for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = group.map(normalizeSearchText);
  const groupSet = new Set(normalizedGroup);
  for (const term of normalizedGroup) {
    const existing = SYNONYM_LOOKUP.get(term);
    if (existing) {
      for (const item of groupSet) existing.add(item);
    } else {
      SYNONYM_LOOKUP.set(term, new Set(groupSet));
    }
  }
}

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(/\s+/).filter(Boolean);
}

function levenshteinBounded(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function tokenMatchStrength(queryToken: string, targetTokens: string[]): number {
  let best = 0;
  const synonyms = SYNONYM_LOOKUP.get(queryToken);

  for (const target of targetTokens) {
    if (target === queryToken) return 1;
    if (synonyms?.has(target)) {
      best = Math.max(best, 0.9);
      continue;
    }
    if (
      queryToken.length >= 3 &&
      (target.startsWith(queryToken) ||
        (target.length >= 4 && queryToken.startsWith(target)))
    ) {
      best = Math.max(best, 0.88);
      continue;
    }
    if (queryToken.length >= 5 && target.includes(queryToken)) {
      best = Math.max(best, 0.84);
      continue;
    }
    if (queryToken.length >= 5 && target.length >= 5) {
      const maxDist = queryToken.length >= 8 ? 2 : 1;
      const dist = levenshteinBounded(queryToken, target, maxDist);
      if (dist <= maxDist) {
        best = Math.max(best, dist === 1 ? 0.78 : 0.7);
      }
    }
  }

  return best;
}

export function scoreTextMatch(
  rawQuery: string,
  primaryRaw: string,
  secondaryRaw = ""
): number {
  const queryNorm = normalizeSearchText(rawQuery);
  if (queryNorm.length < 2) return 0;

  const primaryNorm = normalizeSearchText(primaryRaw);
  const secondaryNorm = normalizeSearchText(secondaryRaw);

  if (!primaryNorm && !secondaryNorm) return 0;
  if (primaryNorm === queryNorm) return 100;
  if (primaryNorm.includes(queryNorm)) {
    return queryNorm.length >= 4 ? 95 : 88;
  }

  const allQueryTokens = tokenize(queryNorm);
  const meaningfulTokens = allQueryTokens.filter((tok) => !STOPWORDS.has(tok));
  const queryTokens =
    meaningfulTokens.length > 0 ? meaningfulTokens : allQueryTokens;

  if (queryTokens.length === 0) return 0;

  const primaryTokens = tokenize(primaryNorm);
  const secondaryTokens = tokenize(secondaryNorm);

  const distinctiveTokens = queryTokens.filter(
    (tok) => !GENERIC_VENUE_WORDS.has(tok)
  );
  const hasDistinctive = distinctiveTokens.length > 0;

  let weightedMatched = 0;
  let totalWeight = 0;
  let distinctiveMatched = 0;
  let primaryHits = 0;

  for (const tok of queryTokens) {
    const isDistinctive = !GENERIC_VENUE_WORDS.has(tok);
    const weight = isDistinctive ? 2.2 : 0.7;
    totalWeight += weight;

    const pScore = tokenMatchStrength(tok, primaryTokens);
    const sScore = secondaryTokens.length
      ? tokenMatchStrength(tok, secondaryTokens) * 0.78
      : 0;
    const best = Math.max(pScore, sScore);

    if (pScore >= 0.7) primaryHits += 1;
    if (best >= 0.7) {
      weightedMatched += best * weight;
      if (isDistinctive) distinctiveMatched += 1;
    }
  }

  if (hasDistinctive) {
    const distinctiveRatio = distinctiveMatched / distinctiveTokens.length;
    if (distinctiveMatched === 0 || distinctiveRatio < 0.6) {
      // Allow exact secondary phrase match if distinctive query phrase appears verbatim in notes
      if (secondaryNorm.includes(queryNorm) && queryNorm.length >= 4) {
        return 76;
      }
      return 0;
    }
  }

  const ratio = totalWeight > 0 ? weightedMatched / totalWeight : 0;
  if (ratio < 0.55) return 0;

  let score = Math.round(ratio * 84);
  if (primaryHits === queryTokens.length) score += 10;
  if (secondaryNorm.includes(queryNorm) && queryNorm.length >= 4) {
    score = Math.max(score, 78);
  }
  return Math.min(99, score);
}

export type TripSearchMatch =
  | {
      kind: "stop";
      stop: StopRow;
      day: DayRow | null;
      score: number;
      viaProximity: boolean;
      distanceMeters?: number;
    }
  | {
      kind: "suggestion";
      suggestion: GroupSuggestionWithVotes;
      day: DayRow | null;
      score: number;
      viaProximity: boolean;
      distanceMeters?: number;
    }
  | {
      kind: "stay";
      stay: StayRow;
      score: number;
      viaProximity: boolean;
      distanceMeters?: number;
    };

export interface TripSearchCorpus {
  days: DayRow[];
  stops: StopRow[];
  suggestions: GroupSuggestionWithVotes[];
  stays?: StayRow[];
}

export function searchTripItinerary(
  query: string,
  corpus: TripSearchCorpus
): TripSearchMatch[] {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const dayById = new Map(corpus.days.map((d) => [d.id, d]));
  const results: TripSearchMatch[] = [];

  for (const stop of corpus.stops) {
    const nameEn = localizeVenueName(stop.name, "en");
    const namePt = localizeVenueName(stop.name, "pt-PT");
    const primary = `${stop.name} ${nameEn} ${namePt}`;
    const secondary = [
      stop.notesPt,
      stop.notesEn,
      stop.address,
      stop.externalUrl,
    ]
      .filter(Boolean)
      .join(" ");

    const score = scoreTextMatch(trimmed, primary, secondary);
    if (score >= 48) {
      results.push({
        kind: "stop",
        stop,
        day: stop.dayId ? dayById.get(stop.dayId) ?? null : null,
        score,
        viaProximity: false,
      });
    }
  }

  for (const sug of corpus.suggestions) {
    if (sug.status === "archived") continue;
    const secondary = [sug.address, sug.note].filter(Boolean).join(" ");
    const score = scoreTextMatch(trimmed, sug.placeName, secondary);
    if (score >= 48) {
      results.push({
        kind: "suggestion",
        suggestion: sug,
        day: sug.suggestedDayId ? dayById.get(sug.suggestedDayId) ?? null : null,
        score: score - 2, // slightly prefer scheduled stops on ties
        viaProximity: false,
      });
    }
  }

  for (const stay of corpus.stays ?? []) {
    const score = scoreTextMatch(trimmed, stay.name, stay.address);
    if (score >= 52) {
      results.push({
        kind: "stay",
        stay,
        score: score - 4,
        viaProximity: false,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

export function findProximityMatches(
  coords: { lat: number; lng: number },
  corpus: TripSearchCorpus,
  radiusMeters = 160
): TripSearchMatch[] {
  const dayById = new Map(corpus.days.map((d) => [d.id, d]));
  const results: TripSearchMatch[] = [];

  for (const stop of corpus.stops) {
    if (
      typeof stop.lat !== "number" ||
      typeof stop.lng !== "number" ||
      (stop.lat === 0 && stop.lng === 0)
    ) {
      continue;
    }
    const dist = haversineMeters(coords.lat, coords.lng, stop.lat, stop.lng);
    if (dist <= radiusMeters) {
      results.push({
        kind: "stop",
        stop,
        day: stop.dayId ? dayById.get(stop.dayId) ?? null : null,
        score: Math.max(60, 92 - Math.round(dist / 5)),
        viaProximity: true,
        distanceMeters: dist,
      });
    }
  }

  for (const sug of corpus.suggestions) {
    if (sug.status === "archived" || sug.lat === null || sug.lng === null) {
      continue;
    }
    const dist = haversineMeters(coords.lat, coords.lng, sug.lat, sug.lng);
    if (dist <= radiusMeters) {
      results.push({
        kind: "suggestion",
        suggestion: sug,
        day: sug.suggestedDayId ? dayById.get(sug.suggestedDayId) ?? null : null,
        score: Math.max(58, 90 - Math.round(dist / 5)),
        viaProximity: true,
        distanceMeters: dist,
      });
    }
  }

  for (const stay of corpus.stays ?? []) {
    const dist = haversineMeters(coords.lat, coords.lng, stay.lat, stay.lng);
    if (dist <= radiusMeters) {
      results.push({
        kind: "stay",
        stay,
        score: Math.max(55, 86 - Math.round(dist / 5)),
        viaProximity: true,
        distanceMeters: dist,
      });
    }
  }

  return results.sort(
    (a, b) => (a.distanceMeters ?? 9999) - (b.distanceMeters ?? 9999)
  );
}

export function findDuplicateMatches(params: {
  placeName: string;
  coords?: { lat: number; lng: number } | null;
  days: DayRow[];
  stops: StopRow[];
  suggestions: GroupSuggestionWithVotes[];
}): {
  suggestionMatch: {
    suggestion: GroupSuggestionWithVotes;
    viaProximity: boolean;
  } | null;
  stopMatch: {
    stop: StopRow;
    day: DayRow | null;
    viaProximity: boolean;
  } | null;
} {
  const query = params.placeName.trim();
  const dayById = new Map(params.days.map((d) => [d.id, d]));

  let suggestionMatch: {
    suggestion: GroupSuggestionWithVotes;
    viaProximity: boolean;
  } | null = null;
  let stopMatch: {
    stop: StopRow;
    day: DayRow | null;
    viaProximity: boolean;
  } | null = null;

  // 1. Strong text matches
  if (query.length >= 3) {
    let bestSugScore = 0;
    for (const sug of params.suggestions) {
      if (sug.status === "archived") continue;
      const s = scoreTextMatch(query, sug.placeName, sug.address);
      if (s >= 72 && s > bestSugScore) {
        bestSugScore = s;
        suggestionMatch = { suggestion: sug, viaProximity: false };
      }
    }

    let bestStopScore = 0;
    for (const stop of params.stops) {
      const nameEn = localizeVenueName(stop.name, "en");
      const namePt = localizeVenueName(stop.name, "pt-PT");
      const s = scoreTextMatch(
        query,
        `${stop.name} ${nameEn} ${namePt}`,
        stop.address
      );
      if (s >= 72 && s > bestStopScore) {
        bestStopScore = s;
        stopMatch = {
          stop,
          day: stop.dayId ? dayById.get(stop.dayId) ?? null : null,
          viaProximity: false,
        };
      }
    }
  }

  // 2. Proximity check when coordinates are known
  if (params.coords) {
    if (!suggestionMatch) {
      let bestDist = 140;
      for (const sug of params.suggestions) {
        if (sug.status === "archived" || sug.lat === null || sug.lng === null) {
          continue;
        }
        const dist = haversineMeters(
          params.coords.lat,
          params.coords.lng,
          sug.lat,
          sug.lng
        );
        if (dist <= bestDist) {
          bestDist = dist;
          suggestionMatch = { suggestion: sug, viaProximity: true };
        }
      }
    }

    if (!stopMatch) {
      let bestDist = 140;
      for (const stop of params.stops) {
        if (stop.lat === 0 && stop.lng === 0) continue;
        const dist = haversineMeters(
          params.coords.lat,
          params.coords.lng,
          stop.lat,
          stop.lng
        );
        if (dist <= bestDist) {
          bestDist = dist;
          stopMatch = {
            stop,
            day: stop.dayId ? dayById.get(stop.dayId) ?? null : null,
            viaProximity: true,
          };
        }
      }
    }
  }

  return { suggestionMatch, stopMatch };
}
