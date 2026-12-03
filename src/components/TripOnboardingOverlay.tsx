"use client";

import { useMemo, useState } from "react";
import { Check, GitFork, Sparkles, Ticket, X } from "lucide-react";
import type { ItineraryOptionRow, StopRow } from "@/lib/types";
import {
  computeTripOptionRawCost,
  formatEur,
  getOptionMeta,
  type OptionFilter,
} from "@/lib/costs";
import type { Dict, Locale } from "@/lib/i18n";
import { VIENNA_GALLERY, localizeVenueName } from "@/lib/media";

interface TripOnboardingOverlayProps {
  destinationName: string;
  tripTitle: string;
  itineraryOptions: ItineraryOptionRow[];
  stops: StopRow[];
  hasParallelOptions: boolean;
  locale: Locale;
  t: Dict;
  mode: "full" | "cards_only";
  initialName: string;
  currentDefault: OptionFilter;
  onComplete: (travelerName: string, chosenDefault: OptionFilter) => void;
  onClose?: () => void;
}

function shortenStopLabel(raw: string): string {
  const cleaned = raw.split(/\s*\(/)[0]?.trim() || raw;
  return cleaned.length > 38 ? `${cleaned.slice(0, 36)}…` : cleaned;
}

export function TripOnboardingOverlay({
  destinationName,
  tripTitle,
  itineraryOptions,
  stops,
  hasParallelOptions,
  locale,
  t,
  mode,
  initialName,
  currentDefault,
  onComplete,
  onClose,
}: TripOnboardingOverlayProps) {
  const [step, setStep] = useState<"name" | "cards">(
    mode === "cards_only" && initialName.trim() ? "cards" : "name"
  );
  const [nameInput, setNameInput] = useState(initialName);

  const isVienna = useMemo(() => {
    const lower = destinationName.toLowerCase();
    return (
      lower.includes("vienna") ||
      lower.includes("viena") ||
      lower.includes("wien")
    );
  }, [destinationName]);

  const optA = useMemo(
    () => getOptionMeta(itineraryOptions, "a", locale),
    [itineraryOptions, locale]
  );
  const optB = useMemo(
    () => getOptionMeta(itineraryOptions, "b", locale),
    [itineraryOptions, locale]
  );

  const rawCostA = useMemo(
    () => computeTripOptionRawCost(stops, "a"),
    [stops]
  );
  const rawCostB = useMemo(
    () => computeTripOptionRawCost(stops, "b"),
    [stops]
  );

  const highlightsA = useMemo(
    () =>
      stops
        .filter((s) => s.dayId !== null && s.optionKey === "a")
        .slice(0, 4)
        .map((s) => shortenStopLabel(localizeVenueName(s.name, locale))),
    [stops, locale]
  );

  const highlightsB = useMemo(
    () =>
      stops
        .filter((s) => s.dayId !== null && s.optionKey === "b")
        .slice(0, 4)
        .map((s) => shortenStopLabel(localizeVenueName(s.name, locale))),
    [stops, locale]
  );

  const firstName = nameInput.trim().split(/\s+/)[0] || "";

  function handleNameSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    if (!hasParallelOptions) {
      onComplete(cleaned, "compare");
      return;
    }
    setStep("cards");
  }

  function handlePickOption(choice: OptionFilter) {
    const finalName = nameInput.trim() || initialName.trim();
    onComplete(finalName, choice);
  }

  const photoA = useMemo(() => {
    if (isVienna) return VIENNA_GALLERY.hofburgWinter;
    const stop = stops.find(
      (s) => s.optionKey === "a" && (s.imageUrl || "").trim()
    );
    return stop?.imageUrl
      ? {
          src: stop.imageUrl,
          altPt: stop.name,
          altEn: stop.name,
          focalPoint: "center 48%",
        }
      : null;
  }, [isVienna, stops]);

  const photoB = useMemo(() => {
    if (isVienna) return VIENNA_GALLERY.freyungMarket;
    const stop = stops.find(
      (s) => s.optionKey === "b" && (s.imageUrl || "").trim()
    );
    return stop?.imageUrl
      ? {
          src: stop.imageUrl,
          altPt: stop.name,
          altEn: stop.name,
          focalPoint: "center 48%",
        }
      : null;
  }, [isVienna, stops]);

  const backdropSrc = useMemo(() => {
    if (isVienna) return VIENNA_GALLERY.grabenLights.src;
    const first = stops.find((s) => (s.imageUrl || "").trim());
    return first?.imageUrl || null;
  }, [isVienna, stops]);

  const cards = [
    {
      key: "a" as const,
      meta: optA,
      rawCost: rawCostA,
      highlights: highlightsA,
      accentHex: "#8E1B2E",
      badgeBg: "bg-[#8E1B2E]",
      ringActive: "ring-2 ring-[#E6C27A]",
      photo: photoA,
    },
    {
      key: "b" as const,
      meta: optB,
      rawCost: rawCostB,
      highlights: highlightsB,
      accentHex: "#156F52",
      badgeBg: "bg-[#156F52]",
      ringActive: "ring-2 ring-[#E6C27A]",
      photo: photoB,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0B111C]/92 text-white backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      {/* Full-bleed atmospheric background */}
      {backdropSrc && (
        <img
          src={backdropSrc}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-22 blur-[2px]"
        />
      )}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0B111C]/80 via-[#0B111C]/85 to-[#0B111C]/96" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-5 py-8 sm:px-8 sm:py-12">
        {step === "name" ? (
          <div className="rumo-fade-up mx-auto w-full max-w-md rounded-3xl border border-white/15 bg-white/[0.07] p-7 shadow-2xl backdrop-blur-xl sm:p-9">
            <p className="text-xs font-medium text-[#E6C27A]">{tripTitle}</p>
            <h2 className="mt-2 font-display text-3xl font-medium leading-tight text-white sm:text-4xl">
              {t.welcomeHeadline}
            </h2>
            <p className="mt-2 text-sm text-white/75">{t.yourNamePrompt}</p>

            <form onSubmit={handleNameSubmit} className="mt-6 space-y-3.5">
              <input
                type="text"
                required
                autoFocus
                maxLength={60}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={t.yourNamePlaceholder}
                className="w-full rounded-2xl border border-white/20 bg-black/35 px-4 py-3.5 text-base font-medium text-white placeholder:text-white/40 outline-none transition-colors focus:border-[#E6C27A] focus:bg-black/50"
              />
              <button
                type="submit"
                disabled={nameInput.trim().length < 2}
                className="w-full rounded-full bg-white py-3.5 text-sm font-semibold text-[#141B26] shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#FAF8F5] disabled:opacity-50"
              >
                {t.saveName}
              </button>
            </form>
          </div>
        ) : (
          <div className="rumo-fade-up space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-[#E6C27A]">
                  {firstName
                    ? locale === "pt-PT"
                      ? `Olá, ${firstName}`
                      : `Hi, ${firstName}`
                    : tripTitle}
                </p>
                <h2 className="mt-1 font-display text-3xl font-medium leading-tight text-white sm:text-5xl">
                  {t.onboardingRhythmTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-white/80 sm:text-base">
                  {t.onboardingSharedNote}
                </p>
              </div>

              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="shrink-0 rounded-full border border-white/20 bg-white/10 p-2.5 text-white/80 backdrop-blur-md transition-colors hover:bg-white/20 hover:text-white"
                  aria-label={t.close}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Two Full-Bleed Photographic Rhythm Cards */}
            <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-2 md:gap-6 md:overflow-visible md:px-0">
              {cards.map(
                ({ key, meta, rawCost, highlights, badgeBg, ringActive, photo }) => {
                  const displayCost = meta.row?.passAdjustedTotalEur ?? rawCost;
                  const isCurrent = currentDefault === key && mode === "cards_only";
                  const passName = meta.row?.recommendedPassName;

                  return (
                    <div
                      key={key}
                      onClick={() => handlePickOption(key)}
                      className={`group relative flex min-h-[450px] w-[86vw] shrink-0 snap-center cursor-pointer flex-col justify-between overflow-hidden rounded-3xl border border-white/18 bg-[#101826] p-6 shadow-2xl transition-all duration-300 hover:-translate-y-1 hover:border-white/40 sm:min-h-[490px] sm:p-8 md:w-auto ${
                        isCurrent ? ringActive : ""
                      }`}
                    >
                      {photo ? (
                        <img
                          src={photo.src}
                          alt={locale === "pt-PT" ? photo.altPt : photo.altEn}
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                          style={{ objectPosition: photo.focalPoint }}
                        />
                      ) : (
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              key === "a"
                                ? "linear-gradient(155deg, #4A101C 0%, #101826 75%)"
                                : "linear-gradient(155deg, #0E4432 0%, #101826 75%)",
                          }}
                        />
                      )}

                      {/* Rich layered dusk gradient so photography shines at top and text pops at bottom */}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090E17] via-[#090E17]/72 to-[#090E17]/20" />

                      {/* Top Badges: Option Pill + Price */}
                      <div className="relative z-10 flex items-start justify-between gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full ${badgeBg} px-3.5 py-1.5 text-xs font-semibold text-white shadow-md`}
                        >
                          <GitFork className="h-3.5 w-3.5" />
                          {key === "a"
                            ? locale === "pt-PT"
                              ? "Opção A"
                              : "Option A"
                            : locale === "pt-PT"
                            ? "Opção B"
                            : "Option B"}
                        </span>

                        <div className="rounded-2xl border border-white/20 bg-black/45 px-3.5 py-2 text-right backdrop-blur-md">
                          <div className="font-display text-2xl font-medium leading-none tabular-nums text-white">
                            {formatEur(displayCost, locale)}
                          </div>
                          <div className="mt-1 text-[11px] text-[#E6C27A]">
                            {meta.row?.passAdjustedTotalEur
                              ? t.withRecommendedPasses
                              : t.perPerson}
                          </div>
                        </div>
                      </div>

                      {/* Bottom Story, Exclusive Stops & Action */}
                      <div className="relative z-10 mt-16 space-y-4">
                        <div>
                          <h3 className="font-display text-2xl font-medium leading-snug text-white sm:text-3xl">
                            {meta.label}
                          </h3>
                          {meta.tagline && (
                            <p className="mt-2 text-sm leading-relaxed text-white/85">
                              {meta.tagline}
                            </p>
                          )}
                        </div>

                        {highlights.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {highlights.map((h) => (
                              <span
                                key={h}
                                className="inline-flex items-center gap-1 rounded-full border border-white/18 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/95 backdrop-blur-md"
                              >
                                <Sparkles className="h-2.5 w-2.5 text-[#E6C27A]" />
                                {h}
                              </span>
                            ))}
                          </div>
                        )}

                        {passName && (
                          <p className="flex items-center gap-1.5 text-xs text-white/75">
                            <Ticket className="h-3.5 w-3.5 shrink-0 text-[#E6C27A]" />
                            <span className="truncate">{passName}</span>
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePickOption(key);
                          }}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white py-3.5 text-xs font-semibold text-[#141B26] shadow-lg transition-transform group-hover:scale-[1.01] hover:bg-[#FAF8F5] sm:text-sm"
                        >
                          {isCurrent && <Check className="h-4 w-4 text-[#156F52]" />}
                          {t.pickThisRhythm}
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {/* Footer Escape Hatch: Compare Side-by-Side */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => handlePickOption("compare")}
                className="rounded-full border border-white/22 bg-white/8 px-6 py-2.5 text-xs font-semibold text-white/90 backdrop-blur-md transition-colors hover:border-white/40 hover:bg-white/16 sm:text-sm"
              >
                {t.compareBothAction}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
