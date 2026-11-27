"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  CloudOff,
  Compass,
  ExternalLink,
  Footprints,
  GitFork,
  GitMerge,
  Info,
  Lock,
  LockOpen,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Share2,
  Sparkles,
  Sunset,
  Ticket,
  TrainFront,
  Users,
} from "lucide-react";
import type { DayRow, FullTripPayload, StopRow } from "@/lib/types";
import {
  computeDayOptionCost,
  computeTripOptionRawCost,
  dayHasFork,
  filterStopsForOption,
  formatEur,
  getOptionMeta,
  groupDayIntoSegments,
  type OptionFilter,
} from "@/lib/costs";
import {
  dictionary,
  formatShortDate,
  pickLocale,
  type Locale,
} from "@/lib/i18n";
import {
  getDayChapterPlace,
  getDayHeroMedia,
  getStopEditorialMedia,
  localizeVenueName,
} from "@/lib/media";
import {
  buildFullDayRouteUrl,
  buildNavigateUrl,
  describeLegConnection,
  detectDefaultMapProvider,
  preferredTravelMode,
  type MapProvider,
} from "@/lib/maps";
import { loadTripOffline, saveTripOffline } from "@/lib/offline-db";
import {
  WeatherIcon,
  formatTemp,
  isWeatherSensitiveCode,
} from "./WeatherIcon";
import { TripMap } from "./TripMap";
import { PassesDrawer } from "./PassesDrawer";
import { GroupBoard } from "./GroupBoard";
import { DiscoverAiPanel } from "./DiscoverAiPanel";
import { PinModal } from "./PinModal";
import { AddStopModal } from "./AddStopModal";

interface TripWorkspaceProps {
  initialData: FullTripPayload;
  initialDayParam?: string;
  initialTabParam?: string;
}

type ActiveTab = "itinerary" | "group" | "passes" | "discover";

function parseMinutes(hhmm: string): number | null {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function TripWorkspace({
  initialData,
  initialDayParam,
  initialTabParam,
}: TripWorkspaceProps) {
  const [data, setData] = useState<FullTripPayload>(initialData);
  const [locale, setLocale] = useState<Locale>(
    initialData.trip.defaultLocale === "en" ? "en" : "pt-PT"
  );

  const resolvedInitialDay = useMemo(() => {
    if (initialDayParam === "all") return "all";
    if (
      initialDayParam &&
      initialData.days.some((d) => d.id === initialDayParam)
    ) {
      return initialDayParam;
    }
    return initialData.days[0]?.id ?? "all";
  }, [initialDayParam, initialData.days]);

  const resolvedInitialTab = useMemo<ActiveTab>(() => {
    if (
      initialTabParam === "group" ||
      initialTabParam === "passes" ||
      initialTabParam === "discover" ||
      initialTabParam === "itinerary"
    ) {
      return initialTabParam;
    }
    return "itinerary";
  }, [initialTabParam]);

  const [selectedDayId, setSelectedDayId] = useState<string | "all">(
    resolvedInitialDay
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>(resolvedInitialTab);
  const [activeOption, setActiveOption] = useState<OptionFilter>("compare");
  const [mapProvider, setMapProvider] = useState<MapProvider>("google");
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  const [isOffline, setIsOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [showPinModal, setShowPinModal] = useState(false);
  const [showAddStop, setShowAddStop] = useState(false);
  const [editingStop, setEditingStop] = useState<StopRow | null>(null);

  const [editingOptions, setEditingOptions] = useState(false);
  const [optDraftA, setOptDraftA] = useState("");
  const [optDraftB, setOptDraftB] = useState("");
  const [savingOptions, setSavingOptions] = useState(false);

  const [reoptimizing, setReoptimizing] = useState(false);
  const [aiBannerMsg, setAiBannerMsg] = useState<string | null>(null);

  const t = dictionary[locale];
  const stay = data.stays[0] ?? null;
  const itineraryOptions = data.itineraryOptions ?? [];

  const hasParallelOptions = useMemo(
    () =>
      data.stops.some(
        (s) => s.dayId !== null && (s.optionKey === "a" || s.optionKey === "b")
      ),
    [data.stops]
  );

  const optA = useMemo(
    () => getOptionMeta(itineraryOptions, "a", locale),
    [itineraryOptions, locale]
  );
  const optB = useMemo(
    () => getOptionMeta(itineraryOptions, "b", locale),
    [itineraryOptions, locale]
  );

  useEffect(() => {
    const savedLocale = window.localStorage.getItem("rumo_locale");
    if (savedLocale === "pt-PT" || savedLocale === "en") {
      setLocale(savedLocale);
    }
    const savedMap = window.localStorage.getItem("rumo_map_provider");
    if (savedMap === "apple" || savedMap === "google") {
      setMapProvider(savedMap);
    } else {
      setMapProvider(detectDefaultMapProvider());
    }

    const params = new URLSearchParams(window.location.search);
    const urlOpt = params.get("opt");
    const savedOpt = window.localStorage.getItem(
      `rumo_opt_${initialData.trip.slug}`
    );
    if (urlOpt === "a" || urlOpt === "b" || urlOpt === "compare") {
      setActiveOption(urlOpt);
      window.localStorage.setItem(`rumo_opt_${initialData.trip.slug}`, urlOpt);
    } else if (
      savedOpt === "a" ||
      savedOpt === "b" ||
      savedOpt === "compare"
    ) {
      setActiveOption(savedOpt);
    }

    saveTripOffline(initialData);

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    setIsOffline(!navigator.onLine);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [initialData]);

  const switchOption = (next: OptionFilter) => {
    setActiveOption(next);
    window.localStorage.setItem(`rumo_opt_${data.trip.slug}`, next);
  };

  const toggleLocale = (next: Locale) => {
    setLocale(next);
    window.localStorage.setItem("rumo_locale", next);
  };

  const toggleMapProvider = () => {
    const next: MapProvider = mapProvider === "apple" ? "google" : "apple";
    setMapProvider(next);
    window.localStorage.setItem("rumo_map_provider", next);
  };

  const refreshTrip = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const fresh = (await res.json()) as FullTripPayload;
        setData(fresh);
        saveTripOffline(fresh);
        setIsOffline(false);
      }
    } catch {
      setIsOffline(true);
      const cached = await loadTripOffline(data.trip.slug);
      if (cached) setData(cached);
    } finally {
      setSyncing(false);
    }
  }, [data.trip.slug]);

  async function handleLogoutOrganizer() {
    await fetch(`/api/trips/${data.trip.slug}/auth`, { method: "DELETE" });
    await refreshTrip();
  }

  async function handleToggleLock(stop: StopRow) {
    if (!data.isOrganizer) return;
    await fetch(`/api/trips/${data.trip.slug}/stops/${stop.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isLocked: !stop.isLocked }),
    });
    await refreshTrip();
  }

  async function handleSaveOptionNames(e: React.FormEvent) {
    e.preventDefault();
    if (!optDraftA.trim() || !optDraftB.trim()) return;
    setSavingOptions(true);
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          options: [
            {
              key: "a",
              labelPt: locale === "pt-PT" ? optDraftA.trim() : optA.row?.labelPt || optDraftA.trim(),
              labelEn: locale === "en" ? optDraftA.trim() : optA.row?.labelEn || optDraftA.trim(),
            },
            {
              key: "b",
              labelPt: locale === "pt-PT" ? optDraftB.trim() : optB.row?.labelPt || optDraftB.trim(),
              labelEn: locale === "en" ? optDraftB.trim() : optB.row?.labelEn || optDraftB.trim(),
            },
          ],
        }),
      });
      if (res.ok) {
        setEditingOptions(false);
        await refreshTrip();
      }
    } finally {
      setSavingOptions(false);
    }
  }

  async function handleReoptimizeDay() {
    if (selectedDayId === "all") return;
    setReoptimizing(true);
    setAiBannerMsg(null);
    try {
      const res = await fetch(
        `/api/trips/${data.trip.slug}/ai/reoptimize-day`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dayId: selectedDayId, locale }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setAiBannerMsg(json.error || t.aiOfflineHint);
      } else {
        setAiBannerMsg(
          pickLocale(locale, json.rationalePt, json.rationaleEn) ||
            (locale === "pt-PT"
              ? "Horários ajustados."
              : "Schedule adjusted.")
        );
        await refreshTrip();
      }
    } catch {
      setAiBannerMsg(t.aiOfflineHint);
    } finally {
      setReoptimizing(false);
    }
  }

  function handleShare() {
    const url = window.location.href;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  const activeDay =
    selectedDayId === "all"
      ? null
      : data.days.find((d) => d.id === selectedDayId) ?? null;

  const activeCluster = useMemo(() => {
    if (!activeDay) return null;
    return data.clusters.find((c) => c.dayId === activeDay.id) ?? null;
  }, [activeDay, data.clusters]);

  const rawVisibleStops = useMemo(() => {
    if (selectedDayId === "all") {
      return data.stops.filter((s) => s.dayId !== null);
    }
    return data.stops.filter((s) => s.dayId === selectedDayId);
  }, [data.stops, selectedDayId]);

  const visibleStops = useMemo(
    () =>
      hasParallelOptions
        ? filterStopsForOption(rawVisibleStops, activeOption)
        : rawVisibleStops,
    [rawVisibleStops, activeOption, hasParallelOptions]
  );

  const navStopsForRoute = useMemo(
    () =>
      hasParallelOptions && activeOption === "compare"
        ? filterStopsForOption(rawVisibleStops, "a")
        : visibleStops,
    [rawVisibleStops, visibleStops, activeOption, hasParallelOptions]
  );

  const poolStops = useMemo(
    () => data.stops.filter((s) => s.dayId === null),
    [data.stops]
  );

  const weatherByDate = useMemo(
    () => new Map(data.weather.map((w) => [w.date, w])),
    [data.weather]
  );

  const activeWeather = activeDay ? weatherByDate.get(activeDay.date) : null;

  const relevantAlerts = useMemo(() => {
    if (selectedDayId === "all") return data.alerts;
    return data.alerts.filter(
      (a) => a.dayId === null || a.dayId === selectedDayId
    );
  }, [data.alerts, selectedDayId]);

  const firstStopOfDay = navStopsForRoute[0] ?? null;
  const startDayMode =
    stay && firstStopOfDay
      ? preferredTravelMode(
          stay.lat,
          stay.lng,
          firstStopOfDay.lat,
          firstStopOfDay.lng
        )
      : "transit";
  const startDayUrl = firstStopOfDay
    ? buildNavigateUrl(
        mapProvider,
        firstStopOfDay.lat,
        firstStopOfDay.lng,
        startDayMode,
        stay ? { lat: stay.lat, lng: stay.lng } : null
      )
    : null;
  const fullDayRouteUrl = buildFullDayRouteUrl(stay, navStopsForRoute);

  const openSuggestionsCount = data.suggestions.filter(
    (s) => s.status === "open"
  ).length;

  const heroMedia = getDayHeroMedia(activeDay?.dayIndex ?? null);
  const activeShortDate = activeDay
    ? formatShortDate(activeDay.date, locale)
    : null;

  // Cost aggregations
  const tripRawCostA = useMemo(
    () => computeTripOptionRawCost(data.stops, "a"),
    [data.stops]
  );
  const tripRawCostB = useMemo(
    () => computeTripOptionRawCost(data.stops, "b"),
    [data.stops]
  );
  const activeDayStopsAll = useMemo(
    () =>
      activeDay ? data.stops.filter((s) => s.dayId === activeDay.id) : [],
    [activeDay, data.stops]
  );
  const activeDayCostA = useMemo(
    () => computeDayOptionCost(activeDayStopsAll, "a"),
    [activeDayStopsAll]
  );
  const activeDayCostB = useMemo(
    () => computeDayOptionCost(activeDayStopsAll, "b"),
    [activeDayStopsAll]
  );
  const activeDaySplits = useMemo(
    () => dayHasFork(activeDayStopsAll),
    [activeDayStopsAll]
  );

  const groupedDaysForRender: { day: DayRow; allDayStops: StopRow[] }[] =
    useMemo(() => {
      if (activeDay) {
        return [{ day: activeDay, allDayStops: activeDayStopsAll }];
      }
      return data.days.map((day) => ({
        day,
        allDayStops: data.stops.filter((s) => s.dayId === day.id),
      }));
    }, [activeDay, activeDayStopsAll, data.days, data.stops]);

  function renderStopCard(
    stop: StopRow,
    stationBadge: string,
    day: DayRow,
    prevPoint: { lat: number; lng: number } | null,
    compactFork = false
  ) {
    const rawMedia = compactFork ? null : getStopEditorialMedia(stop);
    const media =
      selectedDayId !== "all" && rawMedia?.src === heroMedia.src
        ? null
        : rawMedia;
    const displayName = localizeVenueName(stop.name, locale);
    const lineColor = day.themeColorHex || "#8E1B2E";
    const stopWeather = weatherByDate.get(day.date) ?? null;
    const weatherSensitive =
      !stop.isIndoor &&
      stopWeather &&
      (stopWeather.tempMin <= 0 ||
        isWeatherSensitiveCode(stopWeather.weatherCode));
    const isSelected = selectedStopId === stop.id;
    const legMode = prevPoint
      ? preferredTravelMode(prevPoint.lat, prevPoint.lng, stop.lat, stop.lng)
      : "transit";
    const navUrl = buildNavigateUrl(
      mapProvider,
      stop.lat,
      stop.lng,
      legMode,
      prevPoint
    );

    const bookingLabel =
      stop.bookingStatus === "required_online"
        ? t.bookingRequired
        : stop.bookingStatus === "recommended_online"
        ? t.bookingRecommended
        : stop.bookingStatus === "on_site"
        ? t.bookingOnSite
        : t.bookingFree;

    const priceText = pickLocale(locale, stop.priceInfoPt, stop.priceInfoEn);
    const hoursText = pickLocale(
      locale,
      stop.openingHoursNotePt,
      stop.openingHoursNoteEn
    );
    const storyText = pickLocale(locale, stop.notesPt, stop.notesEn);
    const optionBadgeLabel =
      !compactFork && stop.optionKey
        ? stop.optionKey === "a"
          ? optA.label
          : optB.label
        : null;

    if (media) {
      return (
        <article
          key={stop.id}
          onMouseEnter={() => setHoveredStopId(stop.id)}
          onMouseLeave={() => setHoveredStopId(null)}
          onClick={() => setSelectedStopId(stop.id)}
          className={`group cursor-pointer overflow-hidden rounded-3xl border bg-[var(--bg-surface)] transition-all ${
            isSelected
              ? "border-[var(--ink-primary)] shadow-md"
              : "border-[var(--border-hairline)] hover:border-[#CFC7B8] hover:shadow-sm"
          }`}
        >
          {/* Large Editorial Photograph */}
          <div className="relative aspect-[16/10] overflow-hidden bg-[var(--bg-night)]">
            <img
              src={media.src}
              alt={locale === "pt-PT" ? media.altPt : media.altEn}
              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              style={{ objectPosition: media.focalPoint }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />

            {/* Top-left Station & Time Pill */}
            <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-full bg-[#101826]/85 px-3 py-1.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                <span
                  className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
                  style={{ backgroundColor: lineColor }}
                >
                  {stationBadge}
                </span>
                <span>
                  {stop.plannedStart || "--:--"}
                  {stop.plannedEnd ? ` – ${stop.plannedEnd}` : ""}
                </span>
              </div>
              {optionBadgeLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-semibold text-[#141B26] backdrop-blur-md">
                  <GitFork className="h-3 w-3 text-[var(--accent-garnet)]" />
                  {optionBadgeLabel}
                </span>
              )}
            </div>

            {/* Organizer Controls or Fixed Anchor Indicator */}
            <div className="absolute right-4 top-4 flex items-center gap-1.5">
              {stop.isLocked && !data.isOrganizer && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#101826]/80 px-2.5 py-1 text-[11px] font-medium text-[#E6C27A] backdrop-blur-md"
                  title={t.lockedAnchor}
                >
                  <Lock className="h-3 w-3" />
                  {t.lockedAnchor}
                </span>
              )}
              {data.isOrganizer && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleLock(stop);
                    }}
                    className={`rounded-full p-2 backdrop-blur-md transition-colors ${
                      stop.isLocked
                        ? "bg-[#101826] text-[#E6C27A]"
                        : "bg-white/90 text-[var(--ink-primary)] hover:bg-white"
                    }`}
                    title={stop.isLocked ? t.unlockTime : t.lockTime}
                  >
                    {stop.isLocked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <LockOpen className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingStop(stop);
                      setShowAddStop(true);
                    }}
                    className="rounded-full bg-white/90 p-2 text-[var(--ink-primary)] backdrop-blur-md hover:bg-white"
                    title={t.editStop}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Quiet Photo Caption */}
            {(media.captionPt || media.captionEn) && (
              <p className="absolute bottom-3.5 left-4 right-4 text-xs text-white/85">
                {locale === "pt-PT" ? media.captionPt : media.captionEn}
              </p>
            )}
          </div>

          {/* Story & Wayfinding Details */}
          <div className="p-6 sm:p-7">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--ink-secondary)]">
              <span className="rounded-full bg-[var(--bg-stone)] px-2.5 py-0.5 font-semibold tabular-nums text-[var(--ink-primary)]">
                {stop.estimatedCostEur > 0
                  ? formatEur(stop.estimatedCostEur, locale)
                  : t.freeStopCost}
              </span>
              <span>{stop.isIndoor ? t.indoor : t.outdoor}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  stop.bookingStatus === "required_online"
                    ? "font-semibold text-[var(--accent-garnet)]"
                    : stop.bookingStatus === "recommended_online"
                    ? "font-medium text-[#9A580D]"
                    : ""
                }
              >
                {bookingLabel}
              </span>
              {priceText && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[var(--ink-secondary)]">
                    {priceText}
                  </span>
                </>
              )}
              {weatherSensitive && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#18649A]">
                    <WeatherIcon
                      code={stopWeather.weatherCode}
                      className="h-3.5 w-3.5"
                    />
                    {t.weatherSensitive}
                  </span>
                </>
              )}
            </div>

            <h3 className="mt-2.5 font-display text-2xl font-medium leading-snug text-[var(--ink-primary)] sm:text-[1.7rem]">
              {displayName}
            </h3>

            {hoursText && (
              <p className="mt-2 text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                {hoursText}
              </p>
            )}

            {storyText && (
              <p className="mt-2.5 max-w-[64ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                {storyText}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                <span>{stop.address}</span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {stop.externalUrl && (
                  <a
                    href={stop.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-garnet)] transition-colors hover:border-[var(--accent-garnet)] hover:bg-white"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {stop.category === "stay" ? t.stayWebsite : t.placeWebsite}
                  </a>
                )}
                <a
                  href={navUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  {t.navigateHere}
                </a>
              </div>
            </div>
          </div>
        </article>
      );
    }

    // Architectural / Walking Interlude or Compact Fork Card
    return (
      <article
        key={stop.id}
        onMouseEnter={() => setHoveredStopId(stop.id)}
        onMouseLeave={() => setHoveredStopId(null)}
        onClick={() => setSelectedStopId(stop.id)}
        className={`relative cursor-pointer rounded-2xl border transition-all ${
          compactFork ? "p-4 sm:p-5" : "p-5 sm:p-6"
        } ${
          isSelected
            ? "border-[var(--ink-primary)] bg-[var(--bg-surface)] shadow-sm"
            : compactFork
            ? "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[#CFC7B8]"
            : "border-[var(--border-hairline)] bg-[var(--bg-stone)]/60 hover:bg-[var(--bg-surface)]"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums text-white"
              style={{ backgroundColor: lineColor }}
            >
              {stationBadge}
            </span>
            <span className="font-semibold tabular-nums text-[var(--ink-primary)]">
              {stop.plannedStart || "--:--"}
              {stop.plannedEnd ? ` – ${stop.plannedEnd}` : ""}
            </span>
            <span className="rounded-full bg-[var(--bg-stone)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
              {stop.estimatedCostEur > 0
                ? formatEur(stop.estimatedCostEur, locale)
                : t.freeStopCost}
            </span>
            {optionBadgeLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)]">
                <GitFork className="h-3 w-3 text-[var(--accent-garnet)]" />
                {optionBadgeLabel}
              </span>
            )}
          </div>

          {data.isOrganizer && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleLock(stop);
                }}
                className={`rounded-full p-1.5 ${
                  stop.isLocked
                    ? "bg-[var(--ink-primary)] text-white"
                    : "bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
                title={stop.isLocked ? t.unlockTime : t.lockTime}
              >
                {stop.isLocked ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <LockOpen className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingStop(stop);
                  setShowAddStop(true);
                }}
                className="rounded-full bg-white p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                title={t.editStop}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <h3
          className={`mt-2.5 font-display font-medium leading-snug text-[var(--ink-primary)] ${
            compactFork ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"
          }`}
        >
          {displayName}
        </h3>

        {(hoursText || priceText) && (
          <p className="mt-1.5 text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
            {hoursText}
            {hoursText && priceText ? " · " : ""}
            {priceText}
          </p>
        )}

        {storyText && (
          <p className="mt-2 max-w-[64ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
            {storyText}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            <span>{stop.address}</span>
          </span>

          <div className="flex flex-wrap items-center gap-3">
            {stop.externalUrl && (
              <a
                href={stop.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-garnet)] hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                {stop.category === "stay" ? t.stayWebsite : t.placeWebsite}
              </a>
            )}
            <a
              href={navUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-garnet)]"
            >
              <ExternalLink className="h-3 w-3" />
              {t.navigateHere}
            </a>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-24 text-[var(--ink-primary)] lg:pb-16">
      {/* Top Editorial Masthead */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[#FAF8F5]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <Link
              href="/"
              className="font-display text-xl font-medium tracking-tight text-[var(--ink-primary)] hover:text-[var(--accent-garnet)]"
            >
              Rumo
            </Link>
            <span aria-hidden="true" className="text-[var(--border-hairline)]">
              /
            </span>
            <span className="truncate text-sm font-medium text-[var(--ink-secondary)]">
              {pickLocale(locale, data.trip.titlePt, data.trip.titleEn)}
            </span>
          </div>

          {/* Desktop Section Navigation */}
          <nav className="hidden items-center gap-7 lg:flex">
            {(
              [
                { id: "itinerary", label: t.itinerary },
                {
                  id: "group",
                  label: t.groupBoard,
                  badge: openSuggestionsCount,
                },
                {
                  id: "passes",
                  label: locale === "pt-PT" ? "Passes e voos" : "Passes & flights",
                },
                {
                  id: "discover",
                  label: locale === "pt-PT" ? "Descobrir" : "Discover",
                },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-14 items-center gap-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span>{item.label}</span>
                  {"badge" in item && item.badge > 0 && (
                    <span className="rounded-full bg-[var(--bg-stone)] px-1.5 py-0.2 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--accent-garnet)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-stone)]/60 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => toggleLocale("pt-PT")}
                className={`rounded-full px-2.5 py-1 ${
                  locale === "pt-PT"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                PT
              </button>
              <button
                type="button"
                onClick={() => toggleLocale("en")}
                className={`rounded-full px-2.5 py-1 ${
                  locale === "en"
                    ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleMapProvider}
              title={t.mapsApp}
              className="hidden items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] sm:inline-flex"
            >
              <Navigation className="h-3 w-3" />
              {mapProvider === "apple" ? "Apple" : "Google"}
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white p-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              title={copiedLink ? t.linkCopied : t.shareLink}
              aria-label={t.shareLink}
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-[#156F52]" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={refreshTrip}
              disabled={syncing}
              className={`${
                isOffline ? "inline-flex" : "hidden sm:inline-flex"
              } items-center justify-center rounded-full border p-2 ${
                isOffline
                  ? "border-[#E6C27A] bg-[#FFFBEB] text-[#9A580D]"
                  : "border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
              title={isOffline ? t.offlineMode : t.syncNow}
              aria-label={isOffline ? t.offlineMode : t.syncNow}
            >
              {isOffline ? (
                <CloudOff className="h-3.5 w-3.5" />
              ) : (
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                />
              )}
            </button>

            {data.isOrganizer ? (
              <button
                type="button"
                onClick={handleLogoutOrganizer}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#243044]"
                title={t.lockOrganizer}
              >
                <LockOpen className="h-3.5 w-3.5 text-[#E6C27A]" />
                <span className="hidden md:inline">{t.organizerMode}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPinModal(true)}
                className="inline-flex items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white p-2 text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                title={t.unlockOrganizer}
                aria-label={t.unlockOrganizer}
              >
                <Lock className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {activeTab === "itinerary" ? (
        <>
          {/* Immersive Chapter Hero */}
          <section className="relative overflow-hidden bg-[var(--bg-night)] text-white">
            <img
              key={heroMedia.src}
              src={heroMedia.src}
              alt={locale === "pt-PT" ? heroMedia.altPt : heroMedia.altEn}
              className="rumo-hero-photo absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: heroMedia.focalPoint }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-[#0D1420]/58 to-[#0D1420]/25" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0D1420]/75 via-[#0D1420]/25 to-transparent" />

            <div className="relative z-10 mx-auto max-w-7xl px-5 pb-9 pt-14 sm:px-8 sm:pb-12 sm:pt-20">
              <div className="max-w-3xl">
                {activeDay && activeShortDate ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium tabular-nums text-white/85 sm:text-sm">
                    <span className="inline-flex items-center gap-2 font-semibold text-white">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: activeDay.themeColorHex }}
                      />
                      {t.day} {activeDay.dayIndex} · {activeShortDate.weekday},{" "}
                      {activeShortDate.dayNum} {activeShortDate.month}
                    </span>

                    {activeWeather && (
                      <>
                        <span aria-hidden="true" className="text-white/40">
                          /
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <WeatherIcon
                            code={activeWeather.weatherCode}
                            className="h-4 w-4"
                          />
                          {formatTemp(activeWeather.tempMax)} /{" "}
                          {formatTemp(activeWeather.tempMin)}
                        </span>
                        <span aria-hidden="true" className="text-white/40">
                          /
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#E6C27A]">
                          <Sunset className="h-3.5 w-3.5" />
                          {t.sunsetAt} {activeWeather.sunset}
                        </span>
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-xs font-medium tabular-nums text-white/85 sm:text-sm">
                    {data.trip.destinationName} · {data.trip.startDate} –{" "}
                    {data.trip.endDate} · {data.trip.travelerCount}{" "}
                    {t.travelers}
                  </p>
                )}

                <h1 className="mt-2.5 font-display text-3xl font-medium leading-[1.08] text-white sm:text-4xl lg:text-5xl">
                  {activeDay
                    ? pickLocale(locale, activeDay.titlePt, activeDay.titleEn)
                    : pickLocale(locale, data.trip.titlePt, data.trip.titleEn)}
                </h1>

                <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-white/85 sm:text-base">
                  {activeDay
                    ? pickLocale(
                        locale,
                        activeDay.summaryPt,
                        activeDay.summaryEn
                      )
                    : locale === "pt-PT"
                    ? "Visão completa dos cinco capítulos em Viena, com momentos partilhados em grupo e duas opções em paralelo quando os ritmos divergem."
                    : "Complete view of all five chapters in Vienna, combining shared group highlights with two parallel route options when interests diverge."}
                </p>

                {/* Primary Day Actions */}
                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  {startDayUrl && (
                    <a
                      href={startDayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#141B26] shadow-md transition-transform hover:scale-[1.01]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      {t.startDay}
                    </a>
                  )}
                  {fullDayRouteUrl && (
                    <a
                      href={fullDayRouteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/12 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20"
                    >
                      <Route className="h-3.5 w-3.5" />
                      {t.fullRoute}
                    </a>
                  )}
                  {data.isOrganizer && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingStop(null);
                          setShowAddStop(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/12 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md hover:bg-white/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t.addStop}
                      </button>
                      {activeDay && (
                        <button
                          type="button"
                          onClick={handleReoptimizeDay}
                          disabled={reoptimizing}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#E6C27A]/50 bg-[#101826]/70 px-4 py-2.5 text-xs font-medium text-[#E6C27A] backdrop-blur-md hover:bg-[#101826] disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {reoptimizing ? t.reoptimizing : t.reoptimizeDay}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Sticky Chapter Strip with Per-Day Cost Cues */}
          <div className="sticky top-14 z-30 border-b border-[var(--border-hairline)] bg-[#FAF8F5]/95 backdrop-blur-md">
            <div className="no-scrollbar mx-auto flex max-w-7xl items-stretch gap-6 overflow-x-auto px-5 sm:px-8">
              <button
                type="button"
                onClick={() => {
                  setSelectedDayId("all");
                  setSelectedStopId(null);
                }}
                className={`relative shrink-0 py-3.5 text-left transition-colors ${
                  selectedDayId === "all"
                    ? "text-[var(--ink-primary)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <div className="text-xs font-semibold">
                  {locale === "pt-PT" ? "Visão geral" : "Overview"}
                </div>
                <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
                  {data.days.length} {t.daysCount}
                </div>
                {selectedDayId === "all" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-full bg-[var(--ink-primary)]" />
                )}
              </button>

              {data.days.map((day) => {
                const dInfo = formatShortDate(day.date, locale);
                const w = weatherByDate.get(day.date);
                const active = selectedDayId === day.id;
                const placeCue = getDayChapterPlace(day.dayIndex, locale);
                const dStops = data.stops.filter((s) => s.dayId === day.id);
                const dCostA = computeDayOptionCost(dStops, "a");
                const dCostB = computeDayOptionCost(dStops, "b");
                const costBadge =
                  activeOption === "a"
                    ? formatEur(dCostA, locale)
                    : activeOption === "b"
                    ? formatEur(dCostB, locale)
                    : Math.abs(dCostA - dCostB) > 0.05
                    ? `${formatEur(dCostA, locale)} / ${formatEur(dCostB, locale)}`
                    : formatEur(dCostA, locale);

                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => {
                      setSelectedDayId(day.id);
                      setSelectedStopId(null);
                    }}
                    className={`relative shrink-0 py-3.5 text-left transition-colors ${
                      active
                        ? "text-[var(--ink-primary)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                      <span>
                        {dInfo.weekday} {dInfo.dayNum}
                      </span>
                      {w && (
                        <span className="inline-flex items-center gap-1 font-normal text-[var(--ink-muted)]">
                          <WeatherIcon
                            code={w.weatherCode}
                            className="h-3 w-3"
                          />
                          {Math.round(w.tempMax)}°
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 max-w-[190px] truncate text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {placeCue || pickLocale(locale, day.titlePt, day.titleEn)}{" "}
                      · {costBadge}
                    </div>
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-full"
                        style={{ backgroundColor: day.themeColorHex }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Asymmetric Editorial + Atlas Layout */}
          <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-11">
            {aiBannerMsg && (
              <div className="mb-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3.5 text-sm text-[var(--ink-primary)]">
                {aiBannerMsg}
              </div>
            )}

            {/* Dynamic Route Dichotomy Switcher & Daily / Trip Cost Summary */}
            {hasParallelOptions && (
              <section className="mb-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                      <GitFork className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                      {t.routeStyleLabel}
                    </span>

                    <div className="inline-flex flex-wrap gap-1.5 rounded-2xl bg-[var(--bg-stone)]/70 p-1">
                      <button
                        type="button"
                        onClick={() => switchOption("a")}
                        className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                          activeOption === "a"
                            ? "bg-[#141B26] text-white shadow-xs"
                            : "text-[var(--ink-primary)] hover:bg-white/70"
                        }`}
                      >
                        <span>{optA.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                            activeOption === "a"
                              ? "bg-white/15 text-[#E6C27A]"
                              : "bg-white text-[var(--ink-secondary)]"
                          }`}
                        >
                          {activeDay
                            ? formatEur(activeDayCostA, locale)
                            : formatEur(
                                optA.row?.passAdjustedTotalEur ?? tripRawCostA,
                                locale
                              )}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchOption("b")}
                        className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                          activeOption === "b"
                            ? "bg-[#141B26] text-white shadow-xs"
                            : "text-[var(--ink-primary)] hover:bg-white/70"
                        }`}
                      >
                        <span>{optB.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                            activeOption === "b"
                              ? "bg-white/15 text-[#E6C27A]"
                              : "bg-white text-[var(--ink-secondary)]"
                          }`}
                        >
                          {activeDay
                            ? formatEur(activeDayCostB, locale)
                            : formatEur(
                                optB.row?.passAdjustedTotalEur ?? tripRawCostB,
                                locale
                              )}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => switchOption("compare")}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                          activeOption === "compare"
                            ? "bg-[#141B26] text-white shadow-xs"
                            : "text-[var(--ink-secondary)] hover:bg-white/70 hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {t.compareOptions}
                      </button>
                    </div>
                  </div>

                  {/* Right-hand Aggregate Cost & Organizer Rename */}
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    {activeDay ? (
                      <div className="tabular-nums text-[var(--ink-secondary)]">
                        <span className="font-medium">{t.dailyCostLabel}: </span>
                        {activeOption === "a" ? (
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatEur(activeDayCostA, locale)} {t.perPerson}
                          </strong>
                        ) : activeOption === "b" ? (
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatEur(activeDayCostB, locale)} {t.perPerson}
                          </strong>
                        ) : activeDaySplits &&
                          Math.abs(activeDayCostA - activeDayCostB) > 0.05 ? (
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatEur(activeDayCostA, locale)} ({optA.label}) ·{" "}
                            {formatEur(activeDayCostB, locale)} ({optB.label})
                          </strong>
                        ) : (
                          <strong className="font-semibold text-[var(--ink-primary)]">
                            {formatEur(activeDayCostA, locale)} {t.perPerson}
                          </strong>
                        )}
                        <span className="text-[var(--ink-muted)]">
                          {" "}
                          ·{" "}
                          {activeDaySplits ? t.excludingMeals : t.sharedDayNote}
                        </span>
                      </div>
                    ) : (
                      <div className="tabular-nums text-[var(--ink-secondary)]">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {optA.label}:{" "}
                          {formatEur(
                            optA.row?.passAdjustedTotalEur ?? tripRawCostA,
                            locale
                          )}
                        </span>
                        {optA.row?.passAdjustedTotalEur && (
                          <span className="text-[var(--ink-muted)]">
                            {" "}
                            ({formatEur(tripRawCostA, locale)}{" "}
                            {locale === "pt-PT" ? "s/ passe" : "pre-pass"})
                          </span>
                        )}
                        <span> · </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {optB.label}:{" "}
                          {formatEur(
                            optB.row?.passAdjustedTotalEur ?? tripRawCostB,
                            locale
                          )}
                        </span>
                      </div>
                    )}

                    {data.isOrganizer && (
                      <button
                        type="button"
                        onClick={() => {
                          setOptDraftA(optA.label);
                          setOptDraftB(optB.label);
                          setEditingOptions((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                      >
                        <Pencil className="h-3 w-3" />
                        {t.editOptionNames}
                      </button>
                    )}
                  </div>
                </div>

                {editingOptions && data.isOrganizer && (
                  <form
                    onSubmit={handleSaveOptionNames}
                    className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[var(--border-hairline)] pt-4"
                  >
                    <input
                      type="text"
                      required
                      value={optDraftA}
                      onChange={(e) => setOptDraftA(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                    />
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      vs.
                    </span>
                    <input
                      type="text"
                      required
                      value={optDraftB}
                      onChange={(e) => setOptDraftB(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                    />
                    <button
                      type="submit"
                      disabled={savingOptions}
                      className="rounded-lg bg-[#141B26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                    >
                      {t.saveChanges}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOptions(false)}
                      className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)]"
                    >
                      {t.cancel}
                    </button>
                  </form>
                )}
              </section>
            )}

            <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-10">
              {/* Left 7 Columns: Experiential Story & Vignettes */}
              <div className="space-y-8 lg:col-span-7">
                {/* Quiet Collapsible Field Notes */}
                {relevantAlerts.length > 0 && (
                  <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/70">
                    <button
                      type="button"
                      onClick={() => setAlertsExpanded((v) => !v)}
                      className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2.5 text-xs">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-garnet)]" />
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {locale === "pt-PT"
                            ? "Notas práticas de terreno"
                            : "Practical field notes"}
                        </span>
                        <span className="hidden truncate text-[var(--ink-secondary)] sm:inline">
                          ·{" "}
                          {pickLocale(
                            locale,
                            relevantAlerts[0].titlePt,
                            relevantAlerts[0].titleEn
                          )}
                        </span>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--ink-secondary)]">
                        {relevantAlerts.length}
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            alertsExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </span>
                    </button>

                    {alertsExpanded && (
                      <div className="space-y-3 border-t border-[var(--border-hairline)] px-5 py-4">
                        {relevantAlerts.map((alert) => (
                          <div
                            key={alert.id}
                            className="flex items-start gap-2.5 text-xs"
                          >
                            {alert.severity === "critical" ? (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
                            ) : (
                              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
                            )}
                            <div>
                              <p className="font-semibold text-[var(--ink-primary)]">
                                {pickLocale(
                                  locale,
                                  alert.titlePt,
                                  alert.titleEn
                                )}
                              </p>
                              <p className="mt-0.5 max-w-[66ch] leading-relaxed text-[var(--ink-secondary)]">
                                {pickLocale(locale, alert.bodyPt, alert.bodyEn)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* Day Chapters & Stop Vignettes */}
                {visibleStops.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--ink-secondary)]">
                    {t.noStopsDay}
                  </div>
                ) : (
                  <div className="space-y-12">
                    {groupedDaysForRender.map(({ day, allDayStops }) => {
                      if (allDayStops.length === 0) return null;
                      const dShort = formatShortDate(day.date, locale);
                      const dayWeather = weatherByDate.get(day.date);
                      const sunsetMins =
                        parseMinutes(dayWeather?.sunset || "16:04") ?? 964;
                      const dayCostA = computeDayOptionCost(allDayStops, "a");
                      const dayCostB = computeDayOptionCost(allDayStops, "b");
                      const hasForkOnDay = dayHasFork(allDayStops);

                      // COMPARE VIEW: render shared stops + side-by-side fork blocks
                      if (hasParallelOptions && activeOption === "compare") {
                        const segments = groupDayIntoSegments(allDayStops);
                        let lastSharedPoint: {
                          id: string;
                          lat: number;
                          lng: number;
                          plannedStart: string;
                        } | null = null;
                        let stepCounter = 0;

                        return (
                          <section key={day.id} className="space-y-6">
                            {selectedDayId === "all" && (
                              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                                <div>
                                  <div className="flex items-center gap-2 text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                                    <span
                                      className="h-2.5 w-2.5 rounded-full"
                                      style={{
                                        backgroundColor: day.themeColorHex,
                                      }}
                                    />
                                    <span>
                                      {t.day} {day.dayIndex} · {dShort.weekday},{" "}
                                      {dShort.dayNum} {dShort.month}
                                    </span>
                                  </div>
                                  <h2 className="mt-1 font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
                                    {pickLocale(
                                      locale,
                                      day.titlePt,
                                      day.titleEn
                                    )}
                                  </h2>
                                </div>

                                <div className="text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                                  {hasForkOnDay &&
                                  Math.abs(dayCostA - dayCostB) > 0.05
                                    ? `${optA.label}: ${formatEur(
                                        dayCostA,
                                        locale
                                      )} · ${optB.label}: ${formatEur(
                                        dayCostB,
                                        locale
                                      )}`
                                    : `${formatEur(dayCostA, locale)} ${
                                        t.perPerson
                                      }`}
                                </div>
                              </div>
                            )}

                            {segments.map((seg, segIdx) => {
                              if (seg.kind === "shared") {
                                stepCounter += 1;
                                const stop = seg.stop;
                                const originPoint = lastSharedPoint
                                  ? {
                                      id: lastSharedPoint.id,
                                      lat: lastSharedPoint.lat,
                                      lng: lastSharedPoint.lng,
                                    }
                                  : stay
                                  ? {
                                      id: "stay",
                                      lat: stay.lat,
                                      lng: stay.lng,
                                    }
                                  : null;

                                const legInfo =
                                  !seg.regroupAfterFork && originPoint
                                    ? describeLegConnection({
                                        fromId: originPoint.id,
                                        fromLat: originPoint.lat,
                                        fromLng: originPoint.lng,
                                        toId: stop.id,
                                        toLat: stop.lat,
                                        toLng: stop.lng,
                                        locale,
                                        provider: mapProvider,
                                      })
                                    : null;

                                const prevStart = lastSharedPoint
                                  ? parseMinutes(lastSharedPoint.plannedStart)
                                  : null;
                                const currStart = parseMinutes(
                                  stop.plannedStart
                                );
                                const crossedSunset =
                                  prevStart !== null &&
                                  currStart !== null &&
                                  prevStart < sunsetMins &&
                                  currStart >= sunsetMins;

                                lastSharedPoint = {
                                  id: stop.id,
                                  lat: stop.lat,
                                  lng: stop.lng,
                                  plannedStart: stop.plannedStart,
                                };

                                return (
                                  <div key={stop.id} className="space-y-4">
                                    {seg.regroupAfterFork && (
                                      <div className="flex items-center gap-2.5 pl-2">
                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#156F52]/30 bg-[#156F52]/10 px-3.5 py-1 text-xs font-semibold text-[#156F52]">
                                          <GitMerge className="h-3.5 w-3.5" />
                                          {t.regroupPoint}
                                          {stop.plannedStart
                                            ? ` · ${stop.plannedStart}`
                                            : ""}
                                        </span>
                                      </div>
                                    )}

                                    {legInfo && (
                                      <div className="flex items-center gap-3 pl-3">
                                        <span
                                          className="h-5 w-[2px] rounded-full opacity-40"
                                          style={{
                                            backgroundColor: day.themeColorHex,
                                          }}
                                        />
                                        <a
                                          href={legInfo.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                                        >
                                          {legInfo.mode === "walking" ? (
                                            <Footprints className="h-3.5 w-3.5 shrink-0 text-[#156F52]" />
                                          ) : (
                                            <TrainFront className="h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
                                          )}
                                          <span className="tabular-nums">
                                            {segIdx === 0 && stay
                                              ? `${
                                                  locale === "pt-PT"
                                                    ? "Desde o alojamento · "
                                                    : "From stay · "
                                                }${legInfo.summary}`
                                              : legInfo.summary}
                                          </span>
                                        </a>
                                      </div>
                                    )}

                                    {crossedSunset && (
                                      <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--bg-night)] px-5 py-4 text-xs text-white/90">
                                        <div className="flex items-center gap-3">
                                          <Sunset className="h-4 w-4 shrink-0 text-[#E6C27A]" />
                                          <p className="leading-relaxed">
                                            <strong className="font-semibold tabular-nums text-[#E6C27A]">
                                              {dayWeather?.sunset || "16:04"}
                                            </strong>{" "}
                                            ·{" "}
                                            {locale === "pt-PT"
                                              ? "Cai a noite em Viena. Acendem-se as luzes de Natal e os mercados noturnos."
                                              : "Night falls over Vienna. Street chandeliers and evening Advent markets light up."}
                                          </p>
                                        </div>
                                      </div>
                                    )}

                                    {renderStopCard(
                                      stop,
                                      String(stop.sortOrder || stepCounter),
                                      day,
                                      originPoint
                                        ? {
                                            lat: originPoint.lat,
                                            lng: originPoint.lng,
                                          }
                                        : null
                                    )}
                                  </div>
                                );
                              }

                              // Fork segment: render side-by-side contrasting branches
                              stepCounter += 1;
                              const forkSubtotalA = seg.a.reduce(
                                (sum, s) => sum + (s.estimatedCostEur || 0),
                                0
                              );
                              const forkSubtotalB = seg.b.reduce(
                                (sum, s) => sum + (s.estimatedCostEur || 0),
                                0
                              );
                              const branchOrigin = lastSharedPoint
                                ? {
                                    lat: lastSharedPoint.lat,
                                    lng: lastSharedPoint.lng,
                                  }
                                : stay
                                ? { lat: stay.lat, lng: stay.lng }
                                : null;

                              return (
                                <div
                                  key={`fork-${day.id}-${segIdx}`}
                                  className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/55 p-4 sm:p-5"
                                >
                                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 px-1">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                                      <GitFork className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                                      {t.parallelWindow}
                                    </span>
                                    <span className="text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                                      {optA.label}:{" "}
                                      {forkSubtotalA > 0
                                        ? `+${formatEur(forkSubtotalA, locale)}`
                                        : t.freeStopCost}{" "}
                                      · {optB.label}:{" "}
                                      {forkSubtotalB > 0
                                        ? `+${formatEur(forkSubtotalB, locale)}`
                                        : t.freeStopCost}
                                    </span>
                                  </div>

                                  <div className="grid gap-4 md:grid-cols-2">
                                    {/* Track A Column */}
                                    <div className="space-y-3">
                                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3.5 py-2">
                                        <span className="text-xs font-semibold text-[#8E1B2E]">
                                          {optA.label}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => switchOption("a")}
                                          className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                                        >
                                          {locale === "pt-PT"
                                            ? "Ver só este"
                                            : "Focus"}
                                        </button>
                                      </div>
                                      {seg.a.map((s) =>
                                        renderStopCard(
                                          s,
                                          `${s.sortOrder}A`,
                                          day,
                                          branchOrigin,
                                          true
                                        )
                                      )}
                                    </div>

                                    {/* Track B Column */}
                                    <div className="space-y-3">
                                      <div className="flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3.5 py-2">
                                        <span className="text-xs font-semibold text-[#156F52]">
                                          {optB.label}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => switchOption("b")}
                                          className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                                        >
                                          {locale === "pt-PT"
                                            ? "Ver só este"
                                            : "Focus"}
                                        </button>
                                      </div>
                                      {seg.b.map((s) =>
                                        renderStopCard(
                                          s,
                                          `${s.sortOrder}B`,
                                          day,
                                          branchOrigin,
                                          true
                                        )
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </section>
                        );
                      }

                      // SINGLE TRACK VIEW ('a' or 'b', or trip without parallel options)
                      const dayStops = hasParallelOptions
                        ? filterStopsForOption(allDayStops, activeOption)
                        : allDayStops;
                      if (dayStops.length === 0) return null;

                      const singleTrackDayCost =
                        activeOption === "b" ? dayCostB : dayCostA;

                      return (
                        <section key={day.id} className="space-y-6">
                          {selectedDayId === "all" && (
                            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                              <div>
                                <div className="flex items-center gap-2 text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                                  <span
                                    className="h-2.5 w-2.5 rounded-full"
                                    style={{
                                      backgroundColor: day.themeColorHex,
                                    }}
                                  />
                                  <span>
                                    {t.day} {day.dayIndex} · {dShort.weekday},{" "}
                                    {dShort.dayNum} {dShort.month}
                                  </span>
                                </div>
                                <h2 className="mt-1 font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
                                  {pickLocale(locale, day.titlePt, day.titleEn)}
                                </h2>
                              </div>

                              <span className="text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                                {formatEur(singleTrackDayCost, locale)}{" "}
                                {t.perPerson}
                              </span>
                            </div>
                          )}

                          {dayStops.map((stop, idx) => {
                            const prevStop = idx > 0 ? dayStops[idx - 1] : null;
                            const isRegroup =
                              Boolean(prevStop?.optionKey) && !stop.optionKey;

                            const originPoint = prevStop
                              ? {
                                  id: prevStop.id,
                                  lat: prevStop.lat,
                                  lng: prevStop.lng,
                                }
                              : stay
                              ? {
                                  id: "stay",
                                  lat: stay.lat,
                                  lng: stay.lng,
                                }
                              : null;

                            const legInfo = originPoint
                              ? describeLegConnection({
                                  fromId: originPoint.id,
                                  fromLat: originPoint.lat,
                                  fromLng: originPoint.lng,
                                  toId: stop.id,
                                  toLat: stop.lat,
                                  toLng: stop.lng,
                                  locale,
                                  provider: mapProvider,
                                })
                              : null;

                            const prevStart = prevStop
                              ? parseMinutes(prevStop.plannedStart)
                              : null;
                            const currStart = parseMinutes(stop.plannedStart);
                            const crossedSunset =
                              prevStart !== null &&
                              currStart !== null &&
                              prevStart < sunsetMins &&
                              currStart >= sunsetMins;

                            return (
                              <div key={stop.id} className="space-y-4">
                                {legInfo && (
                                  <div className="flex flex-wrap items-center gap-2.5 pl-3">
                                    <span
                                      className="h-5 w-[2px] rounded-full opacity-40"
                                      style={{
                                        backgroundColor: day.themeColorHex,
                                      }}
                                    />
                                    <a
                                      href={legInfo.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                                    >
                                      {legInfo.mode === "walking" ? (
                                        <Footprints className="h-3.5 w-3.5 shrink-0 text-[#156F52]" />
                                      ) : (
                                        <TrainFront className="h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
                                      )}
                                      <span className="tabular-nums">
                                        {idx === 0 && stay
                                          ? `${
                                              locale === "pt-PT"
                                                ? "Desde o alojamento · "
                                                : "From stay · "
                                            }${legInfo.summary}`
                                          : legInfo.summary}
                                      </span>
                                    </a>

                                    {isRegroup && (
                                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#156F52]/30 bg-[#156F52]/10 px-3 py-1 text-xs font-semibold text-[#156F52]">
                                        <GitMerge className="h-3 w-3" />
                                        {t.regroupPoint}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {crossedSunset && (
                                  <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--bg-night)] px-5 py-4 text-xs text-white/90">
                                    <div className="flex items-center gap-3">
                                      <Sunset className="h-4 w-4 shrink-0 text-[#E6C27A]" />
                                      <p className="leading-relaxed">
                                        <strong className="font-semibold tabular-nums text-[#E6C27A]">
                                          {dayWeather?.sunset || "16:04"}
                                        </strong>{" "}
                                        ·{" "}
                                        {locale === "pt-PT"
                                          ? "Cai a noite em Viena. Acendem-se as luzes de Natal e os mercados noturnos."
                                          : "Night falls over Vienna. Street chandeliers and evening Advent markets light up."}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {renderStopCard(
                                  stop,
                                  String(idx + 1),
                                  day,
                                  originPoint
                                    ? {
                                        lat: originPoint.lat,
                                        lng: originPoint.lng,
                                      }
                                    : null
                                )}
                              </div>
                            );
                          })}
                        </section>
                      );
                    })}
                  </div>
                )}

                {/* Optional Places */}
                {poolStops.length > 0 && (
                  <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Compass className="h-4 w-4 text-[var(--ink-secondary)]" />
                        <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                          {t.candidatePool}
                        </h3>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
                        {poolStops.length}{" "}
                        {locale === "pt-PT"
                          ? poolStops.length === 1
                            ? "lugar"
                            : "lugares"
                          : poolStops.length === 1
                          ? "place"
                          : "places"}
                      </span>
                    </div>
                    <div className="mt-4 divide-y divide-[var(--border-hairline)]">
                      {poolStops.map((stop) => {
                        const poolPrice = pickLocale(
                          locale,
                          stop.priceInfoPt,
                          stop.priceInfoEn
                        );
                        return (
                          <div
                            key={stop.id}
                            className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-display text-lg font-medium text-[var(--ink-primary)]">
                                  {stop.name}
                                </p>
                                {poolPrice && (
                                  <span className="rounded-full bg-[var(--bg-stone)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                                    {poolPrice}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                                {pickLocale(locale, stop.notesPt, stop.notesEn)}
                              </p>
                              {stop.externalUrl && (
                                <a
                                  href={stop.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-garnet)] hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  {t.placeWebsite}
                                </a>
                              )}
                            </div>
                            {data.isOrganizer && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStop(stop);
                                  setShowAddStop(true);
                                }}
                                className="shrink-0 rounded-full border border-[var(--border-hairline)] px-3 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                              >
                                {t.editStop}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>

              {/* Right 5 Columns: Sticky Pocket Atlas & Transit Cue */}
              <aside className="hidden lg:col-span-5 lg:sticky lg:top-[128px] lg:block lg:space-y-3">
                {activeCluster && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-xs">
                    <TrainFront
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: activeCluster.colorHex }}
                    />
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">
                        {pickLocale(
                          locale,
                          activeCluster.namePt,
                          activeCluster.nameEn
                        )}
                      </p>
                      <p className="mt-0.5 leading-relaxed text-[var(--ink-secondary)]">
                        {pickLocale(
                          locale,
                          activeCluster.transitHintPt,
                          activeCluster.transitHintEn
                        )}
                      </p>
                    </div>
                  </div>
                )}

                <div className="h-[calc(100vh-210px)] min-h-[480px] max-h-[680px] overflow-hidden rounded-3xl border border-[var(--border-hairline)] shadow-xs">
                  <TripMap
                    centerLat={data.trip.centerLat}
                    centerLng={data.trip.centerLng}
                    stay={stay}
                    days={data.days}
                    visibleStops={visibleStops}
                    selectedDayId={selectedDayId}
                    activeOption={activeOption}
                    itineraryOptions={itineraryOptions}
                    hoveredStopId={hoveredStopId}
                    selectedStopId={selectedStopId}
                    onSelectStop={(id) => setSelectedStopId(id)}
                    mapProvider={mapProvider}
                    locale={locale}
                    t={t}
                  />
                </div>
              </aside>
            </div>
          </main>
        </>
      ) : (
        <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
          {activeTab === "group" ? (
            <GroupBoard
              slug={data.trip.slug}
              centerLat={data.trip.centerLat}
              centerLng={data.trip.centerLng}
              days={data.days}
              suggestions={data.suggestions}
              isOrganizer={data.isOrganizer}
              locale={locale}
              t={t}
              onRefresh={refreshTrip}
            />
          ) : activeTab === "passes" ? (
            <PassesDrawer
              slug={data.trip.slug}
              passes={data.passes}
              itineraryOptions={itineraryOptions}
              stops={data.stops}
              stays={data.stays}
              transportLegs={data.transportLegs}
              isOrganizer={data.isOrganizer}
              locale={locale}
              t={t}
              onRefresh={refreshTrip}
            />
          ) : (
            <DiscoverAiPanel
              slug={data.trip.slug}
              tripId={data.trip.id}
              destinationName={data.trip.destinationName}
              days={data.days}
              stops={data.stops}
              isOrganizer={data.isOrganizer}
              locale={locale}
              t={t}
              onUnlockClick={() => setShowPinModal(true)}
              onRefresh={refreshTrip}
            />
          )}
        </main>
      )}

      {/* Mobile Floating Map Button (when viewing Itinerary) */}
      {activeTab === "itinerary" && !mobileMapOpen && (
        <button
          type="button"
          onClick={() => setMobileMapOpen(true)}
          className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-[var(--bg-night)] px-4 py-2.5 text-xs font-semibold text-white shadow-lg lg:hidden"
        >
          <MapIcon className="h-4 w-4 text-[#E6C27A]" />
          {locale === "pt-PT" ? "Mapa da rota" : "Route map"}
        </button>
      )}

      {/* Mobile Fullscreen Map Sheet */}
      {mobileMapOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-canvas)] lg:hidden">
          <TripMap
            centerLat={data.trip.centerLat}
            centerLng={data.trip.centerLng}
            stay={stay}
            days={data.days}
            visibleStops={visibleStops}
            selectedDayId={selectedDayId}
            activeOption={activeOption}
            itineraryOptions={itineraryOptions}
            hoveredStopId={hoveredStopId}
            selectedStopId={selectedStopId}
            onSelectStop={(id) => setSelectedStopId(id)}
            mapProvider={mapProvider}
            locale={locale}
            expanded
            onToggleExpand={() => setMobileMapOpen(false)}
            t={t}
          />
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[var(--border-hairline)] bg-[#FAF8F5]/96 px-2 py-2 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setActiveTab("itinerary")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
            activeTab === "itinerary"
              ? "text-[var(--accent-garnet)]"
              : "text-[var(--ink-secondary)]"
          }`}
        >
          <CalendarDays className="h-4 w-4" />
          {t.itinerary}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("group")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
            activeTab === "group"
              ? "text-[var(--accent-garnet)]"
              : "text-[var(--ink-secondary)]"
          }`}
        >
          <Users className="h-4 w-4" />
          {t.groupBoard}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("passes")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
            activeTab === "passes"
              ? "text-[var(--accent-garnet)]"
              : "text-[var(--ink-secondary)]"
          }`}
        >
          <Ticket className="h-4 w-4" />
          {t.passes}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("discover")}
          className={`flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-semibold ${
            activeTab === "discover"
              ? "text-[var(--accent-garnet)]"
              : "text-[var(--ink-secondary)]"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          {locale === "pt-PT" ? "Descobrir" : "Discover"}
        </button>
      </nav>

      {/* Modals */}
      {showPinModal && (
        <PinModal
          slug={data.trip.slug}
          t={t}
          onClose={() => setShowPinModal(false)}
          onUnlocked={async () => {
            setShowPinModal(false);
            await refreshTrip();
          }}
        />
      )}

      {showAddStop && (
        <AddStopModal
          slug={data.trip.slug}
          centerLat={data.trip.centerLat}
          centerLng={data.trip.centerLng}
          days={data.days}
          itineraryOptions={itineraryOptions}
          defaultDayId={
            selectedDayId === "all"
              ? data.days[0]?.id ?? null
              : selectedDayId
          }
          editStop={editingStop}
          locale={locale}
          t={t}
          onClose={() => {
            setShowAddStop(false);
            setEditingStop(null);
          }}
          onSaved={refreshTrip}
        />
      )}
    </div>
  );
}
