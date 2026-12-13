"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  KeyRound,
  MapPin,
  Plus,
  Sparkles,
  Users,
  WifiOff,
} from "lucide-react";
import type { TripRow } from "@/lib/types";
import { dictionary, pickLocale, type Locale } from "@/lib/i18n";
import { PinModal } from "./PinModal";
import { RumoLogo } from "./RumoLogo";

interface HomeExperienceProps {
  myTrips: TripRow[];
  featuredTrips: TripRow[];
  initialIsOrganizer: boolean;
}

export function HomeExperience({
  myTrips,
  featuredTrips,
  initialIsOrganizer,
}: HomeExperienceProps) {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>("pt-PT");
  const [isOrganizer, setIsOrganizer] = useState(initialIsOrganizer);

  // Invite code form state
  const [inviteCode, setInviteCode] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  // Organizer PIN modal before launching /new
  const [showPinModal, setShowPinModal] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("rumo_locale");
    const activeLocale: Locale =
      saved === "pt-PT" || saved === "en" ? saved : "pt-PT";
    if (saved === "pt-PT" || saved === "en") {
      setLocale(saved);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("invalid") === "1") {
      setInviteError(dictionary[activeLocale].invalidInviteCode);
      window.history.replaceState({}, "", "/");
    }
  }, []);

  function switchLocale(next: Locale) {
    setLocale(next);
    window.localStorage.setItem("rumo_locale", next);
  }

  async function handleEnterWithCode(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = inviteCode.replace(/[\s-]+/g, "").toUpperCase();
    if (!cleaned) return;
    setUnlocking(true);
    setInviteError("");
    try {
      const res = await fetch("/api/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleaned }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.slug) {
        setInviteError(dictionary[locale].invalidInviteCode);
        setUnlocking(false);
        return;
      }
      router.push(`/t/${json.slug}`);
    } catch {
      setInviteError(dictionary[locale].invalidInviteCode);
      setUnlocking(false);
    }
  }

  function handleStartCreateClick() {
    if (!isOrganizer) {
      setShowPinModal(true);
      return;
    }
    router.push("/new");
  }

  const t = dictionary[locale];
  const todayIso = new Date().toISOString().slice(0, 10);

  function getTripStatusBadge(trip: TripRow): { label: string; className: string } | null {
    if (trip.status === "archived") {
      return {
        label: t.tripStatusArchived,
        className: "bg-[var(--bg-stone)] text-[var(--ink-secondary)]",
      };
    }
    if (trip.datesFlexible || !trip.startDate || !trip.endDate) {
      return {
        label: locale === "pt-PT" ? "Datas por definir" : "Flexible dates",
        className: "bg-[var(--accent-brass)]/15 text-[#7A5616]",
      };
    }
    if (trip.endDate < todayIso) {
      return {
        label: t.tripStatusArchived,
        className: "bg-[var(--bg-stone)] text-[var(--ink-secondary)]",
      };
    }
    if (trip.startDate <= todayIso && trip.endDate >= todayIso) {
      return {
        label: t.tripStatusOngoing,
        className: "bg-[#156F52]/12 text-[#156F52]",
      };
    }
    return {
      label: t.tripStatusUpcoming,
      className: "bg-[var(--accent-brass)]/15 text-[#7A5616]",
    };
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Editorial Dusk Hero + Invitation Portal */}
      <div className="relative overflow-hidden bg-[var(--bg-night)] text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(230,194,122,0.16),transparent_50%),radial-gradient(circle_at_85%_85%,rgba(142,27,46,0.28),transparent_52%)]" />

        {/* Top Masthead */}
        <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-10">
          <RumoLogo variant="dark" size="md" />

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleStartCreateClick}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/8 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/16"
            >
              <Plus className="h-3.5 w-3.5 text-[#E6C27A]" />
              {t.createTripTitle}
            </button>

            <div className="inline-flex rounded-full border border-white/18 bg-white/8 p-0.5 text-xs font-medium backdrop-blur-md">
              <button
                type="button"
                onClick={() => switchLocale("pt-PT")}
                className={`rounded-full px-3 py-1 transition-colors ${
                  locale === "pt-PT"
                    ? "bg-white text-[#141B26]"
                    : "text-white/75 hover:text-white"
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
                    : "text-white/75 hover:text-white"
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </header>

        {/* Hero Grid: Editorial Intro + Invite Code Entry */}
        <section className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pb-14 pt-6 sm:px-10 sm:pb-20 sm:pt-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="font-display text-4xl font-medium leading-[1.12] tracking-tight text-white sm:text-5xl">
              {t.homeTagline}
            </h1>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleStartCreateClick}
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#141B26] shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#FAF8F5]"
              >
                <Plus className="h-4 w-4 text-[var(--accent-garnet)]" />
                {t.createTripTitle}
              </button>
              {featuredTrips.length > 0 && (
                <a
                  href="#featured-journals"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/22 bg-white/6 px-5 py-3 text-sm font-medium text-white/90 backdrop-blur-md transition-colors hover:bg-white/14"
                >
                  {t.featuredTripsTitle}
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rumo-fade-up rounded-3xl border border-white/14 bg-white/[0.06] p-6 shadow-2xl backdrop-blur-xl sm:p-8">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-[#E6C27A]">
                  <KeyRound className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-medium leading-tight text-white">
                    {t.inviteHeadline}
                  </h2>
                </div>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-white/75">
                {t.invitePrompt}
              </p>

              <form onSubmit={handleEnterWithCode} className="mt-5 space-y-3">
                <input
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={10}
                  value={inviteCode}
                  onChange={(e) =>
                    setInviteCode(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9\s-]/g, "")
                    )
                  }
                  placeholder={t.invitePlaceholder}
                  className="w-full rounded-2xl border border-white/20 bg-black/30 px-4 py-3.5 text-base font-semibold uppercase tracking-[0.18em] tabular-nums text-white placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-white/40 outline-none transition-colors focus:border-[#E6C27A] focus:bg-black/45"
                />

                {inviteError && (
                  <p className="text-xs font-medium text-[#FCA5A5]">
                    {inviteError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={unlocking || inviteCode.trim().length < 4}
                  className="w-full rounded-full bg-white py-3 text-sm font-semibold text-[#141B26] shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#FAF8F5] disabled:opacity-50"
                >
                  {unlocking ? "..." : t.enterWithCode}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>

      {/* Main Warm Archival Paper Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-14 px-6 py-12 sm:px-10 sm:py-16">
        {/* Personal / Unlocked Trips */}
        {myTrips.length > 0 && (
          <section>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
                {t.unlockedTripsTitle}
              </h2>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {myTrips.map((trip) => {
                const badge = getTripStatusBadge(trip);
                return (
                  <Link
                    key={trip.id}
                    href={`/t/${trip.slug}`}
                    className="group overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[var(--ink-primary)]/30 hover:shadow-md"
                  >
                    {trip.coverImageUrl ? (
                      <div className="relative h-40 w-full overflow-hidden bg-[var(--bg-night)]">
                        <img
                          src={trip.coverImageUrl}
                          alt={pickLocale(locale, trip.titlePt, trip.titleEn)}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420]/70 via-transparent to-transparent" />
                        {badge && (
                          <span className="absolute left-3.5 top-3.5 rounded-full bg-white/92 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)] backdrop-blur-md">
                            {badge.label}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="relative flex h-24 items-end bg-[radial-gradient(circle_at_80%_20%,rgba(230,194,122,0.22),transparent_55%),linear-gradient(135deg,#101826_0%,#1C273D_100%)] p-4">
                        {badge && (
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
                            {badge.label}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="p-5">
                      <h3 className="font-display text-xl font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent-garnet)]">
                        {pickLocale(locale, trip.titlePt, trip.titleEn)}
                      </h3>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-[var(--ink-secondary)]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[var(--accent-garnet)]" />
                          {trip.destinationName}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {trip.datesFlexible || !trip.startDate || !trip.endDate
                            ? locale === "pt-PT"
                              ? "Datas por definir"
                              : "Flexible dates"
                            : `${trip.startDate} – ${trip.endDate}`}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {trip.travelerCount}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Curated Public Showcase Journals */}
        {featuredTrips.length > 0 && (
          <section id="featured-journals">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
                {t.featuredTripsTitle}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                {t.featuredTripsSubtitle}
              </p>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-2">
              {featuredTrips.map((trip) => {
                const closingNote = (trip.closingNote || "").trim();
                return (
                  <Link
                    key={trip.id}
                    href={`/t/${trip.slug}`}
                    className="group relative flex min-h-[260px] flex-col justify-end overflow-hidden rounded-3xl bg-[var(--bg-night)] p-6 text-white shadow-md transition-transform hover:-translate-y-0.5 sm:p-8"
                  >
                    {trip.coverImageUrl ? (
                      <>
                        <img
                          src={trip.coverImageUrl}
                          alt={pickLocale(locale, trip.titlePt, trip.titleEn)}
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-[#0D1420]/55 to-[#0D1420]/15" />
                      </>
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(230,194,122,0.22),transparent_55%),linear-gradient(135deg,#101826_0%,#241B29_100%)]" />
                    )}

                    <div className="relative z-10">
                      <span className="inline-flex items-center rounded-full border border-white/20 bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md">
                        {t.publicGuideBadge}
                      </span>
                      <h3 className="mt-3 font-display text-2xl font-medium text-white group-hover:text-[#E6C27A] sm:text-3xl">
                        {pickLocale(locale, trip.titlePt, trip.titleEn)}
                      </h3>
                      {closingNote && (
                        <p className="mt-2 line-clamp-2 max-w-[54ch] text-xs leading-relaxed text-white/80 sm:text-sm">
                          {closingNote}
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums text-white/75">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#E6C27A]" />
                          {trip.destinationName}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-white">
                          {t.exploreGuide}
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Compact Editorial Highlights Strip */}
        <section className="grid gap-4 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/65 p-6 sm:grid-cols-3 sm:gap-6 sm:p-8">
          <div>
            <Sparkles className="h-5 w-5 text-[var(--accent-garnet)]" />
            <h3 className="mt-3 font-display text-lg font-medium text-[var(--ink-primary)]">
              {t.homePillar1Title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {t.homePillar1Body}
            </p>
          </div>
          <div>
            <Compass className="h-5 w-5 text-[var(--accent-brass)]" />
            <h3 className="mt-3 font-display text-lg font-medium text-[var(--ink-primary)]">
              {t.homePillar2Title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {t.homePillar2Body}
            </p>
          </div>
          <div>
            <WifiOff className="h-5 w-5 text-[#156F52]" />
            <h3 className="mt-3 font-display text-lg font-medium text-[var(--ink-primary)]">
              {t.homePillar3Title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {t.homePillar3Body}
            </p>
          </div>
        </section>
      </main>

      <footer className="h-6" />

      {/* Organizer PIN Modal for Trip Creation */}
      {showPinModal && (
        <PinModal
          slug="global"
          t={t}
          onClose={() => setShowPinModal(false)}
          onUnlocked={() => {
            setShowPinModal(false);
            setIsOrganizer(true);
            router.push("/new");
          }}
        />
      )}
    </div>
  );
}
