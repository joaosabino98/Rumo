import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { backfillSampleTripAssets, seedSampleTrip } from "@/db/seed";
import {
  trips,
  stays,
  transportLegs,
  days,
  clusters,
  itineraryOptions,
  stops,
  passRecommendations,
  tripAlerts,
  groupSuggestions,
  suggestionVotes,
  weatherCache,
} from "@/db/schema";
import {
  getUnlockedSlugs,
  hasPrivateTripAccess,
  hasTripAccess,
  isOrganizerAuthenticated,
} from "@/lib/auth";
import type { FullTripPayload, HourlyWeatherPoint, TripRow } from "@/lib/types";

export async function ensureSeeded() {
  ensureSchema();
  const existing = await db.select({ id: trips.id }).from(trips).limit(1);
  if (existing.length === 0) {
    await seedSampleTrip();
  } else {
    backfillSampleTripAssets();
  }
}

export async function listTrips() {
  await ensureSeeded();
  return db.select().from(trips).orderBy(desc(trips.createdAt));
}

export async function getTripMetaBySlug(slug: string) {
  await ensureSeeded();
  const [trip] = await db
    .select()
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);
  return trip ?? null;
}

export async function checkTripGate(
  slug: string
): Promise<"not_found" | "locked" | "allowed"> {
  const trip = await getTripMetaBySlug(slug);
  if (!trip) return "not_found";
  const allowed = await hasTripAccess(trip.slug, trip.isPublic);
  return allowed ? "allowed" : "locked";
}

async function resolveCoverImageForTrip(
  tripId: string,
  explicitCover: string
): Promise<string> {
  if (explicitCover.trim()) return explicitCover.trim();
  const tripDays = await db
    .select({ coverImageUrl: days.coverImageUrl })
    .from(days)
    .where(eq(days.tripId, tripId))
    .orderBy(asc(days.dayIndex));
  const dayWithCover = tripDays.find((d) => (d.coverImageUrl || "").trim());
  if (dayWithCover?.coverImageUrl?.trim()) {
    return dayWithCover.coverImageUrl.trim();
  }
  const tripStops = await db
    .select({ imageUrl: stops.imageUrl })
    .from(stops)
    .where(eq(stops.tripId, tripId))
    .orderBy(asc(stops.sortOrder));
  const withPhoto = tripStops.find((s) => (s.imageUrl || "").trim());
  return withPhoto?.imageUrl?.trim() || "";
}

function sortMyTrips(list: TripRow[]): TripRow[] {
  const today = new Date().toISOString().slice(0, 10);
  const rank = (t: TripRow) => {
    if (t.status === "archived") return 3;
    if (t.datesFlexible || !t.startDate || !t.endDate) return 1; // planning / flexible
    if (t.startDate <= today && t.endDate >= today) return 0; // ongoing
    if (t.startDate > today) return 1; // upcoming
    return 2; // ended recently
  };
  return [...list].sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt);
  });
}

export async function listHomeTrips(): Promise<{
  myTrips: TripRow[];
  featuredTrips: TripRow[];
}> {
  const all = await listTrips();
  const unlocked = new Set(await getUnlockedSlugs());
  const myTrips: TripRow[] = [];
  const featuredTrips: TripRow[] = [];

  for (const t of all) {
    const isOrg = await isOrganizerAuthenticated(t.slug);
    const hasPersonal = isOrg || unlocked.has(t.slug);
    const { organizerPinHash: _h, inviteCode, ...rest } = t;
    void _h;

    if (hasPersonal || (t.isPublic && t.isFeatured)) {
      const coverImageUrl = await resolveCoverImageForTrip(
        t.id,
        t.coverImageUrl
      );
      if (hasPersonal) {
        myTrips.push({
          ...rest,
          coverImageUrl,
          ...(isOrg ? { inviteCode } : {}),
        });
      }
      if (t.isPublic && t.isFeatured) {
        featuredTrips.push({
          ...rest,
          organizerName: "",
          coverImageUrl,
        });
      }
    }
  }

  return {
    myTrips: sortMyTrips(myTrips),
    featuredTrips,
  };
}

export async function listAccessibleTrips(): Promise<TripRow[]> {
  const { myTrips, featuredTrips } = await listHomeTrips();
  const seen = new Set(myTrips.map((t) => t.id));
  return [...myTrips, ...featuredTrips.filter((t) => !seen.has(t.id))];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildStayPatterns(tripStays: { name: string; address: string }[]): RegExp[] {
  const candidates = new Set<string>();
  for (const s of tripStays) {
    const name = s.name.trim();
    if (name.length >= 4) candidates.add(name);
    const addr = s.address.trim();
    if (addr.length >= 6) {
      candidates.add(addr);
      const streetPart = addr.split(",")[0]?.trim();
      if (streetPart && streetPart.length >= 5) {
        candidates.add(streetPart);
      }
    }
  }
  return Array.from(candidates)
    .sort((a, b) => b.length - a.length)
    .map((term) => new RegExp(escapeRegex(term), "gi"));
}

function buildFlightCodePatterns(tripLegs: { code: string }[]): RegExp[] {
  const codes = new Set<string>();
  for (const leg of tripLegs) {
    const code = leg.code.trim();
    if (code.length >= 3) codes.add(code);
  }
  return Array.from(codes).map(
    (code) => new RegExp(`\\b${escapeRegex(code)}\\b`, "gi")
  );
}

function anonymizeText(
  text: string,
  patterns: RegExp[],
  replacement: string,
  flightPatterns: RegExp[] = []
): string {
  if (!text) return text;
  let out = text;
  for (const re of patterns) {
    out = out.replace(re, replacement);
  }
  for (const re of flightPatterns) {
    out = out.replace(re, "").replace(/\s{2,}/g, " ").trim();
  }
  return out;
}

export async function loadTripBySlug(
  slug: string
): Promise<FullTripPayload | null> {
  await ensureSeeded();

  const [trip] = await db
    .select()
    .from(trips)
    .where(eq(trips.slug, slug))
    .limit(1);
  if (!trip) return null;

  const [
    tripStays,
    tripLegs,
    tripDays,
    tripClusters,
    tripOptions,
    tripStops,
    tripPasses,
    alertsList,
    suggestionsList,
    weatherRows,
    isOrganizer,
    hasPrivateAccess,
  ] = await Promise.all([
    db.select().from(stays).where(eq(stays.tripId, trip.id)),
    db.select().from(transportLegs).where(eq(transportLegs.tripId, trip.id)),
    db
      .select()
      .from(days)
      .where(eq(days.tripId, trip.id))
      .orderBy(asc(days.dayIndex)),
    db.select().from(clusters).where(eq(clusters.tripId, trip.id)),
    db
      .select()
      .from(itineraryOptions)
      .where(eq(itineraryOptions.tripId, trip.id))
      .orderBy(asc(itineraryOptions.sortOrder)),
    db
      .select()
      .from(stops)
      .where(eq(stops.tripId, trip.id))
      .orderBy(asc(stops.sortOrder), asc(stops.plannedStart)),
    db
      .select()
      .from(passRecommendations)
      .where(eq(passRecommendations.tripId, trip.id)),
    db.select().from(tripAlerts).where(eq(tripAlerts.tripId, trip.id)),
    db
      .select()
      .from(groupSuggestions)
      .where(eq(groupSuggestions.tripId, trip.id))
      .orderBy(desc(groupSuggestions.createdAt)),
    db
      .select()
      .from(weatherCache)
      .where(eq(weatherCache.tripId, trip.id))
      .orderBy(asc(weatherCache.date)),
    isOrganizerAuthenticated(trip.slug),
    hasPrivateTripAccess(trip.slug),
  ]);

  const suggestionIds = suggestionsList.map((s) => s.id);
  const allVotes =
    suggestionIds.length > 0 ? await db.select().from(suggestionVotes) : [];

  const votesBySuggestion = new Map<string, typeof allVotes>();
  for (const vote of allVotes) {
    if (!suggestionIds.includes(vote.suggestionId)) continue;
    const arr = votesBySuggestion.get(vote.suggestionId) ?? [];
    arr.push(vote);
    votesBySuggestion.set(vote.suggestionId, arr);
  }

  const suggestionsWithVotes = suggestionsList
    .map((s) => ({
      ...s,
      votes: votesBySuggestion.get(s.id) ?? [],
    }))
    .sort((a, b) => b.votes.length - a.votes.length);

  const weather = weatherRows.map((w) => {
    let hourly: HourlyWeatherPoint[] = [];
    try {
      hourly = JSON.parse(w.hourlyJson) as HourlyWeatherPoint[];
    } catch {
      hourly = [];
    }
    return {
      id: w.id,
      tripId: w.tripId,
      date: w.date,
      hourly,
      sunrise: w.sunrise,
      sunset: w.sunset,
      tempMin: w.tempMin,
      tempMax: w.tempMax,
      precipProbMax: w.precipProbMax,
      weatherCode: w.weatherCode,
      fetchedAt: w.fetchedAt,
    };
  });

  const { organizerPinHash: _hidden, inviteCode, ...restTrip } = trip;
  void _hidden;
  const publicTrip: TripRow = {
    ...restTrip,
    organizerName: hasPrivateAccess ? restTrip.organizerName : "",
    ...(isOrganizer ? { inviteCode } : {}),
  };

  // Omit exact accommodation (name, address, coordinates), flight codes, hidden stops & group suggestions for anonymous public visitors
  const safeStays = hasPrivateAccess ? tripStays : [];
  const safeLegs = hasPrivateAccess ? tripLegs : [];
  const stayPatterns = hasPrivateAccess ? [] : buildStayPatterns(tripStays);
  const flightPatterns = hasPrivateAccess ? [] : buildFlightCodePatterns(tripLegs);

  const safeDays = hasPrivateAccess
    ? tripDays
    : tripDays.map((d) => ({
        ...d,
        titlePt: anonymizeText(d.titlePt, stayPatterns, "alojamento", flightPatterns),
        titleEn: anonymizeText(d.titleEn, stayPatterns, "accommodation", flightPatterns),
        summaryPt: anonymizeText(d.summaryPt, stayPatterns, "alojamento", flightPatterns),
        summaryEn: anonymizeText(d.summaryEn, stayPatterns, "accommodation", flightPatterns),
      }));

  const safeClusters = hasPrivateAccess
    ? tripClusters
    : tripClusters.map((c) => ({
        ...c,
        transitHintPt: anonymizeText(c.transitHintPt, stayPatterns, "alojamento", flightPatterns),
        transitHintEn: anonymizeText(c.transitHintEn, stayPatterns, "accommodation", flightPatterns),
      }));

  const dayIndexById = new Map(tripDays.map((d) => [d.id, d.dayIndex]));
  const lastDayIndex =
    tripDays.length > 0 ? tripDays[tripDays.length - 1].dayIndex : 1;

  const safeStops = hasPrivateAccess
    ? tripStops
    : tripStops.map((s) => {
          if (s.category === "transit" || s.category === "stay") {
            const dIdx = s.dayId ? dayIndexById.get(s.dayId) : undefined;
            const milestoneName =
              dIdx === 1
                ? "Chegada e check-in no alojamento"
                : dIdx === lastDayIndex
                ? "Check-out e partida"
                : "Deslocação / check-in";
            return {
              ...s,
              name: milestoneName,
              address: "",
              lat: trip.centerLat,
              lng: trip.centerLng,
              notesPt: "",
              notesEn: "",
              transitHintPt: "",
              transitHintEn: "",
              openingHoursNotePt: "",
              openingHoursNoteEn: "",
              externalUrl: "",
              isAnonymized: true,
            };
          }
          return {
            ...s,
            name: anonymizeText(s.name, stayPatterns, "alojamento", flightPatterns),
            notesPt: anonymizeText(s.notesPt, stayPatterns, "alojamento", flightPatterns),
            notesEn: anonymizeText(s.notesEn, stayPatterns, "accommodation", flightPatterns),
            transitHintPt: anonymizeText(s.transitHintPt, stayPatterns, "alojamento", flightPatterns),
            transitHintEn: anonymizeText(s.transitHintEn, stayPatterns, "accommodation", flightPatterns),
          };
        });

  const safeAlerts = hasPrivateAccess
    ? alertsList
    : alertsList.map((a) => ({
        ...a,
        titlePt: anonymizeText(a.titlePt, stayPatterns, "alojamento", flightPatterns),
        titleEn: anonymizeText(a.titleEn, stayPatterns, "accommodation", flightPatterns),
        bodyPt: anonymizeText(a.bodyPt, stayPatterns, "alojamento", flightPatterns),
        bodyEn: anonymizeText(a.bodyEn, stayPatterns, "accommodation", flightPatterns),
      }));

  const safeSuggestions = hasPrivateAccess ? suggestionsWithVotes : [];

  return {
    trip: publicTrip,
    stays: safeStays,
    transportLegs: safeLegs,
    days: safeDays,
    clusters: safeClusters,
    itineraryOptions: tripOptions,
    stops: safeStops,
    passes: tripPasses,
    alerts: safeAlerts,
    suggestions: safeSuggestions,
    weather,
    isOrganizer,
    hasPrivateAccess,
    syncedAt: new Date().toISOString(),
  };
}
