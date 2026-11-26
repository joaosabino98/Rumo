"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ExternalLink,
  GitFork,
  Home,
  MapPin,
  PlaneLanding,
  PlaneTakeoff,
  Sunset,
  Ticket,
  Users,
} from "lucide-react";
import type { FullTripPayload, TripRow } from "@/lib/types";
import {
  computeDayOptionCost,
  computeTripOptionRawCost,
  formatEur,
  getOptionMeta,
} from "@/lib/costs";
import {
  dictionary,
  formatShortDate,
  pickLocale,
  type Locale,
} from "@/lib/i18n";
import {
  VIENNA_GALLERY,
  getDayChapterPlace,
  getDayHeroMedia,
  localizeVenueName,
} from "@/lib/media";
import { WeatherIcon, formatTemp } from "./WeatherIcon";

interface HomeExperienceProps {
  allTrips: TripRow[];
  featuredPayload: FullTripPayload | null;
}

export function HomeExperience({
  allTrips,
  featuredPayload,
}: HomeExperienceProps) {
  const [locale, setLocale] = useState<Locale>(
    featuredPayload?.trip.defaultLocale === "en" ? "en" : "pt-PT"
  );

  useEffect(() => {
    const saved = window.localStorage.getItem("rumo_locale");
    if (saved === "pt-PT" || saved === "en") {
      setLocale(saved);
    }
  }, []);

  function switchLocale(next: Locale) {
    setLocale(next);
    window.localStorage.setItem("rumo_locale", next);
  }

  const t = dictionary[locale];
  const featured = featuredPayload?.trip ?? allTrips[0] ?? null;

  if (!featured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
        <p className="font-display text-2xl text-[var(--ink-primary)]">
          Rumo
        </p>
      </div>
    );
  }

  const weatherByDate = new Map(
    (featuredPayload?.weather ?? []).map((w) => [w.date, w])
  );
  const stay = featuredPayload?.stays[0] ?? null;
  const arrivalLeg =
    featuredPayload?.transportLegs.find((l) => l.direction === "arrival") ??
    null;
  const departureLeg =
    featuredPayload?.transportLegs.find((l) => l.direction === "departure") ??
    null;

  const chapterCards = (featuredPayload?.days ?? []).map((day) => {
    const media = getDayHeroMedia(day.dayIndex);
    const shortDate = formatShortDate(day.date, locale);
    const weather = weatherByDate.get(day.date);
    const dayStops = (featuredPayload?.stops ?? []).filter(
      (s) => s.dayId === day.id
    );
    const stopCount = dayStops.filter((s) => s.optionKey !== "b").length;
    const costA = computeDayOptionCost(dayStops, "a");
    const costB = computeDayOptionCost(dayStops, "b");
    return {
      day,
      media,
      shortDate,
      weather,
      stopCount,
      costA,
      costB,
    };
  });

  const itineraryOptions = featuredPayload?.itineraryOptions ?? [];
  const hasParallelOptions = (featuredPayload?.stops ?? []).some(
    (s) => s.dayId && (s.optionKey === "a" || s.optionKey === "b")
  );
  const optA = getOptionMeta(itineraryOptions, "a", locale);
  const optB = getOptionMeta(itineraryOptions, "b", locale);
  const rawCostA = computeTripOptionRawCost(featuredPayload?.stops ?? [], "a");
  const rawCostB = computeTripOptionRawCost(featuredPayload?.stops ?? [], "b");

  const secondaryTrips = allTrips.filter((tr) => tr.id !== featured.id);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Full-bleed Atmospheric Cover Hero */}
      <section className="relative flex min-h-[84vh] flex-col justify-between overflow-hidden bg-[var(--bg-night)] text-white">
        <img
          src={VIENNA_GALLERY.grabenLights.src}
          alt={
            locale === "pt-PT"
              ? VIENNA_GALLERY.grabenLights.altPt
              : VIENNA_GALLERY.grabenLights.altEn
          }
          className="rumo-hero-photo absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: VIENNA_GALLERY.grabenLights.focalPoint }}
        />
        {/* Cinematic dusk vignette for crisp legibility without washing out the chandeliers */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B111C] via-[#0B111C]/50 to-[#0B111C]/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B111C]/75 via-[#0B111C]/25 to-transparent" />

        {/* Top Floating Masthead */}
        <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 sm:px-10">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-medium tracking-tight text-white">
              Rumo
            </span>
            <span className="hidden text-xs text-white/70 sm:inline">
              {locale === "pt-PT"
                ? "Caderno de viagem colaborativo"
                : "Collaborative travel journal"}
            </span>
          </div>

          <div className="inline-flex rounded-full border border-white/20 bg-black/30 p-0.5 text-xs font-medium backdrop-blur-md">
            <button
              type="button"
              onClick={() => switchLocale("pt-PT")}
              className={`rounded-full px-3 py-1 transition-colors ${
                locale === "pt-PT"
                  ? "bg-white text-[#141B26]"
                  : "text-white/80 hover:text-white"
              }`}
            >
              PT
            </button>
            <button
              type="button"
              onClick={() => switchLocale("en")}
              className={`rounded-full px-3 py-1 transition-colors ${
                locale === "en"
                  ? "bg-white text-[#141B26]"
                  : "text-white/80 hover:text-white"
              }`}
            >
              EN
            </button>
          </div>
        </header>

        {/* Cover Story Headline & Primary Invitation */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-12 pt-20 sm:px-10 sm:pb-16">
          <div className="max-w-2xl">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium tabular-nums text-white/85">
              <span>{featured.destinationName}</span>
              <span aria-hidden="true" className="text-white/40">
                /
              </span>
              <span>
                {locale === "pt-PT"
                  ? "28 de novembro a 2 de dezembro de 2026"
                  : "28 November – 2 December 2026"}
              </span>
              <span aria-hidden="true" className="text-white/40">
                /
              </span>
              <span>
                {featured.travelerCount} {t.travelers}
              </span>
            </p>

            <h1 className="mt-3 font-display text-4xl font-medium leading-[1.05] text-white sm:text-6xl lg:text-[4.25rem]">
              {pickLocale(locale, featured.titlePt, featured.titleEn)}
            </h1>

            <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-white/85 sm:text-lg">
              {locale === "pt-PT"
                ? "Cinco dias de inverno entre salões barrocos, Kaiserschmarrn quente no Café Demel, comboios em miniatura à mesa e mercados iluminados quando a noite cai às quatro da tarde."
                : "Five winter days across gilded Baroque halls, warm Kaiserschmarrn at Café Demel, tabletop miniature trains, and glowing Advent squares after the four-o'clock dusk."}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={`/t/${featured.slug}`}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#141B26] shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#FAF8F5]"
              >
                {locale === "pt-PT"
                  ? "Entrar na viagem"
                  : "Enter the experience"}
              </Link>

              <Link
                href={`/t/${featured.slug}?tab=passes`}
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-5 py-3.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                <Ticket className="h-4 w-4 text-[#E6C27A]" />
                {locale === "pt-PT"
                  ? "Ver voos, estadia e passes"
                  : "View flights, stay & passes"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter Gallery: 5 Days as Photographic Portraits */}
      {chapterCards.length > 0 && (
        <section className="mx-auto max-w-7xl px-6 py-16 sm:px-10 sm:py-20">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-3xl font-medium text-[var(--ink-primary)] sm:text-4xl">
                {locale === "pt-PT"
                  ? "A viagem em cinco capítulos"
                  : "The journey in five chapters"}
              </h2>
              <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                {locale === "pt-PT"
                  ? "Cada dia agrupa bairros vizinhos para caminhar sem pressa durante a luz da manhã e viver os mercados iluminados depois do pôr do sol às 16:04."
                  : "Each day groups neighboring districts for unhurried daylight exploring before stepping into Vienna's illuminated markets after the 16:04 sunset."}
              </p>
            </div>
            <Link
              href={`/t/${featured.slug}?day=all`}
              className="text-sm font-semibold text-[var(--accent-garnet)] hover:underline"
            >
              {locale === "pt-PT"
                ? "Ver mapa completo dos 5 dias"
                : "View full 5-day map"}
            </Link>
          </div>

          <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {chapterCards.map(
              ({ day, media, shortDate, weather, stopCount, costA, costB }) => {
                const placeCue = getDayChapterPlace(day.dayIndex, locale);
                const costLabel =
                  Math.abs(costA - costB) > 0.05
                    ? `${formatEur(costB, locale)} – ${formatEur(costA, locale)}`
                    : formatEur(costA, locale);
                return (
                  <Link
                    key={day.id}
                    href={`/t/${featured.slug}?day=${day.id}`}
                    className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl bg-[var(--bg-night)] p-5 text-white shadow-sm"
                  >
                    <img
                      src={media.src}
                      alt={locale === "pt-PT" ? media.altPt : media.altEn}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      style={{ objectPosition: media.focalPoint }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0C1320]/95 via-[#0C1320]/40 to-transparent" />

                    <div className="relative z-10">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium tabular-nums text-white/80">
                        <span>
                          {shortDate.weekday}, {shortDate.dayNum}{" "}
                          {shortDate.month}
                        </span>
                        {weather && (
                          <span className="inline-flex items-center gap-1">
                            <WeatherIcon
                              code={weather.weatherCode}
                              className="h-3.5 w-3.5"
                            />
                            {Math.round(weather.tempMax)}° /{" "}
                            {Math.round(weather.tempMin)}°
                          </span>
                        )}
                      </div>

                      <h3 className="mt-2 font-display text-xl font-medium leading-snug text-white">
                        {placeCue ||
                          pickLocale(locale, day.titlePt, day.titleEn)}
                      </h3>

                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-white/75">
                        {pickLocale(locale, day.summaryPt, day.summaryEn)}
                      </p>

                      <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3 text-xs font-medium tabular-nums text-white/85">
                        <span>
                          {stopCount}{" "}
                          {locale === "pt-PT"
                            ? stopCount === 1
                              ? "paragem"
                              : "paragens"
                            : stopCount === 1
                            ? "stop"
                            : "stops"}{" "}
                          · {costLabel}
                        </span>
                        <span className="text-[#E6C27A] group-hover:underline">
                          {locale === "pt-PT" ? "Abrir" : "Open"}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              }
            )}
          </div>

          {hasParallelOptions && (
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {(
                [
                  {
                    key: "a" as const,
                    meta: optA,
                    raw: rawCostA,
                    accent: "#8E1B2E",
                  },
                  {
                    key: "b" as const,
                    meta: optB,
                    raw: rawCostB,
                    accent: "#156F52",
                  },
                ]
              ).map(({ key, meta, raw, accent }) => {
                const displayTotal = meta.row?.passAdjustedTotalEur ?? raw;
                return (
                  <Link
                    key={key}
                    href={`/t/${featured.slug}?opt=${key}`}
                    className="group flex items-start justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--ink-primary)]"
                  >
                    <div>
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: `${accent}15`,
                          color: accent,
                        }}
                      >
                        <GitFork className="h-3 w-3" />
                        {meta.label}
                      </span>
                      {meta.tagline && (
                        <p className="mt-2 max-w-[48ch] text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {meta.tagline}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-display text-xl font-medium tabular-nums text-[var(--ink-primary)]">
                        {formatEur(displayTotal, locale)}
                      </div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">
                        {meta.row?.passAdjustedTotalEur
                          ? t.withRecommendedPasses
                          : t.perPerson}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Editorial Moments Mosaic: Food, Night Art & Imperial Atmosphere */}
      <section className="border-t border-[var(--border-hairline)] bg-[var(--bg-stone)]/60 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-6 sm:px-10">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-medium text-[var(--ink-primary)] sm:text-4xl">
              {locale === "pt-PT"
                ? "Momentos que definem esta viagem"
                : "Moments that define this trip"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {locale === "pt-PT"
                ? "Mais do que horários, o roteiro foi desenhado em torno das experiências que o grupo escolheu viver em conjunto."
                : "Beyond schedules, the route is built around the specific experiences the group chose to share together."}
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-12">
            {/* Large left feature */}
            <Link
              href={`/t/${featured.slug}?day=day-viena-2`}
              className="group overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xs lg:col-span-7"
            >
              <div className="aspect-[16/10] overflow-hidden">
                <img
                  src={VIENNA_GALLERY.vytopnaTrain.src}
                  alt={
                    locale === "pt-PT"
                      ? VIENNA_GALLERY.vytopnaTrain.altPt
                      : VIENNA_GALLERY.vytopnaTrain.altEn
                  }
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-6 sm:p-7">
                <p className="text-xs font-medium tabular-nums text-[var(--accent-garnet)]">
                  {locale === "pt-PT"
                    ? "Domingo, 29 Nov · 13:15 · Naschmarkt"
                    : "Sunday, 29 Nov · 13:15 · Naschmarkt"}
                </p>
                <h3 className="mt-1.5 font-display text-2xl font-medium text-[var(--ink-primary)]">
                  {locale === "pt-PT"
                    ? "Almoço de grupo servido por comboios em miniatura na Výtopna"
                    : "Group lunch delivered by miniature trains at Výtopna"}
                </h3>
                <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {locale === "pt-PT"
                    ? "Depois da manhã nos salões imperiais de Schönbrunn, os carris de mesa trazem as bebidas diretamente ao grupo antes da tarde na Karlskirche e do desfile Krampus no Prater."
                    : "After a morning inside Schönbrunn's imperial apartments, tabletop railway tracks deliver drinks straight to the group before Karlskirche and the evening Krampus run at Prater."}
                </p>
              </div>
            </Link>

            {/* Two stacked right vignettes */}
            <div className="grid gap-6 lg:col-span-5">
              <Link
                href={`/t/${featured.slug}?day=day-viena-1`}
                className="group grid overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xs sm:grid-cols-5 lg:grid-cols-1 xl:grid-cols-5"
              >
                <div className="aspect-[16/10] overflow-hidden sm:col-span-2 lg:aspect-[16/9] xl:col-span-2 xl:aspect-auto">
                  <img
                    src={VIENNA_GALLERY.demelKaiserschmarrn.src}
                    alt={
                      locale === "pt-PT"
                        ? VIENNA_GALLERY.demelKaiserschmarrn.altPt
                        : VIENNA_GALLERY.demelKaiserschmarrn.altEn
                    }
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="flex flex-col justify-center p-5 sm:col-span-3 xl:col-span-3">
                  <p className="text-xs font-medium tabular-nums text-[var(--accent-garnet)]">
                    {locale === "pt-PT"
                      ? "Sábado · Kohlmarkt 14"
                      : "Saturday · Kohlmarkt 14"}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-medium text-[var(--ink-primary)]">
                    {locale === "pt-PT"
                      ? "Kaiserschmarrn quente no Café Demel"
                      : "Warm Kaiserschmarrn at Café Demel"}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {locale === "pt-PT"
                      ? "Pedido diretamente na janela rápida da pastelaria imperial a meio do passeio sob os lustres do Graben."
                      : "Ordered warm from the imperial bakery's express window mid-stroll beneath the Graben chandeliers."}
                  </p>
                </div>
              </Link>

              <Link
                href={`/t/${featured.slug}?day=day-viena-3`}
                className="group grid overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xs sm:grid-cols-5 lg:grid-cols-1 xl:grid-cols-5"
              >
                <div className="aspect-[16/10] overflow-hidden sm:col-span-2 lg:aspect-[16/9] xl:col-span-2 xl:aspect-auto">
                  <img
                    src={VIENNA_GALLERY.votivkircheLights.src}
                    alt={
                      locale === "pt-PT"
                        ? VIENNA_GALLERY.votivkircheLights.altPt
                        : VIENNA_GALLERY.votivkircheLights.altEn
                    }
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="flex flex-col justify-center p-5 sm:col-span-3 xl:col-span-3">
                  <p className="text-xs font-medium tabular-nums text-[var(--accent-garnet)]">
                    {locale === "pt-PT"
                      ? "Segunda · Votivkirche & Rathausplatz"
                      : "Monday · Votivkirche & Rathausplatz"}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-medium text-[var(--ink-primary)]">
                    {locale === "pt-PT"
                      ? "Light of Creation e patinagem entre árvores"
                      : "Light of Creation & skating through the park"}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {locale === "pt-PT"
                      ? "Luz e som nas abóbadas neogóticas às 16:30, seguidos dos trilhos de gelo iluminados na Câmara Municipal."
                      : "Immersive light and sound inside neo-Gothic vaults at 16:30, followed by lit ice trails at City Hall."}
                  </p>
                </div>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Basecamp & Flight Logistics Glance */}
      {(stay || arrivalLeg || departureLeg) && (
        <section className="mx-auto max-w-7xl px-6 py-16 sm:px-10">
          <div className="grid gap-6 lg:grid-cols-3">
            {stay && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
                  <Home className="h-4 w-4 text-[var(--accent-garnet)]" />
                  <span>{t.stayAnchor}</span>
                </div>
                <h3 className="mt-2 font-display text-xl font-medium text-[var(--ink-primary)]">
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
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  {stay.address}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {pickLocale(locale, stay.checkInNotePt, stay.checkInNoteEn)}
                </p>
                {stay.externalUrl && (
                  <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
                    <a
                      href={stay.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-garnet)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t.stayWebsite}
                    </a>
                  </div>
                )}
              </div>
            )}

            {arrivalLeg && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-2">
                    <PlaneLanding className="h-4 w-4 text-[#156F52]" />
                    {t.arrival}
                  </span>
                  <span className="tabular-nums text-[var(--ink-primary)]">
                    {arrivalLeg.code}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-xl font-medium tabular-nums text-[var(--ink-primary)]">
                  {arrivalLeg.departureTime.slice(11, 16)} →{" "}
                  {arrivalLeg.arrivalTime.slice(11, 16)}
                </h3>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {arrivalLeg.terminalOrStation}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {pickLocale(
                    locale,
                    arrivalLeg.transferSummaryPt,
                    arrivalLeg.transferSummaryEn
                  )}
                </p>
              </div>
            )}

            {departureLeg && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-2">
                    <PlaneTakeoff className="h-4 w-4 text-[#18649A]" />
                    {t.departure}
                  </span>
                  <span className="tabular-nums text-[var(--ink-primary)]">
                    {departureLeg.code}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-xl font-medium tabular-nums text-[var(--ink-primary)]">
                  {departureLeg.departureTime.slice(11, 16)} →{" "}
                  {departureLeg.arrivalTime.slice(11, 16)}
                </h3>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {departureLeg.terminalOrStation}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {pickLocale(
                    locale,
                    departureLeg.transferSummaryPt,
                    departureLeg.transferSummaryEn
                  )}
                </p>
              </div>
            )}
          </div>

          {featuredPayload?.weather[0] && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--bg-night)] px-6 py-4 text-xs text-white/85">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
                <span className="inline-flex items-center gap-2 font-medium text-white">
                  <Sunset className="h-4 w-4 text-[#E6C27A]" />
                  {locale === "pt-PT"
                    ? `Pôr do sol em Viena por volta das ${featuredPayload.weather[0].sunset}`
                    : `Vienna sunset around ${featuredPayload.weather[0].sunset}`}
                </span>
                <span>
                  {locale === "pt-PT"
                    ? `Temperaturas previstas entre ${formatTemp(
                        -5
                      )} e ${formatTemp(1)}`
                    : `Expected temperatures between ${formatTemp(
                        -5
                      )} and ${formatTemp(1)}`}
                </span>
              </div>
              <Link
                href={`/t/${featured.slug}`}
                className="font-semibold text-[#E6C27A] hover:underline"
              >
                {t.openTrip}
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Additional Trips Shelf (if user creates extra trips) */}
      {secondaryTrips.length > 0 && (
        <section className="mx-auto max-w-7xl border-t border-[var(--border-hairline)] px-6 py-12 sm:px-10">
          <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
            {t.trips}
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {secondaryTrips.map((trip) => (
              <Link
                key={trip.id}
                href={`/t/${trip.slug}`}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--ink-primary)]"
              >
                <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                  {pickLocale(locale, trip.titlePt, trip.titleEn)}
                </h3>
                <div className="mt-2 flex flex-wrap gap-3 text-xs tabular-nums text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {trip.destinationName}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {trip.startDate} – {trip.endDate}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {trip.travelerCount}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
