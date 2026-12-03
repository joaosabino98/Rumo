"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { dictionary, type Locale } from "@/lib/i18n";
import { RumoLogo } from "./RumoLogo";

export function TripInviteGate({ slug }: { slug: string }) {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>("pt-PT");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.replace(/[\s-]+/g, "").toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleaned, slug }),
      });
      if (!res.ok) {
        setError(dictionary[locale].invalidInviteCode);
        setLoading(false);
        return;
      }
      router.refresh();
    } catch {
      setError(dictionary[locale].invalidInviteCode);
      setLoading(false);
    }
  }

  const t = dictionary[locale];

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[var(--bg-night)] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_22%,rgba(230,194,122,0.16),transparent_52%),radial-gradient(circle_at_18%_80%,rgba(142,27,46,0.22),transparent_48%)]" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-10">
        <Link
          href="/"
          className="inline-flex items-center transition-opacity hover:opacity-85"
        >
          <RumoLogo variant="dark" size="md" />
        </Link>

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
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-16">
        <div className="rumo-fade-up rounded-3xl border border-white/14 bg-white/[0.06] p-7 shadow-2xl backdrop-blur-xl sm:p-9">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-[#E6C27A]">
            <KeyRound className="h-5 w-5" />
          </div>

          <h1 className="mt-5 font-display text-3xl font-medium leading-tight text-white">
            {t.privateTripHeadline}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/75">
            {t.invitePrompt}
          </p>

          <form onSubmit={handleUnlock} className="mt-6 space-y-3.5">
            <input
              type="text"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={10}
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9\s-]/g, "")
                )
              }
              placeholder={t.invitePlaceholder}
              className="w-full rounded-2xl border border-white/20 bg-black/30 px-4 py-3.5 text-base font-semibold uppercase tracking-[0.18em] tabular-nums text-white placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-white/40 outline-none transition-colors focus:border-[#E6C27A] focus:bg-black/45"
            />

            {error && (
              <p className="text-xs font-medium text-[#FCA5A5]">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || code.trim().length < 4}
              className="w-full rounded-full bg-white py-3.5 text-sm font-semibold text-[#141B26] shadow-lg transition-transform hover:scale-[1.01] hover:bg-[#FAF8F5] disabled:opacity-50"
            >
              {loading ? "..." : t.enterWithCode}
            </button>
          </form>
        </div>
      </main>

      <div className="h-6" />
    </div>
  );
}
