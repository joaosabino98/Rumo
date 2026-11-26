"use client";

import { useState } from "react";
import { Lock, X } from "lucide-react";
import type { Dict } from "@/lib/i18n";

interface PinModalProps {
  slug: string;
  t: Dict;
  onClose: () => void;
  onUnlocked: () => void;
}

export function PinModal({ slug, t, onClose, onUnlocked }: PinModalProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/trips/${slug}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        setError(t.invalidPin);
        setLoading(false);
        return;
      }
      onUnlocked();
    } catch {
      setError(t.invalidPin);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101826]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-night)] text-[#E6C27A]">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-medium text-[var(--ink-primary)]">
                {t.unlockOrganizer}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                {t.enterPin}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder={t.pinPlaceholder}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm font-semibold tracking-widest tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
          />

          {error && (
            <p className="text-xs font-medium text-[#8E1B2E]">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={loading || pin.trim().length < 4}
              className="rounded-full bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-white transition-opacity hover:bg-[#243044] disabled:opacity-50"
            >
              {loading ? "..." : t.unlock}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
