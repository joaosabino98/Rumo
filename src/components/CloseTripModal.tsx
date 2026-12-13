"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookCheck,
  Check,
  Globe,
  Lock,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import type { DayRow, StopRow, TripRow } from "@/lib/types";
import { pickLocale, type Dict, type Locale } from "@/lib/i18n";
import {
  EDITORIAL_PLACEHOLDERS,
  getStopEditorialMedia,
  localizeVenueName,
} from "@/lib/media";

interface CloseTripModalProps {
  trip: TripRow;
  days?: DayRow[];
  stops: StopRow[];
  locale: Locale;
  t: Dict;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function CloseTripModal({
  trip,
  days = [],
  stops,
  locale,
  t,
  onClose,
  onSaved,
}: CloseTripModalProps) {
  const router = useRouter();
  const [closingNote, setClosingNote] = useState(trip.closingNote || "");
  const [coverImageUrl, setCoverImageUrl] = useState(trip.coverImageUrl || "");
  const [isPublic, setIsPublic] = useState(Boolean(trip.isPublic));
  const [isArchived, setIsArchived] = useState(trip.status === "archived");
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [sharedPublic, setSharedPublic] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const coverCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: { src: string; label: string }[] = [];

    if ((trip.coverImageUrl || "").trim()) {
      const src = trip.coverImageUrl!.trim();
      seen.add(src);
      list.push({
        src,
        label: pickLocale(locale, trip.titlePt, trip.titleEn),
      });
    }

    for (const day of days) {
      const src = (day.coverImageUrl || "").trim();
      if (src && !seen.has(src)) {
        seen.add(src);
        list.push({
          src,
          label: pickLocale(locale, day.titlePt, day.titleEn),
        });
      }
      if (list.length >= 8) break;
    }

    for (const stop of stops) {
      if (list.length >= 8) break;
      const m = getStopEditorialMedia(stop);
      if (m?.src && !seen.has(m.src)) {
        seen.add(m.src);
        list.push({
          src: m.src,
          label: localizeVenueName(stop.name, locale),
        });
      }
    }

    if (list.length < 4) {
      for (const item of EDITORIAL_PLACEHOLDERS.gallery) {
        if (list.length >= 8) break;
        if (!seen.has(item.src)) {
          seen.add(item.src);
          list.push({
            src: item.src,
            label: locale === "pt-PT" ? item.captionPt : item.captionEn,
          });
        }
      }
    }

    return list;
  }, [days, stops, trip.coverImageUrl, trip.titlePt, trip.titleEn, locale]);

  async function handleSave() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${trip.slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublic,
          status: isArchived ? "archived" : "active",
          closingNote: closingNote.trim(),
          coverImageUrl,
        }),
      });
      if (!res.ok) {
        setError(
          locale === "pt-PT"
            ? "Não foi possível guardar as alterações."
            : "Could not save changes."
        );
        return;
      }
      setSavedToast(true);
      await onSaved();
      setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  }

  async function handleSharePublicGuide() {
    const publicUrl = `${window.location.origin}/t/${trip.slug}`;
    const title = pickLocale(locale, trip.titlePt, trip.titleEn);
    const text =
      locale === "pt-PT"
        ? `O nosso roteiro de viagem "${title}" no Rumo`
        : `Our "${title}" travel guide on Rumo`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url: publicUrl });
        setSharedPublic(true);
        setTimeout(() => setSharedPublic(false), 2000);
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }

    await navigator.clipboard?.writeText(publicUrl).catch(() => {});
    setSharedPublic(true);
    setTimeout(() => setSharedPublic(false), 2000);
  }

  async function handleDeleteTrip() {
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${trip.slug}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError(
          locale === "pt-PT"
            ? "Não foi possível eliminar este caderno."
            : "Could not delete this notebook."
        );
        setDeleting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError(
        locale === "pt-PT"
          ? "Sem ligação para eliminar este caderno."
          : "Offline — unable to delete this notebook."
      );
      setDeleting(false);
    }
  }

  return (
    <div
      className="rumo-no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0B111C]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--bg-stone)] text-[var(--accent-garnet)]">
              <BookCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                {trip.status === "archived"
                  ? t.manageGuideAction
                  : t.closeTripModalTitle}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                {pickLocale(locale, trip.titlePt, trip.titleEn)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)]"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="rumo-scroll flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* 1. Visibility & Group Closure */}
          <section className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <span className="flex items-start gap-2.5">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#156F52]" />
                <span>
                  <strong className="block text-sm font-semibold text-[var(--ink-primary)]">
                    {t.closeTripPublicToggle}
                  </strong>
                  <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {t.closeTripPrivacyNote}
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--ink-primary)]"
              />
            </label>

            <div className="h-px bg-[var(--border-hairline)]" />

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                <span className="text-sm font-medium text-[var(--ink-primary)]">
                  {t.closeTripArchiveToggle}
                </span>
              </span>
              <input
                type="checkbox"
                checked={isArchived}
                onChange={(e) => setIsArchived(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--ink-primary)]"
              />
            </label>
          </section>

          {/* 2. Closing Editorial Note */}
          <section>
            <label className="block text-xs font-semibold text-[var(--ink-primary)]">
              {t.closeTripNoteLabel}
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder={t.closeTripNotePlaceholder}
              className="mt-2 w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
            />
          </section>

          {/* 3. Cover Photo Picker */}
          {coverCandidates.length > 0 && (
            <section>
              <p className="text-xs font-semibold text-[var(--ink-primary)]">
                {t.closeTripCoverLabel}
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                {coverCandidates.map((img) => {
                  const selected = coverImageUrl === img.src;
                  return (
                    <button
                      key={img.src}
                      type="button"
                      onClick={() =>
                        setCoverImageUrl(selected ? "" : img.src)
                      }
                      className={`group relative aspect-[16/10] overflow-hidden rounded-xl border-2 transition-all ${
                        selected
                          ? "border-[var(--accent-garnet)] ring-2 ring-[var(--accent-garnet)]/25"
                          : "border-transparent opacity-80 hover:opacity-100"
                      }`}
                      title={img.label}
                    >
                      <img
                        src={img.src}
                        alt={img.label}
                        className="h-full w-full object-cover"
                      />
                      {selected && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-garnet)] text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Delete Trip (explicit 2-step confirmation) */}
          <section className="border-t border-[var(--border-hairline)] pt-4">
            {!confirmingDelete ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:text-[var(--accent-garnet)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {locale === "pt-PT"
                  ? "Eliminar este caderno"
                  : "Delete this notebook"}
              </button>
            ) : (
              <div className="rounded-2xl border border-[var(--accent-garnet)]/30 bg-[var(--accent-garnet)]/6 p-3.5">
                <p className="text-xs font-semibold text-[var(--accent-garnet)]">
                  {locale === "pt-PT"
                    ? `Eliminar "${pickLocale(locale, trip.titlePt, trip.titleEn)}" permanentemente?`
                    : `Permanently delete "${pickLocale(locale, trip.titlePt, trip.titleEn)}"?`}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                  {locale === "pt-PT"
                    ? "Remove todos os dias, paragens, sugestões e código de convite. Não pode ser desfeito."
                    : "Removes all days, stops, group suggestions, and invite code. This cannot be undone."}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteTrip}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-garnet)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deleting
                      ? "..."
                      : locale === "pt-PT"
                      ? "Sim, eliminar"
                      : "Yes, delete"}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-full border border-[var(--border-hairline)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    {t.cancel}
                  </button>
                </div>
              </div>
            )}
          </section>

          {error && (
            <p className="text-xs font-medium text-[var(--accent-garnet)]">
              {error}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-4">
          <div>
            {isPublic && (
              <button
                type="button"
                onClick={handleSharePublicGuide}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#156F52]/30 bg-[#156F52]/10 px-3.5 py-2 text-xs font-semibold text-[#156F52] hover:bg-[#156F52]/18"
              >
                {sharedPublic ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {t.linkCopied}
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    {t.sharePublicGuide}
                  </>
                )}
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)]"
            >
              {t.close}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
            >
              {savedToast ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#E6C27A]" />
                  {t.closeTripSaved}
                </>
              ) : saving ? (
                "..."
              ) : (
                t.closeTripSaveAction
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
