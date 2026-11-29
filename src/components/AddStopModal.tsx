"use client";

import { useEffect, useState } from "react";
import { MapPin, Plus, Trash2, X } from "lucide-react";
import type { DayRow, ItineraryOptionRow, StopRow } from "@/lib/types";
import { getOptionMeta } from "@/lib/costs";
import type { Dict, Locale } from "@/lib/i18n";
import { TimeRangePicker } from "./TimeRangePicker";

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
  return Math.min(480, Math.max(10, diff));
}

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  if (!hhmm || !hhmm.includes(":")) return "";
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const total = Math.min(23 * 60 + 55, Math.max(0, h * 60 + m + deltaMinutes));
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

export interface StopSaveResult {
  stopId?: string;
  dayId: string | null;
  previousDayId?: string | null;
  scheduleChanged: boolean;
}

interface AddStopModalProps {
  slug: string;
  centerLat: number;
  centerLng: number;
  days: DayRow[];
  itineraryOptions?: ItineraryOptionRow[];
  defaultDayId: string | null;
  editStop?: StopRow | null;
  prefillPlace?: {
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
  } | null;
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
  itineraryOptions = [],
  defaultDayId,
  editStop,
  prefillPlace,
  locale,
  t,
  onClose,
  onSaved,
}: AddStopModalProps) {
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
  const [dayId, setDayId] = useState<string>(
    editStop
      ? editStop.dayId ?? ""
      : prefillPlace?.dayId !== undefined
      ? prefillPlace.dayId ?? ""
      : defaultDayId ?? ""
  );
  const [category, setCategory] = useState(
    editStop?.category ?? prefillPlace?.category ?? "palace"
  );
  const [optionKey, setOptionKey] = useState<string>(editStop?.optionKey ?? "");
  const [estimatedCostEur, setEstimatedCostEur] = useState<string>(
    editStop ? String(editStop.estimatedCostEur ?? 0) : "0"
  );
  const [plannedStart, setPlannedStart] = useState(editStop?.plannedStart ?? "");
  const [plannedEnd, setPlannedEnd] = useState(editStop?.plannedEnd ?? "");
  const fallbackDuration =
    editStop?.durationMinutes ?? prefillPlace?.durationMinutes ?? 60;
  const durationMinutes = computeDurationFromTimes(
    plannedStart,
    plannedEnd,
    fallbackDuration
  );
  const [isLocked, setIsLocked] = useState(editStop?.isLocked ?? false);

  function handleStartChange(nextStart: string) {
    setPlannedStart(nextStart);
    if (nextStart && nextStart.includes(":")) {
      const shiftedEnd = addMinutesToTime(nextStart, durationMinutes);
      if (shiftedEnd) setPlannedEnd(shiftedEnd);
      setIsLocked(true);
    } else if (!nextStart && !plannedEnd) {
      setIsLocked(false);
    }
  }

  function handleEndChange(nextEnd: string) {
    setPlannedEnd(nextEnd);
    if (nextEnd || plannedStart) {
      setIsLocked(true);
    } else {
      setIsLocked(false);
    }
  }
  const [isIndoor, setIsIndoor] = useState(
    editStop?.isIndoor ?? prefillPlace?.isIndoor ?? true
  );
  const [bookingStatus, setBookingStatus] = useState(
    editStop?.bookingStatus ?? "free"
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
    { name: string; address: string; lat: number; lng: number }[]
  >([]);
  const [saving, setSaving] = useState(false);

  const optA = getOptionMeta(itineraryOptions, "a", locale);
  const optB = getOptionMeta(itineraryOptions, "b", locale);

  useEffect(() => {
    if (editStop || mode !== "single") return;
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
  }, [name, centerLat, centerLng, editStop, mode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const parsedCost = Math.max(0, Number(estimatedCostEur) || 0);

    try {
      if (mode === "batch" && !editStop) {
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
            plannedStart,
            plannedEnd,
            durationMinutes: Number(durationMinutes) || 60,
            isLocked,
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
            plannedStart,
            plannedEnd,
            durationMinutes: Number(durationMinutes) || 60,
            isLocked,
            isIndoor,
            bookingStatus,
            priceInfoPt: priceInfo,
            priceInfoEn: priceInfo,
            notesPt: notes,
            notesEn: notes,
            externalUrl: externalUrl.trim(),
            source: "user",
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101826]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="rumo-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {editStop ? t.editStop : t.addStop}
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

        {!editStop && (
          <div className="mt-3 flex gap-1.5 rounded-lg bg-[var(--bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold ${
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
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold ${
                mode === "batch"
                  ? "bg-white text-[var(--ink-primary)] shadow-2xs"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              {t.batchImport}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === "batch" && !editStop ? (
            <>
              <select
                value={dayId}
                onChange={(e) => setDayId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
              >
                <option value="">{t.unscheduled}</option>
                {days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {t.day} {d.dayIndex} · {d.date}
                  </option>
                ))}
              </select>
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
              <div className="relative">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.searchPlacesPlaceholder}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                />
                {searchHits.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-white shadow-lg">
                    {searchHits.map((h, i) => (
                      <button
                        key={`${h.lat}-${h.lng}-${i}`}
                        type="button"
                        onClick={() => {
                          setName(h.name);
                          setAddress(h.address);
                          setLat(h.lat);
                          setLng(h.lng);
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

              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={locale === "pt-PT" ? "Morada" : "Address"}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={dayId}
                  onChange={(e) => setDayId(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                >
                  <option value="">{t.unscheduled}</option>
                  {days.map((d) => (
                    <option key={d.id} value={d.id}>
                      {t.day} {d.dayIndex} · {d.date.slice(5)}
                    </option>
                  ))}
                </select>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                >
                  <option value="palace">Palace / Landmark</option>
                  <option value="museum">Museum</option>
                  <option value="market">Market</option>
                  <option value="food">Food / Café</option>
                  <option value="church">Church</option>
                  <option value="event">Event</option>
                  <option value="shop">Shop</option>
                  <option value="park">Park</option>
                  <option value="transit">Transit</option>
                  <option value="stay">Stay</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                    {t.forWhomLabel}
                  </label>
                  <select
                    value={optionKey}
                    onChange={(e) => setOptionKey(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                  >
                    <option value="">{t.wholeGroup}</option>
                    <option value="a">{optA.label}</option>
                    <option value="b">{optB.label}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                    {t.estimatedCostLabel}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2000}
                    value={estimatedCostEur}
                    onChange={(e) => setEstimatedCostEur(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                  />
                </div>
              </div>

              <TimeRangePicker
                start={plannedStart}
                end={plannedEnd}
                fallbackDuration={fallbackDuration}
                locale={locale}
                onStartChange={handleStartChange}
                onEndChange={handleEndChange}
                onClear={() => {
                  setPlannedStart("");
                  setPlannedEnd("");
                  setIsLocked(false);
                }}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={bookingStatus}
                  onChange={(e) => setBookingStatus(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                >
                  <option value="free">{t.bookingFree}</option>
                  <option value="on_site">{t.bookingOnSite}</option>
                  <option value="recommended_online">{t.bookingRecommended}</option>
                  <option value="required_online">{t.bookingRequired}</option>
                </select>
                <input
                  type="text"
                  value={priceInfo}
                  onChange={(e) => setPriceInfo(e.target.value)}
                  placeholder={
                    locale === "pt-PT"
                      ? "Nota de preço / descontos"
                      : "Price / discount note"
                  }
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
              </div>

              <div className="flex flex-wrap gap-4 py-1 text-xs font-medium text-[var(--ink-primary)]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isLocked}
                    onChange={(e) => setIsLocked(e.target.checked)}
                    className="rounded border-[var(--border-hairline)]"
                  />
                  {t.lockTime}
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isIndoor}
                    onChange={(e) => setIsIndoor(e.target.checked)}
                    className="rounded border-[var(--border-hairline)]"
                  />
                  {t.indoor}
                </label>
              </div>

              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder={t.websitePlaceholder}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />

              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.noteLabel}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />
            </>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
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
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {editStop
                  ? t.saveChanges
                  : mode === "batch"
                  ? t.importPlaces
                  : t.addStop}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
