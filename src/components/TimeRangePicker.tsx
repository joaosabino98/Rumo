"use client";

import { ArrowRight, Clock, X } from "lucide-react";
import type { Locale } from "@/lib/i18n";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const BASE_MINUTES = [
  "00",
  "05",
  "10",
  "15",
  "20",
  "25",
  "30",
  "35",
  "40",
  "45",
  "50",
  "55",
];

const DURATION_PRESETS = [
  { mins: 30, label: "30m" },
  { mins: 60, label: "1h" },
  { mins: 90, label: "1h30" },
  { mins: 120, label: "2h" },
  { mins: 180, label: "3h" },
];

function parseHHMM(value: string): { h: string; m: string } | null {
  if (!value || !value.includes(":")) return null;
  const [rawH, rawM] = value.split(":");
  const hNum = Number(rawH);
  const mNum = Number(rawM);
  if (
    Number.isNaN(hNum) ||
    Number.isNaN(mNum) ||
    hNum < 0 ||
    hNum > 23 ||
    mNum < 0 ||
    mNum > 59
  ) {
    return null;
  }
  return {
    h: String(hNum).padStart(2, "0"),
    m: String(mNum).padStart(2, "0"),
  };
}

function toMinutes(value: string): number | null {
  const parsed = parseHHMM(value);
  if (!parsed) return null;
  return Number(parsed.h) * 60 + Number(parsed.m);
}

function fromMinutes(total: number): string {
  const clamped = Math.min(23 * 60 + 55, Math.max(0, total));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDurationCompact(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function TimeCapsule({
  label,
  value,
  onChange,
  compact,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  compact?: boolean;
}) {
  const parsed = parseHHMM(value);
  const minuteOptions =
    parsed && !BASE_MINUTES.includes(parsed.m)
      ? [...BASE_MINUTES, parsed.m].sort()
      : BASE_MINUTES;

  return (
    <div className="min-w-0 flex-1">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
        {label}
      </span>
      <div
        className={`flex items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-colors focus-within:border-[var(--ink-primary)] ${
          compact ? "h-10 px-2" : "h-11 px-2.5"
        }`}
      >
        <select
          aria-label={`${label} (hora)`}
          value={parsed?.h ?? ""}
          onChange={(e) => {
            const nextH = e.target.value;
            if (!nextH) {
              onChange("");
            } else {
              onChange(`${nextH}:${parsed?.m ?? "00"}`);
            }
          }}
          className="cursor-pointer appearance-none bg-transparent py-1 text-center text-sm font-semibold tabular-nums text-[var(--ink-primary)] outline-none"
        >
          <option value="">--</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="mx-0.5 text-sm font-semibold text-[var(--ink-muted)] select-none">
          :
        </span>
        <select
          aria-label={`${label} (minutos)`}
          value={parsed?.m ?? ""}
          onChange={(e) => {
            const nextM = e.target.value;
            if (!nextM) {
              onChange("");
            } else {
              onChange(`${parsed?.h ?? "09"}:${nextM}`);
            }
          }}
          className="cursor-pointer appearance-none bg-transparent py-1 text-center text-sm font-semibold tabular-nums text-[var(--ink-primary)] outline-none"
        >
          <option value="">--</option>
          {minuteOptions.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

interface TimeRangePickerProps {
  start: string;
  end: string;
  fallbackDuration: number;
  locale: Locale;
  compact?: boolean;
  onStartChange: (nextStart: string) => void;
  onEndChange: (nextEnd: string) => void;
  onClear?: () => void;
}

export function TimeRangePicker({
  start,
  end,
  fallbackDuration,
  locale,
  compact = false,
  onStartChange,
  onEndChange,
  onClear,
}: TimeRangePickerProps) {
  const startMin = toMinutes(start);
  const endMin = toMinutes(end);
  const activeDuration =
    startMin !== null && endMin !== null && endMin > startMin
      ? endMin - startMin
      : null;

  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
      <div className="flex items-end gap-2">
        <TimeCapsule
          label={locale === "pt-PT" ? "Início" : "Start"}
          value={start}
          onChange={onStartChange}
          compact={compact}
        />
        <div className="flex h-10 shrink-0 items-center justify-center text-[var(--ink-muted)]">
          <ArrowRight className="h-3.5 w-3.5" />
        </div>
        <TimeCapsule
          label={locale === "pt-PT" ? "Fim" : "End"}
          value={end}
          onChange={onEndChange}
          compact={compact}
        />
        {(start || end) && onClear && (
          <button
            type="button"
            onClick={onClear}
            title={locale === "pt-PT" ? "Limpar horário" : "Clear time"}
            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] transition-colors hover:border-[var(--border-hairline)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Duration readout & quick presets */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
          <Clock className="h-3 w-3 text-[var(--ink-muted)]" />
          {activeDuration
            ? formatDurationCompact(activeDuration)
            : formatDurationCompact(fallbackDuration)}
        </span>

        {startMin !== null && (
          <div className="flex flex-wrap items-center gap-1">
            {DURATION_PRESETS.map((preset) => {
              const isSelected = activeDuration === preset.mins;
              return (
                <button
                  key={preset.mins}
                  type="button"
                  onClick={() => onEndChange(fromMinutes(startMin + preset.mins))}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
                    isSelected
                      ? "bg-[var(--ink-primary)] text-white"
                      : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] ring-1 ring-[var(--border-hairline)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
