import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clusters, stops } from "@/db/schema";

function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Finds the primary clusterId for a given trip day (if any).
 */
export async function getPrimaryClusterForDay(
  tripId: string,
  dayId: string | null
): Promise<string | null> {
  if (!dayId) return null;
  const [cluster] = await db
    .select({ id: clusters.id })
    .from(clusters)
    .where(and(eq(clusters.tripId, tripId), eq(clusters.dayId, dayId)))
    .limit(1);
  return cluster?.id ?? null;
}

/**
 * Deterministically re-numbers sortOrder (1, 2, 3...) for all stops on a given day
 * in chronological order (by plannedStart, then existing sortOrder).
 * Parallel option tracks ('a' and 'b') that overlap in time share the same sortOrder
 * so paired split windows (e.g. 2A / 2B) stay aligned in both the timeline and map.
 */
export async function resequenceDayStops(
  tripId: string,
  dayId: string | null
): Promise<void> {
  if (!dayId) return;

  const dayStops = await db
    .select()
    .from(stops)
    .where(and(eq(stops.tripId, tripId), eq(stops.dayId, dayId)))
    .orderBy(asc(stops.sortOrder), asc(stops.plannedStart));

  if (dayStops.length === 0) return;

  const sorted = [...dayStops].sort((a, b) => {
    const aStart = parseTimeToMinutes(a.plannedStart);
    const bStart = parseTimeToMinutes(b.plannedStart);
    if (aStart !== null && bStart !== null && aStart !== bStart) {
      return aStart - bStart;
    }
    if (aStart !== null && bStart === null) return -1;
    if (aStart === null && bStart !== null) return 1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id.localeCompare(b.id);
  });

  // Assign sequential sortOrder, letting overlapping parallel tracks ('a' vs 'b') share a slot
  const updates: { id: string; nextOrder: number }[] = [];
  let currentOrder = 0;
  let lastTrack: string | null = null;
  let lastEndMinutes: number | null = null;

  for (const stop of sorted) {
    const start = parseTimeToMinutes(stop.plannedStart);
    const end =
      parseTimeToMinutes(stop.plannedEnd) ??
      (start !== null ? start + Math.max(stop.durationMinutes || 60, 15) : null);
    const track =
      stop.optionKey === "a" || stop.optionKey === "b" ? stop.optionKey : null;

    const isOppositeParallelOverlap: boolean =
      track !== null &&
      lastTrack !== null &&
      track !== lastTrack &&
      start !== null &&
      lastEndMinutes !== null &&
      start < lastEndMinutes;

    if (!isOppositeParallelOverlap) {
      currentOrder += 1;
    }

    if (stop.sortOrder !== currentOrder) {
      updates.push({ id: stop.id, nextOrder: currentOrder });
    }

    lastTrack = track;
    if (end !== null) {
      lastEndMinutes =
        isOppositeParallelOverlap && lastEndMinutes !== null
          ? Math.max(lastEndMinutes, end)
          : end;
    }
  }

  for (const u of updates) {
    await db
      .update(stops)
      .set({ sortOrder: u.nextOrder })
      .where(and(eq(stops.id, u.id), eq(stops.tripId, tripId)));
  }
}
