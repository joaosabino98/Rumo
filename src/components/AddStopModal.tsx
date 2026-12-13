"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { DayRow, ItineraryOptionRow, StopRow } from "@/lib/types";
import { getOptionMeta } from "@/lib/costs";
import { formatShortDate, type Dict, type Locale } from "@/lib/i18n";
import {
  DayScheduleTimeline,
  findSuggestedSlot,
} from "./DayScheduleTimeline";

function computeDurationFromTimes(
  start: string,
  end: string,
  fallback: number
): number {
  if (!start || !end || !start.includes(":") || !end.includes(":")) {
    return fallback;
  }
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return fallback;
  const diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) return fallback;
  return Math.min(480, Math.max(15, diff));
}

function inferCategoryAndIndoor(
  osmType?: string,
  placeName?: string
): { category: string; isIndoor: boolean } {
  const raw = `${osmType ?? ""} ${placeName ?? ""}`.toLowerCase();
  if (
    /(restaurant|cafe|coffee|bar|pub|bistro|bakery|patisserie|beisl|heuriger|konditorei|tavern|pizzeria)/.test(
      raw
    )
  ) {
    return { category: "food", isIndoor: true };
  }
  if (/(museum|gallery|kunst|albertina|belvedere|opera|theater|theatre|concert)/.test(raw)) {
    return { category: "museum", isIndoor: true };
  }
  if (/(park|garden|garten|prater|viewpoint|square|platz|bridge|promenade|beach|river|lake)/.test(raw)) {
    return { category: "park", isIndoor: false };
  }
  if (/(church|cathedral|dom|kirche|basilica|chapel|abbey|synagogue|mosque)/.test(raw)) {
    return { category: "church", isIndoor: true };
  }
  if (/(market|markt|bazaar|flea)/.test(raw)) {
    return { category: "market", isIndoor: false };
  }
  if (/(shop|mall|boutique|store|bookshop|bookstore)/.test(raw)) {
    return { category: "shop", isIndoor: true };
  }
  if (/(station|airport|bahnhof|metro|tram|bus|ferry)/.test(raw)) {
    return { category: "transit", isIndoor: true };
  }
  if (/(hotel|hostel|apartment|guesthouse|stay)/.test(raw)) {
    return { category: "stay", isIndoor: true };
  }
  if (/(palace|schloss|castle|hofburg|fortress|monument|tower)/.test(raw)) {
    return { category: "palace", isIndoor: true };
  }
  return { category: "palace", isIndoor: true };
}

export interface StopSaveResult {
  stopId?: string;
  dayId: string | null;
  previousDayId?: string | null;
  scheduleChanged: boolean;
}

export interface StopModalPrefill {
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
  imageUrl?: string;
  imageAttribution?: string;
  source?: "user" | "ai_recommended" | "group_suggestion";
}

interface AddStopModalProps {
  slug: string;
  centerLat: number;
  centerLng: number;
  days: DayRow[];
  stops?: StopRow[];
  itineraryOptions?: ItineraryOptionRow[];
  defaultDayId: string | null;
  editStop?: StopRow | null;
  /** When opening an optional stop via "Agendar", pre-select a target day instead of keeping it unscheduled. */
  scheduleOptionalToDayId?: string | null;
  prefillPlace?: StopModalPrefill | null;
  locale: Locale;
  t: Dict;
  onClose: () => void;
  onSaved: (result?: StopSaveResult) => Promise<void>;
}

export function AddStopModal({
  slug,
  centerLat,
  centerLng,
  days,
  stops = [],
  itineraryOptions = [],
  defaultDayId,
  editStop,
  scheduleOptionalToDayId,
  prefillPlace,
  locale,
  t,
  onClose,
  onSaved,
}: AddStopModalProps) {
  const sortedDays = useMemo(
    () => [...days].sort((a, b) => a.dayIndex - b.dayIndex),
    [days]
  );

  const initialDayId = useMemo(() => {
    if (editStop) {
      if (editStop.dayId) return editStop.dayId;
      if (scheduleOptionalToDayId) return scheduleOptionalToDayId;
      return "";
    }
    if (prefillPlace?.dayId !== undefined) {
      return prefillPlace.dayId ?? "";
    }
    return defaultDayId ?? sortedDays[0]?.id ?? "";
  }, [editStop, scheduleOptionalToDayId, prefillPlace, defaultDayId, sortedDays]);

  const fallbackDuration =
    editStop?.durationMinutes ?? prefillPlace?.durationMinutes ?? 60;

  const initialTimes = useMemo(() => {
    if (editStop?.plannedStart) {
      return {
        start: editStop.plannedStart,
        end: editStop.plannedEnd || "",
      };
    }
    if (initialDayId) {
      const existingForDay = stops.filter(
        (s) => s.dayId === initialDayId && s.id !== editStop?.id
      );
      return findSuggestedSlot(existingForDay, fallbackDuration);
    }
    return { start: "", end: "" };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [mode, setMode] = useState<"single" | "batch">("single");
  const [name, setName] = useState(editStop?.name ?? prefillPlace?.name ?? "");
  const [address, setAddress] = useState(
    editStop?.address ?? prefillPlace?.address ?? ""
  );
  const [lat, setLat] = useState<number>(
    editStop?.lat ?? prefillPlace?.lat ?? centerLat
  );
  const [lng, setLng] = useState<number>(
    editStop?.lng ?? prefillPlace?.lng ?? centerLng
  );
  const [dayId, setDayId] = useState<string>(initialDayId);
  const [category, setCategory] = useState(
    editStop?.category ?? prefillPlace?.category ?? "palace"
  );
  const [optionKey, setOptionKey] = useState<string>(editStop?.optionKey ?? "");
  const [estimatedCostEur, setEstimatedCostEur] = useState<string>(
    editStop ? String(editStop.estimatedCostEur ?? 0) : "0"
  );
  const [plannedStart, setPlannedStart] = useState(initialTimes.start);
  const [plannedEnd, setPlannedEnd] = useState(initialTimes.end);
  const [isLocked, setIsLocked] = useState<boolean>(
    editStop ? editStop.isLocked : Boolean(initialTimes.start)
  );
  const [isIndoor, setIsIndoor] = useState(
    editStop?.isIndoor ?? prefillPlace?.isIndoor ?? true
  );
  const [bookingStatus, setBookingStatus] = useState(
    editStop?.bookingStatus ?? (prefillPlace ? "on_site" : "free")
  );
  const [priceInfo, setPriceInfo] = useState(
    editStop
      ? locale === "pt-PT"
        ? editStop.priceInfoPt
        : editStop.priceInfoEn
      : prefillPlace?.priceInfo ?? ""
  );
  const [notes, setNotes] = useState(
    editStop
      ? locale === "pt-PT"
        ? editStop.notesPt
        : editStop.notesEn
      : prefillPlace?.notes ?? ""
  );
  const [externalUrl, setExternalUrl] = useState(editStop?.externalUrl ?? "");
  const [batchText, setBatchText] = useState("");
  const [searchHits, setSearchHits] = useState<
    {
      name: string;
      address: string;
      lat: number;
      lng: number;
      osmType?: string;
    }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [editingNameInline, setEditingNameInline] = useState(
    !editStop && !prefillPlace
  );
  const [parallelTargetStop, setParallelTargetStop] =
    useState<StopRow | null>(null);

  const durationMinutes = computeDurationFromTimes(
    plannedStart,
    plannedEnd,
    fallbackDuration
  );

  const optA = getOptionMeta(itineraryOptions, "a", locale);
  const optB = getOptionMeta(itineraryOptions, "b", locale);

  const activeDay = useMemo(
    () => sortedDays.find((d) => d.id === dayId) ?? null,
    [sortedDays, dayId]
  );

  const activeDayStops = useMemo(
    () =>
      dayId
        ? stops.filter((s) => s.dayId === dayId && s.id !== editStop?.id)
        : [],
    [stops, dayId, editStop?.id]
  );

  useEffect(() => {
    if (!editingNameInline || mode !== "single") return;
    const q = name.trim();
    if (q.length < 3) {
      setSearchHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(q)}&lat=${centerLat}&lng=${centerLng}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchHits(data.results?.slice(0, 5) ?? []);
        }
      } catch {
        setSearchHits([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [name, centerLat, centerLng, editingNameInline, mode]);

  function handleDaySelect(nextDayId: string) {
    setDayId(nextDayId);
    setParallelTargetStop(null);
    if (!nextDayId) {
      // Moving to Optional Places clears time
      setPlannedStart("");
      setPlannedEnd("");
      setIsLocked(false);
      return;
    }
    // Suggest a comfortable slot on the newly selected day if time isn't set
    if (!plannedStart) {
      const targetStops = stops.filter(
        (s) => s.dayId === nextDayId && s.id !== editStop?.id
      );
      const slot = findSuggestedSlot(targetStops, durationMinutes);
      setPlannedStart(slot.start);
      setPlannedEnd(slot.end);
      setIsLocked(true);
    }
  }

  function handleTimelineChange(nextStart: string, nextEnd: string) {
    setPlannedStart(nextStart);
    setPlannedEnd(nextEnd);
    setIsLocked(Boolean(nextStart));
  }

  function handleSelectParallel(targetStop: StopRow) {
    setParallelTargetStop(targetStop);
    const nextOpt = targetStop.optionKey === "b" ? "a" : "b";
    setOptionKey(nextOpt);
    if (targetStop.plannedStart) {
      setPlannedStart(targetStop.plannedStart);
      if (targetStop.plannedEnd) {
        setPlannedEnd(targetStop.plannedEnd);
      }
      setIsLocked(true);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const parsedCost = Math.max(0, Number(estimatedCostEur) || 0);

    try {
      if (mode === "batch" && !editStop && !prefillPlace) {
        const lines = batchText
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length === 0) return;
        const res = await fetch(`/api/trips/${slug}/stops`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchLines: lines,
            dayId: dayId || null,
          }),
        });
        if (res.ok) {
          const nextDayId = dayId || null;
          await onSaved({
            dayId: nextDayId,
            previousDayId: null,
            scheduleChanged: Boolean(nextDayId),
          });
          onClose();
        }
        return;
      }

      // If user split in parallel against a currently shared stop, assign that stop to Option A
      if (
        parallelTargetStop &&
        !parallelTargetStop.optionKey &&
        optionKey === "b" &&
        dayId === parallelTargetStop.dayId
      ) {
        await fetch(`/api/trips/${slug}/stops/${parallelTargetStop.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ optionKey: "a" }),
        });
      }

      if (editStop) {
        const res = await fetch(`/api/trips/${slug}/stops/${editStop.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            address: address.trim(),
            lat,
            lng,
            dayId: dayId || null,
            category,
            optionKey: optionKey || null,
            estimatedCostEur: parsedCost,
            plannedStart: dayId ? plannedStart : "",
            plannedEnd: dayId ? plannedEnd : "",
            durationMinutes: Number(durationMinutes) || 60,
            isLocked: dayId ? isLocked : false,
            isIndoor,
            bookingStatus,
            priceInfoPt: locale === "pt-PT" ? priceInfo : editStop.priceInfoPt,
            priceInfoEn: locale === "en" ? priceInfo : editStop.priceInfoEn,
            notesPt: locale === "pt-PT" ? notes : editStop.notesPt,
            notesEn: locale === "en" ? notes : editStop.notesEn,
            externalUrl: externalUrl.trim(),
          }),
        });
        if (res.ok) {
          const nextDayId = dayId || null;
          const scheduleChanged =
            nextDayId !== editStop.dayId ||
            plannedStart !== editStop.plannedStart ||
            plannedEnd !== editStop.plannedEnd ||
            (optionKey || null) !== (editStop.optionKey || null);
          await onSaved({
            stopId: editStop.id,
            dayId: nextDayId,
            previousDayId: editStop.dayId,
            scheduleChanged,
          });
          onClose();
        }
      } else {
        const res = await fetch(`/api/trips/${slug}/stops`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            address: address.trim(),
            lat,
            lng,
            dayId: dayId || null,
            category,
            optionKey: optionKey || null,
            estimatedCostEur: parsedCost,
            plannedStart: dayId ? plannedStart : "",
            plannedEnd: dayId ? plannedEnd : "",
            durationMinutes: Number(durationMinutes) || 60,
            isLocked: dayId ? isLocked : false,
            isIndoor,
            bookingStatus,
            priceInfoPt: priceInfo,
            priceInfoEn: priceInfo,
            notesPt: notes,
            notesEn: notes,
            externalUrl: externalUrl.trim(),
            imageUrl: prefillPlace?.imageUrl || "",
            imageAttribution: prefillPlace?.imageAttribution || "",
            source: prefillPlace?.source ?? "user",
          }),
        });
        if (res.ok) {
          const createdJson = await res.json().catch(() => null);
          const nextDayId = dayId || null;
          await onSaved({
            stopId: createdJson?.stop?.id,
            dayId: nextDayId,
            previousDayId: null,
            scheduleChanged: Boolean(nextDayId),
          });
          onClose();
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editStop) return;
    setSaving(true);
    try {
      await fetch(`/api/trips/${slug}/stops/${editStop.id}`, {
        method: "DELETE",
      });
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const modalTitle = editStop
    ? scheduleOptionalToDayId && !editStop.dayId
      ? t.schedulePlace
      : t.editStop
    : prefillPlace
    ? t.schedulePlace
    : t.addStop;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#101826]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="rumo-scroll max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Single vs Batch toggle (only for manual creation) */}
        {!editStop && !prefillPlace && (
          <div className="mt-3 flex gap-1.5 rounded-xl bg-[var(--bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                mode === "single"
                  ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              {t.addStop}
            </button>
            <button
              type="button"
              onClick={() => setMode("batch")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                mode === "batch"
                  ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              {t.batchImport}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {mode === "batch" && !editStop && !prefillPlace ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {sortedDays.map((d) => {
                  const active = dayId === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDayId(d.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[var(--ink-primary)] text-white"
                          : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: d.themeColorHex }}
                      />
                      {t.day} {d.dayIndex}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setDayId("")}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                    dayId === ""
                      ? "bg-[var(--ink-primary)] text-white"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {t.optionalShort}
                </button>
              </div>
              <textarea
                rows={5}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={t.batchPlaceholder}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />
            </>
          ) : (
            <>
              {/* 1. Place identity: compact vignette when prefilled/editing, search input when creating */}
              {!editingNameInline && name ? (
                <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-medium leading-snug text-[var(--ink-primary)]">
                      {name}
                    </p>
                    {address && (
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--ink-secondary)]">
                        <MapPin className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
                        <span className="truncate">{address}</span>
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingNameInline(true)}
                    title={t.editStop}
                    className="shrink-0 rounded-full p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-white hover:text-[var(--ink-primary)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    required
                    autoFocus={!editStop && !prefillPlace}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.searchPlacesPlaceholder}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                  />
                  {searchHits.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-30 mt-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-white shadow-lg">
                      {searchHits.map((h, i) => (
                        <button
                          key={`${h.lat}-${h.lng}-${i}`}
                          type="button"
                          onClick={() => {
                            setName(h.name);
                            setAddress(h.address);
                            setLat(h.lat);
                            setLng(h.lng);
                            const inferred = inferCategoryAndIndoor(
                              h.osmType,
                              h.name
                            );
                            setCategory(inferred.category);
                            setIsIndoor(inferred.isIndoor);
                            setSearchHits([]);
                          }}
                          className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--bg-canvas)]"
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
                          <span>
                            <strong className="block font-semibold text-[var(--ink-primary)]">
                              {h.name}
                            </strong>
                            <span className="text-[11px] text-[var(--ink-secondary)]">
                              {h.address}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 2. Day Selector (horizontal pills) */}
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  <CalendarDays className="h-3.5 w-3.5" />
                  <span>{t.day}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortedDays.map((d) => {
                    const active = dayId === d.id;
                    const dateMeta = formatShortDate(d.date, locale);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleDaySelect(d.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "bg-[var(--ink-primary)] text-white shadow-2xs"
                            : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: d.themeColorHex }}
                        />
                        <span>
                          {t.day} {d.dayIndex}
                        </span>
                        {dateMeta.dayNum && (
                          <span
                            className={`text-[10px] font-normal ${
                              active ? "text-white/75" : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {dateMeta.dayNum} {dateMeta.month}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleDaySelect("")}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                      dayId === ""
                        ? "bg-[var(--ink-primary)] text-white shadow-2xs"
                        : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {t.optionalShort}
                  </button>
                </div>
              </div>

              {/* 3. Who visits? (Segmented control: Whole group | Option A | Option B) */}
              {dayId && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <Users className="h-3.5 w-3.5" />
                    <span>{t.forWhomLabel}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-canvas)] p-1">
                    {[
                      { key: "", label: t.wholeGroup, accent: null },
                      { key: "a", label: optA.label, accent: "#8E1B2E" },
                      { key: "b", label: optB.label, accent: "#156F52" },
                    ].map((item) => {
                      const active = optionKey === item.key;
                      return (
                        <button
                          key={item.key || "all"}
                          type="button"
                          onClick={() => {
                            setOptionKey(item.key);
                            if (item.key === "") setParallelTargetStop(null);
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all ${
                            active
                              ? "bg-white text-[var(--ink-primary)] shadow-2xs ring-1 ring-[var(--border-hairline)]"
                              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {item.accent && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: item.accent }}
                            />
                          )}
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. Draggable Interactive Day Timeline */}
              {dayId && (
                <DayScheduleTimeline
                  dayStops={activeDayStops}
                  editingStopId={editStop?.id}
                  placeName={name}
                  plannedStart={plannedStart}
                  plannedEnd={plannedEnd}
                  durationMinutes={durationMinutes}
                  optionKey={optionKey}
                  dayColorHex={activeDay?.themeColorHex ?? "#141B26"}
                  optALabel={optA.label}
                  optBLabel={optB.label}
                  locale={locale}
                  t={t}
                  onChangeTime={handleTimelineChange}
                  onClearTime={() => {
                    setPlannedStart("");
                    setPlannedEnd("");
                    setIsLocked(false);
                  }}
                  onSelectParallel={handleSelectParallel}
                />
              )}

              {/* Collapsible "More details" accordion for optional metadata */}
              <div className="border-t border-[var(--border-hairline)] pt-3">
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="flex w-full items-center justify-between text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  <span>{t.moreDetails}</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      showDetails ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showDetails && (
                  <div className="mt-3 space-y-2.5">
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t.noteLabel}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                    />

                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={locale === "pt-PT" ? "Morada" : "Address"}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                    />

                    <input
                      type="url"
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      placeholder={t.websitePlaceholder}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                    />

                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={bookingStatus}
                        onChange={(e) => setBookingStatus(e.target.value)}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                      >
                        <option value="free">{t.bookingFree}</option>
                        <option value="on_site">{t.bookingOnSite}</option>
                        <option value="recommended_online">
                          {t.bookingRecommended}
                        </option>
                        <option value="required_online">
                          {t.bookingRequired}
                        </option>
                      </select>
                      <input
                        type="text"
                        value={priceInfo}
                        onChange={(e) => setPriceInfo(e.target.value)}
                        placeholder={
                          locale === "pt-PT"
                            ? "Nota de preço / bilhetes"
                            : "Price / ticket note"
                        }
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                          {t.estimatedCostLabel}
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={2000}
                          value={estimatedCostEur}
                          onChange={(e) => setEstimatedCostEur(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                        />
                      </div>
                      <div className="flex items-end pb-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
                          <input
                            type="checkbox"
                            checked={isIndoor}
                            onChange={(e) => setIsIndoor(e.target.checked)}
                            className="rounded border-[var(--border-hairline)]"
                          />
                          {t.indoor}
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {editStop ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-full border border-[#8E1B2E]/25 bg-[#8E1B2E]/8 px-3.5 py-2 text-xs font-semibold text-[var(--accent-garnet)] hover:bg-[#8E1B2E]/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.deleteStop}
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving || (mode === "single" && !name.trim())}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {editStop
                  ? scheduleOptionalToDayId && !editStop.dayId && dayId
                    ? t.schedulePlace
                    : t.saveChanges
                  : mode === "batch"
                  ? t.importPlaces
                  : dayId
                  ? t.schedulePlace
                  : t.addToPool}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
