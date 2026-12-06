"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Compass,
  Copy,
  KeyRound,
  MapPin,
  Plus,
  Share2,
  Sparkles,
  Users,
  WifiOff,
  X,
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

  // Create trip modal state
  const [showPinModal, setShowPinModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [organizerName, setOrganizerName] = useState("");
  const [tripTitle, setTripTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [coords, setCoords] = useState<{
    lat: number;
    lng: number;
    countryCode: string;
  } | null>(null);
  const [geoHits, setGeoHits] = useState<
    { name: string; address: string; lat: number; lng: number; countryCode?: string }[]
  >([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [travelerCount, setTravelerCount] = useState(6);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createdTrip, setCreatedTrip] = useState<{
    slug: string;
    title: string;
    inviteCode: string;
    copied: boolean;
    shared: boolean;
  } | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("rumo_locale");
    const activeLocale: Locale =
      saved === "pt-PT" || saved === "en" ? saved : "pt-PT";
    if (saved === "pt-PT" || saved === "en") {
      setLocale(saved);
    }
    const savedName = window.localStorage.getItem("rumo_traveler_name") || "";
    if (savedName) setOrganizerName(savedName);

    const params = new URLSearchParams(window.location.search);
    if (params.get("invalid") === "1") {
      setInviteError(dictionary[activeLocale].invalidInviteCode);
      window.history.replaceState({}, "", "/");
    }
  }, []);

  useEffect(() => {
    if (!showCreateModal || coords) {
      setGeoHits([]);
      return;
    }
    const q = destination.trim();
    if (q.length < 2) {
      setGeoHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const json = await res.json();
          setGeoHits(json.results?.slice(0, 4) ?? []);
        }
      } catch {
        setGeoHits([]);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [destination, coords, showCreateModal]);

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
    setCreatedTrip(null);
    setCreateError("");
    setShowCreateModal(true);
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!tripTitle.trim() || !destination.trim() || !startDate || !endDate) {
      return;
    }
    setCreating(true);
    setCreateError("");
    try {
      let resolvedCoords = coords;
      if (!resolvedCoords) {
        const geoRes = await fetch(
          `/api/geocode?q=${encodeURIComponent(destination.trim())}`
        );
        if (geoRes.ok) {
          const geoJson = await geoRes.json();
          const first = geoJson.results?.[0];
          if (first) {
            resolvedCoords = {
              lat: first.lat,
              lng: first.lng,
              countryCode: (first.countryCode || "EU").toUpperCase().slice(0, 4),
            };
          }
        }
      }

      if (!resolvedCoords) {
        setCreateError(dictionary[locale].destinationSelectError);
        setCreating(false);
        return;
      }

      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titlePt: tripTitle.trim(),
          titleEn: tripTitle.trim(),
          destinationName: destination.trim(),
          centerLat: resolvedCoords.lat,
          centerLng: resolvedCoords.lng,
          countryCode: resolvedCoords.countryCode,
          travelerCount: Number(travelerCount) || 2,
          startDate,
          endDate,
          defaultLocale: locale,
          organizerName: organizerName.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.slug || !json.inviteCode) {
        setCreateError(json.error || "Could not create trip.");
        setCreating(false);
        return;
      }

      if (organizerName.trim()) {
        window.localStorage.setItem("rumo_traveler_name", organizerName.trim());
      }

      let copied = false;
      try {
        await navigator.clipboard.writeText(json.inviteCode);
        copied = true;
      } catch {
        copied = false;
      }

      setCreatedTrip({
        slug: json.slug,
        title: tripTitle.trim(),
        inviteCode: json.inviteCode,
        copied,
        shared: false,
      });
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  const t = dictionary[locale];
  const todayIso = new Date().toISOString().slice(0, 10);

  function getTripStatusBadge(trip: TripRow): { label: string; className: string } | null {
    if (trip.status === "archived" || trip.endDate < todayIso) {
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
                          {trip.startDate} – {trip.endDate}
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
            setCreatedTrip(null);
            setShowCreateModal(true);
          }}
        />
      )}

      {/* Create Trip & Auto-Copied Invite Code Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B111C]/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-[var(--ink-primary)] shadow-2xl sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
                {createdTrip ? t.tripCreatedTitle : t.createTripTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
                aria-label={t.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdTrip ? (
              <div className="mt-5 space-y-5">
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/70 p-5 text-center">
                  <p className="text-xs font-medium text-[var(--ink-secondary)]">
                    {t.inviteCodeLabel}
                  </p>
                  <p className="mt-2 font-sans text-3xl font-bold tracking-[0.22em] tabular-nums text-[var(--ink-primary)]">
                    {createdTrip.inviteCode.length === 6
                      ? `${createdTrip.inviteCode.slice(0, 3)} ${createdTrip.inviteCode.slice(3)}`
                      : createdTrip.inviteCode}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const joinUrl = `${window.location.origin}/join/${createdTrip.inviteCode}`;
                        const shareText =
                          locale === "pt-PT"
                            ? `Junta-te à viagem "${createdTrip.title}" no Rumo (código: ${createdTrip.inviteCode})`
                            : `Join "${createdTrip.title}" on Rumo (code: ${createdTrip.inviteCode})`;
                        if (typeof navigator !== "undefined" && navigator.share) {
                          try {
                            await navigator.share({
                              title: createdTrip.title,
                              text: shareText,
                              url: joinUrl,
                            });
                            setCreatedTrip((prev) =>
                              prev ? { ...prev, shared: true } : null
                            );
                            return;
                          } catch {
                            // User cancelled or share failed; fall back to copying link
                          }
                        }
                        await navigator.clipboard
                          ?.writeText(joinUrl)
                          .catch(() => {});
                        setCreatedTrip((prev) =>
                          prev ? { ...prev, shared: true } : null
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-garnet)] px-4 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                    >
                      {createdTrip.shared ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          {t.inviteLinkCopied}
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3.5 w-3.5" />
                          {t.shareInvite}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard
                          ?.writeText(createdTrip.inviteCode)
                          .catch(() => {});
                        setCreatedTrip((prev) =>
                          prev ? { ...prev, copied: true } : null
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                    >
                      {createdTrip.copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#156F52]" />
                          {t.inviteCopied}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          {t.copyInviteCode}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {createdTrip.copied && (
                  <p className="text-center text-xs text-[#156F52]">
                    {t.inviteAutoCopied}
                  </p>
                )}

                <Link
                  href={`/t/${createdTrip.slug}`}
                  className="block w-full rounded-full bg-[var(--ink-primary)] py-3 text-center text-xs font-semibold text-white hover:bg-[#243044]"
                >
                  {t.openTrip}
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateTrip} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  placeholder={t.organizerNameLabel}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                />

                <input
                  type="text"
                  required
                  value={tripTitle}
                  onChange={(e) => setTripTitle(e.target.value)}
                  placeholder={t.tripTitleLabel}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                />

                <div className="relative">
                  <input
                    type="text"
                    required
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value);
                      setCoords(null);
                    }}
                    placeholder={t.destinationLabel}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                  />
                  {geoHits.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-20 mt-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-white shadow-xl">
                      {geoHits.map((h, i) => (
                        <button
                          key={`${h.lat}-${h.lng}-${i}`}
                          type="button"
                          onClick={() => {
                            setDestination(h.name);
                            setCoords({
                              lat: h.lat,
                              lng: h.lng,
                              countryCode: (h.countryCode || "EU")
                                .toUpperCase()
                                .slice(0, 4),
                            });
                            setGeoHits([]);
                          }}
                          className="flex w-full items-start gap-2 px-3.5 py-2 text-left text-xs hover:bg-[var(--bg-canvas)]"
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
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

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                      {t.startDateLabel}
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                      {t.endDateLabel}
                    </label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                    {t.travelers}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={travelerCount}
                    onChange={(e) => setTravelerCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs tabular-nums text-[var(--ink-primary)]"
                  />
                </div>

                {createError && (
                  <p className="text-xs font-medium text-[#8E1B2E]">
                    {createError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="rounded-full bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                  >
                    {creating ? "..." : t.createTripAction}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
