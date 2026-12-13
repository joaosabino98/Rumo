"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RumoLogo } from "./RumoLogo";
import {
  AlertTriangle,
  ArrowRight,
  BookCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  CloudOff,
  Compass,
  Copy,
  CornerUpRight,
  ExternalLink,
  Footprints,
  GitFork,
  GitMerge,
  Info,
  KeyRound,
  LayoutGrid,
  Lock,
  LockOpen,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Share2,
  Sparkles,
  Sunset,
  Ticket,
  TrainFront,
  Users,
  X,
} from "lucide-react";
import type { DayRow, FullTripPayload, StopRow } from "@/lib/types";
import {
  computeDayOptionCost,
  computePersonalizedTripCost,
  computeTripOptionRawCost,
  dayHasFork,
  filterStopsForOption,
  filterStopsForPrefs,
  formatEur,
  getEffectiveDayOption,
  getOptionMeta,
  groupDayIntoSegments,
  type OptionFilter,
  type TripOptionPrefs,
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
  buildPlaceMapUrl,
  describeLegConnection,
  detectDefaultMapProvider,
  preferredTravelMode,
  type MapProvider,
} from "@/lib/maps";
import { haversineMeters } from "@/lib/geo";
import { loadTripOffline, saveTripOffline } from "@/lib/offline-db";
import {
  WeatherIcon,
  formatTemp,
  isWeatherSensitiveCode,
} from "./WeatherIcon";
import { TripMap } from "./TripMap";
import { PassesDrawer } from "./PassesDrawer";
import { GroupBoard } from "./GroupBoard";
import { DiscoverAiPanel, type PlacePrefill } from "./DiscoverAiPanel";
import { PinModal } from "./PinModal";
import { CloseTripModal } from "./CloseTripModal";
import { AddStopModal } from "./AddStopModal";
import { TimeCapsule, TimeRangePicker } from "./TimeRangePicker";
import { TripOnboardingOverlay } from "./TripOnboardingOverlay";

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

function getNowInTimezone(timeZone?: string): {
  dateIso: string;
  minutes: number;
} {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const rawHour = Number(get("hour"));
    const hour = Number.isNaN(rawHour) ? now.getHours() : rawHour % 24;
    const rawMinute = Number(get("minute"));
    const minute = Number.isNaN(rawMinute) ? now.getMinutes() : rawMinute;
    if (year && month && day) {
      return {
        dateIso: `${year}-${month}-${day}`,
        minutes: hour * 60 + minute,
      };
    }
  } catch {
    // Fall back to browser local time if timezone identifier is invalid
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return {
    dateIso: `${y}-${m}-${d}`,
    minutes: now.getHours() * 60 + now.getMinutes(),
  };
}

interface ScheduleDiffItem {
  stopId: string;
  name: string;
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  isLocked: boolean;
}

interface ScheduleToastData {
  title: string;
  summary?: string;
  warning?: string;
  changes: ScheduleDiffItem[];
  isError?: boolean;
}

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const start = parseMinutes(hhmm);
  if (start === null) return "";
  const total = Math.min(23 * 60 + 55, Math.max(0, start + deltaMinutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function computeDurationMins(
  start: string,
  end: string,
  fallback: number
): number {
  const s = parseMinutes(start);
  const e = parseMinutes(end);
  if (s === null || e === null || e <= s) return fallback;
  return Math.min(480, Math.max(10, e - s));
}

function findCurrentOrNextStop(
  dayStops: StopRow[],
  nowMinutes: number
): StopRow | null {
  if (dayStops.length === 0) return null;
  const ordered = [...dayStops].sort((a, b) => {
    const aStart = parseMinutes(a.plannedStart);
    const bStart = parseMinutes(b.plannedStart);
    if (aStart !== null && bStart !== null && aStart !== bStart) {
      return aStart - bStart;
    }
    return a.sortOrder - b.sortOrder;
  });

  // 1. Event currently in progress
  for (const stop of ordered) {
    const start = parseMinutes(stop.plannedStart);
    if (start === null) continue;
    const end =
      parseMinutes(stop.plannedEnd) ??
      start + Math.max(stop.durationMinutes || 60, 15);
    if (nowMinutes >= start && nowMinutes < end) {
      return stop;
    }
  }

  // 2. Next upcoming event today
  for (const stop of ordered) {
    const start = parseMinutes(stop.plannedStart);
    if (start !== null && start >= nowMinutes) {
      return stop;
    }
  }

  // 3. All events today have ended — focus the final stop of the day
  return ordered[ordered.length - 1] ?? null;
}

function shortenStopTitle(raw: string): string {
  const cleaned = raw.split(/\s*\(/)[0]?.trim() || raw;
  return cleaned.length > 36 ? `${cleaned.slice(0, 34)}…` : cleaned;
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
  const [optionPrefs, setOptionPrefs] = useState<TripOptionPrefs>({
    defaultOption: "compare",
    dayOverrides: {},
  });
  const [travelerName, setTravelerName] = useState("");
  const [onboardingMode, setOnboardingMode] = useState<
    null | "full" | "cards_only"
  >(null);

  const [mapProvider, setMapProvider] = useState<MapProvider>("google");
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  const [isOffline, setIsOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [rotatingInvite, setRotatingInvite] = useState(false);

  const [showPinModal, setShowPinModal] = useState(false);
  const [showCloseTripModal, setShowCloseTripModal] = useState(false);
  const [showSetDatesModal, setShowSetDatesModal] = useState(false);
  const [setDatesStart, setSetDatesStart] = useState(initialData.trip.startDate || "");
  const [setDatesEnd, setSetDatesEnd] = useState(initialData.trip.endDate || "");
  const [savingDates, setSavingDates] = useState(false);
  const [setDatesError, setSetDatesError] = useState("");
  const [dismissedCloseBanner, setDismissedCloseBanner] = useState(false);
  const [showAddStop, setShowAddStop] = useState(false);
  const [editingStop, setEditingStop] = useState<StopRow | null>(null);
  const [scheduleOptionalToDayId, setScheduleOptionalToDayId] = useState<
    string | null
  >(null);
  const [addStopPrefill, setAddStopPrefill] = useState<PlacePrefill | null>(
    null
  );
  const [suggestionPrefill, setSuggestionPrefill] =
    useState<PlacePrefill | null>(null);
  const [highlightedStopId, setHighlightedStopId] = useState<string | null>(
    null
  );
  const [pendingScrollStopId, setPendingScrollStopId] = useState<string | null>(
    null
  );
  const didAutoFocusTodayRef = useRef(false);

  const [editingOptions, setEditingOptions] = useState(false);
  const [optDraftA, setOptDraftA] = useState("");
  const [optDraftB, setOptDraftB] = useState("");
  const [savingOptions, setSavingOptions] = useState(false);

  const [reoptimizing, setReoptimizing] = useState(false);
  const [scheduleToast, setScheduleToast] = useState<ScheduleToastData | null>(
    null
  );

  useEffect(() => {
    if (!scheduleToast || scheduleToast.warning || scheduleToast.isError) {
      return;
    }
    const timer = setTimeout(() => setScheduleToast(null), 11000);
    return () => clearTimeout(timer);
  }, [scheduleToast]);

  const [editingTimeStopId, setEditingTimeStopId] = useState<string | null>(
    null
  );
  const [quickStart, setQuickStart] = useState("");
  const [quickEnd, setQuickEnd] = useState("");
  const [savingQuickTime, setSavingQuickTime] = useState(false);
  const [extendingOptionMode, setExtendingOptionMode] = useState(false);
  const [extendOptionKey, setExtendOptionKey] = useState<"a" | "b">("b");
  const [extendUntil, setExtendUntil] = useState("");

  const [postponingStopId, setPostponingStopId] = useState<string | null>(null);
  const [movingStopDay, setMovingStopDay] = useState(false);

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
    const slug = initialData.trip.slug;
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

    const savedName = window.localStorage.getItem("rumo_traveler_name") || "";
    setTravelerName(savedName);

    const params = new URLSearchParams(window.location.search);
    const urlOpt = params.get("opt");
    const rawSavedPrefs = window.localStorage.getItem(`rumo_prefs_${slug}`);
    const legacyOpt = window.localStorage.getItem(`rumo_opt_${slug}`);

    let nextPrefs: TripOptionPrefs = {
      defaultOption: "compare",
      dayOverrides: {},
    };

    if (rawSavedPrefs) {
      try {
        const parsed = JSON.parse(rawSavedPrefs) as Partial<TripOptionPrefs>;
        if (
          parsed.defaultOption === "a" ||
          parsed.defaultOption === "b" ||
          parsed.defaultOption === "compare"
        ) {
          nextPrefs.defaultOption = parsed.defaultOption;
        }
        if (parsed.dayOverrides && typeof parsed.dayOverrides === "object") {
          const cleanOverrides: Record<string, OptionFilter> = {};
          for (const [k, v] of Object.entries(parsed.dayOverrides)) {
            if (v === "a" || v === "b" || v === "compare") {
              cleanOverrides[k] = v;
            }
          }
          nextPrefs.dayOverrides = cleanOverrides;
        }
      } catch {
        // ignore malformed local prefs
      }
    } else if (
      legacyOpt === "a" ||
      legacyOpt === "b" ||
      legacyOpt === "compare"
    ) {
      nextPrefs.defaultOption = legacyOpt;
    }

    if (urlOpt === "a" || urlOpt === "b" || urlOpt === "compare") {
      nextPrefs = { defaultOption: urlOpt, dayOverrides: {} };
      window.localStorage.setItem(
        `rumo_prefs_${slug}`,
        JSON.stringify(nextPrefs)
      );
    }
    setOptionPrefs(nextPrefs);

    if (
      !didAutoFocusTodayRef.current &&
      !initialDayParam &&
      resolvedInitialTab === "itinerary"
    ) {
      didAutoFocusTodayRef.current = true;
      const { dateIso, minutes } = getNowInTimezone(initialData.trip.timezone);
      const todayDay = initialData.days.find((d) => d.date === dateIso);
      if (todayDay) {
        setSelectedDayId(todayDay.id);
        const initialHasParallel = initialData.stops.some(
          (s) => s.dayId !== null && (s.optionKey === "a" || s.optionKey === "b")
        );
        const todayStops = initialHasParallel
          ? filterStopsForPrefs(initialData.stops, nextPrefs, todayDay.id)
          : initialData.stops.filter((s) => s.dayId === todayDay.id);
        const targetStop = findCurrentOrNextStop(todayStops, minutes);
        if (targetStop) {
          setSelectedStopId(targetStop.id);
          setHighlightedStopId(targetStop.id);
          setPendingScrollStopId(targetStop.id);
        }
      }
    }

    const isPrivateView = initialData.hasPrivateAccess ?? true;
    const hasForks = initialData.stops.some(
      (s) => s.dayId !== null && (s.optionKey === "a" || s.optionKey === "b")
    );
    if (isPrivateView) {
      const onboarded = window.localStorage.getItem(`rumo_onboarded_${slug}`);
      if (!savedName.trim()) {
        setOnboardingMode("full");
      } else if (!onboarded) {
        if (hasForks) {
          setOnboardingMode("cards_only");
        } else {
          window.localStorage.setItem(`rumo_onboarded_${slug}`, "1");
          setOnboardingMode(null);
        }
      }
    } else {
      setOnboardingMode(null);
      if (!urlOpt && !rawSavedPrefs && !legacyOpt) {
        setOptionPrefs({ defaultOption: "compare", dayOverrides: {} });
      }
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
  }, [initialData, initialDayParam, resolvedInitialTab]);

  function persistPrefs(next: TripOptionPrefs) {
    setOptionPrefs(next);
    window.localStorage.setItem(
      `rumo_prefs_${data.trip.slug}`,
      JSON.stringify(next)
    );
    window.localStorage.setItem(
      `rumo_opt_${data.trip.slug}`,
      next.defaultOption
    );
  }

  function switchDefaultOption(nextDefault: OptionFilter) {
    persistPrefs({
      defaultOption: nextDefault,
      dayOverrides: optionPrefs.dayOverrides,
    });
  }

  function applyDefaultToAllDays(nextDefault?: OptionFilter) {
    persistPrefs({
      defaultOption: nextDefault ?? optionPrefs.defaultOption,
      dayOverrides: {},
    });
  }

  function setDayOverride(dayId: string, nextOpt: OptionFilter) {
    const nextOverrides = { ...optionPrefs.dayOverrides };
    if (nextOpt === optionPrefs.defaultOption) {
      delete nextOverrides[dayId];
    } else {
      nextOverrides[dayId] = nextOpt;
    }
    persistPrefs({
      defaultOption: optionPrefs.defaultOption,
      dayOverrides: nextOverrides,
    });
  }

  function handleJumpToStop(stop: StopRow) {
    setActiveTab("itinerary");
    if (stop.dayId) {
      setSelectedDayId(stop.dayId);
      if (stop.optionKey === "a" || stop.optionKey === "b") {
        const effective = getEffectiveDayOption(stop.dayId, optionPrefs);
        if (effective !== "compare" && effective !== stop.optionKey) {
          setDayOverride(stop.dayId, "compare");
        }
      }
    }
    setSelectedStopId(stop.id);
    setHighlightedStopId(stop.id);
    setPendingScrollStopId(stop.id);
  }

  useEffect(() => {
    if (!pendingScrollStopId || activeTab !== "itinerary") return;
    const targetId = pendingScrollStopId;
    const raf = window.requestAnimationFrame(() => {
      const el = document.getElementById(`stop-${targetId}`);
      if (el) {
        const reduced = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        el.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "center",
        });
      }
      setPendingScrollStopId(null);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pendingScrollStopId, activeTab, selectedDayId, optionPrefs]);

  useEffect(() => {
    if (!highlightedStopId) return;
    const timer = window.setTimeout(() => {
      setHighlightedStopId(null);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [highlightedStopId]);

  function handleOnboardingComplete(name: string, chosenDefault: OptionFilter) {
    const cleaned = name.trim();
    if (cleaned) {
      window.localStorage.setItem("rumo_traveler_name", cleaned);
      setTravelerName(cleaned);
    }
    if (!window.localStorage.getItem("rumo_voter_token")) {
      const token =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `dev-${Math.random().toString(36).slice(2, 12)}`;
      window.localStorage.setItem("rumo_voter_token", token);
    }
    window.localStorage.setItem(`rumo_onboarded_${data.trip.slug}`, "1");
    persistPrefs({
      defaultOption: chosenDefault,
      dayOverrides: {},
    });
    setOnboardingMode(null);
  }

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

  // Gently pick up background-enriched stop photos if a brand-new trip was just opened
  const didBackgroundPhotoCheckRef = useRef(false);
  useEffect(() => {
    if (didBackgroundPhotoCheckRef.current) return;
    const hasUnillustratedStops =
      data.stops.length > 0 &&
      !data.stops.some((s) => (s.imageUrl || "").trim());
    if (!hasUnillustratedStops || !navigator.onLine) return;
    didBackgroundPhotoCheckRef.current = true;
    const timer = setTimeout(() => {
      void refreshTrip();
    }, 4500);
    return () => clearTimeout(timer);
  }, [data.stops, refreshTrip]);

  async function handleLogoutOrganizer() {
    await fetch(`/api/trips/${data.trip.slug}/auth`, { method: "DELETE" });
    await refreshTrip();
  }

  async function handleCopyInviteCode() {
    if (!data.trip.inviteCode) return;
    await navigator.clipboard?.writeText(data.trip.inviteCode).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  }

  async function handleRotateInviteCode() {
    setRotatingInvite(true);
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateInviteCode: true }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.inviteCode) {
          await navigator.clipboard?.writeText(json.inviteCode).catch(() => {});
          setCopiedInvite(true);
          setTimeout(() => setCopiedInvite(false), 1800);
        }
        await refreshTrip();
      }
    } finally {
      setRotatingInvite(false);
    }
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

  function openQuickTimeEditor(stop: StopRow) {
    if (!data.isOrganizer) return;
    setPostponingStopId(null);
    setExtendingOptionMode(false);
    if (editingTimeStopId === stop.id) {
      setEditingTimeStopId(null);
      return;
    }
    setEditingTimeStopId(stop.id);
    setQuickStart(stop.plannedStart || "");
    setQuickEnd(stop.plannedEnd || "");
    const baseEnd = stop.plannedEnd || addMinutesToTime(stop.plannedStart || "10:00", stop.durationMinutes || 60);
    setExtendOptionKey("b");
    setExtendUntil(baseEnd ? addMinutesToTime(baseEnd, 90) : "");
  }

  async function handleExtendStopForOption(stop: StopRow) {
    if (!data.isOrganizer || !stop.dayId) return;
    const baseStart = quickStart || stop.plannedStart;
    const baseEnd = quickEnd || stop.plannedEnd;
    if (!baseEnd || !extendUntil) return;
    const extDuration = computeDurationMins(baseEnd, extendUntil, 90);
    setSavingQuickTime(true);
    try {
      // Save any time edits made to the shared initial block first
      if (
        baseStart !== stop.plannedStart ||
        baseEnd !== stop.plannedEnd
      ) {
        await fetch(`/api/trips/${data.trip.slug}/stops/${stop.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plannedStart: baseStart,
            plannedEnd: baseEnd,
            durationMinutes: computeDurationMins(
              baseStart,
              baseEnd,
              stop.durationMinutes || 60
            ),
            isLocked: true,
          }),
        });
      }

      const suffix = locale === "pt-PT" ? "(continuação)" : "(continued)";
      const cleanBaseName = stop.name
        .replace(/\s*\((continuação|continued)\)\s*$/i, "")
        .trim();

      const res = await fetch(`/api/trips/${data.trip.slug}/stops`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dayId: stop.dayId,
          clusterId: stop.clusterId,
          optionKey: extendOptionKey,
          name: `${cleanBaseName} ${suffix}`,
          category: stop.category,
          address: stop.address,
          lat: stop.lat,
          lng: stop.lng,
          plannedStart: baseEnd,
          plannedEnd: extendUntil,
          durationMinutes: extDuration,
          isLocked: true,
          isIndoor: stop.isIndoor,
          bookingStatus: "free",
          estimatedCostEur: 0,
          priceInfoPt: "",
          priceInfoEn: "",
          openingHoursNotePt: stop.openingHoursNotePt,
          openingHoursNoteEn: stop.openingHoursNoteEn,
          notesPt:
            locale === "pt-PT"
              ? `Continuação em ${cleanBaseName} para quem fica mais tempo.`
              : stop.notesPt,
          notesEn:
            locale === "en"
              ? `Continuation at ${cleanBaseName} for those staying longer.`
              : stop.notesEn,
          externalUrl: stop.externalUrl,
          source: "user",
        }),
      });

      if (res.ok) {
        const chosenOpt = extendOptionKey === "a" ? optA.label : optB.label;
        setEditingTimeStopId(null);
        setExtendingOptionMode(false);
        await refreshTrip();
        setScheduleToast({
          title:
            locale === "pt-PT"
              ? "Continuação adicionada"
              : "Continuation added",
          summary: `${chosenOpt} · ${cleanBaseName} (${baseEnd}–${extendUntil})`,
          changes: [],
        });
      }
    } finally {
      setSavingQuickTime(false);
    }
  }

  function togglePostponePicker(stop: StopRow) {
    if (!data.isOrganizer) return;
    setEditingTimeStopId(null);
    setPostponingStopId((prev) => (prev === stop.id ? null : stop.id));
  }

  async function handlePostponeStop(stop: StopRow, targetDayId: string | null) {
    if (!data.isOrganizer) return;
    setMovingStopDay(true);
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}/stops/${stop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dayId: targetDayId,
          plannedStart: "",
          plannedEnd: "",
          isLocked: false,
        }),
      });
      if (res.ok) {
        setPostponingStopId(null);
        await refreshTrip();
        if (targetDayId) {
          const targetDay = data.days.find((d) => d.id === targetDayId);
          if (navigator.onLine) {
            void handleReoptimizeDay(targetDayId, stop.id);
          } else if (targetDay) {
            const td = formatShortDate(targetDay.date, locale);
            setScheduleToast({
              title: td.dayNum
                ? `${t.day} ${targetDay.dayIndex} · ${td.weekday} ${td.dayNum}`
                : `${t.day} ${targetDay.dayIndex}`,
              summary:
                locale === "pt-PT"
                  ? `${stop.name} passado para o Dia ${targetDay.dayIndex}.`
                  : `${stop.name} moved to Day ${targetDay.dayIndex}.`,
              changes: [],
            });
          }
        } else {
          setScheduleToast({
            title: t.candidatePool,
            summary:
              locale === "pt-PT"
                ? `${stop.name} guardado nos locais opcionais.`
                : `${stop.name} saved to optional places.`,
            changes: [],
          });
        }
      }
    } finally {
      setMovingStopDay(false);
    }
  }

  function handleQuickStartChange(stop: StopRow, nextStart: string) {
    const currentDur = computeDurationMins(
      quickStart,
      quickEnd,
      stop.durationMinutes || 60
    );
    setQuickStart(nextStart);
    if (nextStart && nextStart.includes(":")) {
      const shifted = addMinutesToTime(nextStart, currentDur);
      if (shifted) setQuickEnd(shifted);
    }
  }

  async function handleSaveQuickTime(stop: StopRow) {
    if (!data.isOrganizer) return;
    setSavingQuickTime(true);
    const hasSpecificTime = Boolean(quickStart || quickEnd);
    const nextDuration = computeDurationMins(
      quickStart,
      quickEnd,
      stop.durationMinutes || 60
    );
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}/stops/${stop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plannedStart: quickStart,
          plannedEnd: quickEnd,
          durationMinutes: nextDuration,
          isLocked: hasSpecificTime,
        }),
      });
      if (res.ok) {
        setEditingTimeStopId(null);
        await refreshTrip();
        if (stop.dayId && navigator.onLine) {
          void handleReoptimizeDay(stop.dayId, stop.id);
        }
      }
    } finally {
      setSavingQuickTime(false);
    }
  }

  async function handleUnlockQuickTime(stop: StopRow) {
    if (!data.isOrganizer) return;
    setSavingQuickTime(true);
    try {
      const res = await fetch(`/api/trips/${data.trip.slug}/stops/${stop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isLocked: false }),
      });
      if (res.ok) {
        setEditingTimeStopId(null);
        await refreshTrip();
      }
    } finally {
      setSavingQuickTime(false);
    }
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
              labelPt:
                locale === "pt-PT"
                  ? optDraftA.trim()
                  : optA.row?.labelPt || optDraftA.trim(),
              labelEn:
                locale === "en"
                  ? optDraftA.trim()
                  : optA.row?.labelEn || optDraftA.trim(),
            },
            {
              key: "b",
              labelPt:
                locale === "pt-PT"
                  ? optDraftB.trim()
                  : optB.row?.labelPt || optDraftB.trim(),
              labelEn:
                locale === "en"
                  ? optDraftB.trim()
                  : optB.row?.labelEn || optDraftB.trim(),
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

  async function handleReoptimizeDay(
    targetDayId?: string,
    anchorStopId?: string
  ) {
    const dayToOptimize = targetDayId ?? selectedDayId;
    if (!dayToOptimize || dayToOptimize === "all") return;
    setReoptimizing(true);
    setScheduleToast(null);
    try {
      const res = await fetch(
        `/api/trips/${data.trip.slug}/ai/reoptimize-day`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dayId: dayToOptimize,
            locale,
            ...(anchorStopId ? { anchorStopId } : {}),
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setScheduleToast({
          title: locale === "pt-PT" ? "Ajuste indisponível" : "Adjustment unavailable",
          summary: json.error || t.aiOfflineHint,
          changes: [],
          isError: true,
        });
      } else {
        const rationale =
          pickLocale(locale, json.rationalePt, json.rationaleEn) ||
          (locale === "pt-PT" ? "Horários ajustados." : "Schedule adjusted.");
        const conflicts: string[] =
          locale === "pt-PT" ? json.conflictsPt ?? [] : json.conflictsEn ?? [];
        const changes: ScheduleDiffItem[] = Array.isArray(json.changes)
          ? json.changes
          : [];
        setScheduleToast({
          title:
            locale === "pt-PT" ? "Itinerário ajustado" : "Schedule updated",
          summary: rationale,
          warning: conflicts[0],
          changes,
        });
        await refreshTrip();
      }
    } catch {
      setScheduleToast({
        title: locale === "pt-PT" ? "Ajuste indisponível" : "Adjustment unavailable",
        summary: t.aiOfflineHint,
        changes: [],
        isError: true,
      });
    } finally {
      setReoptimizing(false);
    }
  }

  async function handleShare() {
    const tripTitle = pickLocale(locale, data.trip.titlePt, data.trip.titleEn);
    const inviteCode = data.isOrganizer ? data.trip.inviteCode : undefined;
    const shareUrl = inviteCode
      ? `${window.location.origin}/join/${inviteCode}`
      : window.location.href;
    const shareText = inviteCode
      ? locale === "pt-PT"
        ? `Junta-te à viagem "${tripTitle}" no Rumo (código: ${inviteCode})`
        : `Join "${tripTitle}" on Rumo (code: ${inviteCode})`
      : tripTitle;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: tripTitle,
          text: shareText,
          url: shareUrl,
        });
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
        return;
      } catch {
        // User cancelled or Web Share unavailable; fall back to clipboard
      }
    }

    await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  const activeDay =
    selectedDayId === "all"
      ? null
      : data.days.find((d) => d.id === selectedDayId) ?? null;

  const activeDayEffectiveOpt: OptionFilter = activeDay
    ? getEffectiveDayOption(activeDay.id, optionPrefs)
    : optionPrefs.defaultOption;

  const activeCluster = useMemo(() => {
    if (!activeDay) return null;
    return data.clusters.find((c) => c.dayId === activeDay.id) ?? null;
  }, [activeDay, data.clusters]);

  const visibleStops = useMemo(() => {
    if (!hasParallelOptions) {
      return selectedDayId === "all"
        ? data.stops.filter((s) => s.dayId !== null)
        : data.stops.filter((s) => s.dayId === selectedDayId);
    }
    return filterStopsForPrefs(data.stops, optionPrefs, selectedDayId);
  }, [data.stops, optionPrefs, selectedDayId, hasParallelOptions]);

  const mapVisibleStops = useMemo(
    () => visibleStops.filter((s) => !s.isAnonymized),
    [visibleStops]
  );

  const navStopsForRoute = useMemo(() => {
    if (!hasParallelOptions) return mapVisibleStops;
    if (selectedDayId !== "all") {
      const dayAll = data.stops.filter(
        (s) => s.dayId === selectedDayId && !s.isAnonymized
      );
      const eff = getEffectiveDayOption(selectedDayId, optionPrefs);
      return filterStopsForOption(dayAll, eff === "compare" ? "a" : eff);
    }
    return data.stops.filter((s) => {
      if (!s.dayId || s.isAnonymized) return false;
      const eff = getEffectiveDayOption(s.dayId, optionPrefs);
      const target = eff === "compare" ? "a" : eff;
      return !s.optionKey || s.optionKey === target;
    });
  }, [data.stops, mapVisibleStops, selectedDayId, optionPrefs, hasParallelOptions]);

  const dayCentroids = useMemo(() => {
    return data.days.flatMap((day) => {
      const dayStops = data.stops.filter((s) => s.dayId === day.id);
      if (dayStops.length === 0) return [];
      const lat =
        dayStops.reduce((sum, s) => sum + s.lat, 0) / dayStops.length;
      const lng =
        dayStops.reduce((sum, s) => sum + s.lng, 0) / dayStops.length;
      return [{ day, lat, lng }];
    });
  }, [data.days, data.stops]);

  const findNearestDayForStop = useCallback(
    (stop: StopRow): DayRow | null => {
      if (dayCentroids.length === 0) return data.days[0] ?? null;
      let best: DayRow | null = null;
      let bestDist = Infinity;
      for (const entry of dayCentroids) {
        const d = haversineMeters(stop.lat, stop.lng, entry.lat, entry.lng);
        if (d < bestDist) {
          bestDist = d;
          best = entry.day;
        }
      }
      return best;
    },
    [dayCentroids, data.days]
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
  const hasPrivateAccess = data.hasPrivateAccess ?? true;
  const isPublicGuideView = !hasPrivateAccess;
  const todayIso = new Date().toISOString().slice(0, 10);
  const isFlexibleDates = Boolean(
    data.trip.datesFlexible ||
      !data.trip.startDate ||
      !data.trip.endDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.trip.endDate)
  );
  const showPostTripBanner =
    data.isOrganizer &&
    !isFlexibleDates &&
    data.trip.endDate < todayIso &&
    data.trip.status !== "archived" &&
    !dismissedCloseBanner;
  const closingNote = (data.trip.closingNote || "").trim();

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
  const personalizedCost = useMemo(
    () => computePersonalizedTripCost(data.days, data.stops, optionPrefs),
    [data.days, data.stops, optionPrefs]
  );

  const activeDayStopsAll = useMemo(
    () =>
      activeDay ? data.stops.filter((s) => s.dayId === activeDay.id) : [],
    [activeDay, data.stops]
  );

  const heroMedia = useMemo(
    () =>
      getDayHeroMedia({
        dayCoverImageUrl: activeDay?.coverImageUrl,
        dayTitlePt: activeDay?.titlePt,
        dayTitleEn: activeDay?.titleEn,
        tripCoverImageUrl: data.trip.coverImageUrl,
        tripTitlePt: data.trip.titlePt,
        tripTitleEn: data.trip.titleEn,
        dayStops: activeDayStopsAll,
        allStops: data.stops,
      }),
    [
      activeDay?.coverImageUrl,
      activeDay?.titlePt,
      activeDay?.titleEn,
      data.trip.coverImageUrl,
      data.trip.titlePt,
      data.trip.titleEn,
      activeDayStopsAll,
      data.stops,
    ]
  );
  const activeDayCostA = useMemo(
    () => computeDayOptionCost(activeDayStopsAll, "a"),
    [activeDayStopsAll]
  );
  const activeDayCostB = useMemo(
    () => computeDayOptionCost(activeDayStopsAll, "b"),
    [activeDayStopsAll]
  );
  const activeDayHasFork = useMemo(
    () => dayHasFork(activeDayStopsAll),
    [activeDayStopsAll]
  );
  const isActiveDayCustom = Boolean(
    activeDay &&
      activeDayHasFork &&
      optionPrefs.dayOverrides[activeDay.id] &&
      optionPrefs.dayOverrides[activeDay.id] !== optionPrefs.defaultOption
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

  const bannerAccentColor =
    activeDayEffectiveOpt === "a"
      ? "#8E1B2E"
      : activeDayEffectiveOpt === "b"
      ? "#156F52"
      : "#A67C2E";

  function renderStopCard(
    stop: StopRow,
    stationBadge: string,
    day: DayRow,
    prevPoint: { lat: number; lng: number } | null,
    inForkColumn = false
  ) {
    const rawMedia = getStopEditorialMedia(stop);
    const media =
      !inForkColumn &&
      selectedDayId !== "all" &&
      heroMedia &&
      rawMedia?.src === heroMedia.src
        ? null
        : rawMedia;
    const displayName = localizeVenueName(stop.name, locale);
    const trackAccent =
      stop.optionKey === "a"
        ? "#8E1B2E"
        : stop.optionKey === "b"
        ? "#156F52"
        : null;
    const lineColor = trackAccent || day.themeColorHex || "#8E1B2E";
    const stopWeather = weatherByDate.get(day.date) ?? null;
    const weatherSensitive =
      !stop.isIndoor &&
      stopWeather &&
      (stopWeather.tempMin <= 0 ||
        isWeatherSensitiveCode(stopWeather.weatherCode));
    const isSelected = selectedStopId === stop.id;
    const isHighlighted = highlightedStopId === stop.id;
    const navUrl = stop.isAnonymized
      ? null
      : buildPlaceMapUrl(mapProvider, {
          name: stop.name,
          address: stop.address,
          lat: stop.lat,
          lng: stop.lng,
          destinationName: data.trip.destinationName,
        });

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
      !inForkColumn && stop.optionKey
        ? stop.optionKey === "a"
          ? optA.label
          : optB.label
        : null;

    const singleTrackStripe =
      !inForkColumn && trackAccent
        ? stop.optionKey === "a"
          ? "border-l-4 border-l-[#8E1B2E]"
          : "border-l-4 border-l-[#156F52]"
        : "";

    const isEditingTime = data.isOrganizer && editingTimeStopId === stop.id;
    const quickTimeEditorBlock = isEditingTime ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-4 space-y-2.5"
      >
        <TimeRangePicker
          start={quickStart}
          end={quickEnd}
          fallbackDuration={stop.durationMinutes || 60}
          locale={locale}
          compact
          onStartChange={(nextStart) => handleQuickStartChange(stop, nextStart)}
          onEndChange={(nextEnd) => setQuickEnd(nextEnd)}
          onClear={() => {
            setQuickStart("");
            setQuickEnd("");
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={savingQuickTime}
              onClick={() => handleSaveQuickTime(stop)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E6C27A]" />
              {t.saveAndRearrange}
            </button>
            {stop.isLocked && (
              <button
                type="button"
                disabled={savingQuickTime}
                onClick={() => handleUnlockQuickTime(stop)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-50"
              >
                <LockOpen className="h-3 w-3" />
                {t.unlockTime}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingTimeStopId(null);
              setExtendingOptionMode(false);
            }}
            className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
            aria-label={t.cancel}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {!stop.optionKey && stop.dayId && (
          <div className="border-t border-[var(--border-hairline)]/80 pt-2.5">
            {!extendingOptionMode ? (
              <button
                type="button"
                onClick={() => {
                  const baseEnd =
                    quickEnd ||
                    stop.plannedEnd ||
                    addMinutesToTime(
                      quickStart || stop.plannedStart || "10:00",
                      stop.durationMinutes || 60
                    );
                  if (baseEnd) {
                    setExtendUntil(addMinutesToTime(baseEnd, 90));
                  }
                  setExtendingOptionMode(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-garnet)] hover:underline"
              >
                <GitFork className="h-3.5 w-3.5" />
                {t.extendForOption}
              </button>
            ) : (
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <GitFork className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                    {t.extendForOption}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExtendingOptionMode(false)}
                    className="rounded-full p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
                    aria-label={t.cancel}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(["a", "b"] as const).map((key) => {
                    const meta = key === "a" ? optA : optB;
                    const active = extendOptionKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setExtendOptionKey(key)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? key === "a"
                              ? "bg-[#8E1B2E] text-white"
                              : "bg-[#156F52] text-white"
                            : "border border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-end gap-2.5">
                  <div className="w-32">
                    <TimeCapsule
                      label={t.extendUntilLabel}
                      value={extendUntil}
                      onChange={setExtendUntil}
                      compact
                    />
                  </div>
                  <button
                    type="button"
                    disabled={
                      savingQuickTime ||
                      !(quickEnd || stop.plannedEnd) ||
                      !extendUntil
                    }
                    onClick={() => handleExtendStopForOption(stop)}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t.createContinuation}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    ) : null;

    const isPostponing = data.isOrganizer && postponingStopId === stop.id;
    const stopDay = data.days.find((d) => d.id === stop.dayId) ?? null;
    const todayIso = getNowInTimezone(data.trip.timezone).dateIso;
    const futureDays = data.days.filter(
      (d) =>
        d.id !== stop.dayId &&
        (stopDay ? d.date > stopDay.date : d.date >= todayIso)
    );
    const otherDays = data.days.filter(
      (d) => d.id !== stop.dayId && !futureDays.some((fd) => fd.id === d.id)
    );
    const postponeTargets = [...futureDays, ...otherDays];

    const postponeDayBlock = isPostponing ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
            <CornerUpRight className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
            {t.postponeTitle}
          </span>
          <button
            type="button"
            onClick={() => setPostponingStopId(null)}
            className="rounded-full p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
            aria-label={t.cancel}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {postponeTargets.map((d) => {
            const isFuture = futureDays.some((fd) => fd.id === d.id);
            const dShort = formatShortDate(d.date, locale);
            return (
              <button
                key={d.id}
                type="button"
                disabled={movingStopDay}
                onClick={() => handlePostponeStop(stop, d.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isFuture
                    ? "bg-[var(--ink-primary)] text-white hover:bg-[#243044]"
                    : "border border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: d.themeColorHex }}
                />
                {t.day} {d.dayIndex}
                {dShort.dayNum ? ` · ${dShort.weekday} ${dShort.dayNum}` : ""}
              </button>
            );
          })}
          <button
            type="button"
            disabled={movingStopDay}
            onClick={() => handlePostponeStop(stop, null)}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            {t.postponeToOptional}
          </button>
        </div>
      </div>
    ) : null;

    if (media) {
      return (
        <article
          key={stop.id}
          id={`stop-${stop.id}`}
          onMouseEnter={() => setHoveredStopId(stop.id)}
          onMouseLeave={() => setHoveredStopId(null)}
          onClick={() => setSelectedStopId(stop.id)}
          className={`group cursor-pointer overflow-hidden rounded-3xl border bg-[var(--bg-surface)] transition-all scroll-mt-28 ${singleTrackStripe} ${
            isHighlighted
              ? "border-[var(--accent-garnet)] ring-2 ring-[var(--accent-garnet)]/30 shadow-md"
              : isSelected
              ? "border-[var(--ink-primary)] shadow-md"
              : "border-[var(--border-hairline)] hover:border-[#CFC7B8] hover:shadow-sm"
          }`}
        >
          {/* Editorial Photograph */}
          <div className="relative aspect-[16/10] overflow-hidden bg-[var(--bg-night)]">
            <img
              src={media.src}
              alt={locale === "pt-PT" ? media.altPt : media.altEn}
              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              style={{ objectPosition: media.focalPoint }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/48 via-transparent to-black/20" />

            {/* Station & Time Pill (bottom-left in narrow comparison columns so it never overlaps organizer controls) */}
            <div
              className={`absolute flex flex-wrap items-center gap-2 ${
                inForkColumn ? "bottom-2.5 left-2.5 right-2.5" : "left-3.5 top-3.5"
              }`}
            >
              {data.isOrganizer ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openQuickTimeEditor(stop);
                  }}
                  title={t.editTime}
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#101826]/85 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-md transition-colors hover:bg-[#101826] sm:gap-2 sm:px-3 sm:py-1.5"
                >
                  <span
                    className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
                    style={{ backgroundColor: lineColor }}
                  >
                    {stationBadge}
                  </span>
                  <span>
                    {stop.plannedStart || "--:--"}
                    {stop.plannedEnd
                      ? inForkColumn
                        ? `–${stop.plannedEnd}`
                        : ` – ${stop.plannedEnd}`
                      : ""}
                  </span>
                  <Clock className="h-3 w-3 shrink-0 text-[#E6C27A]/90" />
                </button>
              ) : (
                <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#101826]/85 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-md sm:gap-2 sm:px-3 sm:py-1.5">
                  <span
                    className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
                    style={{ backgroundColor: lineColor }}
                  >
                    {stationBadge}
                  </span>
                  <span>
                    {stop.plannedStart || "--:--"}
                    {stop.plannedEnd
                      ? inForkColumn
                        ? `–${stop.plannedEnd}`
                        : ` – ${stop.plannedEnd}`
                      : ""}
                  </span>
                </div>
              )}
              {optionBadgeLabel && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs backdrop-blur-md"
                  style={{ backgroundColor: `${trackAccent}E6` }}
                >
                  <GitFork className="h-3 w-3" />
                  {optionBadgeLabel}
                </span>
              )}
            </div>

            {/* Organizer Controls or Fixed Anchor Indicator */}
            <div className="absolute right-3.5 top-3.5 flex items-center gap-1.5">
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
                      togglePostponePicker(stop);
                    }}
                    className={`rounded-full p-2 backdrop-blur-md transition-colors ${
                      isPostponing
                        ? "bg-[#101826] text-[#E6C27A]"
                        : "bg-white/90 text-[var(--ink-primary)] hover:bg-white"
                    }`}
                    title={t.postponeTitle}
                  >
                    <CornerUpRight className="h-3.5 w-3.5" />
                  </button>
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

            {!inForkColumn && (media.captionPt || media.captionEn) && (
              <p className="absolute bottom-3.5 left-4 right-4 text-xs text-white/85">
                {locale === "pt-PT" ? media.captionPt : media.captionEn}
              </p>
            )}
          </div>

          {/* Story & Wayfinding Details */}
          <div className={inForkColumn ? "p-4 sm:p-5" : "p-6 sm:p-7"}>
            {quickTimeEditorBlock}
            {postponeDayBlock}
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
              {priceText && !inForkColumn && (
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

            <h3
              className={`mt-2.5 font-display font-medium leading-snug text-[var(--ink-primary)] ${
                inForkColumn
                  ? "text-xl sm:text-[1.35rem]"
                  : "text-2xl sm:text-[1.7rem]"
              }`}
            >
              {displayName}
            </h3>

            {hoursText && (
              <p className="mt-1.5 text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
                {hoursText}
              </p>
            )}

            {storyText && (
              <p className="mt-2 max-w-[64ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                {storyText}
              </p>
            )}

            {!stop.isAnonymized && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3.5">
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
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--accent-garnet)] transition-colors hover:border-[var(--accent-garnet)] hover:bg-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {stop.category === "stay" ? t.stayWebsite : t.placeWebsite}
                    </a>
                  )}
                  {navUrl && (
                    <a
                      href={navUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t.navigateHere}
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </article>
      );
    }

    // Typographic Interlude or Non-Photo Fork Card
    return (
      <article
        key={stop.id}
        id={`stop-${stop.id}`}
        onMouseEnter={() => setHoveredStopId(stop.id)}
        onMouseLeave={() => setHoveredStopId(null)}
        onClick={() => setSelectedStopId(stop.id)}
        className={`relative cursor-pointer rounded-2xl border transition-all scroll-mt-28 ${singleTrackStripe} ${
          inForkColumn ? "p-4 sm:p-5" : "p-5 sm:p-6"
        } ${
          isHighlighted
            ? "border-[var(--accent-garnet)] bg-[var(--bg-surface)] ring-2 ring-[var(--accent-garnet)]/30 shadow-sm"
            : isSelected
            ? "border-[var(--ink-primary)] bg-[var(--bg-surface)] shadow-sm"
            : inForkColumn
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
            {data.isOrganizer ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openQuickTimeEditor(stop);
                }}
                title={t.editTime}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/90 px-2.5 py-0.5 font-semibold tabular-nums text-[var(--ink-primary)] ring-1 ring-[var(--border-hairline)] transition-colors hover:bg-white hover:ring-[var(--ink-primary)]"
              >
                <span>
                  {stop.plannedStart || "--:--"}
                  {stop.plannedEnd
                    ? inForkColumn
                      ? `–${stop.plannedEnd}`
                      : ` – ${stop.plannedEnd}`
                    : ""}
                </span>
                <Clock className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
              </button>
            ) : (
              <span className="whitespace-nowrap font-semibold tabular-nums text-[var(--ink-primary)]">
                {stop.plannedStart || "--:--"}
                {stop.plannedEnd
                  ? inForkColumn
                    ? `–${stop.plannedEnd}`
                    : ` – ${stop.plannedEnd}`
                  : ""}
              </span>
            )}
            <span className="rounded-full bg-[var(--bg-stone)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
              {stop.estimatedCostEur > 0
                ? formatEur(stop.estimatedCostEur, locale)
                : t.freeStopCost}
            </span>
            {optionBadgeLabel && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                style={{ backgroundColor: trackAccent || "#8E1B2E" }}
              >
                <GitFork className="h-3 w-3" />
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
                  togglePostponePicker(stop);
                }}
                className={`rounded-full p-1.5 ${
                  isPostponing
                    ? "bg-[var(--ink-primary)] text-white"
                    : "bg-white text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
                title={t.postponeTitle}
              >
                <CornerUpRight className="h-3.5 w-3.5" />
              </button>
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

        {quickTimeEditorBlock && (
          <div className="mt-3">{quickTimeEditorBlock}</div>
        )}
        {postponeDayBlock && (
          <div className="mt-3">{postponeDayBlock}</div>
        )}

        <h3
          className={`mt-2.5 font-display font-medium leading-snug text-[var(--ink-primary)] ${
            inForkColumn ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"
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

        {!stop.isAnonymized && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3.5">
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--accent-garnet)] transition-colors hover:border-[var(--accent-garnet)] hover:bg-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  {stop.category === "stay" ? t.stayWebsite : t.placeWebsite}
                </a>
              )}
              {navUrl && (
                <a
                  href={navUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] hover:bg-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  {t.navigateHere}
                </a>
              )}
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-24 text-[var(--ink-primary)] lg:pb-16">
      {/* Top Editorial Masthead */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[#FAF8F5]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="group inline-flex shrink-0 items-center transition-opacity hover:opacity-85"
            >
              <RumoLogo variant="light" size="sm" />
            </Link>
            <span aria-hidden="true" className="text-[var(--border-hairline)]">
              /
            </span>
            <span className="truncate text-sm font-medium leading-none text-[var(--ink-secondary)]">
              {pickLocale(locale, data.trip.titlePt, data.trip.titleEn)}
            </span>
          </div>

          {/* Desktop Section Navigation */}
          <nav className="hidden items-center gap-7 lg:flex">
            {(
              [
                { id: "itinerary", label: t.itinerary },
                ...(isPublicGuideView
                  ? []
                  : [
                      {
                        id: "group" as const,
                        label: t.groupBoard,
                        badge: openSuggestionsCount,
                      },
                    ]),
                {
                  id: "passes",
                  label:
                    locale === "pt-PT" ? "Passes e voos" : "Passes & flights",
                },
                {
                  id: "discover",
                  label: t.discoverAi,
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
            {data.isOrganizer && data.trip.inviteCode && (
              <div className="hidden items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-stone)]/75 p-0.5 text-xs sm:inline-flex">
                <button
                  type="button"
                  onClick={handleCopyInviteCode}
                  title={t.copyInviteCode}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)] hover:text-[var(--accent-garnet)]"
                >
                  {copiedInvite ? (
                    <Check className="h-3 w-3 text-[#156F52]" />
                  ) : (
                    <KeyRound className="h-3 w-3 text-[var(--accent-brass)]" />
                  )}
                  <span className="tracking-wider">
                    {data.trip.inviteCode.length === 6
                      ? `${data.trip.inviteCode.slice(0, 3)} ${data.trip.inviteCode.slice(3)}`
                      : data.trip.inviteCode}
                  </span>
                  <Copy className="h-2.5 w-2.5 text-[var(--ink-muted)]" />
                </button>
                <button
                  type="button"
                  onClick={handleRotateInviteCode}
                  disabled={rotatingInvite}
                  title={t.regenerateCode}
                  className="rounded-full p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${rotatingInvite ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            )}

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
              title={
                copiedLink
                  ? data.isOrganizer && data.trip.inviteCode
                    ? t.inviteLinkCopied
                    : t.linkCopied
                  : data.isOrganizer && data.trip.inviteCode
                  ? t.shareInvite
                  : t.shareLink
              }
              aria-label={
                data.isOrganizer && data.trip.inviteCode
                  ? t.shareInvite
                  : t.shareLink
              }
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

            {isPublicGuideView && (
              <span className="hidden items-center rounded-full border border-[#156F52]/25 bg-[#156F52]/10 px-2.5 py-1 text-[11px] font-semibold text-[#156F52] md:inline-flex">
                {t.publicGuideBadge}
              </span>
            )}

            {data.isOrganizer ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowCloseTripModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                  title={
                    data.trip.status === "archived"
                      ? t.manageGuideAction
                      : t.closeTripAction
                  }
                >
                  <BookCheck className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                  <span className="hidden xl:inline">
                    {data.trip.status === "archived"
                      ? t.manageGuideAction
                      : t.closeTripAction}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleLogoutOrganizer}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#243044]"
                  title={t.lockOrganizer}
                >
                  <LockOpen className="h-3.5 w-3.5 text-[#E6C27A]" />
                  <span className="hidden md:inline">{t.organizerMode}</span>
                </button>
              </>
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
          {/* Discreet Post-Trip Organizer Banner */}
          {showPostTripBanner && (
            <div className="rumo-no-print border-b border-[var(--border-hairline)] bg-[var(--bg-stone)]">
              <div className="mx-auto max-w-7xl px-5 py-3.5 sm:px-8">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start justify-between gap-3 sm:justify-start">
                    <div className="flex items-start gap-2.5">
                      <BookCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-garnet)]" />
                      <div>
                        <p className="text-xs font-semibold text-[var(--ink-primary)] sm:text-sm">
                          {t.closeTripBannerTitle}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {t.closeTripBannerBody}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedCloseBanner(true)}
                      className="shrink-0 rounded-full p-1 text-[var(--ink-secondary)] hover:bg-white/70 sm:hidden"
                      aria-label={t.close}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pl-6.5 sm:shrink-0 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => setShowCloseTripModal(true)}
                      className="rounded-full bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#243044]"
                    >
                      {t.closeTripAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedCloseBanner(true)}
                      className="hidden shrink-0 rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-white/70 sm:inline-flex"
                      aria-label={t.close}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Immersive Chapter Hero */}
          <section className="relative overflow-hidden bg-[var(--bg-night)] text-white">
            {heroMedia ? (
              <>
                <img
                  key={heroMedia.src}
                  src={heroMedia.src}
                  alt={locale === "pt-PT" ? heroMedia.altPt : heroMedia.altEn}
                  className="rumo-hero-photo absolute inset-0 h-full w-full object-cover"
                  style={{ objectPosition: heroMedia.focalPoint }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-[#0D1420]/58 to-[#0D1420]/25" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0D1420]/75 via-[#0D1420]/25 to-transparent" />
              </>
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_22%,rgba(230,194,122,0.18),transparent_52%),radial-gradient(circle_at_15%_85%,rgba(142,27,46,0.26),transparent_55%),linear-gradient(135deg,#0D1420_0%,#182236_100%)]" />
            )}

            <div className="relative z-10 mx-auto max-w-7xl px-5 pb-9 pt-14 sm:px-8 sm:pb-12 sm:pt-20">
              <div className="max-w-3xl">
                {activeDay && activeShortDate ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium tabular-nums text-white/85 sm:text-sm">
                    <span className="inline-flex items-center gap-2 font-semibold text-white">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: activeDay.themeColorHex }}
                      />
                      {t.day} {activeDay.dayIndex}
                      {activeShortDate.dayNum
                        ? ` · ${activeShortDate.weekday}, ${activeShortDate.dayNum} ${activeShortDate.month}`
                        : ""}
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
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium tabular-nums text-white/85 sm:text-sm">
                    <span>
                      {data.trip.destinationName} ·{" "}
                      {isFlexibleDates
                        ? locale === "pt-PT"
                          ? "Datas por definir"
                          : "Flexible dates"
                        : `${data.trip.startDate} – ${data.trip.endDate}`}{" "}
                      · {data.trip.travelerCount} {t.travelers}
                    </span>
                    {isFlexibleDates && data.isOrganizer && (
                      <button
                        type="button"
                        onClick={() => {
                          setSetDatesError("");
                          setShowSetDatesModal(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#E6C27A] backdrop-blur-md hover:bg-white/20"
                      >
                        <CalendarDays className="h-3 w-3" />
                        {locale === "pt-PT" ? "Definir datas" : "Set dates"}
                      </button>
                    )}
                  </div>
                )}

                <h1 className="mt-2.5 font-display text-3xl font-medium leading-[1.08] text-white sm:text-4xl lg:text-5xl">
                  {activeDay
                    ? pickLocale(locale, activeDay.titlePt, activeDay.titleEn)
                    : pickLocale(locale, data.trip.titlePt, data.trip.titleEn)}
                </h1>

                <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-white/85 sm:text-base">
                  {activeDay
                    ? pickLocale(
                        locale,
                        activeDay.summaryPt,
                        activeDay.summaryEn
                      )
                    : closingNote
                    ? closingNote
                    : locale === "pt-PT"
                    ? `${data.days.length} dias em ${data.trip.destinationName}.`
                    : `${data.days.length} days in ${data.trip.destinationName}.`}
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
                  {hasParallelOptions && (
                    <button
                      type="button"
                      onClick={() => setOnboardingMode("cards_only")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E6C27A]/45 bg-[#101826]/70 px-4 py-2.5 text-xs font-semibold text-[#E6C27A] backdrop-blur-md transition-colors hover:bg-[#101826]"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      {t.viewCardsAction}
                    </button>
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
                          onClick={() => handleReoptimizeDay()}
                          disabled={reoptimizing}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md hover:bg-white/20 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#E6C27A]" />
                          {reoptimizing ? t.reoptimizing : t.reoptimizeDay}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Sticky Chapter Strip with Split Dots & Per-Day Cost Cues */}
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
                const dayCluster = data.clusters.find(
                  (c) => c.dayId === day.id
                );
                const placeCue = getDayChapterPlace(locale, {
                  clusterNamePt: dayCluster?.namePt,
                  clusterNameEn: dayCluster?.nameEn,
                });
                const dStops = data.stops.filter((s) => s.dayId === day.id);
                const hasFork = dayHasFork(dStops);
                const dayEff = getEffectiveDayOption(day.id, optionPrefs);
                const dCostA = computeDayOptionCost(dStops, "a");
                const dCostB = computeDayOptionCost(dStops, "b");
                const costBadge =
                  dayEff === "a"
                    ? formatEur(dCostA, locale)
                    : dayEff === "b"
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
                        {dInfo.dayNum
                          ? `${dInfo.weekday} ${dInfo.dayNum}`
                          : `${t.day} ${day.dayIndex}`}
                      </span>
                      {hasFork && (
                        <span
                          className="inline-flex items-center gap-0.5"
                          title={t.parallelWindow}
                        >
                          {dayEff === "a" ? (
                            <span className="h-2 w-2 rounded-full bg-[#8E1B2E]" />
                          ) : dayEff === "b" ? (
                            <span className="h-2 w-2 rounded-full bg-[#156F52]" />
                          ) : (
                            <>
                              <span className="h-2 w-2 rounded-full bg-[#8E1B2E]" />
                              <span className="-ml-1 h-2 w-2 rounded-full bg-[#156F52] ring-1 ring-[#FAF8F5]" />
                            </>
                          )}
                        </span>
                      )}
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
                    <div className="mt-0.5 max-w-[195px] truncate text-[11px] tabular-nums text-[var(--ink-muted)]">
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
            {/* High-Visibility Route Rhythm & Per-Day Mix-and-Match Switcher */}
            {hasParallelOptions && (
              <section className="mb-6 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 shadow-2xs sm:mb-8 sm:rounded-3xl sm:p-4">
                {(() => {
                  const isDayScoped = Boolean(activeDay && activeDayHasFork);
                  const currentValue: OptionFilter = isDayScoped
                    ? activeDayEffectiveOpt
                    : optionPrefs.defaultOption;
                  const activeDotColor =
                    currentValue === "a"
                      ? "#8E1B2E"
                      : currentValue === "b"
                      ? "#156F52"
                      : "#141B26";
                  const costLabelA = formatEur(
                    isDayScoped
                      ? activeDayCostA
                      : optA.row?.passAdjustedTotalEur ?? tripRawCostA,
                    locale
                  );
                  const costLabelB = formatEur(
                    isDayScoped
                      ? activeDayCostB
                      : optB.row?.passAdjustedTotalEur ?? tripRawCostB,
                    locale
                  );
                  const handlePickOption = (next: OptionFilter) => {
                    if (isDayScoped && activeDay) {
                      setDayOverride(activeDay.id, next);
                    } else {
                      switchDefaultOption(next);
                    }
                  };

                  return (
                    <div className="space-y-3">
                      {/* Header Row: Context Title + Light Secondary Actions */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: activeDotColor }}
                          />
                          <span className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                            {isDayScoped && activeDay
                              ? `${t.routeStyleLabel} · ${t.day} ${activeDay.dayIndex}`
                              : t.routeStyleLabel}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePickOption("compare")}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                              currentValue === "compare"
                                ? "bg-[#141B26] text-white shadow-2xs"
                                : "text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                            }`}
                          >
                            {t.compareOptions}
                          </button>

                          <button
                            type="button"
                            onClick={() => setOnboardingMode("cards_only")}
                            title={t.viewCardsAction}
                            aria-label={t.viewCardsAction}
                            className="inline-flex items-center gap-1 rounded-full p-1.5 text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)] sm:px-2.5 sm:py-1"
                          >
                            <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                            <span className="hidden text-xs font-medium sm:inline">
                              {t.viewCardsAction}
                            </span>
                          </button>

                          {data.isOrganizer && (
                            <button
                              type="button"
                              onClick={() => {
                                setOptDraftA(optA.label);
                                setOptDraftB(optB.label);
                                setEditingOptions((v) => !v);
                              }}
                              title={t.editOptionNames}
                              aria-label={t.editOptionNames}
                              className={`inline-flex items-center gap-1 rounded-full p-1.5 transition-colors sm:px-2.5 sm:py-1 ${
                                editingOptions
                                  ? "bg-[var(--bg-stone)] text-[var(--ink-primary)]"
                                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                              }`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span className="hidden text-xs font-medium sm:inline">
                                {t.editOptionNames}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Symmetric 2-Column Switch (never wraps onto 2 lines on mobile) */}
                      <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-stone)]/85 p-1">
                        <button
                          type="button"
                          onClick={() => handlePickOption("a")}
                          className={`flex flex-col items-center justify-center rounded-lg px-2.5 py-2 text-center transition-all sm:flex-row sm:gap-2 ${
                            currentValue === "a"
                              ? "bg-[#8E1B2E] text-white shadow-xs"
                              : "text-[var(--ink-primary)] hover:bg-white/70"
                          }`}
                        >
                          <span className="max-w-full truncate text-xs font-semibold leading-tight">
                            {optA.label}
                          </span>
                          <span
                            className={`mt-0.5 text-[11px] font-medium tabular-nums sm:mt-0 ${
                              currentValue === "a"
                                ? "text-white/80"
                                : "text-[var(--ink-secondary)]"
                            }`}
                          >
                            {costLabelA}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePickOption("b")}
                          className={`flex flex-col items-center justify-center rounded-lg px-2.5 py-2 text-center transition-all sm:flex-row sm:gap-2 ${
                            currentValue === "b"
                              ? "bg-[#156F52] text-white shadow-xs"
                              : "text-[var(--ink-primary)] hover:bg-white/70"
                          }`}
                        >
                          <span className="max-w-full truncate text-xs font-semibold leading-tight">
                            {optB.label}
                          </span>
                          <span
                            className={`mt-0.5 text-[11px] font-medium tabular-nums sm:mt-0 ${
                              currentValue === "b"
                                ? "text-white/80"
                                : "text-[var(--ink-secondary)]"
                            }`}
                          >
                            {costLabelB}
                          </span>
                        </button>
                      </div>

                      {/* Subtle Contextual Footer (only when day differs from default, or all-days has overrides) */}
                      {isDayScoped && activeDay && isActiveDayCustom && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
                          <span className="text-[var(--ink-secondary)]">
                            {t.customDayBadge}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                switchDefaultOption(activeDayEffectiveOpt)
                              }
                              className="font-semibold text-[var(--ink-primary)] hover:underline"
                            >
                              {t.applyToAllDays}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDayOverride(
                                  activeDay.id,
                                  optionPrefs.defaultOption
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-[#8A6218] hover:underline"
                            >
                              <RotateCcw className="h-3 w-3" />
                              {t.resetToDefault}
                            </button>
                          </div>
                        </div>
                      )}

                      {personalizedCost.hasCustomDays && !activeDay && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
                          <span className="tabular-nums text-[var(--ink-secondary)]">
                            {formatEur(personalizedCost.rawTotal, locale)} (
                            {t.rawTicketsTotal})
                          </span>
                          <button
                            type="button"
                            onClick={() => applyDefaultToAllDays()}
                            className="inline-flex items-center gap-1 font-semibold text-[#8A6218] hover:underline"
                          >
                            <RotateCcw className="h-3 w-3" />
                            {t.applyToAllDays}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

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
                      className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                    />
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      vs.
                    </span>
                    <input
                      type="text"
                      required
                      value={optDraftB}
                      onChange={(e) => setOptDraftB(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                    />
                    <button
                      type="submit"
                      disabled={savingOptions}
                      className="rounded-full bg-[#141B26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                    >
                      {t.saveChanges}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOptions(false)}
                      className="rounded-full border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)]"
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
                          {t.alerts}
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
                      const dayWeather = day.date
                        ? weatherByDate.get(day.date)
                        : undefined;
                      const sunsetMins = dayWeather?.sunset
                        ? parseMinutes(dayWeather.sunset)
                        : null;
                      const dayCostA = computeDayOptionCost(allDayStops, "a");
                      const dayCostB = computeDayOptionCost(allDayStops, "b");
                      const hasForkOnDay = dayHasFork(allDayStops);
                      const dayEff: OptionFilter = hasParallelOptions
                        ? getEffectiveDayOption(day.id, optionPrefs)
                        : "a";
                      const isDayCustom = Boolean(
                        hasForkOnDay &&
                          optionPrefs.dayOverrides[day.id] &&
                          optionPrefs.dayOverrides[day.id] !==
                            optionPrefs.defaultOption
                      );

                      const segments = groupDayIntoSegments(allDayStops);
                      let lastPoint: {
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
                                    {t.day} {day.dayIndex}
                                    {dShort.dayNum
                                      ? ` · ${dShort.weekday}, ${dShort.dayNum} ${dShort.month}`
                                      : ""}
                                  </span>
                                  {isDayCustom && (
                                    <span className="rounded-full bg-[#A67C2E]/15 px-2 py-0.2 text-[10px] font-semibold text-[#8A6218]">
                                      {t.customDayBadge}
                                    </span>
                                  )}
                                </div>
                                <h2 className="mt-1 font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
                                  {pickLocale(locale, day.titlePt, day.titleEn)}
                                </h2>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums text-[var(--ink-secondary)]">
                                {hasForkOnDay && hasParallelOptions ? (
                                  <div className="inline-flex rounded-full bg-[var(--bg-stone)] p-0.5 text-[11px]">
                                    <button
                                      type="button"
                                      onClick={() => setDayOverride(day.id, "a")}
                                      className={`rounded-full px-2.5 py-0.5 ${
                                        dayEff === "a"
                                          ? "bg-[#8E1B2E] text-white"
                                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                      }`}
                                    >
                                      A · {formatEur(dayCostA, locale)}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDayOverride(day.id, "b")}
                                      className={`rounded-full px-2.5 py-0.5 ${
                                        dayEff === "b"
                                          ? "bg-[#156F52] text-white"
                                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                      }`}
                                    >
                                      B · {formatEur(dayCostB, locale)}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDayOverride(day.id, "compare")
                                      }
                                      className={`rounded-full px-2.5 py-0.5 ${
                                        dayEff === "compare"
                                          ? "bg-[#141B26] text-white"
                                          : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                                      }`}
                                    >
                                      {t.compareOptions}
                                    </button>
                                  </div>
                                ) : (
                                  <span>
                                    {formatEur(dayCostA, locale)} {t.perPerson}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {segments.map((seg, segIdx) => {
                            if (seg.kind === "shared") {
                              stepCounter += 1;
                              const stop = seg.stop;
                              const originPoint = lastPoint
                                ? {
                                    id: lastPoint.id,
                                    lat: lastPoint.lat,
                                    lng: lastPoint.lng,
                                  }
                                : stay
                                ? {
                                    id: "stay",
                                    lat: stay.lat,
                                    lng: stay.lng,
                                  }
                                : null;

                              const legInfo =
                                (!seg.regroupAfterFork || dayEff !== "compare") &&
                                originPoint
                                  ? describeLegConnection({
                                      fromLat: originPoint.lat,
                                      fromLng: originPoint.lng,
                                      toLat: stop.lat,
                                      toLng: stop.lng,
                                      transitHint: pickLocale(
                                        locale,
                                        stop.transitHintPt || "",
                                        stop.transitHintEn || ""
                                      ),
                                      locale,
                                      provider: mapProvider,
                                    })
                                  : null;

                              const prevStart = lastPoint
                                ? parseMinutes(lastPoint.plannedStart)
                                : null;
                              const currStart = parseMinutes(stop.plannedStart);
                              const crossedSunset =
                                sunsetMins !== null &&
                                prevStart !== null &&
                                currStart !== null &&
                                prevStart < sunsetMins &&
                                currStart >= sunsetMins;

                              lastPoint = {
                                id: stop.id,
                                lat: stop.lat,
                                lng: stop.lng,
                                plannedStart: stop.plannedStart,
                              };

                              return (
                                <div key={stop.id} className="space-y-4">
                                  {seg.regroupAfterFork && hasParallelOptions && (
                                    <div className="flex flex-col items-center">
                                      {dayEff === "compare" && (
                                        <svg
                                          aria-hidden="true"
                                          viewBox="0 0 240 28"
                                          className="hidden h-7 w-60 md:block"
                                          fill="none"
                                        >
                                          <path
                                            d="M40 0 C40 16, 120 12, 120 28"
                                            stroke="#8E1B2E"
                                            strokeWidth="2"
                                            strokeDasharray="4 3"
                                          />
                                          <path
                                            d="M200 0 C200 16, 120 12, 120 28"
                                            stroke="#156F52"
                                            strokeWidth="2"
                                            strokeDasharray="4 3"
                                          />
                                        </svg>
                                      )}
                                      <div className="flex w-full items-center justify-center md:justify-center">
                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#156F52]/35 bg-[#156F52]/12 px-4 py-1.5 text-xs font-semibold text-[#156F52] shadow-2xs">
                                          <GitMerge className="h-3.5 w-3.5" />
                                          {t.regroupPoint}
                                          {stop.plannedStart
                                            ? ` · ${stop.plannedStart}`
                                            : ""}
                                        </span>
                                      </div>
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

                                  {crossedSunset && dayWeather?.sunset && (
                                    <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--bg-night)] px-5 py-4 text-xs text-white/90">
                                      <div className="flex items-center gap-3">
                                        <Sunset className="h-4 w-4 shrink-0 text-[#E6C27A]" />
                                        <p className="leading-relaxed">
                                          <strong className="font-semibold tabular-nums text-[#E6C27A]">
                                            {dayWeather.sunset}
                                          </strong>{" "}
                                          ·{" "}
                                          {locale === "pt-PT"
                                            ? "Cai a noite — acendem-se as luzes da cidade."
                                            : "Dusk falls — evening lights come on."}
                                        </p>
                                      </div>
                                    </div>
                                  )}

                                  {renderStopCard(
                                    stop,
                                    String(stepCounter),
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

                            // FORK SEGMENT
                            if (dayEff === "compare") {
                              stepCounter += 1;
                              const forkSubtotalA = seg.a.reduce(
                                (sum, s) => sum + (s.estimatedCostEur || 0),
                                0
                              );
                              const forkSubtotalB = seg.b.reduce(
                                (sum, s) => sum + (s.estimatedCostEur || 0),
                                0
                              );
                              const allForkStops = [...seg.a, ...seg.b];
                              const forkStarts = allForkStops
                                .map((s) => s.plannedStart)
                                .filter(Boolean)
                                .sort();
                              const forkEnds = allForkStops
                                .map((s) => s.plannedEnd)
                                .filter(Boolean)
                                .sort();
                              const forkTimeRange =
                                forkStarts.length > 0
                                  ? forkEnds.length > 0
                                    ? `${forkStarts[0]} – ${forkEnds[forkEnds.length - 1]}`
                                    : forkStarts[0]
                                  : "";
                              const branchOrigin = lastPoint
                                ? {
                                    lat: lastPoint.lat,
                                    lng: lastPoint.lng,
                                  }
                                : stay
                                ? { lat: stay.lat, lng: stay.lng }
                                : null;

                              return (
                                <div
                                  key={`fork-${day.id}-${segIdx}`}
                                  className="space-y-3"
                                >
                                  {/* Editorial Split Divider with Time Window */}
                                  <div className="flex items-center gap-3 py-1">
                                    <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] shadow-2xs">
                                      <GitFork className="h-3 w-3 text-[var(--accent-brass)]" />
                                      <span>{t.parallelWindow}</span>
                                      {forkTimeRange && (
                                        <span className="tabular-nums text-[var(--ink-secondary)]">
                                          · {forkTimeRange}
                                        </span>
                                      )}
                                    </span>
                                    <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                                  </div>

                                  {/* Mobile: horizontal snap carousel with peek; Desktop: 2-column grid */}
                                  <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:px-0 md:pb-0">
                                    {/* Track A Column */}
                                    <div className="w-[86%] shrink-0 snap-start space-y-3 rounded-2xl border border-[#8E1B2E]/20 bg-[#8E1B2E]/[0.03] p-3 sm:rounded-3xl sm:p-3.5 md:w-auto">
                                      <div className="space-y-1.5 px-1">
                                        <div className="flex items-center gap-2">
                                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#8E1B2E]" />
                                          <span className="text-xs font-bold leading-snug text-[#8E1B2E]">
                                            {optA.label}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                                            {forkSubtotalA > 0
                                              ? `+${formatEur(forkSubtotalA, locale)}`
                                              : t.freeStopCost}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDayOverride(day.id, "a")
                                            }
                                            className="shrink-0 rounded-full bg-[#8E1B2E] px-2.5 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                                          >
                                            {t.chooseForToday}
                                          </button>
                                        </div>
                                      </div>

                                      {seg.a.length > 0 ? (
                                        seg.a.map((s) =>
                                          renderStopCard(
                                            s,
                                            `${s.sortOrder}A`,
                                            day,
                                            branchOrigin,
                                            true
                                          )
                                        )
                                      ) : (
                                        <p className="rounded-2xl border border-dashed border-[#8E1B2E]/25 bg-white/70 px-3.5 py-5 text-center text-xs text-[var(--ink-secondary)]">
                                          {locale === "pt-PT"
                                            ? "Tempo livre neste horário"
                                            : "Free time in this window"}
                                        </p>
                                      )}
                                    </div>

                                    {/* Track B Column */}
                                    <div className="w-[86%] shrink-0 snap-start space-y-3 rounded-2xl border border-[#156F52]/20 bg-[#156F52]/[0.03] p-3 sm:rounded-3xl sm:p-3.5 md:w-auto">
                                      <div className="space-y-1.5 px-1">
                                        <div className="flex items-center gap-2">
                                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#156F52]" />
                                          <span className="text-xs font-bold leading-snug text-[#156F52]">
                                            {optB.label}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                                            {forkSubtotalB > 0
                                              ? `+${formatEur(forkSubtotalB, locale)}`
                                              : t.freeStopCost}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDayOverride(day.id, "b")
                                            }
                                            className="shrink-0 rounded-full bg-[#156F52] px-2.5 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                                          >
                                            {t.chooseForToday}
                                          </button>
                                        </div>
                                      </div>

                                      {seg.b.length > 0 ? (
                                        seg.b.map((s) =>
                                          renderStopCard(
                                            s,
                                            `${s.sortOrder}B`,
                                            day,
                                            branchOrigin,
                                            true
                                          )
                                        )
                                      ) : (
                                        <p className="rounded-2xl border border-dashed border-[#156F52]/25 bg-white/70 px-3.5 py-5 text-center text-xs text-[var(--ink-secondary)]">
                                          {locale === "pt-PT"
                                            ? "Tempo livre neste horário"
                                            : "Free time in this window"}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            }

                            // SINGLE-TRACK FORK WINDOW ('a' or 'b') + "Meanwhile on the other route" peek
                            const chosenStops = dayEff === "b" ? seg.b : seg.a;
                            const otherStops = dayEff === "b" ? seg.a : seg.b;
                            const otherKey: "a" | "b" =
                              dayEff === "b" ? "a" : "b";
                            const otherColor =
                              otherKey === "a" ? "#8E1B2E" : "#156F52";
                            const otherNames = otherStops
                              .map((s) =>
                                shortenStopTitle(localizeVenueName(s.name, locale))
                              )
                              .join(" + ");

                            return (
                              <div
                                key={`single-fork-${day.id}-${segIdx}`}
                                className="space-y-4"
                              >
                                {otherStops.length > 0 && (
                                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/75 px-4 py-2.5 text-xs">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span
                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: otherColor }}
                                      />
                                      <span className="truncate text-[var(--ink-secondary)]">
                                        {t.otherTrackPeek}:{" "}
                                        <strong className="font-semibold text-[var(--ink-primary)]">
                                          {otherNames}
                                        </strong>
                                      </span>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDayOverride(day.id, otherKey)
                                        }
                                        className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)] shadow-2xs hover:border-[var(--ink-primary)]"
                                      >
                                        {t.switchForToday}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDayOverride(day.id, "compare")
                                        }
                                        className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                                      >
                                        {t.compareOptions}
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {chosenStops.map((stop) => {
                                  stepCounter += 1;
                                  const originPoint = lastPoint
                                    ? {
                                        id: lastPoint.id,
                                        lat: lastPoint.lat,
                                        lng: lastPoint.lng,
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
                                        fromLat: originPoint.lat,
                                        fromLng: originPoint.lng,
                                        toLat: stop.lat,
                                        toLng: stop.lng,
                                        transitHint: pickLocale(
                                          locale,
                                          stop.transitHintPt || "",
                                          stop.transitHintEn || ""
                                        ),
                                        locale,
                                        provider: mapProvider,
                                      })
                                    : null;

                                  lastPoint = {
                                    id: stop.id,
                                    lat: stop.lat,
                                    lng: stop.lng,
                                    plannedStart: stop.plannedStart,
                                  };

                                  return (
                                    <div key={stop.id} className="space-y-4">
                                      {legInfo && (
                                        <div className="flex items-center gap-3 pl-3">
                                          <span
                                            className="h-5 w-[2px] rounded-full opacity-40"
                                            style={{
                                              backgroundColor:
                                                day.themeColorHex,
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
                                              {legInfo.summary}
                                            </span>
                                          </a>
                                        </div>
                                      )}

                                      {renderStopCard(
                                        stop,
                                        String(stepCounter),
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
                        const nearestDay = findNearestDayForStop(stop);
                        const targetScheduleDayId =
                          selectedDayId !== "all"
                            ? selectedDayId
                            : nearestDay?.id ?? data.days[0]?.id ?? null;

                        return (
                          <div
                            key={stop.id}
                            id={`stop-${stop.id}`}
                            className={`flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0 scroll-mt-28 transition-colors ${
                              highlightedStopId === stop.id
                                ? "-mx-3 rounded-xl bg-[#FDF4F5] px-3 ring-1 ring-[var(--accent-garnet)]/35"
                                : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-display text-lg font-medium text-[var(--ink-primary)]">
                                  {stop.name}
                                </p>
                                {nearestDay && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{
                                        backgroundColor:
                                          nearestDay.themeColorHex,
                                      }}
                                    />
                                    {t.nearDayLabel} {nearestDay.dayIndex}
                                  </span>
                                )}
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
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStop(stop);
                                    setScheduleOptionalToDayId(
                                      targetScheduleDayId
                                    );
                                    setAddStopPrefill(null);
                                    setShowAddStop(true);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#243044]"
                                >
                                  <CalendarDays className="h-3.5 w-3.5" />
                                  {t.schedulePlace}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStop(stop);
                                    setScheduleOptionalToDayId(null);
                                    setAddStopPrefill(null);
                                    setShowAddStop(true);
                                  }}
                                  title={t.editStop}
                                  aria-label={t.editStop}
                                  className="rounded-full border border-[var(--border-hairline)] p-1.5 text-[var(--ink-secondary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </div>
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
                    visibleStops={mapVisibleStops}
                    selectedDayId={selectedDayId}
                    activeOption={activeDayEffectiveOpt}
                    optionPrefs={optionPrefs}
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
              stops={data.stops}
              itineraryOptions={itineraryOptions}
              suggestions={data.suggestions}
              prefillPlace={suggestionPrefill}
              onClearPrefill={() => setSuggestionPrefill(null)}
              onJumpToStop={handleJumpToStop}
              isOrganizer={data.isOrganizer}
              isClosed={data.trip.status === "archived"}
              locale={locale}
              t={t}
              onRefresh={refreshTrip}
            />
          ) : activeTab === "passes" ? (
            <PassesDrawer
              slug={data.trip.slug}
              travelerCount={data.trip.travelerCount}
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
              destinationName={data.trip.destinationName}
              tripCoverImageUrl={data.trip.coverImageUrl}
              centerLat={data.trip.centerLat}
              centerLng={data.trip.centerLng}
              days={data.days}
              stops={data.stops}
              itineraryOptions={itineraryOptions}
              suggestions={data.suggestions}
              stays={data.stays}
              isOrganizer={data.isOrganizer}
              locale={locale}
              t={t}
              onUnlockClick={() => setShowPinModal(true)}
              onRefresh={refreshTrip}
              onJumpToStop={handleJumpToStop}
              onOpenSuggestions={(prefill) => {
                if (prefill) setSuggestionPrefill(prefill);
                setActiveTab("group");
              }}
              onAddPlace={(prefill) => {
                setEditingStop(null);
                setAddStopPrefill(prefill ?? null);
                setShowAddStop(true);
              }}
              onParallelAdded={({ newStopName, targetStopName, targetStopTime }) => {
                setScheduleToast({
                  title:
                    locale === "pt-PT"
                      ? "Adicionado em alternativa"
                      : "Added as parallel option",
                  summary:
                    locale === "pt-PT"
                      ? `${newStopName} em paralelo com ${targetStopName}${targetStopTime ? ` · ${targetStopTime}` : ""}.`
                      : `${newStopName} in parallel with ${targetStopName}${targetStopTime ? ` · ${targetStopTime}` : ""}.`,
                  changes: [],
                });
              }}
            />
          )}
        </main>
      )}

      {/* Mobile Floating Map Button (when viewing Itinerary) */}
      {activeTab === "itinerary" && !mobileMapOpen && (
        <button
          type="button"
          onClick={() => setMobileMapOpen(true)}
          aria-label={locale === "pt-PT" ? "Mapa da rota" : "Route map"}
          className={`fixed bottom-20 right-4 z-30 inline-flex items-center justify-center rounded-full bg-[var(--bg-night)] text-xs font-semibold text-white shadow-lg transition-all duration-300 ease-out motion-reduce:transition-none lg:hidden ${
            scheduleToast && !reoptimizing
              ? "pointer-events-none scale-90 px-4 py-2.5 opacity-0"
              : reoptimizing
              ? "h-10 w-10 px-0 py-0"
              : "h-10 gap-2 px-4"
          }`}
        >
          <MapIcon className="h-4 w-4 shrink-0 text-[#E6C27A]" />
          <span
            className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-out motion-reduce:transition-none ${
              reoptimizing ? "max-w-0 opacity-0" : "max-w-[120px] opacity-100"
            }`}
          >
            {locale === "pt-PT" ? "Mapa da rota" : "Route map"}
          </span>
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
            visibleStops={mapVisibleStops}
            selectedDayId={selectedDayId}
            activeOption={activeDayEffectiveOpt}
            optionPrefs={optionPrefs}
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
          {t.discoverAi}
        </button>
      </nav>

      {/* First-Visit / Re-Opened Onboarding Cards Overlay */}
      {onboardingMode && (
        <TripOnboardingOverlay
          destinationName={data.trip.destinationName}
          tripTitle={pickLocale(locale, data.trip.titlePt, data.trip.titleEn)}
          tripCoverImageUrl={data.trip.coverImageUrl}
          itineraryOptions={itineraryOptions}
          stops={data.stops}
          hasParallelOptions={hasParallelOptions}
          locale={locale}
          t={t}
          mode={onboardingMode}
          initialName={travelerName}
          currentDefault={optionPrefs.defaultOption}
          onComplete={handleOnboardingComplete}
          onClose={
            onboardingMode === "cards_only"
              ? () => setOnboardingMode(null)
              : undefined
          }
        />
      )}

      {/* Modals */}
      {showCloseTripModal && data.isOrganizer && (
        <CloseTripModal
          trip={data.trip}
          days={data.days}
          stops={data.stops}
          locale={locale}
          t={t}
          onClose={() => setShowCloseTripModal(false)}
          onSaved={refreshTrip}
        />
      )}

      {showSetDatesModal && data.isOrganizer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B111C]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-[var(--ink-primary)] shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-medium">
                {locale === "pt-PT" ? "Definir datas da viagem" : "Set trip dates"}
              </h2>
              <button
                type="button"
                onClick={() => setShowSetDatesModal(false)}
                className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
                aria-label={t.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
              {locale === "pt-PT"
                ? "Atualiza todos os dias do caderno e ativa a meteorologia."
                : "Updates all notebook days and enables weather forecasts."}
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!setDatesStart || !setDatesEnd || setDatesEnd < setDatesStart) {
                  setSetDatesError(
                    locale === "pt-PT"
                      ? "Escolhe uma data de regresso igual ou posterior à ida."
                      : "End date must be on or after start date."
                  );
                  return;
                }
                setSavingDates(true);
                setSetDatesError("");
                try {
                  const res = await fetch(
                    `/api/trips/${data.trip.slug}/settings`,
                    {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        startDate: setDatesStart,
                        endDate: setDatesEnd,
                      }),
                    }
                  );
                  if (!res.ok) {
                    setSetDatesError(
                      locale === "pt-PT"
                        ? "Não foi possível guardar as datas."
                        : "Could not save dates."
                    );
                  } else {
                    setShowSetDatesModal(false);
                    await refreshTrip();
                  }
                } finally {
                  setSavingDates(false);
                }
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  {t.startDateLabel}
                </label>
                <input
                  type="date"
                  required
                  value={setDatesStart}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSetDatesStart(next);
                    if (!setDatesEnd || setDatesEnd < next) {
                      setSetDatesEnd(next);
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm tabular-nums text-[var(--ink-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  {t.endDateLabel}
                </label>
                <input
                  type="date"
                  required
                  min={setDatesStart || undefined}
                  value={setDatesEnd}
                  onChange={(e) => setSetDatesEnd(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm tabular-nums text-[var(--ink-primary)]"
                />
              </div>
              {setDatesError && (
                <p className="text-xs font-medium text-[#8E1B2E]">
                  {setDatesError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSetDatesModal(false)}
                  className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingDates}
                  className="rounded-full bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                >
                  {savingDates ? "..." : locale === "pt-PT" ? "Guardar" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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

      {reoptimizing && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-4 right-16 z-40 flex h-10 items-center justify-center gap-2 rounded-full bg-[#101826]/95 px-4 text-xs font-medium text-white shadow-xl backdrop-blur-md sm:left-1/2 sm:right-auto sm:bottom-6 sm:-translate-x-1/2"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#E6C27A]" />
          <span className="truncate">{t.rearrangingDay}</span>
        </div>
      )}

      {!reoptimizing && scheduleToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border border-white/12 bg-[#101826]/95 p-4 text-white shadow-2xl backdrop-blur-md sm:bottom-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#E6C27A]" />
              <span className="text-xs font-semibold tracking-tight">
                {scheduleToast.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setScheduleToast(null)}
              className="rounded-full p-1 text-white/65 transition-colors hover:bg-white/10 hover:text-white"
              aria-label={t.close}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {scheduleToast.changes.length > 0 && (
            <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2.5">
              {scheduleToast.changes.slice(0, 4).map((ch) => (
                <div
                  key={ch.stopId}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-white/90">
                    {ch.isLocked && (
                      <Lock className="h-3 w-3 shrink-0 text-[#E6C27A]" />
                    )}
                    <span className="truncate font-medium">{ch.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    {ch.oldStart && ch.oldStart !== ch.newStart && (
                      <>
                        <span className="text-white/45 line-through">
                          {ch.oldStart}
                        </span>
                        <ArrowRight className="h-3 w-3 text-white/40" />
                      </>
                    )}
                    <span className="font-semibold text-[#E6C27A]">
                      {ch.newStart || "--:--"}
                    </span>
                  </span>
                </div>
              ))}
              {scheduleToast.changes.length > 4 && (
                <p className="text-[10px] text-white/50">
                  +{scheduleToast.changes.length - 4}{" "}
                  {scheduleToast.changes.length - 4 === 1
                    ? locale === "pt-PT"
                      ? "paragem ajustada"
                      : "more stop updated"
                    : locale === "pt-PT"
                    ? "paragens ajustadas"
                    : "more stops updated"}
                </p>
              )}
            </div>
          )}

          {scheduleToast.warning ? (
            <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-amber-400/12 px-2.5 py-1.5 text-[11px] leading-snug text-amber-200 line-clamp-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="line-clamp-2">{scheduleToast.warning}</span>
            </p>
          ) : (
            scheduleToast.changes.length === 0 &&
            scheduleToast.summary && (
              <p className="mt-2 text-xs leading-snug text-white/80 line-clamp-2">
                {scheduleToast.summary}
              </p>
            )
          )}
        </div>
      )}

      {showAddStop && (
        <AddStopModal
          slug={data.trip.slug}
          centerLat={data.trip.centerLat}
          centerLng={data.trip.centerLng}
          days={data.days}
          stops={data.stops}
          itineraryOptions={itineraryOptions}
          defaultDayId={
            selectedDayId === "all"
              ? data.days[0]?.id ?? null
              : selectedDayId
          }
          editStop={editingStop}
          scheduleOptionalToDayId={scheduleOptionalToDayId}
          prefillPlace={addStopPrefill}
          locale={locale}
          t={t}
          onClose={() => {
            setShowAddStop(false);
            setEditingStop(null);
            setScheduleOptionalToDayId(null);
            setAddStopPrefill(null);
          }}
          onSaved={async (result) => {
            await refreshTrip();
            if (result?.scheduleChanged && result.dayId) {
              if (result.dayId !== selectedDayId) {
                setSelectedDayId(result.dayId);
              }
              if (navigator.onLine) {
                void handleReoptimizeDay(result.dayId, result.stopId);
              }
            }
          }}
        />
      )}
    </div>
  );
}
