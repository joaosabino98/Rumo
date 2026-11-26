import type { ItineraryOptionRow, StopRow } from "./types";
import type { Locale } from "./i18n";

export type OptionFilter = "a" | "b" | "compare";

export type DaySegment =
  | {
      kind: "shared";
      stop: StopRow;
      regroupAfterFork: boolean;
    }
  | {
      kind: "fork";
      a: StopRow[];
      b: StopRow[];
    };

export function formatEur(amount: number, locale: Locale): string {
  const rounded = Math.round(amount * 100) / 100;
  const hasCents = Math.abs(rounded - Math.round(rounded)) > 0.005;
  const formatted = hasCents ? rounded.toFixed(2) : String(Math.round(rounded));
  if (locale === "pt-PT") {
    return `${formatted.replace(".", ",")} €`;
  }
  return `€${formatted}`;
}

export function filterStopsForOption(
  stops: StopRow[],
  filter: OptionFilter
): StopRow[] {
  if (filter === "compare") return stops;
  return stops.filter((s) => !s.optionKey || s.optionKey === filter);
}

export function dayHasFork(dayStops: StopRow[]): boolean {
  return dayStops.some((s) => s.optionKey === "a" || s.optionKey === "b");
}

export function computeDayOptionCost(
  dayStops: StopRow[],
  optionKey: "a" | "b"
): number {
  let sum = 0;
  for (const s of dayStops) {
    if (!s.optionKey || s.optionKey === optionKey) {
      sum += s.estimatedCostEur || 0;
    }
  }
  return Math.round(sum * 100) / 100;
}

export function computeTripOptionRawCost(
  allStops: StopRow[],
  optionKey: "a" | "b"
): number {
  let sum = 0;
  for (const s of allStops) {
    if (s.dayId && (!s.optionKey || s.optionKey === optionKey)) {
      sum += s.estimatedCostEur || 0;
    }
  }
  return Math.round(sum * 100) / 100;
}

export function groupDayIntoSegments(dayStops: StopRow[]): DaySegment[] {
  const segments: DaySegment[] = [];
  let i = 0;
  let prevWasFork = false;

  while (i < dayStops.length) {
    const curr = dayStops[i];
    if (!curr.optionKey) {
      segments.push({
        kind: "shared",
        stop: curr,
        regroupAfterFork: prevWasFork,
      });
      prevWasFork = false;
      i++;
      continue;
    }

    const bucketA: StopRow[] = [];
    const bucketB: StopRow[] = [];
    while (i < dayStops.length && dayStops[i].optionKey) {
      if (dayStops[i].optionKey === "a") {
        bucketA.push(dayStops[i]);
      } else if (dayStops[i].optionKey === "b") {
        bucketB.push(dayStops[i]);
      }
      i++;
    }
    segments.push({
      kind: "fork",
      a: bucketA,
      b: bucketB,
    });
    prevWasFork = true;
  }

  return segments;
}

export function getOptionMeta(
  options: ItineraryOptionRow[],
  key: "a" | "b",
  locale: Locale
): {
  label: string;
  tagline: string;
  row: ItineraryOptionRow | null;
} {
  const found = options.find((o) => o.key === key) ?? null;
  if (found) {
    return {
      label: locale === "pt-PT" ? found.labelPt : found.labelEn,
      tagline: locale === "pt-PT" ? found.taglinePt : found.taglineEn,
      row: found,
    };
  }
  return {
    label:
      key === "a"
        ? locale === "pt-PT"
          ? "Museus, Palácios e Carruagens"
          : "Museums, Palaces & Carriages"
        : locale === "pt-PT"
        ? "Ritmo Leve"
        : "Lighter Pace",
    tagline: "",
    row: null,
  };
}
