"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Compass,
  GitFork,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  DayRow,
  GroupSuggestionWithVotes,
  ItineraryOptionRow,
  StayRow,
  StopRow,
} from "@/lib/types";
import { getOptionMeta } from "@/lib/costs";
import { formatDistance } from "@/lib/geo";
import { formatShortDate, pickLocale, type Dict, type Locale } from "@/lib/i18n";
import {
  VIENNA_GALLERY,
  localizeVenueName,
} from "@/lib/media";
import {
  findProximityMatches,
  searchTripItinerary,
  type TripSearchMatch,
} from "@/lib/search";

export interface PlacePrefill {
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  category?: string;
  durationMinutes?: number;
  isIndoor?: boolean;
  priceInfo?: string;
  notes?: string;
  dayId?: string | null;
}

interface DiscoverCandidate {
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: string;
  isIndoor: boolean;
  estimatedDurationMinutes: number;
  whyItFitsPt: string;
  whyItFitsEn: string;
  ticketTipPt: string;
  ticketTipEn: string;
  imageUrl?: string;
  imageAttribution?: string;
  bestFit: {
    dayId: string | null;
    dayIndex: number | null;
    clusterNamePt: string;
    clusterNameEn: string;
    distanceMeters: number | null;
    distanceFromStayMeters: number | null;
  };
}

interface GuideChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  places?: DiscoverCandidate[];
  followUps?: string[];
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderEditorialReply(content: string): ReactNode {
  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const isBulletList =
          lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={blockIdx} className="space-y-1.5 pl-4">
              {lines.map((line, lineIdx) => (
                <li
                  key={lineIdx}
                  className="list-disc marker:text-[var(--accent-brass)]"
                >
                  {renderInlineMarkdown(line.replace(/^[-•*]\s+/, ""))}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={blockIdx}>
            {lines.map((line, lineIdx) => (
              <span key={lineIdx}>
                {lineIdx > 0 && <br />}
                {renderInlineMarkdown(line)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

interface DiscoverAiPanelProps {
  slug: string;
  destinationName: string;
  centerLat: number;
  centerLng: number;
  days: DayRow[];
  stops?: StopRow[];
  itineraryOptions?: ItineraryOptionRow[];
  suggestions?: GroupSuggestionWithVotes[];
  stays?: StayRow[];
  isOrganizer: boolean;
  locale: Locale;
  t: Dict;
  onUnlockClick: () => void;
  onRefresh: () => Promise<void>;
  onJumpToStop?: (stop: StopRow) => void;
  onOpenSuggestions?: (prefill?: PlacePrefill) => void;
  onAddPlace?: (prefill?: PlacePrefill) => void;
  onParallelAdded?: (info: {
    newStopName: string;
    targetStopName: string;
    targetStopTime: string;
    dayId: string;
  }) => void;
}

const PT_CITY_LABELS: Record<string, string> = {
  vienna: "Viena",
  wien: "Viena",
  lisbon: "Lisboa",
  london: "Londres",
  rome: "Roma",
  munich: "Munique",
  prague: "Praga",
  brussels: "Bruxelas",
  geneva: "Genebra",
  venice: "Veneza",
  florence: "Florença",
  milan: "Milão",
  seville: "Sevilha",
  copenhagen: "Copenhaga",
  stockholm: "Estocolmo",
  warsaw: "Varsóvia",
  athens: "Atenas",
  tokyo: "Tóquio",
  kyoto: "Quioto",
};

function isViennaDestination(destinationName: string): boolean {
  const lower = destinationName.toLowerCase();
  return (
    lower.includes("vienna") ||
    lower.includes("viena") ||
    lower.includes("wien")
  );
}

function formatDestinationCity(
  destinationName: string,
  locale: Locale
): string {
  const primary = destinationName.split(",")[0]?.trim() || "";
  if (!primary) return "";
  if (locale === "pt-PT") {
    const mapped = PT_CITY_LABELS[primary.toLowerCase()];
    if (mapped) return mapped;
  }
  return primary;
}

export function DiscoverAiPanel({
  slug,
  destinationName,
  centerLat,
  centerLng,
  days,
  stops = [],
  itineraryOptions = [],
  suggestions = [],
  stays = [],
  isOrganizer,
  locale,
  t,
  onUnlockClick,
  onRefresh,
  onJumpToStop,
  onOpenSuggestions,
  onAddPlace,
  onParallelAdded,
}: DiscoverAiPanelProps) {
  const [checkQuery, setCheckQuery] = useState("");
  const [proximityMatches, setProximityMatches] = useState<TripSearchMatch[]>(
    []
  );
  const [resolvedGeoPlace, setResolvedGeoPlace] =
    useState<PlacePrefill | null>(null);
  const [checkingGeo, setCheckingGeo] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<GuideChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [planningFull, setPlanningFull] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedNames, setAddedNames] = useState<Set<string>>(new Set());
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [parallelPickerKey, setParallelPickerKey] = useState<string | null>(
    null
  );
  const [parallelDayId, setParallelDayId] = useState<string | null>(null);
  const [addingParallel, setAddingParallel] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const optA = useMemo(
    () => getOptionMeta(itineraryOptions, "a", locale),
    [itineraryOptions, locale]
  );
  const optB = useMemo(
    () => getOptionMeta(itineraryOptions, "b", locale),
    [itineraryOptions, locale]
  );

  const localMatches = useMemo(
    () =>
      searchTripItinerary(checkQuery, {
        days,
        stops,
        suggestions,
        stays,
      }),
    [checkQuery, days, stops, suggestions, stays]
  );

  useEffect(() => {
    const q = checkQuery.trim();
    const hasStrongLocal = localMatches.some((m) => m.score >= 72);
    if (q.length < 3 || hasStrongLocal) {
      setProximityMatches([]);
      setResolvedGeoPlace(null);
      setCheckingGeo(false);
      return;
    }

    let cancelled = false;
    setCheckingGeo(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(q)}&lat=${centerLat}&lng=${centerLng}`
        );
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as {
            results?: {
              name: string;
              address: string;
              lat: number;
              lng: number;
            }[];
          };
          const hits = data.results ?? [];
          if (hits[0]) {
            setResolvedGeoPlace({
              name: hits[0].name || q,
              address: hits[0].address,
              lat: hits[0].lat,
              lng: hits[0].lng,
            });
          } else {
            setResolvedGeoPlace(null);
          }

          const found: TripSearchMatch[] = [];
          const seenKeys = new Set<string>();
          for (const hit of hits.slice(0, 3)) {
            const near = findProximityMatches(
              { lat: hit.lat, lng: hit.lng },
              { days, stops, suggestions, stays },
              160
            );
            for (const m of near) {
              const key =
                m.kind === "stop"
                  ? `stop:${m.stop.id}`
                  : m.kind === "suggestion"
                  ? `sug:${m.suggestion.id}`
                  : `stay:${m.stay.id}`;
              if (!seenKeys.has(key)) {
                seenKeys.add(key);
                found.push(m);
              }
            }
          }
          setProximityMatches(found);
        }
      } catch {
        if (!cancelled) {
          setProximityMatches([]);
          setResolvedGeoPlace(null);
        }
      } finally {
        if (!cancelled) setCheckingGeo(false);
      }
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [checkQuery, localMatches, centerLat, centerLng, days, stops, suggestions, stays]);

  const combinedMatches = useMemo(() => {
    const merged: TripSearchMatch[] = [...localMatches];
    const seen = new Set(
      localMatches.map((m) =>
        m.kind === "stop"
          ? `stop:${m.stop.id}`
          : m.kind === "suggestion"
          ? `sug:${m.suggestion.id}`
          : `stay:${m.stay.id}`
      )
    );
    for (const pm of proximityMatches) {
      const key =
        pm.kind === "stop"
          ? `stop:${pm.stop.id}`
          : pm.kind === "suggestion"
          ? `sug:${pm.suggestion.id}`
          : `stay:${pm.stay.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(pm);
      }
    }
    return merged.slice(0, 8);
  }, [localMatches, proximityMatches]);

  const cityLabel = useMemo(
    () => formatDestinationCity(destinationName, locale),
    [destinationName, locale]
  );
  const hasViennaEditorialMedia = useMemo(
    () => isViennaDestination(destinationName),
    [destinationName]
  );

  const sortedDays = useMemo(
    () => [...days].sort((a, b) => a.dayIndex - b.dayIndex),
    [days]
  );

  const promptIdeas = useMemo(() => {
    const targetDay =
      sortedDays.find((d) => stops.some((s) => s.dayId === d.id)) ?? null;

    const targetDayStops = targetDay
      ? stops
          .filter(
            (s) =>
              s.dayId === targetDay.id &&
              s.category !== "transit" &&
              s.category !== "stay"
          )
          .sort((a, b) => a.sortOrder - b.sortOrder)
      : [];

    const lastStop = targetDayStops[targetDayStops.length - 1] ?? null;
    const shortLastStop = lastStop
      ? lastStop.name.split(/[:(–—-]/)[0]?.trim()
      : null;

    if (locale === "pt-PT") {
      return [
        cityLabel
          ? `Que comida é tradicional em ${cityLabel}?`
          : "Que comida é tradicional neste destino?",
        shortLastStop && targetDay
          ? `Onde jantar perto de ${shortLastStop} no fim do Dia ${targetDay.dayIndex}?`
          : cityLabel
          ? `Restaurantes tradicionais autênticos em ${cityLabel}`
          : "Restaurantes tradicionais perto do percurso",
        "Cafés acolhedores perto do percurso",
        "Dicas práticas de transportes e gorjetas",
      ];
    }

    return [
      cityLabel
        ? `What food is traditional in ${cityLabel}?`
        : "What food is traditional here?",
      shortLastStop && targetDay
        ? `Where to have dinner near ${shortLastStop} at the end of Day ${targetDay.dayIndex}?`
        : cityLabel
        ? `Authentic traditional restaurants in ${cityLabel}`
        : "Traditional restaurants along the route",
      "Warm cafés along the route",
      "Practical tips on transit and tipping",
    ];
  }, [stops, sortedDays, locale, cityLabel]);

  async function sendGuideMessage(rawText: string) {
    const text = rawText.trim();
    if (!text || loading) return;

    const userMsg: GuideChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setPrompt("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/trips/${slug}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          locale,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        places?: DiscoverCandidate[];
        followUps?: string[];
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || t.aiOfflineHint);
      } else {
        const assistantMsg: GuideChatMessage = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: data.reply || "",
          places: data.places ?? [],
          followUps: data.followUps ?? [],
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setTimeout(() => {
          chatEndRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }, 60);
      }
    } catch {
      setError(t.aiOfflineHint);
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendGuideMessage(prompt);
  }

  function handleChooseAnotherDay(c: DiscoverCandidate) {
    if (!onAddPlace) return;
    onAddPlace({
      name: c.name,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      category: c.category,
      durationMinutes: c.estimatedDurationMinutes,
      isIndoor: c.isIndoor,
      priceInfo: pickLocale(locale, c.ticketTipPt, c.ticketTipEn),
      notes: pickLocale(locale, c.whyItFitsPt, c.whyItFitsEn),
      dayId: c.bestFit.dayId ?? null,
    });
  }

  async function handleAddCandidate(
    c: DiscoverCandidate,
    targetDayId: string | null
  ) {
    const res = await fetch(`/api/trips/${slug}/stops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dayId: targetDayId,
        name: c.name,
        category: c.category,
        address: c.address,
        lat: c.lat,
        lng: c.lng,
        durationMinutes: c.estimatedDurationMinutes,
        isIndoor: c.isIndoor,
        bookingStatus: "on_site",
        priceInfoPt: c.ticketTipPt,
        priceInfoEn: c.ticketTipEn,
        notesPt: c.whyItFitsPt,
        notesEn: c.whyItFitsEn,
        imageUrl: c.imageUrl || "",
        imageAttribution: c.imageAttribution || "",
        source: "ai_recommended",
      }),
    });
    if (res.ok) {
      setAddedNames((prev) => new Set(prev).add(c.name));
      await onRefresh();
    }
  }

  function openParallelPicker(cardKey: string, defaultDayId: string | null) {
    if (parallelPickerKey === cardKey) {
      setParallelPickerKey(null);
      return;
    }
    const fallbackDay =
      defaultDayId ||
      days.find((d) => stops.some((s) => s.dayId === d.id))?.id ||
      days[0]?.id ||
      null;
    setParallelDayId(fallbackDay);
    setParallelPickerKey(cardKey);
  }

  async function handleAddAsParallel(
    c: DiscoverCandidate,
    targetStop: StopRow
  ) {
    if (!targetStop.dayId) return;
    setAddingParallel(true);
    try {
      // If the existing stop is shared, move it onto Option A (keeping its exact time)
      // and place the new alternative on Option B in the same time window.
      let newOptionKey: "a" | "b" = "b";
      if (targetStop.optionKey === "a") {
        newOptionKey = "b";
      } else if (targetStop.optionKey === "b") {
        newOptionKey = "a";
      } else {
        await fetch(`/api/trips/${slug}/stops/${targetStop.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ optionKey: "a" }),
        });
        newOptionKey = "b";
      }

      const res = await fetch(`/api/trips/${slug}/stops`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dayId: targetStop.dayId,
          optionKey: newOptionKey,
          name: c.name,
          category: c.category,
          address: c.address,
          lat: c.lat,
          lng: c.lng,
          plannedStart: targetStop.plannedStart,
          plannedEnd: targetStop.plannedEnd,
          durationMinutes:
            c.estimatedDurationMinutes || targetStop.durationMinutes || 60,
          isLocked: false,
          isIndoor: c.isIndoor,
          bookingStatus: "on_site",
          priceInfoPt: c.ticketTipPt,
          priceInfoEn: c.ticketTipEn,
          notesPt: c.whyItFitsPt,
          notesEn: c.whyItFitsEn,
          imageUrl: c.imageUrl || "",
          imageAttribution: c.imageAttribution || "",
          source: "ai_recommended",
        }),
      });

      if (res.ok) {
        setAddedNames((prev) => new Set(prev).add(c.name));
        setParallelPickerKey(null);
        await onRefresh();
        onParallelAdded?.({
          newStopName: c.name,
          targetStopName: targetStop.name,
          targetStopTime: targetStop.plannedStart,
          dayId: targetStop.dayId,
        });
      }
    } finally {
      setAddingParallel(false);
    }
  }

  async function handleFullPlan() {
    setPlanningFull(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${slug}/ai/generate-plan`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.aiOfflineHint);
      } else {
        await onRefresh();
      }
    } catch {
      setError(t.aiOfflineHint);
    } finally {
      setPlanningFull(false);
    }
  }

  return (
    <div className="rumo-fade-up space-y-8">
      {/* Editorial Discovery Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[var(--bg-night)] p-7 text-white sm:p-10">
        {hasViennaEditorialMedia ? (
          <>
            <img
              src={VIENNA_GALLERY.spittelbergTwilight.src}
              alt={
                locale === "pt-PT"
                  ? VIENNA_GALLERY.spittelbergTwilight.altPt
                  : VIENNA_GALLERY.spittelbergTwilight.altEn
              }
              className="absolute inset-0 h-full w-full object-cover opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#101826]/92 via-[#101826]/75 to-[#101826]/40" />
          </>
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(230,194,122,0.18),transparent_55%),linear-gradient(135deg,#101826_0%,#192338_100%)]" />
        )}

        <div className="relative z-10 max-w-xl">
          <h2 className="font-display text-3xl font-medium text-white sm:text-4xl">
            {cityLabel
              ? locale === "pt-PT"
                ? `Novos recantos em ${cityLabel}`
                : `New corners of ${cityLabel}`
              : locale === "pt-PT"
              ? "Novos recantos"
              : "New corners"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/80">
            {locale === "pt-PT"
              ? "Confirma se um lugar já está no roteiro, faz perguntas sobre o destino ou descobre novas paragens."
              : "Check if a place is already in the itinerary, ask about the destination, or discover new stops."}
          </p>
        </div>
      </section>

      {/* Public In-Itinerary Search (available to all travelers, works offline) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {t.checkItineraryTitle}
          </h3>
          <span className="text-xs tabular-nums text-[var(--ink-muted)]">
            {stops.length}{" "}
            {locale === "pt-PT"
              ? stops.length === 1
                ? "local no roteiro"
                : "locais no roteiro"
              : stops.length === 1
              ? "place in itinerary"
              : "places in itinerary"}
          </span>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={checkQuery}
            onChange={(e) => setCheckQuery(e.target.value)}
            placeholder={t.checkItineraryPlaceholder}
            aria-label={t.checkItineraryTitle}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-3 pl-11 pr-10 text-sm text-[var(--ink-primary)] outline-none transition-colors focus:border-[var(--ink-primary)] focus:bg-white"
          />
          {checkQuery && (
            <button
              type="button"
              onClick={() => setCheckQuery("")}
              aria-label={t.close}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {checkQuery.trim().length >= 2 && (
          <div className="mt-4">
            {combinedMatches.length > 0 ? (
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55">
                {combinedMatches.map((match) => {
                  if (match.kind === "stop") {
                    const { stop, day, viaProximity } = match;
                    const displayName = localizeVenueName(stop.name, locale);
                    const dateMeta = day
                      ? formatShortDate(day.date, locale)
                      : null;
                    const optionLabel =
                      stop.optionKey === "a"
                        ? optA.label
                        : stop.optionKey === "b"
                        ? optB.label
                        : day
                        ? t.wholeGroup
                        : null;
                    const optionAccent =
                      stop.optionKey === "a"
                        ? "#8E1B2E"
                        : stop.optionKey === "b"
                        ? "#156F52"
                        : null;

                    return (
                      <button
                        key={`stop-${stop.id}`}
                        type="button"
                        onClick={() => onJumpToStop?.(stop)}
                        className="group flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold text-white"
                              style={{
                                backgroundColor:
                                  day?.themeColorHex ?? "#6B7280",
                              }}
                            >
                              {day
                                ? `${t.day} ${day.dayIndex}${
                                    dateMeta
                                      ? ` · ${dateMeta.dayNum} ${dateMeta.month}`
                                      : ""
                                  }`
                                : t.inOptionalBadge}
                            </span>

                            {day && stop.plannedStart && (
                              <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
                                {stop.plannedStart}
                                {stop.plannedEnd ? `–${stop.plannedEnd}` : ""}
                              </span>
                            )}

                            {optionLabel && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                                  optionAccent
                                    ? "text-white"
                                    : "bg-[var(--bg-stone)] text-[var(--ink-secondary)]"
                                }`}
                                style={
                                  optionAccent
                                    ? { backgroundColor: optionAccent }
                                    : undefined
                                }
                              >
                                {optionAccent && (
                                  <GitFork className="h-2.5 w-2.5" />
                                )}
                                {optionLabel}
                              </span>
                            )}

                            {viaProximity && (
                              <span className="rounded-full border border-[var(--border-hairline)] bg-white px-2 py-0.5 font-medium text-[var(--ink-secondary)]">
                                {t.samePlaceNote}
                              </span>
                            )}
                          </div>

                          <p className="mt-1.5 font-display text-lg font-medium leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent-garnet)]">
                            {displayName}
                          </p>
                          {stop.address && (
                            <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                              {stop.address}
                            </p>
                          )}
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-garnet)]">
                          <span className="hidden sm:inline">
                            {t.viewInItinerary}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </button>
                    );
                  }

                  if (match.kind === "suggestion") {
                    const { suggestion, viaProximity } = match;
                    return (
                      <button
                        key={`sug-${suggestion.id}`}
                        type="button"
                        onClick={() => onOpenSuggestions?.()}
                        className="group flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded-full bg-[var(--accent-brass)]/18 px-2.5 py-0.5 font-semibold text-[#8A6118]">
                              {t.inSuggestionsBadge}
                            </span>
                            <span className="text-[var(--ink-secondary)]">
                              {suggestion.status === "approved"
                                ? t.approvedBadge
                                : t.openBadge}
                            </span>
                            {viaProximity && (
                              <span className="rounded-full border border-[var(--border-hairline)] bg-white px-2 py-0.5 font-medium text-[var(--ink-secondary)]">
                                {t.samePlaceNote}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 font-display text-lg font-medium leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent-garnet)]">
                            {suggestion.placeName}
                          </p>
                          {suggestion.address && (
                            <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                              {suggestion.address}
                            </p>
                          )}
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--ink-primary)]">
                          <span className="hidden sm:inline">
                            {t.viewInSuggestions}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </button>
                    );
                  }

                  const { stay } = match;
                  return (
                    <div
                      key={`stay-${stay.id}`}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <span className="rounded-full bg-[var(--bg-stone)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                          {t.inStayBadge}
                        </span>
                        <p className="mt-1.5 font-display text-lg font-medium text-[var(--ink-primary)]">
                          {stay.name}
                        </p>
                        {stay.address && (
                          <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                            {stay.address}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : checkingGeo ? (
              <p className="text-xs text-[var(--ink-secondary)]">
                {t.checkingNearbyPlace}
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-4 py-3.5">
                <p className="text-sm text-[var(--ink-secondary)]">
                  {t.notInItinerary}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {!isOrganizer && onOpenSuggestions && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSuggestions(
                          resolvedGeoPlace ?? { name: checkQuery.trim() }
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#243044]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t.suggestToGroupAction}
                    </button>
                  )}
                  {isOrganizer && onAddPlace && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddPlace(
                          resolvedGeoPlace ?? { name: checkQuery.trim() }
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#243044]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t.addToItineraryAction}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {!isOrganizer ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 sm:p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-stone)] text-[var(--ink-primary)]">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                  {t.unlockOrganizer}
                </h3>
                <p className="mt-1 max-w-[58ch] text-sm text-[var(--ink-secondary)]">
                  {t.organizerRequiredAi}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUnlockClick}
              className="shrink-0 rounded-full bg-[var(--ink-primary)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#243044]"
            >
              {t.unlockOrganizer}
            </button>
          </div>
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {/* Local Guide Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-5 sm:px-7">
            <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
              {t.localGuideTitle}
            </h3>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                }}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.newConversation}
              </button>
            )}
          </div>

          {/* Conversation Thread or Starter Chips */}
          <div className="px-6 py-6 sm:px-7">
            {messages.length === 0 ? (
              <div className="flex flex-wrap gap-2">
                {promptIdeas.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendGuideMessage(idea)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-left text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-white hover:text-[var(--ink-primary)] disabled:opacity-50"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg, msgIdx) => {
                  const isLastMessage = msgIdx === messages.length - 1;

                  if (msg.role === "user") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl bg-[var(--bg-stone)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-primary)] sm:max-w-[75%]">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const msgPlaces = msg.places ?? [];
                  const msgFollowUps = isLastMessage ? msg.followUps ?? [] : [];

                  return (
                    <div
                      key={msg.id}
                      className="space-y-5 border-b border-[var(--border-hairline)] pb-6 last:border-b-0 last:pb-0"
                    >
                      {msg.content && renderEditorialReply(msg.content)}

                      {msgPlaces.length > 0 && (
                        <div className="grid gap-5 md:grid-cols-2">
                          {msgPlaces.map((c) => {
                            const isAdded = addedNames.has(c.name);
                            const bestDay = days.find(
                              (d) => d.id === c.bestFit.dayId
                            );
                            const imageSrc =
                              c.imageUrl && !failedImages.has(c.imageUrl)
                                ? c.imageUrl
                                : null;

                            return (
                              <article
                                key={`${msg.id}-${c.name}-${c.lat}`}
                                className="group overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/55"
                              >
                                {imageSrc && (
                                  <div className="relative aspect-[16/9] overflow-hidden bg-[var(--bg-night)]">
                                    <img
                                      src={imageSrc}
                                      alt={c.name}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setFailedImages((prev) =>
                                          new Set(prev).add(imageSrc)
                                        )
                                      }
                                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                                    />
                                    {c.imageAttribution && (
                                      <span className="absolute bottom-2 right-2.5 rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] text-white/80 backdrop-blur-md">
                                        {c.imageAttribution}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <div className="p-5">
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <h4 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                                        {c.name}
                                      </h4>
                                      <p className="mt-1 flex items-center gap-1 text-xs text-[var(--ink-secondary)]">
                                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                                        {c.address}
                                      </p>
                                    </div>
                                    <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
                                      {c.estimatedDurationMinutes} min ·{" "}
                                      {c.isIndoor ? t.indoor : t.outdoor}
                                    </span>
                                  </div>

                                  {c.bestFit.dayIndex && (
                                    <p className="mt-3 text-xs font-semibold text-[var(--ink-primary)]">
                                      <span
                                        className="mr-1.5 inline-block h-2 w-2 rounded-full"
                                        style={{
                                          backgroundColor:
                                            bestDay?.themeColorHex || "#141B26",
                                        }}
                                      />
                                      {t.bestFit}: {t.day} {c.bestFit.dayIndex}
                                      {c.bestFit.distanceMeters !== null
                                        ? ` (${formatDistance(c.bestFit.distanceMeters)} ${t.distanceAway})`
                                        : ""}
                                    </p>
                                  )}

                                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                                    {pickLocale(
                                      locale,
                                      c.whyItFitsPt,
                                      c.whyItFitsEn
                                    )}
                                  </p>
                                  {c.ticketTipPt && (
                                    <p className="mt-2 text-xs font-medium text-[var(--ink-primary)]">
                                      {pickLocale(
                                        locale,
                                        c.ticketTipPt,
                                        c.ticketTipEn
                                      )}
                                    </p>
                                  )}

                                  <div className="mt-5 flex flex-wrap gap-2">
                                    {isAdded ? (
                                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#156F52]/12 px-4 py-2 text-xs font-semibold text-[#156F52]">
                                        <Check className="h-3.5 w-3.5" />
                                        {t.addedLabel}
                                      </span>
                                    ) : (
                                      <>
                                        {c.bestFit.dayId && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleAddCandidate(
                                                c,
                                                c.bestFit.dayId
                                              )
                                            }
                                            className="rounded-full bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#243044]"
                                          >
                                            {t.addToDay} {c.bestFit.dayIndex}
                                          </button>
                                        )}
                                        {days.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openParallelPicker(
                                                `${msg.id}-${c.name}`,
                                                c.bestFit.dayId
                                              )
                                            }
                                            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                                              parallelPickerKey ===
                                              `${msg.id}-${c.name}`
                                                ? "border-[var(--accent-garnet)] bg-[var(--accent-garnet)] text-white"
                                                : "border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                                            }`}
                                          >
                                            <GitFork className="h-3.5 w-3.5" />
                                            {t.addAsAlternative}
                                          </button>
                                        )}
                                        {onAddPlace && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleChooseAnotherDay(c)
                                            }
                                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
                                          >
                                            <CalendarDays className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                                            {t.chooseAnotherDay}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAddCandidate(c, null)
                                          }
                                          className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                                        >
                                          {t.addToPool}
                                        </button>
                                      </>
                                    )}
                                  </div>

                                  {!isAdded &&
                                    parallelPickerKey ===
                                      `${msg.id}-${c.name}` && (
                                      <div className="mt-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                                            <GitFork className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                                            {t.chooseParallelStopPrompt}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setParallelPickerKey(null)
                                            }
                                            className="rounded-full p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
                                            aria-label={t.cancel}
                                          >
                                            <X className="h-3.5 w-3.5" />
                                          </button>
                                        </div>

                                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                                          {days.map((d) => {
                                            const active =
                                              d.id === parallelDayId;
                                            return (
                                              <button
                                                key={d.id}
                                                type="button"
                                                onClick={() =>
                                                  setParallelDayId(d.id)
                                                }
                                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                                  active
                                                    ? "bg-[var(--ink-primary)] text-white"
                                                    : "border border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                                }`}
                                              >
                                                <span
                                                  className="h-2 w-2 rounded-full"
                                                  style={{
                                                    backgroundColor:
                                                      d.themeColorHex,
                                                  }}
                                                />
                                                {t.day} {d.dayIndex}
                                              </button>
                                            );
                                          })}
                                        </div>

                                        <div className="mt-2.5 space-y-1.5">
                                          {stops
                                            .filter(
                                              (s) => s.dayId === parallelDayId
                                            )
                                            .sort((a, b) =>
                                              a.sortOrder !== b.sortOrder
                                                ? a.sortOrder - b.sortOrder
                                                : a.plannedStart.localeCompare(
                                                    b.plannedStart
                                                  )
                                            )
                                            .map((target) => (
                                              <button
                                                key={target.id}
                                                type="button"
                                                disabled={addingParallel}
                                                onClick={() =>
                                                  handleAddAsParallel(c, target)
                                                }
                                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-2 text-left text-xs transition-colors hover:border-[var(--ink-primary)] disabled:opacity-50"
                                              >
                                                <span className="flex min-w-0 items-center gap-2">
                                                  <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-secondary)]">
                                                    {target.plannedStart ||
                                                      "--:--"}
                                                  </span>
                                                  <span className="truncate font-medium text-[var(--ink-primary)]">
                                                    {localizeVenueName(
                                                      target.name,
                                                      locale
                                                    )}
                                                  </span>
                                                </span>
                                                <span className="shrink-0 rounded-full bg-[var(--bg-stone)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                                                  {target.optionKey === "a"
                                                    ? optA.label
                                                    : target.optionKey === "b"
                                                    ? optB.label
                                                    : t.wholeGroup}
                                                </span>
                                              </button>
                                            ))}
                                        </div>
                                      </div>
                                    )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}

                      {msgFollowUps.length > 0 && !loading && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {msgFollowUps.map((followUp) => (
                            <button
                              key={followUp}
                              type="button"
                              onClick={() => void sendGuideMessage(followUp)}
                              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-left text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-white hover:text-[var(--ink-primary)]"
                            >
                              {followUp}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {loading && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse text-[var(--accent-brass)]" />
                    <span>{t.guideThinking}</span>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            )}

            {error && (
              <p className="mt-4 text-xs font-medium text-[#8E1B2E]">{error}</p>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleFormSubmit}
            className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/45 px-6 py-4 sm:px-7"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendGuideMessage(prompt);
                  }
                }}
                placeholder={t.guidePlaceholder}
                aria-label={t.localGuideTitle}
                className="max-h-36 min-h-[72px] flex-1 resize-none rounded-xl border border-[var(--border-hairline)] bg-white px-4 py-3 text-sm leading-relaxed text-[var(--ink-primary)] outline-none transition-colors focus:border-[var(--ink-primary)]"
              />
              <button
                type="submit"
                disabled={loading || prompt.trim().length < 2}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#243044] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4 text-[#E6C27A]" />
                {t.guideSend}
              </button>
            </div>

            <div className="mt-4 flex justify-end border-t border-[var(--border-hairline)] pt-3.5">
              <button
                type="button"
                onClick={handleFullPlan}
                disabled={planningFull}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] disabled:opacity-50"
              >
                <Compass className="h-3.5 w-3.5" />
                {planningFull ? t.generatingPlan : t.generatePlan}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
