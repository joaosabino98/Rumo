"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  GitFork,
  Home,
  MapPin,
  MinusCircle,
  PlaneLanding,
  PlaneTakeoff,
  Scale,
  Sparkles,
} from "lucide-react";
import type {
  ItineraryOptionRow,
  PassRecommendationRow,
  StayRow,
  StopRow,
  TransportLegRow,
} from "@/lib/types";
import {
  computeTripOptionRawCost,
  formatEur,
  getOptionMeta,
} from "@/lib/costs";
import { pickLocale, type Dict, type Locale } from "@/lib/i18n";
import { EDITORIAL_PLACEHOLDERS, localizeVenueName } from "@/lib/media";

interface PassesDrawerProps {
  slug: string;
  travelerCount: number;
  passes: PassRecommendationRow[];
  itineraryOptions: ItineraryOptionRow[];
  stops: StopRow[];
  stays: StayRow[];
  transportLegs: TransportLegRow[];
  isOrganizer: boolean;
  locale: Locale;
  t: Dict;
  onRefresh: () => Promise<void>;
}

export function PassesDrawer({
  slug,
  travelerCount,
  passes,
  itineraryOptions,
  stops,
  stays,
  transportLegs,
  isOrganizer,
  locale,
  t,
  onRefresh,
}: PassesDrawerProps) {
  const [rawBooking, setRawBooking] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseMessage, setParseMessage] = useState<string | null>(null);

  const hasParallelOptions = stops.some(
    (s) => s.dayId && (s.optionKey === "a" || s.optionKey === "b")
  );
  const optA = getOptionMeta(itineraryOptions, "a", locale);
  const optB = getOptionMeta(itineraryOptions, "b", locale);
  const rawCostA = computeTripOptionRawCost(stops, "a");
  const rawCostB = computeTripOptionRawCost(stops, "b");

  async function handleParseLogistics(e: React.FormEvent) {
    e.preventDefault();
    if (!rawBooking.trim()) return;
    setParsing(true);
    setParseMessage(null);
    try {
      const res = await fetch("/api/ai/parse-logistics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: rawBooking,
          tripSlug: slug,
          saveToTrip: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setParseMessage(data.error || t.aiOfflineHint);
      } else {
        setRawBooking("");
        setParseMessage(
          locale === "pt-PT"
            ? `${data.legs?.length ?? 0} ligação(ões) extraída(s) e guardada(s).`
            : `${data.legs?.length ?? 0} transport leg(s) extracted and saved.`
        );
        await onRefresh();
      }
    } catch {
      setParseMessage(t.aiOfflineHint);
    } finally {
      setParsing(false);
    }
  }

  const heroImage = (() => {
    const transitOrStayPhoto = stops.find(
      (s) =>
        (s.category === "transit" || s.category === "stay") &&
        (s.imageUrl || "").trim()
    );
    if (transitOrStayPhoto?.imageUrl) {
      return {
        src: transitOrStayPhoto.imageUrl,
        alt: transitOrStayPhoto.name,
      };
    }
    const anyStopPhoto = stops.find((s) => (s.imageUrl || "").trim());
    if (anyStopPhoto?.imageUrl) {
      return {
        src: anyStopPhoto.imageUrl,
        alt: anyStopPhoto.name,
      };
    }
    return {
      src: EDITORIAL_PLACEHOLDERS.logisticsBanner.src,
      alt:
        locale === "pt-PT"
          ? EDITORIAL_PLACEHOLDERS.logisticsBanner.altPt
          : EDITORIAL_PLACEHOLDERS.logisticsBanner.altEn,
    };
  })();

  return (
    <div className="rumo-fade-up space-y-12">
      {/* Visual Arrival & Passes Header */}
      <section className="grid overflow-hidden rounded-3xl bg-[var(--bg-night)] text-white lg:grid-cols-12">
        {heroImage ? (
          <div className="relative min-h-[240px] lg:col-span-5">
            <img
              src={heroImage.src}
              alt={heroImage.alt}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#101826] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#101826]" />
          </div>
        ) : (
          <div className="relative min-h-[120px] bg-[radial-gradient(circle_at_25%_35%,rgba(230,194,122,0.22),transparent_60%),radial-gradient(circle_at_80%_80%,rgba(142,27,46,0.26),transparent_55%)] lg:col-span-4" />
        )}

        <div
          className={`flex flex-col justify-center p-6 sm:p-8 lg:p-10 ${
            heroImage ? "lg:col-span-7" : "lg:col-span-8"
          }`}
        >
          <p className="text-xs font-medium tabular-nums text-[#E6C27A]">
            {travelerCount} {t.travelers}
          </p>
          <h2 className="mt-2 font-display text-3xl font-medium text-white sm:text-4xl">
            {locale === "pt-PT"
              ? "Voos, estadia e passes da cidade"
              : "Flights, stay & city passes"}
          </h2>
          <p className="mt-2.5 max-w-[52ch] text-sm leading-relaxed text-white/80">
            {locale === "pt-PT"
              ? "Ligações de aeroporto, notas de chegada e os passes que compensam em cada ritmo."
              : "Airport links, arrival notes, and the passes worth buying for each pace."}
          </p>
        </div>
      </section>

      {/* Flights & Basecamp Grid */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Flights */}
        <div className="space-y-4 lg:col-span-7">
          <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {t.logistics}
          </h3>
          {transportLegs.map((leg) => (
            <div
              key={leg.id}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
                <div className="flex items-center gap-2.5">
                  {leg.direction === "arrival" ? (
                    <PlaneLanding className="h-5 w-5 text-[#156F52]" />
                  ) : (
                    <PlaneTakeoff className="h-5 w-5 text-[#18649A]" />
                  )}
                  <span className="font-display text-xl font-medium tabular-nums text-[var(--ink-primary)]">
                    {leg.code}
                  </span>
                  <span className="rounded-full bg-[var(--bg-stone)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                    {leg.direction === "arrival" ? t.arrival : t.departure}
                  </span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
                  {leg.departureTime.replace("T", " · ").slice(5)} →{" "}
                  {leg.arrivalTime.slice(11, 16)}
                </span>
              </div>
              <p className="mt-3 text-xs font-semibold text-[var(--ink-primary)]">
                {leg.terminalOrStation}
              </p>
              <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                {pickLocale(
                  locale,
                  leg.transferSummaryPt,
                  leg.transferSummaryEn
                )}
              </p>
            </div>
          ))}
        </div>

        {/* Basecamp Stay */}
        <div className="space-y-4 lg:col-span-5">
          <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {t.stayAnchor}
          </h3>
          {stays.map((stay) => (
            <div
              key={stay.id}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/65 p-6"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-garnet)]">
                <Home className="h-4 w-4" />
                <span>
                  {stay.startDate && stay.endDate
                    ? `${stay.startDate} – ${stay.endDate}`
                    : locale === "pt-PT"
                    ? "Datas por definir"
                    : "Flexible dates"}
                </span>
              </div>
              <h4 className="mt-2 font-display text-2xl font-medium text-[var(--ink-primary)]">
                {stay.externalUrl ? (
                  <a
                    href={stay.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-[var(--accent-garnet)] hover:underline"
                  >
                    {localizeVenueName(stay.name, locale)}
                  </a>
                ) : (
                  localizeVenueName(stay.name, locale)
                )}
              </h4>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {stay.address}
              </p>

              {stay.externalUrl && (
                <div className="mt-3">
                  <a
                    href={stay.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] hover:text-[var(--accent-garnet)]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {t.stayWebsite}
                  </a>
                </div>
              )}

              {stay.checkInNotePt && (
                <div className="mt-5 border-t border-[var(--border-hairline)] pt-4 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    {t.checkIn}:{" "}
                  </strong>
                  {pickLocale(locale, stay.checkInNotePt, stay.checkInNoteEn)}
                </div>
              )}

              {stay.luggageStrategyNotePt && (
                <div className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    {t.luggageStrategy}:{" "}
                  </strong>
                  {pickLocale(
                    locale,
                    stay.luggageStrategyNotePt,
                    stay.luggageStrategyNoteEn
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Route Options Cost Summary */}
      {hasParallelOptions && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              {locale === "pt-PT"
                ? "Total estimado por ritmo"
                : "Estimated total by pace"}
            </h3>
            <span className="text-xs text-[var(--ink-secondary)]">
              {t.perPerson} · {t.excludingMeals}
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {(
              [
                { key: "a" as const, meta: optA, rawCost: rawCostA, accent: "#8E1B2E" },
                { key: "b" as const, meta: optB, rawCost: rawCostB, accent: "#156F52" },
              ]
            ).map(({ key, meta, rawCost, accent }) => {
              const row = meta.row;
              const passTotal = row?.passAdjustedTotalEur;
              const savingsNote = row
                ? pickLocale(locale, row.passSavingsNotePt, row.passSavingsNoteEn)
                : "";

              return (
                <div
                  key={key}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          style={{
                            backgroundColor: `${accent}16`,
                            color: accent,
                          }}
                        >
                          <GitFork className="h-3 w-3" />
                          {meta.label}
                        </span>
                        {meta.tagline && (
                          <p className="mt-2.5 max-w-[50ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                            {meta.tagline}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="font-display text-2xl font-medium tabular-nums text-[var(--ink-primary)]">
                          {formatEur(passTotal ?? rawCost, locale)}
                        </div>
                        <div className="text-[11px] text-[var(--ink-secondary)]">
                          {passTotal
                            ? t.withRecommendedPasses
                            : t.rawTicketsTotal}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 space-y-1.5 border-t border-[var(--border-hairline)] pt-3.5 text-xs">
                    <div className="flex items-center justify-between tabular-nums text-[var(--ink-secondary)]">
                      <span>
                        {locale === "pt-PT"
                          ? "Soma das paragens nos 5 dias (sem passe urbano)"
                          : "5-day stop admissions & airport links (before pass)"}
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {formatEur(rawCost, locale)}
                      </span>
                    </div>
                    {row?.recommendedPassName && (
                      <div className="flex items-center justify-between text-[var(--ink-secondary)]">
                        <span>
                          {locale === "pt-PT"
                            ? "Combinação recomendada"
                            : "Recommended pass pairing"}
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {row.recommendedPassName}
                        </span>
                      </div>
                    )}
                    {savingsNote && (
                      <p className="pt-1 font-medium leading-relaxed text-[#156F52]">
                        {savingsNote}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Passes Comparison */}
      <section>
        <h3 className="font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
          {t.passesTitle}
        </h3>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {passes.map((pass) => {
            const isRec = pass.verdict === "recommended";
            const isCond = pass.verdict === "conditional";
            const badge = isRec
              ? {
                  label: t.verdictRecommended,
                  cls: "bg-[#156F52]/12 text-[#156F52]",
                  Icon: CheckCircle2,
                }
              : isCond
              ? {
                  label: t.verdictConditional,
                  cls: "bg-[#B46914]/12 text-[#9A580D]",
                  Icon: Scale,
                }
              : {
                  label: t.verdictSkip,
                  cls: "bg-[#8E1B2E]/10 text-[#8E1B2E]",
                  Icon: MinusCircle,
                };
            const Icon = badge.Icon;

            const targetLabel =
              pass.targetOptionKey === "a"
                ? optA.label
                : pass.targetOptionKey === "b"
                ? optB.label
                : t.wholeGroup;

            return (
              <div
                key={pass.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  isRec
                    ? "border-[#156F52]/40 bg-[var(--bg-surface)] shadow-xs"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-[var(--bg-stone)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                          {targetLabel}
                        </span>
                      </div>
                      <h4 className="mt-2 font-display text-xl font-medium text-[var(--ink-primary)]">
                        {pass.name}
                      </h4>
                    </div>
                    <div className="shrink-0 text-right font-display text-2xl font-medium tabular-nums text-[var(--ink-primary)]">
                      {formatEur(pass.priceEur, locale)}
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {pickLocale(
                      locale,
                      pass.coverageSummaryPt,
                      pass.coverageSummaryEn
                    )}
                  </p>
                </div>

                <p className="mt-4 border-t border-[var(--border-hairline)] pt-3 text-xs font-medium leading-relaxed text-[var(--ink-primary)]">
                  {pickLocale(
                    locale,
                    pass.mathBreakdownPt,
                    pass.mathBreakdownEn
                  )}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Organizer AI Booking Text Parser */}
      {isOrganizer && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-garnet)]" />
            <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
              {t.flightParserTitle}
            </h3>
          </div>
          <form onSubmit={handleParseLogistics} className="mt-4 space-y-3">
            <textarea
              rows={3}
              value={rawBooking}
              onChange={(e) => setRawBooking(e.target.value)}
              placeholder={t.flightParserPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
            />
            {parseMessage && (
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                {parseMessage}
              </p>
            )}
            <button
              type="submit"
              disabled={parsing || rawBooking.trim().length < 8}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--ink-primary)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {parsing ? t.parsing : t.parseBooking}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
