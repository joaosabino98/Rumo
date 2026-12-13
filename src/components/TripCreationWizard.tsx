"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  Compass,
  Copy,
  ExternalLink,
  GitFork,
  Landmark,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Moon,
  Plane,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Trees,
  Utensils,
  X,
} from "lucide-react";
import { dictionary, type Locale } from "@/lib/i18n";
import { EDITORIAL_PLACEHOLDERS } from "@/lib/media";
import { RumoLogo, RumoMark } from "./RumoLogo";
import { WizardMapCanvas } from "./WizardMapCanvas";

interface TripCreationWizardProps {
  initialIsOrganizer: boolean;
}

type WizardStep = 1 | 2 | 3 | 4 | 5;
type PaceChoice = "relaxed" | "balanced" | "intense";
type BudgetTier = "budget" | "mid" | "comfort";
type StayMode = "booked" | "recommend" | "skip";

interface GeoHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
  countryCode?: string;
  timezone?: string;
}

interface ParsedLeg {
  direction: "arrival" | "departure";
  mode: "flight" | "train" | "bus" | "other";
  code: string;
  departureTime: string;
  arrivalTime: string;
  terminalOrStation: string;
  transferSummaryPt: string;
  transferSummaryEn: string;
}

interface RecommendedArea {
  name: string;
  taglinePt: string;
  taglineEn: string;
  whyItFitsPt: string;
  whyItFitsEn: string;
  transitNotePt: string;
  transitNoteEn: string;
  priceRangeNote: string;
  lat: number;
  lng: number;
  bookingUrl: string;
  airbnbUrl: string;
  googleHotelsUrl: string;
}

interface MustVisitPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

interface WizardDraft {
  step: 1 | 2 | 3 | 4;
  organizerName: string;
  tripTitle: string;
  titleEditedManually: boolean;
  destination: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    countryCode: string;
    timezone?: string;
  } | null;
  coverImageUrl: string;
  travelerCount: number;
  datesFlexible: boolean;
  startDate: string;
  endDate: string;
  dayCount: number;
  seasonHint: string;
  hasTickets: boolean;
  ticketMode: "times" | "paste";
  arrivalTime: string;
  departureTime: string;
  rawBookingText: string;
  parsedLegs: ParsedLeg[];
  experienceStyles: string[];
  pace: PaceChoice;
  parallelTracks: boolean;
  mustVisitPlaces: MustVisitPlace[];
  wishlistNote: string;
  stayMode: StayMode;
  stay: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    url: string;
  } | null;
  budgetTier: BudgetTier;
  recommendedAreas: RecommendedArea[];
  selectedAreaName: string | null;
}

const DRAFT_STORAGE_KEY = "rumo_new_trip_draft_v1";

const DEFAULT_DRAFT: WizardDraft = {
  step: 1,
  organizerName: "",
  tripTitle: "",
  titleEditedManually: false,
  destination: null,
  coverImageUrl: "",
  travelerCount: 4,
  datesFlexible: false,
  startDate: "",
  endDate: "",
  dayCount: 4,
  seasonHint: "",
  hasTickets: false,
  ticketMode: "times",
  arrivalTime: "",
  departureTime: "",
  rawBookingText: "",
  parsedLegs: [],
  experienceStyles: ["culture", "food", "neighborhoods"],
  pace: "balanced",
  parallelTracks: false,
  mustVisitPlaces: [],
  wishlistNote: "",
  stayMode: "booked",
  stay: null,
  budgetTier: "mid",
  recommendedAreas: [],
  selectedAreaName: null,
};

const EXPERIENCE_OPTIONS = [
  {
    id: "culture",
    icon: Landmark,
    pt: "Cultura & Museus",
    en: "Culture & Museums",
  },
  {
    id: "food",
    icon: Utensils,
    pt: "Gastronomia & Cafés",
    en: "Food & Cafés",
  },
  {
    id: "neighborhoods",
    icon: Compass,
    pt: "Bairros & Passeios",
    en: "Neighborhoods & Walks",
  },
  {
    id: "nature",
    icon: Trees,
    pt: "Natureza & Miradouros",
    en: "Nature & Viewpoints",
  },
  {
    id: "markets",
    icon: ShoppingBag,
    pt: "Mercados & Compras",
    en: "Markets & Local Shops",
  },
  {
    id: "nightlife",
    icon: Moon,
    pt: "Noite & Espetáculos",
    en: "Evening & Shows",
  },
] as const;

const SEASON_PILLS = [
  { pt: "Primavera", en: "Spring" },
  { pt: "Verão", en: "Summer" },
  { pt: "Outono", en: "Autumn" },
  { pt: "Inverno", en: "Winter" },
] as const;

function suggestTripTitle(
  destinationName: string,
  startDate: string,
  seasonHint: string,
  locale: Locale
): string {
  const city = destinationName.split(",")[0]?.trim() || destinationName.trim();
  if (!city) return "";
  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const [y, m] = startDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 15));
    const month = new Intl.DateTimeFormat(locale === "pt-PT" ? "pt-PT" : "en-GB", {
      month: "long",
      timeZone: "UTC",
    }).format(dt);
    const capMonth = month.charAt(0).toUpperCase() + month.slice(1);
    return `${city} · ${capMonth} ${y}`;
  }
  if (seasonHint.trim()) {
    return `${city} · ${seasonHint.trim()}`;
  }
  return `${city} · ${new Date().getFullYear()}`;
}

function computeDaySpan(startDate: string, endDate: string): number | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
    endDate < startDate
  ) {
    return null;
  }
  const s = new Date(`${startDate}T12:00:00Z`).getTime();
  const e = new Date(`${endDate}T12:00:00Z`).getTime();
  return Math.round((e - s) / 86400000) + 1;
}

export function TripCreationWizard({
  initialIsOrganizer,
}: TripCreationWizardProps) {
  const [locale, setLocale] = useState<Locale>("pt-PT");
  const [isOrganizer, setIsOrganizer] = useState(initialIsOrganizer);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [unlockingPin, setUnlockingPin] = useState(false);

  const [draft, setDraft] = useState<WizardDraft>(DEFAULT_DRAFT);
  const [step, setStep] = useState<WizardStep>(1);
  const [hydrated, setHydrated] = useState(false);

  // Step 1 destination autocomplete
  const [destQuery, setDestQuery] = useState("");
  const [destHits, setDestHits] = useState<GeoHit[]>([]);
  const [searchingDest, setSearchingDest] = useState(false);

  // Step 2 booking parse
  const [parsingTickets, setParsingTickets] = useState(false);
  const [ticketParseError, setTicketParseError] = useState("");

  // Step 4 stay autocomplete & area recommendation
  const [stayQuery, setStayQuery] = useState("");
  const [stayHits, setStayHits] = useState<GeoHit[]>([]);
  const [searchingStay, setSearchingStay] = useState(false);
  const [staySearched, setStaySearched] = useState(false);
  const [stayUrlInput, setStayUrlInput] = useState("");
  const [loadingAreas, setLoadingAreas] = useState(false);
  const [areasError, setAreasError] = useState("");

  // Step 5 build & progressive result
  const [buildPhase, setBuildPhase] = useState<
    "idle" | "creating" | "drafting" | "ready" | "error"
  >("idle");
  const [progressTick, setProgressTick] = useState(0);
  const [buildProgress, setBuildProgress] = useState(6);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [buildError, setBuildError] = useState("");
  const [draftWarning, setDraftWarning] = useState("");
  const [createdResult, setCreatedResult] = useState<{
    slug: string;
    inviteCode: string;
    title: string;
    daysCount: number;
    stopsCount: number;
    hasParallelOptions: boolean;
    copied: boolean;
    shared: boolean;
  } | null>(null);
  const [retryingDraft, setRetryingDraft] = useState(false);
  const [savingTitle, setSavingTitle] = useState(false);
  const photoFetchIdRef = useRef(0);

  const t = dictionary[locale];
  const isPt = locale === "pt-PT";

  // Hydrate locale, organizer name, and saved wizard draft
  useEffect(() => {
    const savedLoc = window.localStorage.getItem("rumo_locale");
    if (savedLoc === "pt-PT" || savedLoc === "en") {
      setLocale(savedLoc);
    }
    const savedName = window.localStorage.getItem("rumo_traveler_name") || "";

    try {
      const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WizardDraft>;
        const merged: WizardDraft = {
          ...DEFAULT_DRAFT,
          ...parsed,
          organizerName: parsed.organizerName || savedName,
        };
        setDraft(merged);
        setStep(merged.step);
        if (merged.destination?.name) setDestQuery(merged.destination.name);
        if (merged.stay?.name) {
          setStayQuery(merged.stay.name);
          setStayUrlInput(merged.stay.url || "");
        }
      } else if (savedName) {
        setDraft((prev) => ({ ...prev, organizerName: savedName }));
      }
    } catch {
      if (savedName) {
        setDraft((prev) => ({ ...prev, organizerName: savedName }));
      }
    }
    setHydrated(true);
  }, []);

  // Persist draft in sessionStorage (crucial when returning from Booking/Airbnb on mobile)
  useEffect(() => {
    if (!hydrated || step === 5) return;
    try {
      const toStore: WizardDraft = {
        ...draft,
        step: step as 1 | 2 | 3 | 4,
      };
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage quota errors
    }
  }, [draft, step, hydrated]);

  // Auto-suggest trip title when destination/dates change (unless user edited manually)
  useEffect(() => {
    if (!draft.destination || draft.titleEditedManually) return;
    const suggested = suggestTripTitle(
      draft.destination.name,
      draft.datesFlexible ? "" : draft.startDate,
      draft.datesFlexible ? draft.seasonHint : "",
      locale
    );
    if (suggested && suggested !== draft.tripTitle) {
      setDraft((prev) => ({ ...prev, tripTitle: suggested }));
    }
  }, [
    draft.destination,
    draft.startDate,
    draft.datesFlexible,
    draft.seasonHint,
    draft.titleEditedManually,
    draft.tripTitle,
    locale,
  ]);

  // Destination autocomplete (Step 1)
  useEffect(() => {
    if (step !== 1 || !isOrganizer) return;
    const q = destQuery.trim();
    if (q.length < 2 || draft.destination?.name === q) {
      setDestHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingDest(true);
      try {
        const lang = locale === "pt-PT" ? "pt" : "en";
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(q)}&mode=destination&lang=${lang}`
        );
        if (res.ok) {
          const json = await res.json();
          setDestHits((json.results || []).slice(0, 5));
        }
      } catch {
        setDestHits([]);
      } finally {
        setSearchingDest(false);
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [destQuery, draft.destination?.name, step, isOrganizer, locale]);

  // Stay autocomplete (Step 4)
  useEffect(() => {
    if (step !== 4 || draft.stayMode !== "booked" || !draft.destination) {
      setStayHits([]);
      setSearchingStay(false);
      setStaySearched(false);
      return;
    }
    const q = stayQuery.trim();
    if (q.length < 2 || draft.stay?.name === q) {
      setStayHits([]);
      setSearchingStay(false);
      setStaySearched(false);
      return;
    }
    let cancelled = false;
    setSearchingStay(true);
    setStaySearched(false);
    const timer = setTimeout(async () => {
      try {
        const url = `/api/geocode?q=${encodeURIComponent(q)}&city=${encodeURIComponent(draft.destination!.name)}&lat=${draft.destination!.lat}&lng=${draft.destination!.lng}`;
        const res = await fetch(url);
        if (cancelled) return;
        if (res.ok) {
          const json = await res.json();
          setStayHits((json.results || []).slice(0, 5));
        } else {
          setStayHits([]);
        }
      } catch {
        if (!cancelled) setStayHits([]);
      } finally {
        if (!cancelled) {
          setSearchingStay(false);
          setStaySearched(true);
        }
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [stayQuery, draft.stay?.name, draft.stayMode, draft.destination, step]);

  // Calibrated progress curve (~60–75s realistic window) + unhurried editorial message transitions
  useEffect(() => {
    if (buildPhase !== "creating" && buildPhase !== "drafting") return;
    if (buildPhase === "creating") {
      setBuildProgress(5);
    } else {
      setBuildProgress((p) => Math.max(p, 12));
    }
    const textTimer = setInterval(() => {
      setProgressTick((p) => p + 1);
    }, 5200);
    const barTimer = setInterval(() => {
      setBuildProgress((p) => {
        const cap = buildPhase === "creating" ? 14 : 94;
        const rate = buildPhase === "creating" ? 0.06 : 0.017;
        return Math.min(cap, p + (cap - p) * rate);
      });
    }, 700);
    const elapsedTimer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => {
      clearInterval(textTimer);
      clearInterval(barTimer);
      clearInterval(elapsedTimer);
    };
  }, [buildPhase]);

  function switchLocale(next: Locale) {
    setLocale(next);
    window.localStorage.setItem("rumo_locale", next);
  }

  async function handleUnlockPin(e: React.FormEvent) {
    e.preventDefault();
    setPinError("");
    setUnlockingPin(true);
    try {
      const res = await fetch("/api/trips/global/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput }),
      });
      if (!res.ok) {
        setPinError(t.invalidPin);
        setUnlockingPin(false);
        return;
      }
      setIsOrganizer(true);
    } catch {
      setPinError(t.invalidPin);
    } finally {
      setUnlockingPin(false);
    }
  }

  function handleSelectDestination(hit: GeoHit) {
    const dest = {
      name: hit.name,
      address: hit.address,
      lat: hit.lat,
      lng: hit.lng,
      countryCode: (hit.countryCode || "EU").toUpperCase().slice(0, 4),
      timezone: hit.timezone,
    };
    setDestQuery(hit.name);
    setDestHits([]);
    setDraft((prev) => ({
      ...prev,
      destination: dest,
      coverImageUrl: "",
      mustVisitPlaces:
        prev.destination?.name === dest.name ? prev.mustVisitPlaces : [],
      stay: prev.destination?.name === dest.name ? prev.stay : null,
      recommendedAreas:
        prev.destination?.name === dest.name ? prev.recommendedAreas : [],
      selectedAreaName:
        prev.destination?.name === dest.name ? prev.selectedAreaName : null,
    }));

    // Fire non-blocking destination cover photo lookup with region/country context
    const reqId = ++photoFetchIdRef.current;
    void fetch(
      `/api/place-photo?q=${encodeURIComponent(hit.name)}&context=${encodeURIComponent(hit.address || "")}&lat=${hit.lat}&lng=${hit.lng}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (photoFetchIdRef.current !== reqId) return;
        if (json?.imageUrl) {
          setDraft((prev) => ({ ...prev, coverImageUrl: json.imageUrl }));
        }
      })
      .catch(() => {});
  }

  async function handleParseTickets() {
    if (draft.rawBookingText.trim().length < 8) return;
    setParsingTickets(true);
    setTicketParseError("");
    try {
      const res = await fetch("/api/ai/parse-logistics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: draft.rawBookingText.trim(),
          saveToTrip: false,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.legs)) {
        setTicketParseError(
          isPt
            ? "Não foi possível ler a reserva. Podes indicar apenas as horas."
            : "Could not read that booking. You can simply enter arrival & departure times."
        );
      } else {
        setDraft((prev) => ({ ...prev, parsedLegs: json.legs }));
      }
    } catch {
      setTicketParseError(
        isPt
          ? "Sem ligação para extrair a reserva agora."
          : "Unable to parse the booking right now."
      );
    } finally {
      setParsingTickets(false);
    }
  }

  async function handleRecommendAreas() {
    if (!draft.destination) return;
    setLoadingAreas(true);
    setAreasError("");
    try {
      const res = await fetch("/api/ai/recommend-areas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationName: draft.destination.name,
          centerLat: draft.destination.lat,
          centerLng: draft.destination.lng,
          travelerCount: draft.travelerCount,
          budgetTier: draft.budgetTier,
          experienceStyles: draft.experienceStyles,
          mustVisitPlaces: draft.mustVisitPlaces.map((p) => ({
            name: p.name,
            lat: p.lat,
            lng: p.lng,
          })),
          wishlistNote: draft.wishlistNote.trim(),
          startDate: draft.datesFlexible ? undefined : draft.startDate || undefined,
          endDate: draft.datesFlexible ? undefined : draft.endDate || undefined,
          locale,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(json.areas) || json.areas.length === 0) {
        setAreasError(
          isPt
            ? "Não foi possível sugerir zonas agora. Podes avançar e decidir mais tarde."
            : "Could not suggest neighborhoods right now. You can skip and decide later."
        );
      } else {
        setDraft((prev) => ({
          ...prev,
          recommendedAreas: json.areas,
          selectedAreaName: json.areas[0]?.name ?? null,
        }));
      }
    } catch {
      setAreasError(
        isPt
          ? "Sem ligação para sugerir zonas agora."
          : "Offline — unable to suggest neighborhoods right now."
      );
    } finally {
      setLoadingAreas(false);
    }
  }

  function triggerBackgroundMediaEnrich(slug: string) {
    void fetch(`/api/trips/${slug}/media/enrich`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {});
  }

  async function runBootstrapForTrip(slug: string) {
    const selectedArea = draft.recommendedAreas.find(
      (a) => a.name === draft.selectedAreaName
    );
    const res = await fetch(`/api/trips/${slug}/ai/bootstrap-itinerary`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experienceStyles: draft.experienceStyles,
        pace: draft.pace,
        parallelTracks: draft.travelerCount >= 3 && draft.parallelTracks,
        wishlistNote: draft.wishlistNote.trim(),
        seasonHint: draft.datesFlexible ? draft.seasonHint.trim() : "",
        arrivalTime: draft.hasTickets ? draft.arrivalTime : "",
        departureTime: draft.hasTickets ? draft.departureTime : "",
        preferredAreaName: selectedArea?.name || "",
        locale,
      }),
    });
    if (!res.ok) {
      throw new Error("bootstrap_failed");
    }
    return (await res.json()) as {
      stopsCount: number;
      daysCount: number;
      hasParallelOptions: boolean;
    };
  }

  async function handleFinishAndCreate(skipStay = false) {
    if (!draft.destination) return;
    setStep(5);
    setBuildPhase("creating");
    setBuildError("");
    setDraftWarning("");
    setProgressTick(0);
    setElapsedSeconds(0);

    try {
      const organizerClean = draft.organizerName.trim();
      if (organizerClean) {
        window.localStorage.setItem("rumo_traveler_name", organizerClean);
      }

      const finalTitle =
        draft.tripTitle.trim() ||
        suggestTripTitle(
          draft.destination.name,
          draft.datesFlexible ? "" : draft.startDate,
          draft.datesFlexible ? draft.seasonHint : "",
          locale
        );

      const selectedArea =
        !skipStay && draft.stayMode === "recommend"
          ? draft.recommendedAreas.find((a) => a.name === draft.selectedAreaName)
          : null;

      const stayPayload =
        !skipStay && draft.stayMode === "booked" && draft.stay
          ? {
              stayName: draft.stay.name,
              stayAddress: draft.stay.address,
              stayLat: draft.stay.lat,
              stayLng: draft.stay.lng,
              stayUrl: stayUrlInput.trim() || draft.stay.url || undefined,
            }
          : selectedArea
          ? {
              stayName: isPt
                ? `Zona escolhida · ${selectedArea.name}`
                : `Preferred area · ${selectedArea.name}`,
              stayAddress: `${selectedArea.name}, ${draft.destination.name}`,
              stayLat: selectedArea.lat,
              stayLng: selectedArea.lng,
            }
          : {};

      const legsPayload: ParsedLeg[] = [];
      if (!draft.datesFlexible && draft.hasTickets) {
        if (draft.ticketMode === "paste" && draft.parsedLegs.length > 0) {
          legsPayload.push(...draft.parsedLegs);
        } else {
          if (draft.arrivalTime) {
            legsPayload.push({
              direction: "arrival",
              mode: "flight",
              code: "",
              departureTime: "",
              arrivalTime: `${draft.startDate}T${draft.arrivalTime}`,
              terminalOrStation: draft.destination.name,
              transferSummaryPt: "",
              transferSummaryEn: "",
            });
          }
          if (draft.departureTime) {
            legsPayload.push({
              direction: "departure",
              mode: "flight",
              code: "",
              departureTime: `${draft.endDate}T${draft.departureTime}`,
              arrivalTime: "",
              terminalOrStation: draft.destination.name,
              transferSummaryPt: "",
              transferSummaryEn: "",
            });
          }
        }
      }

      const createRes = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titlePt: finalTitle,
          titleEn: finalTitle,
          destinationName: draft.destination.name,
          centerLat: draft.destination.lat,
          centerLng: draft.destination.lng,
          countryCode: draft.destination.countryCode,
          timezone: draft.destination.timezone || undefined,
          travelerCount: draft.travelerCount,
          datesFlexible: draft.datesFlexible,
          dayCount: draft.datesFlexible ? draft.dayCount : undefined,
          startDate: draft.datesFlexible ? "" : draft.startDate,
          endDate: draft.datesFlexible ? "" : draft.endDate,
          defaultLocale: locale,
          coverImageUrl: draft.coverImageUrl || undefined,
          organizerName: organizerClean || (isPt ? "Organizador" : "Organizer"),
          ...stayPayload,
          transportLegs: legsPayload.length > 0 ? legsPayload : undefined,
          mustVisitPlaces:
            draft.mustVisitPlaces.length > 0 ? draft.mustVisitPlaces : undefined,
        }),
      });

      const created = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !created.slug) {
        setBuildPhase("error");
        setBuildError(
          isPt
            ? "Não foi possível criar a viagem. Verifica os dados e tenta novamente."
            : "Could not create the trip. Please review your details and try again."
        );
        return;
      }

      // Clear session draft & mark organizer as already onboarded on this trip
      try {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
        window.localStorage.setItem(`rumo_onboarded_${created.slug}`, "1");
      } catch {
        // ignore
      }

      setBuildPhase("drafting");

      const fallbackDays = draft.datesFlexible
        ? draft.dayCount
        : computeDaySpan(draft.startDate, draft.endDate) || 1;

      try {
        const draftRes = await runBootstrapForTrip(created.slug);
        setBuildProgress(100);
        setCreatedResult({
          slug: created.slug,
          inviteCode: created.inviteCode || "",
          title: finalTitle,
          daysCount: draftRes.daysCount || fallbackDays,
          stopsCount: draftRes.stopsCount || draft.mustVisitPlaces.length,
          hasParallelOptions: draftRes.hasParallelOptions,
          copied: false,
          shared: false,
        });
        setBuildPhase("ready");
        // Stage B: silently resolve stop & day photos in the background
        triggerBackgroundMediaEnrich(created.slug);
      } catch {
        setDraftWarning(
          isPt
            ? "O caderno foi criado e guardado, mas não foi possível montar o rascunho automático neste instante."
            : "Your notebook was saved, but the automatic first draft couldn't finish right now."
        );
        setCreatedResult({
          slug: created.slug,
          inviteCode: created.inviteCode || "",
          title: finalTitle,
          daysCount: fallbackDays,
          stopsCount: draft.mustVisitPlaces.length,
          hasParallelOptions: false,
          copied: false,
          shared: false,
        });
        setBuildPhase("ready");
      }
    } catch {
      setBuildPhase("error");
      setBuildError(
        isPt
          ? "Ocorreu um erro de ligação ao criar o caderno."
          : "Connection error while creating your notebook."
      );
    }
  }

  async function handleRetryBootstrap() {
    if (!createdResult) return;
    setRetryingDraft(true);
    setDraftWarning("");
    try {
      const draftRes = await runBootstrapForTrip(createdResult.slug);
      setCreatedResult((prev) =>
        prev
          ? {
              ...prev,
              daysCount: draftRes.daysCount || prev.daysCount,
              stopsCount: draftRes.stopsCount || prev.stopsCount,
              hasParallelOptions: draftRes.hasParallelOptions,
            }
          : null
      );
      triggerBackgroundMediaEnrich(createdResult.slug);
    } catch {
      setDraftWarning(
        isPt
          ? "Ainda não foi possível gerar o rascunho. Podes abrir o caderno e tentar lá dentro."
          : "Still unable to build the draft. You can open the notebook and add places directly."
      );
    } finally {
      setRetryingDraft(false);
    }
  }

  async function handleSaveFinalTitle(newTitle: string) {
    if (!createdResult || !newTitle.trim()) return;
    setSavingTitle(true);
    try {
      await fetch(`/api/trips/${createdResult.slug}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titlePt: newTitle.trim(), titleEn: newTitle.trim() }),
      });
    } catch {
      // ignore
    } finally {
      setSavingTitle(false);
    }
  }

  const daySpan = useMemo(
    () =>
      draft.datesFlexible
        ? draft.dayCount
        : computeDaySpan(draft.startDate, draft.endDate),
    [draft.datesFlexible, draft.dayCount, draft.startDate, draft.endDate]
  );

  const canProceedStep1 = Boolean(draft.destination);
  const canProceedStep2 = draft.datesFlexible
    ? draft.dayCount >= 1 && draft.dayCount <= 14
    : Boolean(daySpan && daySpan >= 1 && daySpan <= 14);

  const backdropImage =
    draft.coverImageUrl || EDITORIAL_PLACEHOLDERS.heroCover.src;

  const progressMessages = isPt
    ? [
        "A preparar o teu caderno…",
        "A mapear os melhores bairros e ligações…",
        "A selecionar paragens ao vosso ritmo…",
        "A ajustar horários e percursos a pé…",
        "A verificar moradas e pontos no mapa…",
        "A ultimar os detalhes da viagem…",
      ]
    : [
        "Setting up your travel journal…",
        "Mapping the best neighborhoods and routes…",
        "Selecting stops to match your pace…",
        "Balancing times and walkable paths…",
        "Pinning addresses on your map…",
        "Finishing the final details…",
      ];

  // PIN unlock screen if user visits /new without an active organizer session
  if (!isOrganizer) {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-[var(--bg-night)] text-white">
        <img
          src={EDITORIAL_PLACEHOLDERS.heroCover.src}
          alt={
            isPt
              ? EDITORIAL_PLACEHOLDERS.heroCover.altPt
              : EDITORIAL_PLACEHOLDERS.heroCover.altEn
          }
          className="rumo-hero-photo absolute inset-0 h-full w-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D1420] via-[#0D1420]/70 to-[#0D1420]/45" />

        <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" className="text-white hover:opacity-90">
            <RumoLogo variant="dark" />
          </Link>
          <div className="flex items-center rounded-full border border-white/20 bg-white/10 p-0.5 text-xs font-medium backdrop-blur-md">
            {(["pt-PT", "en"] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => switchLocale(loc)}
                className={`rounded-full px-2.5 py-1 transition-colors ${
                  locale === loc
                    ? "bg-white text-[var(--ink-primary)]"
                    : "text-white/80 hover:text-white"
                }`}
              >
                {loc === "pt-PT" ? "PT" : "EN"}
              </button>
            ))}
          </div>
        </header>

        <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16">
          <div className="rumo-fade-up rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-7 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-night)] text-[#E6C27A]">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-display text-3xl font-medium">
              {isPt ? "Criar nova viagem" : "Start a new trip"}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
              {isPt
                ? "Introduz o PIN de organizador para abrir um novo caderno de viagem."
                : "Enter the organizer PIN to create a new travel notebook."}
            </p>

            <form onSubmit={handleUnlockPin} className="mt-5 space-y-3.5">
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={t.pinPlaceholder}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm font-semibold tracking-widest tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
              />
              {pinError && (
                <p className="text-xs font-medium text-[#8E1B2E]">{pinError}</p>
              )}
              <div className="flex items-center justify-between gap-3 pt-1">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {isPt ? "Voltar" : "Back"}
                </Link>
                <button
                  type="submit"
                  disabled={unlockingPin || pinInput.trim().length < 4}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--ink-primary)] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                >
                  {unlockingPin ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {t.unlock}
                </button>
              </div>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[var(--bg-night)] text-white">
      {/* FULL-BLEED BACKDROP: Step 1 = Live MapLibre flyTo; Steps 2–5 = Destination Editorial Photo */}
      {step === 1 ? (
        <>
          <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
            <WizardMapCanvas
              mode="destination"
              destination={draft.destination}
              className="h-full w-full opacity-90 [filter:contrast(1.04)_saturate(0.85)]"
            />
          </div>
          <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#0D1420]/72 via-[#0D1420]/52 to-[#0D1420]/78" />
        </>
      ) : (
        <>
          <img
            key={backdropImage}
            src={backdropImage}
            alt={draft.destination?.name || "Rumo"}
            className="rumo-hero-photo fixed inset-0 z-0 h-full w-full object-cover opacity-55"
          />
          <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#0D1420]/85 via-[#0D1420]/65 to-[#0D1420]/92" />
        </>
      )}

      {/* TOP EDITORIAL BAR */}
      <header className="relative z-20 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
        <Link href="/" className="text-white hover:opacity-90">
          <RumoLogo variant="dark" />
        </Link>

        {/* Progress indicators for steps 1–4 */}
        {step < 5 && (
          <div
            className="flex items-center gap-1.5"
            aria-label={isPt ? `Passo ${step} de 4` : `Step ${step} of 4`}
          >
            {([1, 2, 3, 4] as const).map((idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                  idx === step
                    ? "w-8 bg-[#E6C27A]"
                    : idx < step
                    ? "w-4 bg-white/80"
                    : "w-4 bg-white/25"
                }`}
              />
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full border border-white/20 bg-white/10 p-0.5 text-xs font-medium backdrop-blur-md">
            {(["pt-PT", "en"] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => switchLocale(loc)}
                className={`rounded-full px-2.5 py-1 transition-colors ${
                  locale === loc
                    ? "bg-white text-[var(--ink-primary)]"
                    : "text-white/80 hover:text-white"
                }`}
              >
                {loc === "pt-PT" ? "PT" : "EN"}
              </button>
            ))}
          </div>
          {step < 5 && (
            <Link
              href="/"
              className="rounded-full border border-white/20 bg-white/10 p-1.5 text-white/80 backdrop-blur-md hover:bg-white/20 hover:text-white"
              aria-label={t.close}
            >
              <X className="h-4 w-4" />
            </Link>
          )}
        </div>
      </header>

      {/* MAIN STEP CONTENT */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 pb-28 pt-2 sm:px-6">
        {/* ================= STEP 1: DESTINATION ================= */}
        {step === 1 && (
          <section key="step-1" className="rumo-fade-up space-y-6">
            <div className="text-center drop-shadow-[0_2px_12px_rgba(10,16,28,0.6)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E6C27A]">
                {isPt ? "Passo 1 de 4 · Destino" : "Step 1 of 4 · Destination"}
              </p>
              <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-white sm:text-5xl">
                {isPt ? "Para onde vamos?" : "Where to next?"}
              </h1>
              <p className="mt-2 text-sm text-white/90">
                {isPt
                  ? "Escolhe a cidade ou região para centrarmos o mapa do teu caderno."
                  : "Pick the city or region to center your travel notebook."}
              </p>
            </div>

            <div className="rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-5 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md sm:p-6">
              <div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                  <input
                    type="text"
                    autoFocus
                    value={destQuery}
                    onChange={(e) => {
                      setDestQuery(e.target.value);
                      if (draft.destination) {
                        setDraft((prev) => ({ ...prev, destination: null }));
                      }
                    }}
                    placeholder={
                      isPt
                        ? "Ex.: Quioto, Florença, Praga, Edimburgo…"
                        : "e.g. Kyoto, Florence, Prague, Edinburgh…"
                    }
                    className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-3.5 pl-10 pr-10 text-base text-[var(--ink-primary)] outline-none transition-colors focus:border-[var(--ink-primary)] focus:bg-white"
                  />
                  {searchingDest ? (
                    <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--ink-muted)]" />
                  ) : destQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDestQuery("");
                        setDestHits([]);
                        setDraft((prev) => ({
                          ...prev,
                          destination: null,
                          coverImageUrl: "",
                        }));
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                      aria-label={t.close}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                {destHits.length > 0 && (
                  <div className="mt-2 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-white shadow-xl">
                    {destHits.map((hit, idx) => (
                      <button
                        key={`${hit.lat}-${hit.lng}-${idx}`}
                        type="button"
                        onClick={() => handleSelectDestination(hit)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-canvas)]"
                      >
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-garnet)]" />
                        <span className="min-w-0">
                          <strong className="block truncate text-sm font-semibold text-[var(--ink-primary)]">
                            {hit.name}
                          </strong>
                          <span className="block truncate text-xs text-[var(--ink-secondary)]">
                            {hit.address}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {draft.destination && (
                <div className="rumo-fade-up mt-4 space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-garnet)] text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {draft.destination.name}
                        </p>
                        <p className="truncate text-xs text-[var(--ink-secondary)]">
                          {draft.destination.address}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                        {isPt ? "Nome do caderno" : "Notebook title"}
                      </label>
                      <input
                        type="text"
                        value={draft.tripTitle}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            tripTitle: e.target.value,
                            titleEditedManually: true,
                          }))
                        }
                        placeholder={draft.destination.name}
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                        {t.organizerNameLabel}
                      </label>
                      <input
                        type="text"
                        value={draft.organizerName}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            organizerName: e.target.value,
                          }))
                        }
                        placeholder={isPt ? "O teu nome" : "Your name"}
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ================= STEP 2: DATES, GROUP & TICKETS ================= */}
        {step === 2 && (
          <section key="step-2" className="rumo-fade-up space-y-5">
            <div className="text-center [text-shadow:0_2px_18px_rgba(10,16,28,0.85)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E6C27A]">
                {isPt
                  ? `Passo 2 de 4 · ${draft.destination?.name ?? ""}`
                  : `Step 2 of 4 · ${draft.destination?.name ?? ""}`}
              </p>
              <h1 className="mt-2 font-display text-3xl font-medium text-white sm:text-5xl">
                {isPt ? "Quando e quantos vão?" : "When & how many?"}
              </h1>
            </div>

            <div className="space-y-5 rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-5 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md sm:p-7">
              {/* Travelers stepper */}
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    {isPt ? "Viajantes" : "Travelers"}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {draft.travelerCount === 1
                      ? isPt
                        ? "Viagem a solo"
                        : "Solo trip"
                      : draft.travelerCount === 2
                      ? isPt
                        ? "A dois"
                        : "For two"
                      : isPt
                      ? `Grupo de ${draft.travelerCount}`
                      : `Group of ${draft.travelerCount}`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        travelerCount: Math.max(1, prev.travelerCount - 1),
                      }))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                    aria-label="-"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-7 text-center text-base font-semibold tabular-nums">
                    {draft.travelerCount}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        travelerCount: Math.min(50, prev.travelerCount + 1),
                      }))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                    aria-label="+"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Exact vs Flexible dates toggle */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, datesFlexible: false }))
                    }
                    className={`rounded-xl py-2.5 transition-colors ${
                      !draft.datesFlexible
                        ? "bg-[var(--ink-primary)] text-white shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {isPt ? "Datas definidas" : "Fixed dates"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        datesFlexible: true,
                        hasTickets: false,
                      }))
                    }
                    className={`rounded-xl py-2.5 transition-colors ${
                      draft.datesFlexible
                        ? "bg-[var(--ink-primary)] text-white shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {isPt ? "Ainda sem datas" : "Dates flexible"}
                  </button>
                </div>

                {!draft.datesFlexible ? (
                  <div className="space-y-3">
                    {/* Mobile-safe stacked date inputs (no iOS Safari overlap) */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                          {isPt ? "Data de ida" : "Start date"}
                        </label>
                        <input
                          type="date"
                          value={draft.startDate}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setDraft((prev) => ({
                              ...prev,
                              startDate: nextStart,
                              endDate:
                                !prev.endDate || prev.endDate < nextStart
                                  ? nextStart
                                  : prev.endDate,
                            }));
                          }}
                          className="w-full min-w-0 appearance-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                          {isPt ? "Data de regresso" : "End date"}
                        </label>
                        <input
                          type="date"
                          min={draft.startDate || undefined}
                          value={draft.endDate}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              endDate: e.target.value,
                            }))
                          }
                          className="w-full min-w-0 appearance-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                        />
                      </div>
                    </div>

                    {daySpan !== null && (
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#156F52]">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {daySpan > 14
                            ? isPt
                              ? "Máximo de 14 dias por caderno."
                              : "Up to 14 days per notebook."
                            : isPt
                            ? `${daySpan} ${daySpan === 1 ? "dia" : "dias"}${
                                daySpan > 1 ? ` · ${daySpan - 1} noites` : ""
                              }`
                            : `${daySpan} ${daySpan === 1 ? "day" : "days"}${
                                daySpan > 1 ? ` · ${daySpan - 1} nights` : ""
                              }`}
                        </span>
                      </div>
                    )}

                    {/* Tickets question */}
                    <div className="border-t border-[var(--border-hairline)] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
                          <Plane className="h-4 w-4 text-[var(--accent-garnet)]" />
                          {isPt
                            ? "Já tens bilhetes de viagem?"
                            : "Already have flight or train tickets?"}
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, hasTickets: true }))
                            }
                            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                              draft.hasTickets
                                ? "bg-[var(--accent-garnet)] text-white"
                                : "border border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)]"
                            }`}
                          >
                            {isPt ? "Sim" : "Yes"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({ ...prev, hasTickets: false }))
                            }
                            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                              !draft.hasTickets
                                ? "bg-[var(--ink-primary)] text-white"
                                : "border border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)]"
                            }`}
                          >
                            {isPt ? "Ainda não" : "Not yet"}
                          </button>
                        </div>
                      </div>

                      {draft.hasTickets && (
                        <div className="rumo-fade-up mt-3.5 space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                          <div className="flex gap-2 text-xs font-semibold">
                            <button
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  ticketMode: "times",
                                }))
                              }
                              className={`rounded-full px-3 py-1.5 transition-colors ${
                                draft.ticketMode === "times"
                                  ? "bg-[var(--ink-primary)] text-white"
                                  : "bg-white text-[var(--ink-secondary)]"
                              }`}
                            >
                              {isPt ? "Horas rápidas" : "Quick times"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  ticketMode: "paste",
                                }))
                              }
                              className={`rounded-full px-3 py-1.5 transition-colors ${
                                draft.ticketMode === "paste"
                                  ? "bg-[var(--ink-primary)] text-white"
                                  : "bg-white text-[var(--ink-secondary)]"
                              }`}
                            >
                              {isPt ? "Colar reserva" : "Paste booking"}
                            </button>
                          </div>

                          {draft.ticketMode === "times" ? (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                                  {isPt
                                    ? "Hora de chegada (Dia 1)"
                                    : "Arrival time (Day 1)"}
                                </label>
                                <input
                                  type="time"
                                  value={draft.arrivalTime}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      arrivalTime: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-2.5 text-sm tabular-nums text-[var(--ink-primary)]"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-[var(--ink-secondary)]">
                                  {isPt
                                    ? "Hora de partida (Último dia)"
                                    : "Departure time (Last day)"}
                                </label>
                                <input
                                  type="time"
                                  value={draft.departureTime}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      departureTime: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-2.5 text-sm tabular-nums text-[var(--ink-primary)]"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <textarea
                                rows={3}
                                value={draft.rawBookingText}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    rawBookingText: e.target.value,
                                  }))
                                }
                                placeholder={
                                  isPt
                                    ? "Cola aqui o texto do voo ou comboio (ex.: TP 1274 LIS 08:20 → VIE 12:55)…"
                                    : "Paste your flight or train confirmation text here…"
                                }
                                className="w-full rounded-xl border border-[var(--border-hairline)] bg-white p-3 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)]"
                              />
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  disabled={
                                    parsingTickets ||
                                    draft.rawBookingText.trim().length < 8
                                  }
                                  onClick={handleParseTickets}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[#243044] disabled:opacity-50"
                                >
                                  {parsingTickets ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3.5 w-3.5 text-[#E6C27A]" />
                                  )}
                                  {isPt ? "Extrair horários" : "Extract times"}
                                </button>
                                {draft.parsedLegs.length > 0 && (
                                  <span className="text-xs font-semibold text-[#156F52]">
                                    {draft.parsedLegs.length}{" "}
                                    {isPt ? "ligação(ões)" : "leg(s)"}
                                  </span>
                                )}
                              </div>
                              {ticketParseError && (
                                <p className="text-xs text-[#8E1B2E]">
                                  {ticketParseError}
                                </p>
                              )}
                              {draft.parsedLegs.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  {draft.parsedLegs.map((leg, i) => (
                                    <div
                                      key={i}
                                      className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs"
                                    >
                                      <span className="font-semibold text-[var(--ink-primary)]">
                                        {leg.direction === "arrival"
                                          ? isPt
                                            ? "Chegada"
                                            : "Arrival"
                                          : isPt
                                          ? "Partida"
                                          : "Departure"}
                                        {leg.code ? ` · ${leg.code}` : ""}
                                      </span>
                                      <span className="tabular-nums text-[var(--ink-secondary)]">
                                        {(leg.arrivalTime || leg.departureTime).replace(
                                          "T",
                                          " "
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold text-[var(--ink-primary)]">
                          {isPt ? "Quantos dias?" : "How many days?"}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {isPt
                            ? "Podes definir as datas exatas mais tarde."
                            : "You can set exact dates later."}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              dayCount: Math.max(1, prev.dayCount - 1),
                            }))
                          }
                          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)]"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-7 text-center text-base font-semibold tabular-nums">
                          {draft.dayCount}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              dayCount: Math.min(14, prev.dayCount + 1),
                            }))
                          }
                          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white text-[var(--ink-primary)]"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                        {isPt
                          ? "Época ou mês previsto (opcional)"
                          : "Expected season or month (optional)"}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {SEASON_PILLS.map((s) => {
                          const label = isPt ? s.pt : s.en;
                          const active = draft.seasonHint === label;
                          return (
                            <button
                              key={s.en}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  seasonHint: active ? "" : label,
                                }))
                              }
                              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? "bg-[var(--ink-primary)] text-white"
                                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={draft.seasonHint}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            seasonHint: e.target.value,
                          }))
                        }
                        placeholder={
                          isPt
                            ? "Ou escreve o mês (ex.: Outubro, Natal…)"
                            : "Or type a month (e.g. October, Christmas…)"
                        }
                        className="mt-2.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ================= STEP 3: EXPERIENCE & PLACES ================= */}
        {step === 3 && (
          <section key="step-3" className="rumo-fade-up space-y-5">
            <div className="text-center [text-shadow:0_2px_18px_rgba(10,16,28,0.85)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E6C27A]">
                {isPt ? "Passo 3 de 4 · Estilo & Ideias" : "Step 3 of 4 · Vibe & Places"}
              </p>
              <h1 className="mt-2 font-display text-3xl font-medium text-white sm:text-5xl">
                {isPt ? "Que viagem procuram?" : "What kind of trip?"}
              </h1>
            </div>

            <div className="space-y-5 rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-5 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md sm:p-7">
              {/* Style chips */}
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                  {isPt ? "O que mais vos entusiasma" : "What excites you most"}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {EXPERIENCE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = draft.experienceStyles.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            experienceStyles: active
                              ? prev.experienceStyles.filter((x) => x !== opt.id)
                              : [...prev.experienceStyles, opt.id],
                          }))
                        }
                        className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-xs font-semibold transition-all ${
                          active
                            ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white shadow-sm"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]/40"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-[#E6C27A]" : "text-[var(--accent-garnet)]"
                          }`}
                        />
                        <span className="leading-tight">
                          {isPt ? opt.pt : opt.en}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pace selector */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                  {isPt ? "Ritmo dos dias" : "Daily pace"}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: "relaxed",
                        pt: "Relaxado",
                        ptSub: "Com tempo livre",
                        en: "Relaxed",
                        enSub: "Room to breathe",
                      },
                      {
                        id: "balanced",
                        pt: "Equilibrado",
                        ptSub: "Sem pressas",
                        en: "Balanced",
                        enSub: "Best of both",
                      },
                      {
                        id: "intense",
                        pt: "Intenso",
                        ptSub: "Ver tudo",
                        en: "Full",
                        enSub: "See it all",
                      },
                    ] as const
                  ).map((p) => {
                    const active = draft.pace === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, pace: p.id }))
                        }
                        className={`rounded-2xl border px-3 py-2.5 text-left transition-all ${
                          active
                            ? "border-[var(--accent-garnet)] bg-[var(--accent-garnet)]/8"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--ink-primary)]/40"
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--ink-primary)]">
                          {isPt ? p.pt : p.en}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {isPt ? p.ptSub : p.enSub}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Parallel rhythms toggle — ONLY shown for groups of 3+ (Sofia, Miguel, Tiago) */}
              {draft.travelerCount >= 3 && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      parallelTracks: !prev.parallelTracks,
                    }))
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                    draft.parallelTracks
                      ? "border-[#156F52] bg-[#156F52]/8"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <GitFork
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        draft.parallelTracks
                          ? "text-[#156F52]"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--ink-primary)]">
                        {isPt
                          ? "Criar 2 ritmos paralelos para o grupo"
                          : "Create 2 parallel paces for the group"}
                      </p>
                      <p className="text-[11px] text-[var(--ink-secondary)]">
                        {isPt
                          ? "Ideal quando parte do grupo quer mais museus e outra prefere passear."
                          : "Great when half the group wants museums and the other prefers strolling."}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      draft.parallelTracks
                        ? "justify-end bg-[#156F52]"
                        : "justify-start bg-[#D5CEC2]"
                    }`}
                  >
                    <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              )}

              {/* Single unified language-friendly wishlist & places input */}
              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="wizard-wishlist"
                    className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
                  >
                    {isPt
                      ? "Sítios ou ideias que já tens em mente (opcional)"
                      : "Places or ideas already in mind (optional)"}
                  </label>
                  {draft.wishlistNote.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, wishlistNote: "" }))
                      }
                      className="text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      {isPt ? "Limpar" : "Clear"}
                    </button>
                  )}
                </div>

                <textarea
                  id="wizard-wishlist"
                  rows={3}
                  value={draft.wishlistNote}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      wishlistNote: e.target.value,
                    }))
                  }
                  placeholder={
                    isPt
                      ? "Escreve livremente na tua língua — locais, bairros ou desejos (ex.: Praça da Cidade Velha, Castelo, mercado de sábado, concerto à noite)…"
                      : "Write freely in your own words — landmarks, neighborhoods, or wishes (e.g. Old Town Square, Castle, Saturday market, evening concert)…"
                  }
                  className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-primary)] outline-none transition-colors focus:border-[var(--ink-primary)] focus:bg-white"
                />

                {draft.wishlistNote.trim().length >= 3 ? (
                  <p className="rumo-fade-up flex items-center gap-1.5 text-xs font-medium text-[#156F52]">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    {isPt
                      ? "Anotado — vamos incluir estas ideias no roteiro e nas sugestões de alojamento."
                      : "Noted — we'll weave these into your itinerary and stay suggestions."}
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {isPt
                      ? "Podes deixar em branco ou escrever vários sítios de uma vez e avançar."
                      : "Leave blank or jot down a few ideas and continue."}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ================= STEP 4: ACCOMMODATION & AI AREAS ================= */}
        {step === 4 && (
          <section key="step-4" className="rumo-fade-up space-y-5">
            <div className="text-center [text-shadow:0_2px_18px_rgba(10,16,28,0.85)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E6C27A]">
                {isPt ? "Passo 4 de 4 · Alojamento" : "Step 4 of 4 · Stay"}
              </p>
              <h1 className="mt-2 font-display text-3xl font-medium text-white sm:text-5xl">
                {isPt ? "Onde vão ficar?" : "Where will you stay?"}
              </h1>
            </div>

            <div className="space-y-4 rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-5 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md sm:p-6">
              {/* 3-way stay mode toggle */}
              <div className="grid grid-cols-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 text-xs font-semibold">
                {(
                  [
                    {
                      id: "booked",
                      pt: "Já tenho",
                      en: "Already booked",
                    },
                    {
                      id: "recommend",
                      pt: "Sugerir zonas",
                      en: "Suggest areas",
                    },
                    {
                      id: "skip",
                      pt: "Decidir depois",
                      en: "Decide later",
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, stayMode: m.id }))
                    }
                    className={`rounded-xl py-2.5 transition-colors ${
                      draft.stayMode === m.id
                        ? "bg-[var(--ink-primary)] text-white shadow-xs"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {isPt ? m.pt : m.en}
                  </button>
                ))}
              </div>

              {/* Embedded map preview when booked stay or recommended areas exist */}
              {draft.stayMode !== "skip" &&
                draft.destination &&
                (draft.stay || draft.recommendedAreas.length > 0) && (
                  <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)]">
                    <WizardMapCanvas
                      mode="areas"
                      destination={draft.destination}
                      stayPin={draft.stayMode === "booked" ? draft.stay : null}
                      areas={
                        draft.stayMode === "recommend"
                          ? draft.recommendedAreas
                          : []
                      }
                      selectedAreaName={draft.selectedAreaName}
                      onSelectArea={(name) =>
                        setDraft((prev) => ({ ...prev, selectedAreaName: name }))
                      }
                      mustVisitPins={draft.mustVisitPlaces}
                      className="h-48 w-full sm:h-56"
                    />
                  </div>
                )}

              {draft.stayMode === "booked" && (
                <div className="space-y-3">
                  <div>
                    <div className="relative">
                      <BedDouble className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                      <input
                        type="text"
                        value={stayQuery}
                        onChange={(e) => {
                          setStayQuery(e.target.value);
                          if (draft.stay) {
                            setDraft((prev) => ({ ...prev, stay: null }));
                          }
                        }}
                        placeholder={
                          isPt
                            ? "Nome do hotel, apartamento ou morada…"
                            : "Hotel, apartment name or street address…"
                        }
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-3 pl-10 pr-9 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                      />
                      {searchingStay ? (
                        <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[var(--ink-muted)]" />
                      ) : stayQuery ? (
                        <button
                          type="button"
                          onClick={() => {
                            setStayQuery("");
                            setStayHits([]);
                            setStaySearched(false);
                            setDraft((prev) => ({ ...prev, stay: null }));
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                          aria-label={t.close}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                    {staySearched &&
                      !searchingStay &&
                      stayHits.length === 0 &&
                      !draft.stay &&
                      stayQuery.trim().length >= 2 && (
                        <p className="mt-1.5 px-1 text-[11px] text-[var(--ink-secondary)]">
                          {isPt
                            ? "Sem morada exata encontrada — tenta incluir o nome da rua."
                            : "No exact address found — try adding the street name."}
                        </p>
                      )}
                    {stayHits.length > 0 && (
                      <div className="mt-1.5 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-white shadow-lg">
                        {stayHits.map((hit, idx) => (
                          <button
                            key={`${hit.lat}-${hit.lng}-${idx}`}
                            type="button"
                            onClick={() => {
                              setStayQuery(hit.name);
                              setStayHits([]);
                              setDraft((prev) => ({
                                ...prev,
                                stay: {
                                  name: hit.name,
                                  address: hit.address,
                                  lat: hit.lat,
                                  lng: hit.lng,
                                  url: stayUrlInput.trim(),
                                },
                              }));
                            }}
                            className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left text-xs hover:bg-[var(--bg-canvas)]"
                          >
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-garnet)]" />
                            <span className="min-w-0">
                              <strong className="block truncate font-semibold text-[var(--ink-primary)]">
                                {hit.name}
                              </strong>
                              <span className="block truncate text-[11px] text-[var(--ink-secondary)]">
                                {hit.address}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <input
                    type="url"
                    value={stayUrlInput}
                    onChange={(e) => {
                      setStayUrlInput(e.target.value);
                      setDraft((prev) =>
                        prev.stay
                          ? { ...prev, stay: { ...prev.stay, url: e.target.value } }
                          : prev
                      );
                    }}
                    placeholder={
                      isPt
                        ? "Link da reserva (Booking, Airbnb…) — opcional"
                        : "Booking link (Booking, Airbnb…) — optional"
                    }
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--ink-primary)] focus:bg-white"
                  />
                </div>
              )}

              {draft.stayMode === "recommend" && (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "budget", pt: "Económico", en: "Budget" },
                          { id: "mid", pt: "Intermédio", en: "Mid-range" },
                          { id: "comfort", pt: "Conforto", en: "Comfort" },
                        ] as const
                      ).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, budgetTier: b.id }))
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            draft.budgetTier === b.id
                              ? "bg-[var(--ink-primary)] text-white"
                              : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          {isPt ? b.pt : b.en}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={loadingAreas}
                      onClick={handleRecommendAreas}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-garnet)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      {loadingAreas ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#E6C27A]" />
                      )}
                      {draft.recommendedAreas.length > 0
                        ? isPt
                          ? "Atualizar zonas"
                          : "Refresh areas"
                        : isPt
                        ? "Sugerir zonas ideais"
                        : "Suggest best areas"}
                    </button>
                  </div>

                  {areasError && (
                    <p className="text-xs font-medium text-[#8E1B2E]">
                      {areasError}
                    </p>
                  )}

                  {draft.recommendedAreas.length === 0 && !loadingAreas && (
                    <p className="rounded-2xl bg-[var(--bg-canvas)] px-4 py-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {isPt
                        ? "Sugerimos 2 a 3 bairros com melhor localização para o vosso estilo de viagem e tamanho do grupo, com links diretos pré-filtrados."
                        : "We suggest 2–3 neighborhoods well placed for your style and group size, with pre-filtered booking links."}
                    </p>
                  )}

                  {draft.recommendedAreas.length > 0 && (
                    <div className="space-y-2.5">
                      {draft.recommendedAreas.map((area, idx) => {
                        const selected = draft.selectedAreaName === area.name;
                        return (
                          <div
                            key={area.name}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                selectedAreaName: area.name,
                              }))
                            }
                            className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                              selected
                                ? "border-[var(--ink-primary)] bg-white shadow-sm"
                                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--ink-primary)]/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[var(--ink-primary)]">
                                  {idx + 1}. {area.name}
                                </p>
                                <p className="text-xs text-[var(--accent-garnet)]">
                                  {isPt ? area.taglinePt : area.taglineEn}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-full bg-[var(--bg-stone)] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
                                {area.priceRangeNote}
                              </span>
                            </div>

                            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                              {isPt ? area.whyItFitsPt : area.whyItFitsEn}
                            </p>
                            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                              {isPt ? area.transitNotePt : area.transitNoteEn}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1.5">
                                <a
                                  href={area.bookingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                                >
                                  Booking
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                                <a
                                  href={area.airbnbUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                                >
                                  Airbnb
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                                <a
                                  href={area.googleHotelsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                                >
                                  Google
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>

                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                  selected
                                    ? "text-[#156F52]"
                                    : "text-[var(--ink-muted)]"
                                }`}
                              >
                                {selected && <Check className="h-3.5 w-3.5" />}
                                {selected
                                  ? isPt
                                    ? "Zona de referência"
                                    : "Base area"
                                  : isPt
                                  ? "Usar como zona"
                                  : "Use this area"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {draft.stayMode === "skip" && (
                <p className="rounded-2xl bg-[var(--bg-canvas)] px-4 py-4 text-center text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {isPt
                    ? "Sem problema — vamos organizar o roteiro a partir do centro e podes adicionar o alojamento quando o reservares."
                    : "No problem — we'll organize the route from the center and you can add your stay whenever you book."}
                </p>
              )}
            </div>
          </section>
        )}

        {/* ================= STEP 5: PROGRESSIVE GENERATION & READY ================= */}
        {step === 5 && (
          <section key="step-5" className="rumo-fade-up mx-auto w-full max-w-lg">
            {(buildPhase === "creating" || buildPhase === "drafting") && (
              <div className="rounded-3xl border border-white/15 bg-[#101826]/75 px-8 py-9 text-center shadow-2xl backdrop-blur-md">
                <RumoMark
                  variant="dark"
                  className="rumo-compass-rock mx-auto h-10 w-10"
                />
                <h1 className="mt-5 font-display text-3xl font-medium text-white sm:text-4xl">
                  {draft.destination?.name}
                </h1>

                {/* Smooth cross-fading status messages */}
                <div className="relative mt-2.5 h-6 overflow-hidden">
                  {progressMessages.map((msg, idx) => {
                    const activeIdx = progressTick % progressMessages.length;
                    const isCurrent = idx === activeIdx;
                    const isPrev =
                      idx ===
                      (activeIdx - 1 + progressMessages.length) %
                        progressMessages.length;
                    return (
                      <p
                        key={msg}
                        aria-hidden={!isCurrent}
                        className={`absolute inset-x-0 top-0 text-sm text-white/85 transition-all duration-500 ease-out motion-reduce:transition-none ${
                          isCurrent
                            ? "translate-y-0 opacity-100"
                            : isPrev
                            ? "-translate-y-2 opacity-0"
                            : "translate-y-2 opacity-0"
                        }`}
                      >
                        {msg}
                      </p>
                    );
                  })}
                </div>

                {/* Continuous easing progress bar with subtle brass sheen */}
                <div className="mx-auto mt-6 h-1.5 w-52 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="relative h-full overflow-hidden rounded-full bg-[#E6C27A] transition-[width] duration-700 ease-out"
                    style={{ width: `${Math.round(buildProgress)}%` }}
                  >
                    <span className="rumo-progress-sweep absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                  </div>
                </div>

                {elapsedSeconds >= 35 && (
                  <p className="rumo-fade-up mx-auto mt-4 max-w-xs text-xs leading-relaxed text-white/70">
                    {isPt
                      ? "Está a demorar um pouco mais do que o habitual — por favor aguarda, continuamos a preparar o teu caderno."
                      : "Taking a little longer than usual — please hang on, we're still putting your notebook together."}
                  </p>
                )}
              </div>
            )}

            {buildPhase === "error" && (
              <div className="rounded-3xl border border-white/15 bg-[var(--bg-surface)] p-7 text-center text-[var(--ink-primary)] shadow-2xl">
                <h2 className="font-display text-2xl font-medium">
                  {isPt ? "Algo correu mal" : "Something went wrong"}
                </h2>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                  {buildError}
                </p>
                <div className="mt-5 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="rounded-full border border-[var(--border-hairline)] bg-white px-5 py-2.5 text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    {isPt ? "Voltar" : "Back"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFinishAndCreate(false)}
                    className="rounded-full bg-[var(--ink-primary)] px-5 py-2.5 text-xs font-semibold text-white"
                  >
                    {isPt ? "Tentar novamente" : "Try again"}
                  </button>
                </div>
              </div>
            )}

            {buildPhase === "ready" && createdResult && (
              <div className="rounded-3xl border border-white/15 bg-[var(--bg-surface)]/95 p-6 text-[var(--ink-primary)] shadow-2xl backdrop-blur-md sm:p-8">
                <div className="flex items-center">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#156F52]/12 px-3 py-1 text-xs font-semibold text-[#156F52]">
                    <Check className="h-3.5 w-3.5" />
                    {isPt ? "Caderno pronto" : "Notebook ready"}
                  </span>
                </div>

                {/* Editable title */}
                <input
                  type="text"
                  value={createdResult.title}
                  onChange={(e) =>
                    setCreatedResult((prev) =>
                      prev ? { ...prev, title: e.target.value } : null
                    )
                  }
                  onBlur={(e) => handleSaveFinalTitle(e.target.value)}
                  className="mt-4 w-full border-b border-transparent bg-transparent font-display text-3xl font-medium text-[var(--ink-primary)] outline-none hover:border-[var(--border-hairline)] focus:border-[var(--ink-primary)]"
                />

                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {createdResult.daysCount}{" "}
                  {createdResult.daysCount === 1
                    ? isPt
                      ? "dia"
                      : "day"
                    : isPt
                    ? "dias"
                    : "days"}
                  {createdResult.stopsCount > 0
                    ? ` · ${createdResult.stopsCount} ${
                        isPt ? "paragens" : "stops"
                      }`
                    : ""}
                  {createdResult.hasParallelOptions
                    ? isPt
                      ? " · 2 ritmos"
                      : " · 2 paces"
                    : ""}
                  {savingTitle ? " · …" : ""}
                </p>

                {draftWarning && (
                  <div className="mt-4 rounded-2xl border border-[#A67C2E]/30 bg-[#A67C2E]/10 p-3.5 text-xs text-[var(--ink-primary)]">
                    <p>{draftWarning}</p>
                    <button
                      type="button"
                      disabled={retryingDraft}
                      onClick={handleRetryBootstrap}
                      className="mt-2 inline-flex items-center gap-1.5 font-semibold text-[var(--accent-garnet)] hover:underline"
                    >
                      {retryingDraft && (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {isPt
                        ? "Tentar gerar o rascunho novamente"
                        : "Try generating the draft again"}
                    </button>
                  </div>
                )}

                {/* Invite Code Card */}
                {createdResult.inviteCode && (
                  <div className="mt-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 text-center">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      {t.inviteCodeLabel}
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tracking-[0.22em] text-[var(--ink-primary)]">
                      {createdResult.inviteCode.length === 6
                        ? `${createdResult.inviteCode.slice(0, 3)} ${createdResult.inviteCode.slice(3)}`
                        : createdResult.inviteCode}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const joinUrl = `${window.location.origin}/join/${createdResult.inviteCode}`;
                          const shareText = isPt
                            ? `Junta-te à viagem "${createdResult.title}" no Rumo (código: ${createdResult.inviteCode})`
                            : `Join "${createdResult.title}" on Rumo (code: ${createdResult.inviteCode})`;
                          if (typeof navigator !== "undefined" && navigator.share) {
                            try {
                              await navigator.share({
                                title: createdResult.title,
                                text: shareText,
                                url: joinUrl,
                              });
                              setCreatedResult((prev) =>
                                prev ? { ...prev, shared: true } : null
                              );
                              return;
                            } catch {
                              // fallback to clipboard
                            }
                          }
                          await navigator.clipboard
                            ?.writeText(joinUrl)
                            .catch(() => {});
                          setCreatedResult((prev) =>
                            prev ? { ...prev, shared: true } : null
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-garnet)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                      >
                        {createdResult.shared ? (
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
                            ?.writeText(createdResult.inviteCode)
                            .catch(() => {});
                          setCreatedResult((prev) =>
                            prev ? { ...prev, copied: true } : null
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                      >
                        {createdResult.copied ? (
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
                )}

                <Link
                  href={`/t/${createdResult.slug}`}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink-primary)] py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#243044]"
                >
                  {t.openTrip}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </section>
        )}
      </main>

      {/* STICKY BOTTOM NAVIGATION BAR (Steps 1–4, safe-area aware) */}
      {step < 5 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/12 bg-[#0D1420]/85 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            {step === 1 ? (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2.5 text-xs font-semibold text-white/85 hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.cancel}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : 1))}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2.5 text-xs font-semibold text-white/85 hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {isPt ? "Voltar" : "Back"}
              </button>
            )}

            {step === 1 && (
              <button
                type="button"
                disabled={!canProceedStep1}
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-[var(--ink-primary)] shadow-lg transition-opacity hover:bg-[#FAF8F5] disabled:opacity-40"
              >
                {isPt ? "Continuar" : "Continue"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                disabled={!canProceedStep2}
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-[var(--ink-primary)] shadow-lg transition-opacity hover:bg-[#FAF8F5] disabled:opacity-40"
              >
                {isPt ? "Continuar" : "Continue"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}

            {step === 3 && (
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-[var(--ink-primary)] shadow-lg transition-opacity hover:bg-[#FAF8F5]"
              >
                {isPt ? "Continuar" : "Continue"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}

            {step === 4 && (
              <div className="flex items-center gap-2">
                {draft.stayMode !== "skip" && !draft.stay && !draft.selectedAreaName && (
                  <button
                    type="button"
                    onClick={() => handleFinishAndCreate(true)}
                    className="rounded-full px-3.5 py-2.5 text-xs font-semibold text-white/75 hover:text-white"
                  >
                    {isPt ? "Saltar" : "Skip"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    handleFinishAndCreate(draft.stayMode === "skip")
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-garnet)] px-6 py-2.5 text-xs font-semibold text-white shadow-lg hover:opacity-95"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#E6C27A]" />
                  {isPt ? "Criar o meu caderno" : "Build my notebook"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
