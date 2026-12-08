import type { StopRow } from "./types";
import type { Locale } from "./i18n";

export interface EditorialMedia {
  src: string;
  altPt: string;
  altEn: string;
  captionPt?: string;
  captionEn?: string;
  focalPoint?: string;
}

/**
 * Centralized, easily swappable editorial placeholder photography.
 * Trips always prefer their own database-backed photography (`trip.coverImageUrl`,
 * `day.coverImageUrl`, `stop.imageUrl`, `suggestion.imageUrl`) and fall back to
 * these neutral mood slots only when no trip-specific photo is available yet.
 */
export const EDITORIAL_PLACEHOLDERS = {
  heroCover: {
    src: "/images/vienna/vienna-graben-lights.jpg",
    altPt: "Avenida iluminada ao cair da tarde numa cidade europeia",
    altEn: "Illuminated European avenue at dusk",
    captionPt: "Luzes da cidade ao entardecer",
    captionEn: "City lights at dusk",
    focalPoint: "center 42%",
  },
  discoverBanner: {
    src: "/images/vienna/spittelberg-twilight.jpg",
    altPt: "Ruela histórica iluminada ao anoitecer",
    altEn: "Illuminated historic cobblestone lane at twilight",
    captionPt: "Ruelas iluminadas ao anoitecer",
    captionEn: "Historic lanes at twilight",
    focalPoint: "center 48%",
  },
  logisticsBanner: {
    src: "/images/vienna/vienna-railjet-winter.jpg",
    altPt: "Comboio expresso numa estação envidraçada de manhã",
    altEn: "Express train under a glass station canopy in the morning",
    captionPt: "Ligação ferroviária e deslocações",
    captionEn: "Rail connections and transit",
    focalPoint: "center 52%",
  },
  optionPrimary: {
    src: "/images/vienna/hofburg-winter.jpg",
    altPt: "Arquitetura monumental e praça histórica de manhã",
    altEn: "Monumental historic architecture and square in the morning",
    captionPt: "Cultura e património",
    captionEn: "Culture and heritage",
    focalPoint: "center 44%",
  },
  optionSecondary: {
    src: "/images/vienna/freyung-christmas-market.jpg",
    altPt: "Praça histórica animada com bancas e ambiente de bairro",
    altEn: "Lively historic square with stalls and neighborhood atmosphere",
    captionPt: "Passeio e ambiente local",
    captionEn: "Neighborhood strolls and local pace",
    focalPoint: "center 48%",
  },
  gallery: [
    {
      src: "/images/vienna/vienna-graben-lights.jpg",
      altPt: "Avenida iluminada ao cair da tarde",
      altEn: "Illuminated avenue at dusk",
      captionPt: "Luzes ao entardecer",
      captionEn: "Evening lights",
      focalPoint: "center 42%",
    },
    {
      src: "/images/vienna/belvedere-twilight.jpg",
      altPt: "Palácio refletido num espelho de água ao crepúsculo",
      altEn: "Palace reflected in a garden pool at twilight",
      captionPt: "Reflexos ao crepúsculo",
      captionEn: "Twilight reflections",
      focalPoint: "center 48%",
    },
    {
      src: "/images/vienna/prunksaal-library.jpg",
      altPt: "Salão clássico de biblioteca histórica com estantes de madeira",
      altEn: "Classic historic library hall with wooden bookshelves",
      captionPt: "Biblioteca histórica",
      captionEn: "Historic library",
      focalPoint: "center 42%",
    },
    {
      src: "/images/vienna/spittelberg-twilight.jpg",
      altPt: "Ruela histórica iluminada ao anoitecer",
      altEn: "Illuminated historic lane at twilight",
      captionPt: "Bairro histórico à noite",
      captionEn: "Historic quarter at night",
      focalPoint: "center 48%",
    },
    {
      src: "/images/vienna/vienna-railjet-winter.jpg",
      altPt: "Comboio numa estação envidraçada",
      altEn: "Train under a glass station canopy",
      captionPt: "Viagem de comboio",
      captionEn: "Rail journey",
      focalPoint: "center 52%",
    },
  ],
} as const satisfies {
  heroCover: EditorialMedia;
  discoverBanner: EditorialMedia;
  logisticsBanner: EditorialMedia;
  optionPrimary: EditorialMedia;
  optionSecondary: EditorialMedia;
  gallery: readonly EditorialMedia[];
};

/**
 * Returns persisted editorial photography for a specific stop, or `null`
 * so the card degrades cleanly to a typographic layout without repeating wallpaper.
 */
export function getStopEditorialMedia(
  stop: Pick<
    StopRow,
    "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
  >
): EditorialMedia | null {
  const persistedUrl = (stop.imageUrl || "").trim();
  if (!persistedUrl) return null;

  return {
    src: persistedUrl,
    altPt: stop.name,
    altEn: stop.name,
    captionPt: stop.imageAttribution || undefined,
    captionEn: stop.imageAttribution || undefined,
    focalPoint: "center 48%",
  };
}

/**
 * Resolves the chapter hero photo for a day (or overview) purely from trip data:
 * 1. Explicit `dayCoverImageUrl`
 * 2. First stop on that day with a persisted `imageUrl`
 * 3. Explicit `tripCoverImageUrl`
 * 4. First stop anywhere in the trip with a persisted `imageUrl`
 * 5. `null` (renders the warm architectural dusk gradient)
 */
export function getDayHeroMedia(options?: {
  dayCoverImageUrl?: string;
  dayTitlePt?: string;
  dayTitleEn?: string;
  tripCoverImageUrl?: string;
  tripTitlePt?: string;
  tripTitleEn?: string;
  dayStops?: Pick<
    StopRow,
    "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
  >[];
  allStops?: Pick<
    StopRow,
    "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
  >[];
}): EditorialMedia | null {
  const dayCover = (options?.dayCoverImageUrl || "").trim();
  if (dayCover) {
    return {
      src: dayCover,
      altPt: options?.dayTitlePt || options?.tripTitlePt || EDITORIAL_PLACEHOLDERS.heroCover.altPt,
      altEn: options?.dayTitleEn || options?.tripTitleEn || EDITORIAL_PLACEHOLDERS.heroCover.altEn,
      focalPoint: "center 46%",
    };
  }

  if (options?.dayStops) {
    for (const stop of options.dayStops) {
      const media = getStopEditorialMedia(stop);
      if (media) return media;
    }
  }

  const tripCover = (options?.tripCoverImageUrl || "").trim();
  if (tripCover) {
    return {
      src: tripCover,
      altPt: options?.tripTitlePt || EDITORIAL_PLACEHOLDERS.heroCover.altPt,
      altEn: options?.tripTitleEn || EDITORIAL_PLACEHOLDERS.heroCover.altEn,
      focalPoint: "center 46%",
    };
  }

  if (options?.allStops) {
    for (const stop of options.allStops) {
      const media = getStopEditorialMedia(stop);
      if (media) return media;
    }
  }

  return null;
}

export function getDayChapterPlace(
  locale: Locale,
  options?: {
    clusterNamePt?: string;
    clusterNameEn?: string;
  }
): string {
  const clusterName =
    locale === "pt-PT" ? options?.clusterNamePt : options?.clusterNameEn;
  return clusterName?.trim() || "";
}

export function getSuggestionMedia(
  placeName: string,
  imageUrl?: string
): EditorialMedia | null {
  const persisted = (imageUrl || "").trim();
  if (!persisted) return null;
  return {
    src: persisted,
    altPt: placeName,
    altEn: placeName,
    focalPoint: "center 48%",
  };
}

const GENERIC_EN_LABELS: Record<string, string> = {
  "Chegada e check-in no alojamento": "Arrival & check-in",
  "Check-out e partida": "Check-out & departure",
  "Deslocação / check-in": "Transfer / check-in",
};

/**
 * Preserves authentic local venue names so labels match physical street signage,
 * translating only generic trip-logistics placeholders.
 */
export function localizeVenueName(name: string, locale: Locale): string {
  if (locale === "en" && name in GENERIC_EN_LABELS) {
    return GENERIC_EN_LABELS[name];
  }
  return name;
}
