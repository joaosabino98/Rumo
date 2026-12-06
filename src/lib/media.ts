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

export const VIENNA_GALLERY = {
  grabenLights: {
    src: "/images/vienna/vienna-graben-lights.jpg",
    altPt: "Lustres de Natal iluminados no Graben com a Catedral de Santo Estêvão ao fundo",
    altEn: "Illuminated Christmas chandeliers on Graben looking toward St. Stephen's Cathedral",
    captionPt: "Graben e Stephansdom ao cair da tarde",
    captionEn: "Graben and Stephansdom at winter blue hour",
    focalPoint: "center 42%",
  },
  demelKaiserschmarrn: {
    src: "/images/vienna/demel-kaiserschmarrn.jpg",
    altPt: "Kaiserschmarrn polvilhado com açúcar em pó e compota de ameixa num café histórico vienense",
    altEn: "Powdered Kaiserschmarrn with plum compote and Melange coffee in a historic Viennese café",
    captionPt: "Kaiserschmarrn quente e compota de ameixa no Café Demel",
    captionEn: "Warm Kaiserschmarrn and plum compote at Café Demel",
    focalPoint: "center 58%",
  },
  freyungMarket: {
    src: "/images/vienna/freyung-christmas-market.jpg",
    altPt: "Mercado de Natal tradicional na Freyung com canecas fumegantes de Punsch à noite",
    altEn: "Traditional Altwiener Christkindlmarkt on Freyung with steaming mugs of Punsch at night",
    captionPt: "Bancas de madeira e Punsch fumegante na Freyung",
    captionEn: "Wooden craft stalls and steaming Punsch on Freyung",
    focalPoint: "center 48%",
  },
  railjetWinter: {
    src: "/images/vienna/vienna-railjet-winter.jpg",
    altPt: "Comboio rápido austríaco numa estação envidraçada numa manhã fria de inverno",
    altEn: "Austrian high-speed train under a glass station canopy on a frosty winter morning",
    captionPt: "Ligação rápida ÖBB Railjet entre o aeroporto e a cidade",
    captionEn: "Fast ÖBB Railjet link between the airport and the city",
    focalPoint: "center 52%",
  },
  schoenbrunnAdvent: {
    src: "/images/vienna/schoenbrunn-advent.jpg",
    altPt: "Pátio de honra do Palácio de Schönbrunn com neve ligeira e mercado de Natal",
    altEn: "Snow-dusted Ehrenhof courtyard of Schönbrunn Palace with Christmas market chalets",
    captionPt: "Mercado de Advento no pátio imperial de Schönbrunn",
    captionEn: "Advent market in the imperial courtyard of Schönbrunn",
    focalPoint: "center 46%",
  },
  vytopnaTrain: {
    src: "/images/vienna/vytopna-miniature-train.jpg",
    altPt: "Comboio em miniatura a entregar cervejas numa mesa de madeira no restaurante Výtopna",
    altEn: "Miniature locomotive delivering glasses of beer along tabletop tracks at Výtopna",
    captionPt: "Comboios em miniatura até à mesa na Výtopna",
    captionEn: "Tabletop miniature railway service at Výtopna",
    focalPoint: "center 50%",
  },
  nhmHall: {
    src: "/images/vienna/nhm-vienna-hall.jpg",
    altPt: "Escadaria monumental e cúpula ornamentada do Naturhistorisches Museum em Viena",
    altEn: "Grand domed staircase hall of the Naturhistorisches Museum in Vienna",
    captionPt: "Átrio imperial do Naturhistorisches Museum",
    captionEn: "Imperial staircase hall at the Naturhistorisches Museum",
    focalPoint: "center 40%",
  },
  spittelbergTwilight: {
    src: "/images/vienna/spittelberg-twilight.jpg",
    altPt: "Ruela histórica empedrada de Spittelberg iluminada com grinaldas de Natal ao anoitecer",
    altEn: "Cobblestone Biedermeier lane in Spittelberg lit with pine garlands at dusk",
    captionPt: "Ruelas Biedermeier iluminadas em Spittelberg",
    captionEn: "Garland-lit Biedermeier lanes of Spittelberg",
    focalPoint: "center 48%",
  },
  votivkircheLights: {
    src: "/images/vienna/votivkirche-lightshow.jpg",
    altPt: "Interior neogótico da Votivkirche iluminado pelo espetáculo imersivo Light of Creation",
    altEn: "Neo-Gothic nave of Votivkirche illuminated by the Light of Creation projection show",
    captionPt: "Projeções imersivas nas abóbadas da Votivkirche",
    captionEn: "Immersive light projections across the vaults of Votivkirche",
    focalPoint: "center 45%",
  },
  rathausIceRink: {
    src: "/images/vienna/rathausplatz-icerink.jpg",
    altPt: "Trilhos de patinagem no gelo iluminados à noite em frente à Câmara Municipal de Viena",
    altEn: "Illuminated outdoor ice-skating trails in front of Vienna's neo-Gothic City Hall at night",
    captionPt: "Patinagem noturna e luzes na Rathausplatz",
    captionEn: "Nighttime ice trails and Christkindlmarkt at Rathausplatz",
    focalPoint: "center 42%",
  },
  prunksaalLibrary: {
    src: "/images/vienna/prunksaal-library.jpg",
    altPt: "Salão Nobre Barroco Prunksaal da Biblioteca Nacional Austríaca com estantes em nogueira e globos antigos",
    altEn: "Baroque State Hall Prunksaal of the Austrian National Library with walnut bookshelves and historic globes",
    captionPt: "A Prunksaal barroca da Biblioteca Nacional Austríaca",
    captionEn: "The Baroque Prunksaal of the Austrian National Library",
    focalPoint: "center 42%",
  },
  hofburgWinter: {
    src: "/images/vienna/hofburg-winter.jpg",
    altPt: "Cúpula verde do Palácio de Hofburg e carruagem Fiaker numa manhã de inverno em Viena",
    altEn: "Copper dome of Hofburg Palace with a traditional Fiaker horse carriage on a winter morning",
    captionPt: "Michaelerplatz e a ala imperial de Hofburg",
    captionEn: "Michaelerplatz and the imperial wing of Hofburg",
    focalPoint: "center 44%",
  },
  belvedereTwilight: {
    src: "/images/vienna/belvedere-twilight.jpg",
    altPt: "Palácio Upper Belvedere refletido no espelho de água ao anoitecer com luzes do mercado de Natal",
    altEn: "Upper Belvedere mirrored in the garden pool at winter twilight beside glowing market stalls",
    captionPt: "Upper Belvedere ao crepúsculo de inverno",
    captionEn: "Upper Belvedere reflected at winter twilight",
    focalPoint: "center 48%",
  },
} as const satisfies Record<string, EditorialMedia>;

const STOP_ID_MEDIA: Record<string, EditorialMedia> = {
  "stop-d1-1": VIENNA_GALLERY.railjetWinter,
  "stop-d1-2": VIENNA_GALLERY.grabenLights,
  "stop-d1-3": VIENNA_GALLERY.demelKaiserschmarrn,
  "stop-d1-5": VIENNA_GALLERY.freyungMarket,

  "stop-d2-1": VIENNA_GALLERY.schoenbrunnAdvent,
  "stop-d2-1a": VIENNA_GALLERY.hofburgWinter,
  "stop-d2-2": VIENNA_GALLERY.vytopnaTrain,
  "stop-d2-3a": VIENNA_GALLERY.nhmHall,

  "stop-d3-2": VIENNA_GALLERY.nhmHall,
  "stop-d3-3": VIENNA_GALLERY.spittelbergTwilight,
  "stop-d3-5": VIENNA_GALLERY.votivkircheLights,
  "stop-d3-6": VIENNA_GALLERY.rathausIceRink,

  "stop-d4-1": VIENNA_GALLERY.prunksaalLibrary,
  "stop-d4-2": VIENNA_GALLERY.hofburgWinter,
  "stop-d4-2b": VIENNA_GALLERY.demelKaiserschmarrn,
  "stop-d4-5": VIENNA_GALLERY.belvedereTwilight,

  "stop-d5-1": VIENNA_GALLERY.railjetWinter,
};

/**
 * Returns verified editorial photography for a specific stop.
 * Priority:
 * 1. Real persisted photo resolved for this stop (`stop.imageUrl`, destination-agnostic)
 * 2. Curated bundled photography for the original Vienna seed highlight stops
 * 3. `null` — degrades cleanly to a typographic card rather than repeating generic wallpaper
 */
export function getStopEditorialMedia(
  stop: Pick<
    StopRow,
    "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
  >
): EditorialMedia | null {
  const persistedUrl = (stop.imageUrl || "").trim();
  if (persistedUrl) {
    return {
      src: persistedUrl,
      altPt: stop.name,
      altEn: stop.name,
      captionPt: stop.imageAttribution || undefined,
      captionEn: stop.imageAttribution || undefined,
      focalPoint: "center 48%",
    };
  }

  if (stop.id in STOP_ID_MEDIA) {
    return STOP_ID_MEDIA[stop.id];
  }

  return null;
}

export function getDayHeroMedia(
  dayIndex: number | null,
  options?: {
    tripSlug?: string;
    dayStops?: Pick<
      StopRow,
      "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
    >[];
    allStops?: Pick<
      StopRow,
      "id" | "name" | "address" | "category" | "imageUrl" | "imageAttribution"
    >[];
  }
): EditorialMedia | null {
  const isViennaSeed = options?.tripSlug === "viena-2026";

  if (!isViennaSeed && options?.dayStops) {
    for (const stop of options.dayStops) {
      const m = getStopEditorialMedia(stop);
      if (m) return m;
    }
  }

  if (isViennaSeed) {
    switch (dayIndex) {
      case 1:
        return VIENNA_GALLERY.grabenLights;
      case 2:
        return VIENNA_GALLERY.schoenbrunnAdvent;
      case 3:
        return VIENNA_GALLERY.rathausIceRink;
      case 4:
        return VIENNA_GALLERY.belvedereTwilight;
      case 5:
        return VIENNA_GALLERY.railjetWinter;
      default:
        return VIENNA_GALLERY.prunksaalLibrary;
    }
  }

  if (options?.allStops) {
    for (const stop of options.allStops) {
      const m = getStopEditorialMedia(stop);
      if (m) return m;
    }
  }

  return null;
}

export function getDayChapterPlace(
  dayIndex: number,
  locale: Locale,
  options?: {
    tripSlug?: string;
    clusterNamePt?: string;
    clusterNameEn?: string;
  }
): string {
  const clusterName =
    locale === "pt-PT" ? options?.clusterNamePt : options?.clusterNameEn;
  if (clusterName && clusterName.trim()) {
    return clusterName.trim();
  }

  if (options?.tripSlug !== "viena-2026") {
    return "";
  }

  const labels: Record<number, { pt: string; en: string }> = {
    1: { pt: "Innere Stadt à noite", en: "Innere Stadt by night" },
    2: { pt: "Schönbrunn & Prater", en: "Schönbrunn & Prater" },
    3: { pt: "Ringstraße & Rathaus", en: "Ringstraße & Rathaus" },
    4: { pt: "Prunksaal & Belvedere", en: "Prunksaal & Belvedere" },
    5: { pt: "Partida ao amanhecer", en: "Dawn departure" },
  };
  const match = labels[dayIndex];
  if (!match) return "";
  return locale === "pt-PT" ? match.pt : match.en;
}

export function getSuggestionMedia(
  placeName: string,
  imageUrl?: string,
  id?: string
): EditorialMedia | null {
  const persisted = (imageUrl || "").trim();
  if (persisted) {
    return {
      src: persisted,
      altPt: placeName,
      altEn: placeName,
      focalPoint: "center 48%",
    };
  }
  if (id === "sug-viena-1") return VIENNA_GALLERY.demelKaiserschmarrn;
  if (id === "sug-viena-2") return VIENNA_GALLERY.belvedereTwilight;
  return null;
}

const EN_VENUE_TITLES: Record<string, string> = {
  "Chegada VIE → Railjet → Check-in no 4 Beds and More Vienna Apartments":
    "Arrival at VIE → Railjet → Check-in at 4 Beds and More Vienna Apartments",
  "Chegada VIE → Railjet → Check-in Favoritenstraße 182":
    "Arrival at VIE → Railjet → Check-in at Favoritenstraße 182",
  "Stephansplatz: Mercado de Natal & Rota das Luzes":
    "Stephansplatz: Christmas Market & Lights Walk",
  "Palácio de Schönbrunn & Mercado de Natal":
    "Schönbrunn Palace & Courtyard Christmas Market",
  "Palácio de Schönbrunn (Apartamentos Imperiais)":
    "Schönbrunn Palace (Imperial State Apartments)",
  "Kaiserliche Wagenburg (Museu Imperial das Carruagens)":
    "Imperial Carriage Museum (Kaiserliche Wagenburg)",
  "Mercado de Natal e Jardins de Schönbrunn":
    "Schönbrunn Courtyard Christmas Market & Gardens",
  "Kunsthistorisches Museum (KHM)":
    "Kunsthistorisches Museum (Museum of Fine Arts)",
  "Wagnerei und Kutschenbau Florian Staudner":
    "Florian Staudner Master Carriage Workshop & Museum",
  "Cafés Históricos & Passagens Imperiais (DECENTRAL / Ferstel Passage)":
    "Historic Viennese Cafés & Ferstel Passage",
  "Riesenradplatz (Prater): Desfile Krampus & Wintermarkt":
    "Riesenradplatz (Prater): Krampus Run & Wintermarkt",
  "Siren Games (Dice Shopping) & Mercado de Spittelberg":
    "Siren Games (Dice Shopping) & Spittelberg Market",
  "Universidade de Viena (Edifício Principal)":
    "University of Vienna (Main Arkadenhof)",
  "Rathausplatz: Wiener Christkindlmarkt & Patinagem no Gelo":
    "Rathausplatz: Wiener Christkindlmarkt & Ice Skating",
  "Biblioteca Nacional Austríaca (Prunksaal)":
    "Austrian National Library (Prunksaal)",
  "Palácio de Hofburg (Museu Sisi & Apartamentos Imperiais)":
    "Hofburg Palace (Sisi Museum & Imperial Apartments)",
  "Cripta Imperial (Kapuzinergruft)": "Imperial Crypt (Kapuzinergruft)",
  "LEPORELLO Buchhandlung, Stephansdom & Igreja Ortodoxa Grega":
    "LEPORELLO Bookshop, Stephansdom & Greek Orthodox Church",
  "Palácio Belvedere (Upper Belvedere) & Mercado de Natal":
    "Upper Belvedere Palace & Christmas Market",
  "Saída do 4 Beds and More → Aeroporto de Viena (Terminal 1)":
    "Departure from 4 Beds and More → Vienna Airport (Terminal 1)",
  "Saída de Favoritenstraße 182 → Aeroporto de Viena (Terminal 1)":
    "Departure from Favoritenstraße 182 → Vienna Airport (Terminal 1)",
  "4 Beds and More Vienna Apartments": "4 Beds and More Vienna Apartments",
  "Chegada e check-in no alojamento": "Arrival & check-in",
  "Check-out e partida": "Check-out & departure",
  "Deslocação / check-in": "Transfer / check-in",
};

export function localizeVenueName(name: string, locale: Locale): string {
  if (locale === "en" && name in EN_VENUE_TITLES) {
    return EN_VENUE_TITLES[name];
  }
  return name;
}
