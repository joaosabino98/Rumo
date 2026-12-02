"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, GitFork, GripVertical, X } from "lucide-react";
import type { StopRow } from "@/lib/types";
import type { Dict, Locale } from "@/lib/i18n";
import { localizeVenueName } from "@/lib/media";
import { formatDurationCompact } from "./TimeRangePicker";

const PX_PER_HOUR = 52;
const SNAP_MINUTES = 15;
const MIN_DURATION = 15;
const MAX_DURATION = 360;

const DURATION_PRESETS = [
  { mins: 30, label: "30m" },
  { mins: 60, label: "1h" },
  { mins: 90, label: "1h30" },
  { mins: 120, label: "2h" },
];

export function parseTimeToMinutes(value: string): number | null {
  if (!value || !value.includes(":")) return null;
  const [h, m] = value.split(":").map(Number);
  if (
    Number.isNaN(h) ||
    Number.isNaN(m) ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59
  ) {
    return null;
  }
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.min(23 * 60 + 45, Math.max(0, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function snapMinutes(mins: number): number {
  return Math.round(mins / SNAP_MINUTES) * SNAP_MINUTES;
}

/**
 * Finds the first comfortable free slot on a day for a given duration,
 * preferring 10:00–21:00 and leaving a 15-min breathing buffer.
 */
export function findSuggestedSlot(
  existingStops: StopRow[],
  durationMinutes: number
): { start: string; end: string } {
  const dur = Math.min(MAX_DURATION, Math.max(MIN_DURATION, durationMinutes || 60));
  const intervals = existingStops
    .map((s) => {
      const st = parseTimeToMinutes(s.plannedStart);
      if (st === null) return null;
      const en =
        parseTimeToMinutes(s.plannedEnd) ??
        st + Math.max(30, s.durationMinutes || 60);
      return { start: st, end: Math.max(st + 15, en) };
    })
    .filter((v): v is { start: number; end: number } => v !== null)
    .sort((a, b) => a.start - b.start);

  if (intervals.length === 0) {
    const start = 10 * 60;
    return {
      start: formatMinutesToHHMM(start),
      end: formatMinutesToHHMM(start + dur),
    };
  }

  // Merge overlapping intervals
  const merged: { start: number; end: number }[] = [];
  for (const iv of intervals) {
    const prev = merged[merged.length - 1];
    if (!prev || iv.start > prev.end) {
      merged.push({ ...iv });
    } else {
      prev.end = Math.max(prev.end, iv.end);
    }
  }

  // Look for a gap between existing stops (after 09:00)
  for (let i = 0; i < merged.length - 1; i++) {
    const gapStart = snapMinutes(merged[i].end + 15);
    const gapEnd = merged[i + 1].start - 15;
    if (gapEnd - gapStart >= dur) {
      return {
        start: formatMinutesToHHMM(gapStart),
        end: formatMinutesToHHMM(gapStart + dur),
      };
    }
  }

  // Try right after the last stop if before 21:30
  const afterLast = snapMinutes(merged[merged.length - 1].end + 15);
  if (afterLast + dur <= 22 * 60 + 30) {
    return {
      start: formatMinutesToHHMM(afterLast),
      end: formatMinutesToHHMM(afterLast + dur),
    };
  }

  // Try before the first stop if after 08:30
  const beforeFirst = snapMinutes(merged[0].start - 15 - dur);
  if (beforeFirst >= 8 * 60 + 30) {
    return {
      start: formatMinutesToHHMM(beforeFirst),
      end: formatMinutesToHHMM(beforeFirst + dur),
    };
  }

  // Fallback: 18:00
  const fallback = 18 * 60;
  return {
    start: formatMinutesToHHMM(fallback),
    end: formatMinutesToHHMM(fallback + dur),
  };
}

interface DayScheduleTimelineProps {
  dayStops: StopRow[];
  editingStopId?: string | null;
  placeName: string;
  plannedStart: string;
  plannedEnd: string;
  durationMinutes: number;
  optionKey: string;
  dayColorHex: string;
  optALabel: string;
  optBLabel: string;
  locale: Locale;
  t: Dict;
  onChangeTime: (start: string, end: string) => void;
  onClearTime: () => void;
  onSelectParallel?: (targetStop: StopRow) => void;
}

export function DayScheduleTimeline({
  dayStops,
  editingStopId,
  placeName,
  plannedStart,
  plannedEnd,
  durationMinutes,
  optionKey,
  dayColorHex,
  optALabel,
  optBLabel,
  locale,
  t,
  onChangeTime,
  onClearTime,
  onSelectParallel,
}: DayScheduleTimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const [dragState, setDragState] = useState<{
    mode: "move" | "resize";
    pointerId: number;
    originY: number;
    initialStart: number;
    initialEnd: number;
    currentStart: number;
    currentEnd: number;
  } | null>(null);

  const otherStops = useMemo(
    () => dayStops.filter((s) => s.id !== editingStopId),
    [dayStops, editingStopId]
  );

  const positionedStops = useMemo(() => {
    return otherStops
      .map((stop) => {
        const startMin = parseTimeToMinutes(stop.plannedStart);
        if (startMin === null) return null;
        const parsedEnd = parseTimeToMinutes(stop.plannedEnd);
        const endMin =
          parsedEnd !== null && parsedEnd > startMin
            ? parsedEnd
            : startMin + Math.max(30, stop.durationMinutes || 60);
        return { stop, startMin, endMin };
      })
      .filter(
        (
          item
        ): item is { stop: StopRow; startMin: number; endMin: number } =>
          item !== null
      )
      .sort((a, b) => a.startMin - b.startMin);
  }, [otherStops]);

  const activeStartMin = dragState
    ? dragState.currentStart
    : parseTimeToMinutes(plannedStart);
  const activeEndMin = useMemo(() => {
    if (dragState) return dragState.currentEnd;
    if (activeStartMin === null) return null;
    const parsedEnd = parseTimeToMinutes(plannedEnd);
    if (parsedEnd !== null && parsedEnd > activeStartMin) return parsedEnd;
    return Math.min(
      23 * 60 + 45,
      activeStartMin + Math.max(MIN_DURATION, durationMinutes || 60)
    );
  }, [dragState, activeStartMin, plannedEnd, durationMinutes]);

  const activeDuration =
    activeStartMin !== null && activeEndMin !== null
      ? Math.max(MIN_DURATION, activeEndMin - activeStartMin)
      : Math.max(MIN_DURATION, durationMinutes || 60);

  // Determine visible hour range
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 22;
    for (const item of positionedStops) {
      minH = Math.min(minH, Math.floor(item.startMin / 60));
      maxH = Math.max(maxH, Math.ceil(item.endMin / 60));
    }
    if (activeStartMin !== null) {
      minH = Math.min(minH, Math.floor(activeStartMin / 60));
    }
    if (activeEndMin !== null) {
      maxH = Math.max(maxH, Math.ceil(activeEndMin / 60));
    }
    return {
      startHour: Math.max(6, minH),
      endHour: Math.min(24, Math.max(minH + 8, maxH + 1)),
    };
  }, [positionedStops, activeStartMin, activeEndMin]);

  const totalHours = endHour - startHour;
  const totalHeightPx = totalHours * PX_PER_HOUR;
  const startOffsetMin = startHour * 60;

  // Scroll smoothly to active block when day or initial mount changes
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const targetMin =
      activeStartMin ??
      (positionedStops.length > 0 ? positionedStops[0].startMin : 10 * 60);
    const y = ((targetMin - startOffsetMin) / 60) * PX_PER_HOUR;
    container.scrollTop = Math.max(0, y - 64);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOffsetMin, otherStops.length]);

  // Detect overlap with an existing stop on the same track
  const overlappingStop = useMemo(() => {
    if (activeStartMin === null || activeEndMin === null) return null;
    for (const item of positionedStops) {
      const sameTrack =
        !optionKey ||
        !item.stop.optionKey ||
        item.stop.optionKey === optionKey;
      if (!sameTrack) continue;
      if (activeStartMin < item.endMin && activeEndMin > item.startMin) {
        return item.stop;
      }
    }
    return null;
  }, [activeStartMin, activeEndMin, positionedStops, optionKey]);

  const activeAccentColor =
    optionKey === "a"
      ? "#8E1B2E"
      : optionKey === "b"
      ? "#156F52"
      : dayColorHex || "#141B26";

  function minutesToTopPx(mins: number): number {
    return ((mins - startOffsetMin) / 60) * PX_PER_HOUR;
  }

  function minutesToHeightPx(mins: number): number {
    return Math.max(26, (mins / 60) * PX_PER_HOUR);
  }

  function handleGridClick(e: React.MouseEvent<HTMLDivElement>) {
    if (dragState) return;
    const grid = gridRef.current;
    if (!grid) return;
    const rect = grid.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const clickedMin = startOffsetMin + (relY / PX_PER_HOUR) * 60;
    const snappedStart = Math.max(
      startOffsetMin,
      Math.min(endHour * 60 - activeDuration, snapMinutes(clickedMin))
    );
    const snappedEnd = Math.min(23 * 60 + 45, snappedStart + activeDuration);
    onChangeTime(
      formatMinutesToHHMM(snappedStart),
      formatMinutesToHHMM(snappedEnd)
    );
  }

  function startPointerDrag(
    e: React.PointerEvent<HTMLDivElement>,
    mode: "move" | "resize"
  ) {
    if (activeStartMin === null || activeEndMin === null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      mode,
      pointerId: e.pointerId,
      originY: e.clientY,
      initialStart: activeStartMin,
      initialEnd: activeEndMin,
      currentStart: activeStartMin,
      currentEnd: activeEndMin,
    });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const deltaY = e.clientY - dragState.originY;
    const deltaMin = snapMinutes((deltaY / PX_PER_HOUR) * 60);

    if (dragState.mode === "move") {
      const dur = dragState.initialEnd - dragState.initialStart;
      const nextStart = Math.max(
        startOffsetMin,
        Math.min(endHour * 60 - dur, dragState.initialStart + deltaMin)
      );
      setDragState({
        ...dragState,
        currentStart: nextStart,
        currentEnd: Math.min(23 * 60 + 45, nextStart + dur),
      });
    } else {
      const nextEnd = Math.max(
        dragState.initialStart + MIN_DURATION,
        Math.min(
          Math.min(23 * 60 + 45, dragState.initialStart + MAX_DURATION),
          dragState.initialEnd + deltaMin
        )
      );
      setDragState({
        ...dragState,
        currentEnd: nextEnd,
      });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const finalStart = dragState.currentStart;
    const finalEnd = dragState.currentEnd;
    setDragState(null);
    onChangeTime(
      formatMinutesToHHMM(finalStart),
      formatMinutesToHHMM(finalEnd)
    );
  }

  const hours = useMemo(
    () => Array.from({ length: totalHours }, (_, i) => startHour + i),
    [startHour, totalHours]
  );

  const displayStart =
    activeStartMin !== null ? formatMinutesToHHMM(activeStartMin) : "";
  const displayEnd =
    activeEndMin !== null ? formatMinutesToHHMM(activeEndMin) : "";

  return (
    <div className="space-y-2.5">
      {/* Compact time & duration control strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          {displayStart ? (
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                {displayStart} – {displayEnd}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)] ring-1 ring-[var(--border-hairline)]">
                {formatDurationCompact(activeDuration)}
              </span>
              <button
                type="button"
                onClick={onClearTime}
                title={t.flexibleTime}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] transition-colors hover:bg-white hover:text-[var(--ink-primary)]"
              >
                <X className="h-3 w-3" />
                <span className="hidden sm:inline">{t.flexibleTime}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--ink-secondary)]">
                {t.flexibleTime}
              </span>
              <button
                type="button"
                onClick={() => {
                  const slot = findSuggestedSlot(otherStops, durationMinutes);
                  onChangeTime(slot.start, slot.end);
                }}
                className="rounded-full bg-[var(--ink-primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#243044]"
              >
                {t.setTimeAction}
              </button>
            </div>
          )}
        </div>

        {/* Quick duration presets */}
        {displayStart && (
          <div className="flex items-center gap-1">
            {DURATION_PRESETS.map((preset) => {
              const isSelected = activeDuration === preset.mins;
              return (
                <button
                  key={preset.mins}
                  type="button"
                  onClick={() => {
                    if (activeStartMin === null) return;
                    const nextEnd = Math.min(
                      23 * 60 + 45,
                      activeStartMin + preset.mins
                    );
                    onChangeTime(
                      formatMinutesToHHMM(activeStartMin),
                      formatMinutesToHHMM(nextEnd)
                    );
                  }}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
                    isSelected
                      ? "bg-[var(--ink-primary)] text-white"
                      : "bg-white text-[var(--ink-secondary)] ring-1 ring-[var(--border-hairline)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable interactive timeline */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 px-3.5 py-1.5 text-[11px] text-[var(--ink-muted)]">
          <span>{t.tapOrDragTimeline}</span>
          {optionKey && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
              style={{
                backgroundColor: optionKey === "a" ? "#8E1B2E" : "#156F52",
              }}
            >
              {optionKey === "a" ? optALabel : optBLabel}
            </span>
          )}
        </div>

        <div
          ref={scrollRef}
          className="rumo-scroll relative max-h-[260px] overflow-y-auto sm:max-h-[300px]"
        >
          <div
            ref={gridRef}
            onClick={handleGridClick}
            style={{ height: `${totalHeightPx}px` }}
            className="relative cursor-pointer select-none"
          >
            {/* Hour grid lines */}
            {hours.map((hour) => {
              const top = (hour - startHour) * PX_PER_HOUR;
              return (
                <div
                  key={hour}
                  style={{ top: `${top}px`, height: `${PX_PER_HOUR}px` }}
                  className="pointer-events-none absolute left-0 right-0 flex items-start border-t border-[var(--border-hairline)]/75"
                >
                  <span className="w-12 shrink-0 -translate-y-2 px-2 text-right text-[10px] font-medium tabular-nums text-[var(--ink-muted)]">
                    {String(hour).padStart(2, "0")}:00
                  </span>
                  <div className="h-full flex-1 border-l border-[var(--border-hairline)]/60" />
                </div>
              );
            })}

            {/* Stops layer (offset by 48px hour gutter) */}
            <div className="pointer-events-none absolute bottom-0 left-12 right-2.5 top-0">
              {/* Existing day stops */}
              {positionedStops.map(({ stop, startMin, endMin }) => {
                const top = minutesToTopPx(startMin);
                const height = minutesToHeightPx(endMin - startMin);
                const isOptA = stop.optionKey === "a";
                const isOptB = stop.optionKey === "b";
                const layoutClass = isOptA
                  ? "left-0 right-[51%]"
                  : isOptB
                  ? "left-[51%] right-0"
                  : "left-0 right-0";
                const borderAccent = isOptA
                  ? "#8E1B2E"
                  : isOptB
                  ? "#156F52"
                  : "var(--border-strong, #D5CEC2)";

                return (
                  <div
                    key={stop.id}
                    style={{
                      top: `${top + 1}px`,
                      height: `${Math.max(24, height - 2)}px`,
                      borderLeftColor: borderAccent,
                    }}
                    className={`absolute ${layoutClass} overflow-hidden rounded-xl border border-[var(--border-hairline)] border-l-[3px] bg-[var(--bg-surface)]/92 px-2.5 py-1 shadow-2xs`}
                  >
                    <div className="flex items-baseline justify-between gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-[var(--ink-primary)]">
                        {localizeVenueName(stop.name, locale)}
                      </span>
                      <span className="shrink-0 text-[10px] tabular-nums text-[var(--ink-muted)]">
                        {stop.plannedStart}
                      </span>
                    </div>
                    {height >= 42 && (isOptA || isOptB) && (
                      <span className="mt-0.5 block truncate text-[10px] font-medium text-[var(--ink-muted)]">
                        {isOptA ? optALabel : optBLabel}
                      </span>
                    )}
                  </div>
                );
              })}

              {/* Active draggable stop block */}
              {activeStartMin !== null && activeEndMin !== null && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => startPointerDrag(e, "move")}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    top: `${minutesToTopPx(activeStartMin) + 1}px`,
                    height: `${Math.max(
                      32,
                      minutesToHeightPx(activeEndMin - activeStartMin) - 2
                    )}px`,
                    backgroundColor: activeAccentColor,
                  }}
                  className={`pointer-events-auto absolute z-20 flex touch-none flex-col justify-between overflow-hidden rounded-xl px-2.5 py-1.5 text-white shadow-md ring-2 ring-white/90 transition-shadow ${
                    optionKey === "a"
                      ? "left-0 right-[51%]"
                      : optionKey === "b"
                      ? "left-[51%] right-0"
                      : "left-0 right-0"
                  } ${dragState ? "cursor-grabbing shadow-xl" : "cursor-grab"}`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1">
                      <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate text-xs font-semibold">
                        {placeName.trim() ||
                          (locale === "pt-PT" ? "Novo local" : "New place")}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                      {displayStart}–{displayEnd}
                    </span>
                  </div>

                  {/* Bottom resize handle */}
                  <div
                    onPointerDown={(e) => startPointerDrag(e, "resize")}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="mx-auto mt-auto flex h-3 w-full cursor-ns-resize touch-none items-end justify-center pb-0.5"
                    aria-label={
                      locale === "pt-PT"
                        ? "Ajustar duração"
                        : "Resize duration"
                    }
                  >
                    <span className="h-1 w-8 rounded-full bg-white/55" />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Overlap helper: 1-click split into parallel track */}
      {overlappingStop && !optionKey && onSelectParallel && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-brass)]/35 bg-[#FDF9F1] px-3.5 py-2.5 text-xs">
          <span className="text-[var(--ink-primary)]">
            {t.overlapWithLabel}{" "}
            <strong className="font-semibold">
              {localizeVenueName(overlappingStop.name, locale)}
            </strong>{" "}
            <span className="tabular-nums text-[var(--ink-secondary)]">
              ({overlappingStop.plannedStart}
              {overlappingStop.plannedEnd
                ? `–${overlappingStop.plannedEnd}`
                : ""}
              )
            </span>
          </span>
          <button
            type="button"
            onClick={() => onSelectParallel(overlappingStop)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#243044]"
          >
            <GitFork className="h-3 w-3" />
            {t.makeParallelAction}
          </button>
        </div>
      )}
    </div>
  );
}
