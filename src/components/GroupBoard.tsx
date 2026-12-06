"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowRight,
  Check,
  MapPin,
  Plus,
  User,
} from "lucide-react";
import type {
  DayRow,
  GroupSuggestionWithVotes,
  ItineraryOptionRow,
  StopRow,
} from "@/lib/types";
import { getOptionMeta } from "@/lib/costs";
import { getInitials, type Dict, type Locale } from "@/lib/i18n";
import { getSuggestionMedia, localizeVenueName } from "@/lib/media";
import { findDuplicateMatches } from "@/lib/search";
import type { PlacePrefill } from "./DiscoverAiPanel";

interface GroupBoardProps {
  slug: string;
  centerLat: number;
  centerLng: number;
  days: DayRow[];
  stops?: StopRow[];
  itineraryOptions?: ItineraryOptionRow[];
  suggestions: GroupSuggestionWithVotes[];
  prefillPlace?: PlacePrefill | null;
  onClearPrefill?: () => void;
  onJumpToStop?: (stop: StopRow) => void;
  isOrganizer: boolean;
  isClosed?: boolean;
  locale: Locale;
  t: Dict;
  onRefresh: () => Promise<void>;
}

const NAME_KEY = "rumo_traveler_name";
const TOKEN_KEY = "rumo_voter_token";

function getOrCreateVoterToken(): string {
  if (typeof window === "undefined") return "ssr";
  let token = window.localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `dev-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export function GroupBoard({
  slug,
  centerLat,
  centerLng,
  days,
  stops = [],
  itineraryOptions = [],
  suggestions,
  prefillPlace,
  onClearPrefill,
  onJumpToStop,
  isOrganizer,
  isClosed = false,
  locale,
  t,
  onRefresh,
}: GroupBoardProps) {
  const [travelerName, setTravelerName] = useState("");
  const [voterToken, setVoterToken] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");

  const [placeName, setPlaceName] = useState("");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [note, setNote] = useState("");
  const [suggestedDayId, setSuggestedDayId] = useState<string>("");
  const [geoHits, setGeoHits] = useState<
    { name: string; address: string; lat: number; lng: number }[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [approveDayMap, setApproveDayMap] = useState<Record<string, string>>(
    {}
  );

  const optA = useMemo(
    () => getOptionMeta(itineraryOptions, "a", locale),
    [itineraryOptions, locale]
  );
  const optB = useMemo(
    () => getOptionMeta(itineraryOptions, "b", locale),
    [itineraryOptions, locale]
  );

  useEffect(() => {
    if (!prefillPlace) return;
    setPlaceName(prefillPlace.name);
    setAddress(prefillPlace.address ?? "");
    if (
      typeof prefillPlace.lat === "number" &&
      typeof prefillPlace.lng === "number"
    ) {
      setCoords({ lat: prefillPlace.lat, lng: prefillPlace.lng });
    } else {
      setCoords(null);
    }
    setSubmitError(null);
    onClearPrefill?.();
  }, [prefillPlace, onClearPrefill]);

  const duplicateCheck = useMemo(
    () =>
      findDuplicateMatches({
        placeName,
        coords,
        days,
        stops,
        suggestions,
      }),
    [placeName, coords, days, stops, suggestions]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(NAME_KEY) || "";
    setTravelerName(saved);
    setNameInput(saved);
    setVoterToken(getOrCreateVoterToken());
  }, []);

  useEffect(() => {
    const q = placeName.trim();
    if (q.length < 3 || coords) {
      setGeoHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(q)}&lat=${centerLat}&lng=${centerLng}`
        );
        if (res.ok) {
          const data = await res.json();
          setGeoHits(data.results?.slice(0, 4) ?? []);
        }
      } catch {
        setGeoHits([]);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [placeName, centerLat, centerLng, coords]);

  function saveName(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    window.localStorage.setItem(NAME_KEY, cleaned);
    setTravelerName(cleaned);
    setEditingName(false);
  }

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!travelerName) {
      setEditingName(true);
      return;
    }
    if (!placeName.trim() || duplicateCheck.suggestionMatch) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/trips/${slug}/suggestions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeName: placeName.trim(),
          address,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          authorName: travelerName,
          voterToken: voterToken || getOrCreateVoterToken(),
          note: note.trim(),
          suggestedDayId: suggestedDayId || null,
        }),
      });
      if (res.ok) {
        setPlaceName("");
        setAddress("");
        setCoords(null);
        setNote("");
        setSuggestedDayId("");
        await onRefresh();
      } else if (res.status === 409) {
        setSubmitError(t.duplicateSuggestionError);
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVote(suggestionId: string) {
    if (!travelerName) {
      setEditingName(true);
      return;
    }
    await fetch(`/api/trips/${slug}/suggestions/${suggestionId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        voterToken: voterToken || getOrCreateVoterToken(),
        voterName: travelerName,
      }),
    });
    await onRefresh();
  }

  async function handleOrganizerAction(
    suggestionId: string,
    action: "approve" | "archive",
    dayId?: string | null
  ) {
    await fetch(`/api/trips/${slug}/suggestions/${suggestionId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, dayId: dayId || null }),
    });
    await onRefresh();
  }

  const visibleSuggestions = suggestions.filter((s) => s.status !== "archived");

  return (
    <div className="rumo-fade-up grid gap-8 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Identity + New Idea Composer */}
      <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-[124px]">
        <div>
          <h2 className="font-display text-3xl font-medium text-[var(--ink-primary)]">
            {locale === "pt-PT"
              ? "Mural de ideias do grupo"
              : "Group ideas & wishlist"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {t.groupIntro}
          </p>
        </div>

        {isClosed ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/70 p-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {t.suggestionsClosedNotice}
          </div>
        ) : (
          <>
            {/* Traveler identity card */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-stone)]/60 p-5">
          {!travelerName || editingName ? (
            <form onSubmit={saveName} className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--ink-primary)]">
                {t.yourNamePrompt}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={t.yourNamePlaceholder}
                  className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-white px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)]"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[var(--ink-primary)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#243044]"
                >
                  {t.saveName}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-garnet)] text-xs font-bold text-white">
                  {getInitials(travelerName)}
                </span>
                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                  {travelerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <User className="h-3 w-3" />
                {t.changeName}
              </button>
            </div>
          )}
        </div>

        {/* Post new suggestion */}
        <form
          onSubmit={handlePost}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          <h3 className="font-display text-xl font-medium text-[var(--ink-primary)]">
            {t.suggestPlace}
          </h3>
          <div className="mt-4 space-y-3">
            <div>
              <input
                type="text"
                value={placeName}
                onChange={(e) => {
                  setPlaceName(e.target.value);
                  setCoords(null);
                  setSubmitError(null);
                }}
                placeholder={t.placeNameLabel}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />
            </div>

            {duplicateCheck.suggestionMatch && (() => {
              const dup = duplicateCheck.suggestionMatch.suggestion;
              const alreadyVoted = dup.votes.some(
                (v) => v.voterToken === voterToken
              );
              return (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#E5B8C0] bg-[#FDF4F5] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--accent-garnet)]">
                      {dup.placeName}
                    </p>
                    <p className="text-[var(--ink-secondary)]">
                      {t.duplicateSuggestionNotice} {dup.authorName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyVoted}
                    onClick={() => handleVote(dup.id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      alreadyVoted
                        ? "bg-[var(--bg-stone)] text-[var(--ink-secondary)]"
                        : "bg-[var(--accent-garnet)] text-white hover:bg-[#731424]"
                    }`}
                  >
                    {alreadyVoted
                      ? t.alreadyVotedExisting
                      : t.voteExistingSuggestion}
                  </button>
                </div>
              );
            })()}

            {duplicateCheck.stopMatch && (() => {
              const { stop, day } = duplicateCheck.stopMatch;
              const optLabel =
                stop.optionKey === "a"
                  ? optA.label
                  : stop.optionKey === "b"
                  ? optB.label
                  : null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#DFCFA8] bg-[#FAF6EA] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--ink-primary)]">
                      {localizeVenueName(stop.name, locale)}
                    </p>
                    <p className="tabular-nums text-[var(--ink-secondary)]">
                      {day
                        ? `${t.alreadyInItineraryNotice} · ${t.day} ${day.dayIndex}${
                            stop.plannedStart ? `, ${stop.plannedStart}` : ""
                          }${optLabel ? ` · ${optLabel}` : ""}`
                        : t.alreadyInOptionalNotice}
                    </p>
                  </div>
                  {onJumpToStop && (
                    <button
                      type="button"
                      onClick={() => onJumpToStop(stop)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                    >
                      {t.viewInItinerary}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })()}

            {geoHits.length > 0 && (
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-white shadow-xs">
                {geoHits.map((h, idx) => (
                  <button
                    key={`${h.lat}-${h.lng}-${idx}`}
                    type="button"
                    onClick={() => {
                      setPlaceName(h.name);
                      setAddress(h.address);
                      setCoords({ lat: h.lat, lng: h.lng });
                      setGeoHits([]);
                    }}
                    className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left text-xs hover:bg-[var(--bg-canvas)]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
                    <span className="min-w-0">
                      <strong className="block truncate font-semibold text-[var(--ink-primary)]">
                        {h.name}
                      </strong>
                      <span className="block truncate text-[11px] text-[var(--ink-secondary)]">
                        {h.address}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {submitError && (
              <p className="text-xs font-medium text-[var(--accent-garnet)]">
                {submitError}
              </p>
            )}

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.noteLabel}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <select
                value={suggestedDayId}
                onChange={(e) => setSuggestedDayId(e.target.value)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)]"
              >
                <option value="">{t.anyDay}</option>
                {days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {t.day} {d.dayIndex} ({d.date.slice(5)})
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={
                  submitting ||
                  placeName.trim().length < 2 ||
                  Boolean(duplicateCheck.suggestionMatch)
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.postSuggestion}
              </button>
            </div>
          </div>
        </form>
          </>
        )}
      </div>

      {/* Right Column: Postcard Suggestion Feed */}
      <div className="space-y-5 lg:col-span-7">
        {visibleSuggestions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--ink-secondary)]">
            {t.noSuggestions}
          </div>
        ) : (
          visibleSuggestions.map((sug) => {
            const hasVoted = sug.votes.some((v) => v.voterToken === voterToken);
            const initialsList = sug.votes
              .map((v) => v.voterInitials)
              .slice(0, 6)
              .join(", ");
            const matchedDay = days.find((d) => d.id === sug.suggestedDayId);
            const chosenApproveDay =
              approveDayMap[sug.id] ?? sug.suggestedDayId ?? days[0]?.id ?? "";
            const media = getSuggestionMedia(
              sug.placeName,
              sug.imageUrl,
              sug.id
            );

            return (
              <article
                key={sug.id}
                className={`overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
                  media ? "sm:grid sm:grid-cols-12" : ""
                }`}
              >
                {media && (
                  <div className="aspect-[16/10] bg-[var(--bg-night)] sm:col-span-4 sm:aspect-auto">
                    <img
                      src={media.src}
                      alt={sug.placeName}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div
                  className={`flex flex-col justify-between p-5 sm:p-6 ${
                    media ? "sm:col-span-8" : ""
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {matchedDay && (
                            <span
                              className="font-semibold"
                              style={{ color: matchedDay.themeColorHex }}
                            >
                              {t.day} {matchedDay.dayIndex}
                            </span>
                          )}
                          <span className="text-[var(--ink-muted)]">
                            {sug.status === "approved"
                              ? t.approvedBadge
                              : t.openBadge}
                          </span>
                        </div>
                        <h4 className="mt-1 font-display text-2xl font-medium text-[var(--ink-primary)]">
                          {sug.placeName}
                        </h4>
                      </div>

                      {/* Clean typographic upvote counter */}
                      <button
                        type="button"
                        disabled={isClosed}
                        onClick={() => !isClosed && handleVote(sug.id)}
                        className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors disabled:cursor-default disabled:opacity-65 ${
                          hasVoted
                            ? "border-[var(--accent-garnet)] bg-[var(--accent-garnet)] text-white"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                        }`}
                      >
                        {sug.votes.length === 0
                          ? t.voteAction
                          : `+${sug.votes.length}${
                              initialsList ? ` · ${initialsList}` : ""
                            }`}
                      </button>
                    </div>

                    {sug.address && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-[var(--ink-secondary)]">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {sug.address}
                      </p>
                    )}

                    {sug.note && (
                      <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-[var(--ink-primary)]">
                        {sug.note}
                      </p>
                    )}

                    <p className="mt-3 text-xs text-[var(--ink-secondary)]">
                      {locale === "pt-PT" ? "Proposto por" : "Suggested by"}{" "}
                      <strong className="font-semibold text-[var(--ink-primary)]">
                        {sug.authorName}
                      </strong>
                    </p>
                  </div>

                  {isOrganizer && sug.status === "open" && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-4">
                      <select
                        value={chosenApproveDay}
                        onChange={(e) =>
                          setApproveDayMap((prev) => ({
                            ...prev,
                            [sug.id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
                      >
                        {days.map((d) => (
                          <option key={d.id} value={d.id}>
                            {t.day} {d.dayIndex}
                          </option>
                        ))}
                        <option value="">{t.unscheduled}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          handleOrganizerAction(
                            sug.id,
                            "approve",
                            chosenApproveDay
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-[#156F52] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#115942]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t.approveToDay}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOrganizerAction(sug.id, "archive")}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[#8E1B2E]"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {t.archiveSuggestion}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
