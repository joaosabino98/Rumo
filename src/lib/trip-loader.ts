import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { seedVienna2026 } from "@/db/seed";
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
    await seedVienna2026();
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

export async function listAccessibleTrips(): Promise<TripRow[]> {
  const all = await listTrips();
  const unlocked = new Set(await getUnlockedSlugs());
  const result: TripRow[] = [];

  for (const t of all) {
    const isOrg = await isOrganizerAuthenticated(t.slug);
    if (t.isPublic || isOrg || unlocked.has(t.slug)) {
      const { organizerPinHash: _h, inviteCode, ...rest } = t;
      void _h;
      result.push({
        ...rest,
        ...(isOrg ? { inviteCode } : {}),
      });
    }
  }

  return result;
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
    ...(isOrganizer ? { inviteCode } : {}),
  };

  // Hide private stay check-in notes & exact flight codes from anonymous public visitors
  const safeStays = hasPrivateAccess
    ? tripStays
    : tripStays.map((s) => ({
        ...s,
        address: "",
        externalUrl: "",
        checkInNotePt: "",
        checkInNoteEn: "",
        luggageStrategyNotePt: "",
        luggageStrategyNoteEn: "",
      }));

  const safeLegs = hasPrivateAccess ? tripLegs : [];

  return {
    trip: publicTrip,
    stays: safeStays,
    transportLegs: safeLegs,
    days: tripDays,
    clusters: tripClusters,
    itineraryOptions: tripOptions,
    stops: tripStops,
    passes: tripPasses,
    alerts: alertsList,
    suggestions: suggestionsWithVotes,
    weather,
    isOrganizer,
    syncedAt: new Date().toISOString(),
  };
}
