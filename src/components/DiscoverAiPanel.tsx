"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Compass,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { DayRow } from "@/lib/types";
import { formatDistance } from "@/lib/geo";
import { pickLocale, type Dict, type Locale } from "@/lib/i18n";
import { VIENNA_GALLERY, getStopEditorialMedia } from "@/lib/media";

interface DiscoverCandidate {
  name: string;
  address: string;
  lat: number;
  lng: number;
  category: string;
  isIndoor: boolean;
  estimatedDurationMinutes: number;
  whyItFitsPt: string;
  whyItFitsEn: string;
  ticketTipPt: string;
  ticketTipEn: string;
  bestFit: {
    dayId: string | null;
    dayIndex: number | null;
    clusterNamePt: string;
    clusterNameEn: string;
    distanceMeters: number | null;
    distanceFromStayMeters: number | null;
  };
}

interface DiscoverAiPanelProps {
  slug: string;
  tripId: string;
  days: DayRow[];
  isOrganizer: boolean;
  locale: Locale;
  t: Dict;
  onUnlockClick: () => void;
  onRefresh: () => Promise<void>;
}

export function DiscoverAiPanel({
  slug,
  tripId,
  days,
  isOrganizer,
  locale,
  t,
  onUnlockClick,
  onRefresh,
}: DiscoverAiPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [planningFull, setPlanningFull] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<DiscoverCandidate[]>([]);
  const [addedNames, setAddedNames] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<{
    online: boolean;
    queue: { running: boolean; queuedCount: number };
  } | null>(null);

  async function fetchStatus() {
    try {
      const res = await fetch(
        `/api/ai/status?tripId=${encodeURIComponent(tripId)}`
      );
      if (res.ok) {
        const data = await res.json();
        setStatus({ online: data.online, queue: data.queue });
      }
    } catch {
      setStatus(null);
    }
  }

  useEffect(() => {
    fetchStatus();
  }, [tripId]);

  async function handleDiscover(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${slug}/ai/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.aiOfflineHint);
      } else {
        setCandidates(data.candidates ?? []);
      }
    } catch {
      setError(t.aiOfflineHint);
    } finally {
      setLoading(false);
      fetchStatus();
    }
  }

  async function handleAddCandidate(
    c: DiscoverCandidate,
    targetDayId: string | null
  ) {
    const res = await fetch(`/api/trips/${slug}/stops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dayId: targetDayId,
        name: c.name,
        category: c.category,
        address: c.address,
        lat: c.lat,
        lng: c.lng,
        durationMinutes: c.estimatedDurationMinutes,
        isIndoor: c.isIndoor,
        bookingStatus: "on_site",
        priceInfoPt: c.ticketTipPt,
        priceInfoEn: c.ticketTipEn,
        notesPt: c.whyItFitsPt,
        notesEn: c.whyItFitsEn,
        source: "ai_recommended",
      }),
    });
    if (res.ok) {
      setAddedNames((prev) => new Set(prev).add(c.name));
      await onRefresh();
    }
  }

  async function handleFullPlan() {
    setPlanningFull(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${slug}/ai/generate-plan`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.aiOfflineHint);
      } else {
        await onRefresh();
      }
    } catch {
      setError(t.aiOfflineHint);
    } finally {
      setPlanningFull(false);
      fetchStatus();
    }
  }

  const promptIdeas =
    locale === "pt-PT"
      ? [
          "Cafés vienenses quentes perto do Belvedere",
          "Palácios barrocos ou museus abrigados do frio",
          "Mercados de Natal menos turísticos ao fim da tarde",
        ]
      : [
          "Warm historic Viennese cafés near Belvedere",
          "Sheltered Baroque palaces and winter museums",
          "Quiet neighborhood Advent markets after dusk",
        ];

  return (
    <div className="space-y-8">
      {/* Editorial Discovery Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[var(--bg-night)] p-7 text-white sm:p-10">
        <img
          src={VIENNA_GALLERY.spittelbergTwilight.src}
          alt={
            locale === "pt-PT"
              ? VIENNA_GALLERY.spittelbergTwilight.altPt
              : VIENNA_GALLERY.spittelbergTwilight.altEn
          }
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#101826]/95 via-[#101826]/80 to-[#101826]/50" />

        <div className="relative z-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-3 text-xs text-white/75">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  status?.online ? "bg-[#34D399]" : "bg-[#E6C27A]"
                }`}
              />
              {status?.online
                ? locale === "pt-PT"
                  ? "Sugestões disponíveis"
                  : "Suggestions ready"
                : locale === "pt-PT"
                ? "Sugestões automáticas indisponíveis"
                : "Automatic suggestions offline"}
            </span>
            <button
              type="button"
              onClick={fetchStatus}
              className="inline-flex items-center gap-1 text-white/70 hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
              {t.syncNow}
            </button>
          </div>

          <h2 className="mt-3 font-display text-3xl font-medium text-white sm:text-4xl">
            {locale === "pt-PT"
              ? "Descobrir novos recantos em Viena"
              : "Discover new corners of Vienna"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/80">
            {locale === "pt-PT"
              ? "Descreve o ambiente que procuras. Privilegiamos lugares ligados por transportes públicos ou a menos de 1 km a pé do vosso percurso diário."
              : "Describe the mood or experience you want. Suggestions prioritize places connected by public transit or within a 1 km walk of each day's route."}
          </p>
        </div>
      </section>

      {!isOrganizer ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 sm:p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-stone)] text-[var(--ink-primary)]">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                  {t.unlockOrganizer}
                </h3>
                <p className="mt-1 max-w-[58ch] text-sm text-[var(--ink-secondary)]">
                  {t.organizerRequiredAi}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUnlockClick}
              className="shrink-0 rounded-full bg-[var(--ink-primary)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#243044]"
            >
              {t.unlockOrganizer}
            </button>
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={handleDiscover}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t.discoverPlaceholder}
                className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />
              <button
                type="submit"
                disabled={loading || prompt.trim().length < 3}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 py-3 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4 text-[#E6C27A]" />
                {loading ? t.discovering : t.discoverButton}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {promptIdeas.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => setPrompt(idea)}
                  className="rounded-full bg-[var(--bg-stone)]/80 px-3 py-1 text-xs text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                >
                  {idea}
                </button>
              ))}
            </div>

            {error && (
              <p className="mt-3 text-xs font-medium text-[#8E1B2E]">{error}</p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
              <span className="text-xs text-[var(--ink-secondary)]">
                {locale === "pt-PT"
                  ? "Moradas confirmadas no mapa e ordenadas pela proximidade a pé ou de metro/elétrico."
                  : "Addresses verified on the map and matched by walking distance or metro/tram access."}
              </span>
              <button
                type="button"
                onClick={handleFullPlan}
                disabled={planningFull}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)] disabled:opacity-50"
              >
                <Compass className="h-3.5 w-3.5" />
                {planningFull ? t.generatingPlan : t.generatePlan}
              </button>
            </div>
          </form>

          {candidates.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2">
              {candidates.map((c) => {
                const isAdded = addedNames.has(c.name);
                const bestDay = days.find((d) => d.id === c.bestFit.dayId);
                const previewMedia = getStopEditorialMedia({
                  id: "candidate",
                  tripId,
                  dayId: c.bestFit.dayId,
                  clusterId: null,
                  sortOrder: 0,
                  name: c.name,
                  category: c.category,
                  address: c.address,
                  lat: c.lat,
                  lng: c.lng,
                  plannedStart: "",
                  plannedEnd: "",
                  durationMinutes: c.estimatedDurationMinutes,
                  isLocked: false,
                  isIndoor: c.isIndoor,
                  bookingStatus: "on_site",
                  priceInfoPt: "",
                  priceInfoEn: "",
                  openingHoursNotePt: "",
                  openingHoursNoteEn: "",
                  notesPt: "",
                  notesEn: "",
                  externalUrl: "",
                  source: "ai_recommended",
                });

                return (
                  <article
                    key={`${c.name}-${c.lat}`}
                    className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                  >
                    {previewMedia && (
                      <div className="aspect-[16/9] overflow-hidden">
                        <img
                          src={previewMedia.src}
                          alt={c.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-6">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
                            {c.name}
                          </h4>
                          <p className="mt-1 flex items-center gap-1 text-xs text-[var(--ink-secondary)]">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            {c.address}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
                          {c.estimatedDurationMinutes} min ·{" "}
                          {c.isIndoor ? t.indoor : t.outdoor}
                        </span>
                      </div>

                      {c.bestFit.dayIndex && (
                        <p className="mt-3 text-xs font-semibold text-[var(--ink-primary)]">
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full"
                            style={{
                              backgroundColor:
                                bestDay?.themeColorHex || "#141B26",
                            }}
                          />
                          {t.bestFit}: {t.day} {c.bestFit.dayIndex}
                          {c.bestFit.distanceMeters !== null
                            ? ` (${formatDistance(c.bestFit.distanceMeters)} ${t.distanceAway})`
                            : ""}
                        </p>
                      )}

                      <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                        {pickLocale(locale, c.whyItFitsPt, c.whyItFitsEn)}
                      </p>
                      {c.ticketTipPt && (
                        <p className="mt-2 text-xs font-medium text-[var(--ink-primary)]">
                          {pickLocale(locale, c.ticketTipPt, c.ticketTipEn)}
                        </p>
                      )}

                      <div className="mt-5 flex flex-wrap gap-2">
                        {isAdded ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#156F52]/12 px-4 py-2 text-xs font-semibold text-[#156F52]">
                            <Check className="h-3.5 w-3.5" />
                            {locale === "pt-PT" ? "Adicionado" : "Added"}
                          </span>
                        ) : (
                          <>
                            {c.bestFit.dayId && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAddCandidate(c, c.bestFit.dayId)
                                }
                                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[#243044]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {t.addToDay} {c.bestFit.dayIndex}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAddCandidate(c, null)}
                              className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                            >
                              {t.addToPool}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
