import { eq } from "drizzle-orm";
import { db, sqlite } from "./index";
import { ensureSchema } from "./bootstrap";
import {
  trips,
  stays,
  transportLegs,
  days,
  clusters,
  itineraryOptions,
  stops,
  passRecommendations,
  tripAlerts,
  groupSuggestions,
  suggestionVotes,
  weatherCache,
} from "./schema";

function makeHourly(date: string, tempMin: number, tempMax: number, code: number, precipProb: number) {
  const hours = [];
  for (let h = 0; h < 24; h++) {
    const progress = Math.sin(((h - 6) / 18) * Math.PI);
    const temp = Math.round((tempMin + Math.max(0, progress) * (tempMax - tempMin)) * 10) / 10;
    hours.push({
      time: `${date}T${String(h).padStart(2, "0")}:00`,
      temp,
      precipProb: h >= 8 && h <= 18 ? precipProb : Math.max(5, precipProb - 10),
      weatherCode: code,
      windSpeed: 12,
    });
  }
  return JSON.stringify(hours);
}

export async function seedVienna2026() {
  ensureSchema();

  const tripId = "trip-viena-2026";
  const existing = await db.select().from(trips).where(eq(trips.id, tripId));
  if (existing.length > 0) {
    console.log("Seed already exists: viena-2026 (skipping duplicate insert).");
    return;
  }

  const now = new Date().toISOString();

  await db.insert(trips).values({
    id: tripId,
    slug: "viena-2026",
    titlePt: "Viena · Advento 2026",
    titleEn: "Vienna · Advent 2026",
    destinationName: "Vienna, Austria",
    centerLat: 48.2082,
    centerLng: 16.3738,
    countryCode: "AT",
    timezone: "Europe/Vienna",
    travelerCount: 9,
    startDate: "2026-11-28",
    endDate: "2026-12-02",
    defaultLocale: "pt-PT",
    isPublic: false,
    inviteCode: "VN26K8",
    organizerName: "João Sabino",
    organizerPinHash: null,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(stays).values({
    id: "stay-viena-favoriten",
    tripId,
    name: "4 Beds and More Vienna Apartments",
    address: "Favoritenstraße 182, Apartment 18, 1100 Wien, Austria",
    lat: 48.1618,
    lng: 16.3828,
    externalUrl: "https://www.booking.com/hotel/at/4beds-amp-more.pt-pt.html",
    checkInNotePt:
      "Check-in automático (self check-in). Metro U1 Altes Landgut a ~5 min a pé (4 min até Wien Hbf, 9 min até Karlsplatz, 12 min até Stephansplatz, 15 min diretos até Praterstern).",
    checkInNoteEn:
      "Automatic self check-in. U1 Altes Landgut metro ~5 min walk (4 min to Wien Hbf, 9 min to Karlsplatz, 12 min to Stephansplatz, 15 min direct to Praterstern).",
    luggageStrategyNotePt:
      "Dia 28 Nov: deixar as malas diretamente no apartamento após aterrar (desvio de ~20 min via U1 desde Wien Hbf, evitando cacifos pagos e permitindo vestir camadas térmicas antes dos mercados).",
    luggageStrategyNoteEn:
      "Nov 28: drop bags directly at the apartment right after landing (~20 min detour via U1 from Wien Hbf, avoiding paid lockers and letting the group layer up for the Christmas markets).",
    startDate: "2026-11-28",
    endDate: "2026-12-02",
  });

  await db.insert(transportLegs).values([
    {
      id: "leg-viena-arrival",
      tripId,
      direction: "arrival",
      mode: "flight",
      code: "FR 9705",
      departureTime: "2026-11-28T10:45",
      arrivalTime: "2026-11-28T15:15",
      terminalOrStation: "Flughafen Wien (VIE) · Terminal 1",
      transferSummaryPt:
        "ÖBB Railjet direto Flughafen Wien → Wien Hauptbahnhof (15 min, a cada 30 min) + Metro U1 direção Oberlaa (3 paragens, 4 min) até Altes Landgut + 5 min a pé (~30–35 min). Com passe urbano ativo, comprar apenas extensão de aeroporto na app ÖBB (~2,30 €/pessoa; sem passe ~5,30 €–5,50 €).",
      transferSummaryEn:
        "Direct ÖBB Railjet Flughafen Wien → Wien Hauptbahnhof (15 min, every 30 min) + U1 metro toward Oberlaa (3 stops, 4 min) to Altes Landgut + 5 min walk (~30–35 min). With an active city pass, buy only the airport extension ticket in the ÖBB app (~€2.30/person; ~€5.30–5.50 without pass).",
    },
    {
      id: "leg-viena-departure",
      tripId,
      direction: "departure",
      mode: "flight",
      code: "FR 9704",
      departureTime: "2026-12-02T07:40",
      arrivalTime: "2026-12-02T10:25",
      terminalOrStation: "Flughafen Wien (VIE) · Terminal 1",
      transferSummaryPt:
        "Saída às 04:55 pela linha U1 (Altes Landgut → Wien Hauptbahnhof, 4 min) + autocarro expresso VAL 1 às 05:15 direto ao Terminal 1 (chegada ~05:40), ou 1.º ÖBB Railjet às 05:42 (chegada 05:57). Alternativa privada se necessário: carrinha + táxi via A23.",
      transferSummaryEn:
        "Depart at 04:55 on the U1 metro (Altes Landgut → Wien Hauptbahnhof, 4 min) + express VAL 1 airport bus at 05:15 direct to Terminal 1 (arrives ~05:40), or first ÖBB Railjet at 05:42 (arrives 05:57). Private backup if needed: van + taxi via A23.",
    },
  ]);

  const dayRows = [
    {
      id: "day-viena-1",
      tripId,
      dayIndex: 1,
      date: "2026-11-28",
      titlePt: "Chegada, Luzes de Natal & Mercados Históricos",
      titleEn: "Arrival, Christmas Lights & Historic Markets",
      themeColorHex: "#B91C3C",
      summaryPt: "Check-in no 4 Beds and More Vienna Apartments e primeira noite pela rota das luzes em Innere Stadt.",
      summaryEn: "Check-in at 4 Beds and More Vienna Apartments and first evening along the Innere Stadt Christmas lights.",
    },
    {
      id: "day-viena-2",
      tripId,
      dayIndex: 2,
      date: "2026-11-29",
      titlePt: "Palácio de Schönbrunn, Výtopna, Karlskirche & Krampus no Prater",
      titleEn: "Schönbrunn Palace, Výtopna, Karlskirche & Krampus at Prater",
      themeColorHex: "#156F52",
      summaryPt: "Manhã imperial em Schönbrunn, almoço com comboios na Výtopna e desfile Krampus às 17:00.",
      summaryEn: "Imperial morning at Schönbrunn, miniature-train lunch at Výtopna, and 17:00 Krampus run.",
    },
    {
      id: "day-viena-3",
      tripId,
      dayIndex: 3,
      date: "2026-11-30",
      titlePt: "Justiça, História Natural, Dados, Votivkirche & Patinagem no Rathaus",
      titleEn: "Palace of Justice, NHM, Dice Shopping, Votivkirche & Rathaus Ice Rink",
      themeColorHex: "#5B3896",
      summaryPt: "Dia de Ringstraße Oeste e Neubau: NHM obrigatório à segunda, Light of Creation e gelo no Rathaus.",
      summaryEn: "West Ringstraße & Neubau day: NHM (closed Tuesday), Light of Creation, and Rathaus skating.",
    },
    {
      id: "day-viena-4",
      tripId,
      dayIndex: 4,
      date: "2026-12-01",
      titlePt: "Viena Imperial, Livraria, Belvedere & KLANGLICHT im Park",
      titleEn: "Imperial Vienna, Bookshop, Belvedere & KLANGLICHT im Park",
      themeColorHex: "#B46914",
      summaryPt: "Prunksaal aberta à terça, Hofburg, Cripta Imperial, Klimt no Belvedere e KLANGLICHT com tarifa reduzida.",
      summaryEn: "Prunksaal open Tuesday, Hofburg, Imperial Crypt, Klimt at Belvedere, and weekday-rate KLANGLICHT.",
    },
    {
      id: "day-viena-5",
      tripId,
      dayIndex: 5,
      date: "2026-12-02",
      titlePt: "Regresso a Casa",
      titleEn: "Flight Home",
      themeColorHex: "#18649A",
      summaryPt: "Ligação matinal de metro U1 e autocarro expresso VAL 1 (ou Railjet) para o voo FR 9704 das 07:40.",
      summaryEn: "Early-morning U1 metro and VAL 1 airport bus (or Railjet) for the 07:40 FR 9704 departure.",
    },
  ];
  await db.insert(days).values(dayRows);

  const clusterRows = [
    {
      id: "cluster-viena-1",
      tripId,
      dayId: "day-viena-1",
      namePt: "Centro Histórico · Innere Stadt",
      nameEn: "Historic Center · Innere Stadt",
      colorHex: "#B91C3C",
      transitHintPt: "Metro U1 direto de Altes Landgut até Stephansplatz (12 min); percurso seguinte todo a pé (< 500 m entre paragens).",
      transitHintEn: "Direct U1 metro from Altes Landgut to Stephansplatz (12 min); entire evening walk under 500 m between stops.",
      centroidLat: 48.2098,
      centroidLng: 16.3684,
    },
    {
      id: "cluster-viena-2",
      tripId,
      dayId: "day-viena-2",
      namePt: "Schönbrunn, Karlsplatz e Prater",
      nameEn: "Schönbrunn, Karlsplatz & Prater",
      colorHex: "#156F52",
      transitHintPt: "Metro U1 + U4 até Schönbrunn; U4 direto até Naschmarkt; caminhada curta até Karlskirche (700 m) e U1 direto ao Prater e de regresso a casa.",
      transitHintEn: "U1 + U4 metro to Schönbrunn; direct U4 to Naschmarkt; 700 m walk to Karlskirche; direct U1 to Prater and home.",
      centroidLat: 48.1996,
      centroidLng: 16.361,
    },
    {
      id: "cluster-viena-3",
      tripId,
      dayId: "day-viena-3",
      namePt: "Ringstraße Oeste e Spittelberg",
      nameEn: "West Ringstraße & Spittelberg",
      colorHex: "#5B3896",
      transitHintPt: "Caminhadas curtas (< 700 m) entre Justizpalast, NHM, Universidade, Votivkirche e Rathaus; elétrico 46/43 para ligar a Siren Games.",
      transitHintEn: "Short walks (< 700 m) across Justizpalast, NHM, University, Votivkirche & Rathaus; tram 46/43 for Siren Games.",
      centroidLat: 48.2107,
      centroidLng: 16.3555,
    },
    {
      id: "cluster-viena-4",
      tripId,
      dayId: "day-viena-4",
      namePt: "Hofburg, Centro e Belvedere",
      nameEn: "Hofburg, Old Town & Belvedere",
      colorHex: "#B46914",
      transitHintPt: "Manhã toda a pé em Innere Stadt (< 500 m entre locais); elétrico D até Schloss Belvedere e regresso rápido pela U1.",
      transitHintEn: "Walkable morning in Innere Stadt (< 500 m between stops); tram D to Schloss Belvedere and quick U1 return.",
      centroidLat: 48.2022,
      centroidLng: 16.3733,
    },
    {
      id: "cluster-viena-5",
      tripId,
      dayId: "day-viena-5",
      namePt: "Ligação ao Aeroporto de Viena",
      nameEn: "Vienna Airport Connection",
      colorHex: "#18649A",
      transitHintPt: "Metro U1 até Wien Hauptbahnhof + autocarro expresso VAL 1 às 05:15 (~35 min) ou 1.º ÖBB Railjet às 05:42.",
      transitHintEn: "U1 metro to Wien Hauptbahnhof + VAL 1 express bus at 05:15 (~35 min) or first ÖBB Railjet at 05:42.",
      centroidLat: 48.1197,
      centroidLng: 16.5636,
    },
  ];
  await db.insert(clusters).values(clusterRows);

  await db.insert(itineraryOptions).values([
    {
      id: "opt-viena-a",
      tripId,
      key: "a",
      labelPt: "Museus, Palácios e Carruagens",
      labelEn: "Museums, Palaces & Carriages",
      taglinePt:
        "Coleções imperiais, carruagens dos Habsburgos, KHM, Hofburg e oficina artesanal em Oberlaa.",
      taglineEn:
        "Imperial collections, Habsburg state carriages, KHM, Hofburg, and a master wheelwright workshop.",
      recommendedPassName: "7 Tage WIEN + Vienna Flexi PASS (5 visitas)",
      passAdjustedTotalEur: 213.9,
      passSavingsNotePt:
        "213,90 € com 7 Tage WIEN (25,20 €) + Vienna Flexi PASS 5 visitas (92 €) — poupa ~31 € face aos bilhetes avulso (244,90 €).",
      passSavingsNoteEn:
        "€213.90 with 7 Tage WIEN (€25.20) + 5-visit Vienna Flexi PASS (€92) — saves ~€31 vs. individual tickets (€244.90).",
      sortOrder: 1,
    },
    {
      id: "opt-viena-b",
      tripId,
      key: "b",
      labelPt: "Ritmo Leve",
      labelEn: "Lighter Pace",
      taglinePt:
        "Mais tempo nos mercados de Natal, cafés históricos e passeios sem pressa entre os grandes destaques do grupo.",
      taglineEn:
        "Unhurried Christmas markets, historic coffeehouses, and scenic walks between shared group highlights.",
      recommendedPassName: "7 Tage WIEN (25,20 €)",
      passAdjustedTotalEur: 179.9,
      passSavingsNotePt:
        "179,90 € no total incluindo o passe 7 Tage WIEN (25,20 €) + entradas avulso online.",
      passSavingsNoteEn:
        "€179.90 total including the 7 Tage WIEN transit pass (€25.20) + individual online tickets.",
      sortOrder: 2,
    },
  ]);

  await db.insert(stops).values([
    // DAY 1
    {
      id: "stop-d1-1",
      tripId,
      dayId: "day-viena-1",
      clusterId: "cluster-viena-1",
      sortOrder: 1,
      name: "Chegada VIE → Railjet → Check-in no 4 Beds and More Vienna Apartments",
      category: "stay",
      address: "Favoritenstraße 182, Apartment 18, 1100 Wien",
      lat: 48.1618,
      lng: 16.3828,
      plannedStart: "15:15",
      plannedEnd: "16:45",
      durationMinutes: 90,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: null,
      estimatedCostEur: 2.3,
      priceInfoPt: "~2,30 € extensão Railjet c/ passe",
      priceInfoEn: "~€2.30 Railjet extension w/ pass",
      openingHoursNotePt: "Self check-in flexível",
      openingHoursNoteEn: "Flexible self check-in",
      notesPt:
        "Railjet até Wien Hbf (15 min) + U1 até Altes Landgut (4 min). Deixar malas no Apt. 18 (4 Beds and More Vienna Apartments) e vestir camadas térmicas.",
      notesEn:
        "Railjet to Wien Hbf (15 min) + U1 to Altes Landgut (4 min). Drop bags at Apt. 18 (4 Beds and More Vienna Apartments) and put on thermal layers.",
      externalUrl: "https://www.booking.com/hotel/at/4beds-amp-more.pt-pt.html",
      source: "user",
    },
    {
      id: "stop-d1-2",
      tripId,
      dayId: "day-viena-1",
      clusterId: "cluster-viena-1",
      sortOrder: 2,
      name: "Stephansplatz: Mercado de Natal & Rota das Luzes",
      category: "market",
      address: "Stephansplatz, 1010 Wien",
      lat: 48.2085,
      lng: 16.3731,
      plannedStart: "17:15",
      plannedEnd: "18:30",
      durationMinutes: 75,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Aberto até às 21:00",
      openingHoursNoteEn: "Open until 21:00",
      notesPt:
        "U1 direto (12 min). Início da rota das luzes iluminadas por Graben → Kohlmarkt.",
      notesEn:
        "Direct U1 (12 min). Start of the illuminated Christmas lights walk along Graben → Kohlmarkt.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d1-3",
      tripId,
      dayId: "day-viena-1",
      clusterId: "cluster-viena-1",
      sortOrder: 3,
      name: "Café Demel (Kaiserschmarrn)",
      category: "food",
      address: "Kohlmarkt 14, 1010 Wien",
      lat: 48.2086,
      lng: 16.3672,
      plannedStart: "18:30",
      plannedEnd: "19:00",
      durationMinutes: 30,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Consumo livre (~9 € take-away)",
      priceInfoEn: "Pay as you order (~€9 take-away)",
      openingHoursNotePt: "Janela take-away aberta até às 20:00",
      openingHoursNoteEn: "Take-away window open until 20:00",
      notesPt:
        "Dica para 9 pessoas: pedir o famoso Kaiserschmarrn diretamente na janela de take-away rápido.",
      notesEn:
        "Tip for 9 travelers: order the famous Kaiserschmarrn at the fast take-away window.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d1-4",
      tripId,
      dayId: "day-viena-1",
      clusterId: "cluster-viena-1",
      sortOrder: 4,
      name: "Weihnachtsmarkt am Hof",
      category: "market",
      address: "Am Hof, 1010 Wien",
      lat: 48.211,
      lng: 16.3678,
      plannedStart: "19:00",
      plannedEnd: "19:45",
      durationMinutes: 45,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Artesanato até 21:00 · Punsch até 22:00",
      openingHoursNoteEn: "Crafts until 21:00 · Punsch until 22:00",
      notesPt:
        "Praça histórica com bancas de artesanato e gastronomia quente.",
      notesEn:
        "Historic square with craft stalls, warm street food, and Punsch.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d1-5",
      tripId,
      dayId: "day-viena-1",
      clusterId: "cluster-viena-1",
      sortOrder: 5,
      name: "Altwiener Christkindlmarkt (Freyung) & DECENTRAL",
      category: "market",
      address: "Freyung 3/1, 1010 Wien",
      lat: 48.2118,
      lng: 16.3653,
      plannedStart: "19:45",
      plannedEnd: "20:30",
      durationMinutes: 45,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Mercado até 21:00",
      openingHoursNoteEn: "Market until 21:00",
      notesPt:
        "Mercado tradicional na Freyung. Mesmo ao lado (Freyung 3/1, Palais Harrach) fica o pop-up oficial DECENTRAL do Café Central.",
      notesEn:
        "Traditional Freyung market. Right next door (Freyung 3/1, Palais Harrach) is Café Central's official DECENTRAL pop-up.",
      externalUrl: "",
      source: "user",
    },

    // DAY 2
    {
      id: "stop-d2-1",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 1,
      name: "Palácio de Schönbrunn (Apartamentos Imperiais)",
      category: "palace",
      address: "Schönbrunner Schloßstraße 47, 1130 Wien",
      lat: 48.1845,
      lng: 16.3119,
      plannedStart: "09:30",
      plannedEnd: "11:15",
      durationMinutes: 105,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: null,
      estimatedCostEur: 40,
      priceInfoPt: "40 € Palace Ticket (incluído no Flexi PASS)",
      priceInfoEn: "€40 Palace Ticket (included in Flexi PASS)",
      openingHoursNotePt: "Palácio 08:30–17:00",
      openingHoursNoteEn: "Palace 08:30–17:00",
      notesPt:
        "U1 → Karlsplatz → U4 Schönbrunn (~30 min). Visita interior abrigada em conjunto antes de o grupo dividir entre o Museu das Carruagens e o Mercado de Natal.",
      notesEn:
        "U1 → Karlsplatz → U4 Schönbrunn (~30 min). Shared sheltered interior tour before splitting between the Imperial Carriage Museum and the courtyard market.",
      externalUrl: "https://www.schoenbrunn.at",
      source: "user",
    },
    {
      id: "stop-d2-1a",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 2,
      name: "Kaiserliche Wagenburg (Museu Imperial das Carruagens)",
      category: "museum",
      address: "Schloß Schönbrunn, 1130 Wien",
      lat: 48.1839,
      lng: 16.3102,
      plannedStart: "11:15",
      plannedEnd: "12:35",
      durationMinutes: 80,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: "a",
      estimatedCostEur: 12,
      priceInfoPt: "12 € online (grátis < 19; incluído no Flexi PASS)",
      priceInfoEn: "€12 online (free < 19; included in Flexi PASS)",
      openingHoursNotePt: "10:00–16:00 · Reserva de horário obrigatória",
      openingHoursNoteEn: "10:00–16:00 · Time-slot reservation required",
      notesPt:
        "Mesmo no pátio de Schönbrunn. Carruagens de gala dos Habsburgos, coche imperial da coroação e trenós barrocos de Sisi.",
      notesEn:
        "Right off Schönbrunn's courtyard. Ceremonial Habsburg state coaches, the Imperial Coronation Coach, and Sisi's sleighs.",
      externalUrl: "https://www.kaiserliche-wagenburg.at",
      source: "user",
    },
    {
      id: "stop-d2-1b",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 2,
      name: "Mercado de Natal e Jardins de Schönbrunn",
      category: "market",
      address: "Ehrenhof, Schloß Schönbrunn, 1130 Wien",
      lat: 48.1858,
      lng: 16.3127,
      plannedStart: "11:15",
      plannedEnd: "12:35",
      durationMinutes: 80,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: "b",
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Mercado 10:00–21:00",
      openingHoursNoteEn: "Market 10:00–21:00",
      notesPt:
        "Passeio sem pressa pelas bancas de artesanato no pátio de honra, bebida quente e vistas do parque antes de apanhar a U4 em grupo.",
      notesEn:
        "Unhurried stroll through the Ehrenhof Christmas market chalets, warm drinks, and palace garden views before riding the U4 together.",
      externalUrl: "https://www.schoenbrunn.at",
      source: "user",
    },
    {
      id: "stop-d2-2",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 3,
      name: "Výtopna Railway Restaurant (Wien Naschmarkt)",
      category: "food",
      address: "Rechte Wienzeile 21/1, 1040 Wien",
      lat: 48.1989,
      lng: 16.3644,
      plannedStart: "13:15",
      plannedEnd: "14:45",
      durationMinutes: 90,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Reserva obrigatória para 9 (consumo livre)",
      priceInfoEn: "Reservation required for 9 (pay as you order)",
      openingHoursNotePt: "Domingo 12:00–22:00 (seg–qui só às 17:00)",
      openingHoursNoteEn: "Sunday 12:00–22:00 (Mon–Thu opens at 17:00)",
      notesPt:
        "Ponto de reencontro do grupo! U4 direto até Kettenbrückengasse (10 min). Comboios em miniatura servem as bebidas à mesa.",
      notesEn:
        "Group regroup point! Direct U4 to Kettenbrückengasse (10 min). Miniature trains deliver drinks straight to the table.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d2-3a",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 4,
      name: "Kunsthistorisches Museum (KHM)",
      category: "museum",
      address: "Maria-Theresien-Platz, 1010 Wien",
      lat: 48.2038,
      lng: 16.3618,
      plannedStart: "15:00",
      plannedEnd: "17:00",
      durationMinutes: 120,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "recommended_online",
      optionKey: "a",
      estimatedCostEur: 22,
      priceInfoPt: "22 € online (grátis < 19; incluído no Flexi PASS)",
      priceInfoEn: "€22 online (free < 19; included in Flexi PASS)",
      openingHoursNotePt: "Ter–Dom 10:00–18:00 (encerra à segunda)",
      openingHoursNoteEn: "Tue–Sun 10:00–18:00 (closed Monday)",
      notesPt:
        "A 10 min a pé da Výtopna. Obras-primas de Bruegel, Rubens e Vermeer, Kunstkammer dos Habsburgos e frescos de Klimt na escadaria.",
      notesEn:
        "10 min walk from Výtopna. Masterpieces by Bruegel, Rubens, and Vermeer, the Habsburg Kunstkammer, and Klimt's grand staircase frescoes.",
      externalUrl: "https://www.khm.at",
      source: "user",
    },
    {
      id: "stop-d2-3",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 4,
      name: "Karlskirche & Art Advent Karlsplatz",
      category: "church",
      address: "Kreuzherrengasse 1, 1040 Wien",
      lat: 48.1983,
      lng: 16.3719,
      plannedStart: "15:00",
      plannedEnd: "16:45",
      durationMinutes: 105,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: "b",
      estimatedCostEur: 9,
      priceInfoPt: "9 € igreja + cúpula (mercado gratuito)",
      priceInfoEn: "€9 church + dome lift (market free)",
      openingHoursNotePt: "Art Advent 12:00–20:00 (comida até 21:00)",
      openingHoursNoteEn: "Art Advent 12:00–20:00 (food until 21:00)",
      notesPt:
        "Interior barroco + elevador panorâmico na cúpula; ao sair às 16:00 já brilham as luzes do mercado biológico Art Advent.",
      notesEn:
        "Baroque interior + panoramic dome lift; by 16:00 the lights of the organic Art Advent craft market are glowing outside.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d2-4",
      tripId,
      dayId: "day-viena-2",
      clusterId: "cluster-viena-2",
      sortOrder: 5,
      name: "Riesenradplatz (Prater): Desfile Krampus & Wintermarkt",
      category: "event",
      address: "Riesenradplatz, 1020 Wien",
      lat: 48.2167,
      lng: 16.3959,
      plannedStart: "17:15",
      plannedEnd: "19:30",
      durationMinutes: 135,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre (Roda Gigante opcional)",
      priceInfoEn: "Free entry (Ferris Wheel optional)",
      openingHoursNotePt: "Desfile Krampus / Perchten a partir das 17:00",
      openingHoursNoteEn: "Krampus / Perchten parade from 17:00",
      notesPt:
        "Reencontro do grupo em Praterstern! Desfile Krampus + Wintermarkt am Riesenradplatz. Regresso direto na U1 até Altes Landgut (15 min).",
      notesEn:
        "Group regroup at Praterstern! Krampus parade + Wintermarkt am Riesenradplatz. Direct U1 home to Altes Landgut (15 min).",
      externalUrl: "",
      source: "user",
    },

    // DAY 3
    {
      id: "stop-d3-1a",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 1,
      name: "Wagnerei und Kutschenbau Florian Staudner",
      category: "museum",
      address: "Oberlaaer Straße 47, 1100 Wien",
      lat: 48.1436,
      lng: 16.3986,
      plannedStart: "08:45",
      plannedEnd: "10:15",
      durationMinutes: 90,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: "a",
      estimatedCostEur: 0,
      priceInfoPt: "Sob marcação prévia (valor sob consulta)",
      priceInfoEn: "By prior appointment (fee upon inquiry)",
      openingHoursNotePt: "Marcar antes: +43 664 5848728 · info@kutschenbau.at",
      openingHoursNoteEn: "Book ahead: +43 664 5848728 · info@kutschenbau.at",
      notesPt:
        "A apenas 2 paragens de metro U1 (Oberlaa, ~6 min) do apartamento! Oficina viva de mestre construtor de carruagens históricas e Kutschen-Bau-Museum privado.",
      notesEn:
        "Just 2 U1 metro stops (Oberlaa, ~6 min) from the apartment! Living workshop of a master historical carriage builder plus private Kutschen-Bau-Museum.",
      externalUrl: "https://www.kutschenbau.at",
      source: "user",
    },
    {
      id: "stop-d3-1",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 1,
      name: "Palace of Justice (Justizpalast)",
      category: "palace",
      address: "Schmerlingplatz 10–11, 1011 Wien",
      lat: 48.2065,
      lng: 16.3574,
      plannedStart: "09:30",
      plannedEnd: "10:45",
      durationMinutes: 75,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "free",
      optionKey: "b",
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre (controlo de segurança)",
      priceInfoEn: "Free entry (security screening)",
      openingHoursNotePt: "Só seg–sex 07:30–15:30",
      openingHoursNoteEn: "Mon–Fri only 07:30–15:30",
      notesPt:
        "Átrio monumental em pedra e terraço panorâmico no Justizcafé no último piso.",
      notesEn:
        "Monumental stone atrium and panoramic rooftop terrace at Justizcafé.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d3-2",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 2,
      name: "Naturhistorisches Museum (NHM) & Maria-Theresien-Platz",
      category: "museum",
      address: "Burgring 7, 1010 Wien",
      lat: 48.2052,
      lng: 16.3599,
      plannedStart: "11:00",
      plannedEnd: "13:30",
      durationMinutes: 150,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "recommended_online",
      optionKey: null,
      estimatedCostEur: 18,
      priceInfoPt: "18 € (grátis < 19 anos; -4 € c/ VCC)",
      priceInfoEn: "€18 (free under 19; -€4 w/ VCC)",
      openingHoursNotePt: "Obrigatório à segunda (fecha à terça)",
      openingHoursNoteEn: "Must visit Monday (closed Tuesday)",
      notesPt:
        "Ponto de reencontro às 11:00! À saída, passeio e almoço no Weihnachtsdorf Maria-Theresien-Platz (11:00–21:00).",
      notesEn:
        "11:00 group regroup! Afterward, lunch and stroll at Weihnachtsdorf Maria-Theresien-Platz (11:00–21:00).",
      externalUrl: "https://www.nhm-wien.ac.at",
      source: "user",
    },
    {
      id: "stop-d3-3",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 3,
      name: "Siren Games (Dice Shopping) & Mercado de Spittelberg",
      category: "shop",
      address: "Friedmanngasse 13/1, 1160 Wien / Spittelberggasse",
      lat: 48.2131,
      lng: 16.3389,
      plannedStart: "14:30",
      plannedEnd: "15:30",
      durationMinutes: 60,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Siren Games 11:00–19:00 · Spittelberg abre às 14:00",
      openingHoursNoteEn: "Siren Games 11:00–19:00 · Spittelberg opens 14:00",
      notesPt:
        "Elétrico 46 desde Volkstheater até Siren Games. Quem não for comprar dados pode explorar logo as ruelas de Spittelberg (48.2033, 16.3551).",
      notesEn:
        "Tram 46 from Volkstheater to Siren Games. Anyone skipping dice shopping can stroll the Spittelberg market lanes (48.2033, 16.3551).",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d3-4",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 4,
      name: "Universidade de Viena (Edifício Principal)",
      category: "palace",
      address: "Universitätsring 1, 1010 Wien",
      lat: 48.2132,
      lng: 16.3601,
      plannedStart: "15:45",
      plannedEnd: "16:20",
      durationMinutes: 35,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Aberto em dias úteis",
      openingHoursNoteEn: "Open on weekdays",
      notesPt: "Pátio renascentista das arcadas e escadaria histórica.",
      notesEn: "Renaissance arcaded courtyard and historic grand staircase.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d3-5",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 5,
      name: "Votivkirche — Light of Creation (Infinity Lights)",
      category: "event",
      address: "Rooseveltplatz, 1090 Wien",
      lat: 48.2153,
      lng: 16.3586,
      plannedStart: "16:30",
      plannedEnd: "17:45",
      durationMinutes: 75,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: null,
      estimatedCostEur: 24,
      priceInfoPt: "24 € (22 €–27 € conforme lugar)",
      priceInfoEn: "€24 (€22–27 by seating zone)",
      openingHoursNotePt: "Sessões noturnas de 30 min",
      openingHoursNoteEn: "30-min evening sessions",
      notesPt:
        "Espetáculo imersivo noturno de luz e som no interior neogótico da Votivkirche.",
      notesEn:
        "Immersive evening light-and-sound show inside the neo-Gothic Votivkirche.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d3-6",
      tripId,
      dayId: "day-viena-3",
      clusterId: "cluster-viena-3",
      sortOrder: 6,
      name: "Rathausplatz: Wiener Christkindlmarkt & Patinagem no Gelo",
      category: "market",
      address: "Rathausplatz, 1010 Wien",
      lat: 48.2108,
      lng: 16.3585,
      plannedStart: "18:00",
      plannedEnd: "21:00",
      durationMinutes: 180,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Mercado gratuito (aluguer de patins opcional)",
      priceInfoEn: "Market free (skate rental optional)",
      openingHoursNotePt: "Aberto até às 22:00",
      openingHoursNoteEn: "Open until 22:00",
      notesPt:
        "Pista de patinagem iluminada no parque da Câmara Municipal + maior mercado de Natal de Viena.",
      notesEn:
        "Illuminated ice-skating trails in City Hall park plus Vienna's largest Christmas market.",
      externalUrl: "",
      source: "user",
    },

    // DAY 4
    {
      id: "stop-d4-1",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 1,
      name: "Biblioteca Nacional Austríaca (Prunksaal)",
      category: "museum",
      address: "Josefsplatz 1, 1010 Wien",
      lat: 48.2061,
      lng: 16.3666,
      plannedStart: "09:30",
      plannedEnd: "10:30",
      durationMinutes: 60,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: null,
      estimatedCostEur: 12,
      priceInfoPt: "12 € (grátis < 19 anos; -1,50 € c/ VCC)",
      priceInfoEn: "€12 (free under 19; -€1.50 w/ VCC)",
      openingHoursNotePt: "Obrigatório à terça (fecha à segunda). Abre 09:00",
      openingHoursNoteEn: "Must visit Tuesday (closed Monday). Opens 09:00",
      notesPt: "Salão barroco histórico da Biblioteca Nacional Austríaca.",
      notesEn: "Historic Baroque State Hall of the Austrian National Library.",
      externalUrl: "https://www.onb.ac.at",
      source: "user",
    },
    {
      id: "stop-d4-2",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 2,
      name: "Palácio de Hofburg (Museu Sisi & Apartamentos Imperiais)",
      category: "palace",
      address: "Michaelerkuppel, 1010 Wien",
      lat: 48.2075,
      lng: 16.3655,
      plannedStart: "10:45",
      plannedEnd: "12:15",
      durationMinutes: 90,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "recommended_online",
      optionKey: "a",
      estimatedCostEur: 25,
      priceInfoPt: "25 € (incluído no Flexi PASS ou Sisi Pass)",
      priceInfoEn: "€25 (included in Flexi PASS or Sisi Pass)",
      openingHoursNotePt: "09:00–17:30",
      openingHoursNoteEn: "09:00–17:30",
      notesPt:
        "Mesmo ao lado da Prunksaal. Prataria da corte, Museu Sisi e aposentos imperiais de Francisco José e Isabel.",
      notesEn:
        "Right next to the Prunksaal. Imperial Silver Collection, Sisi Museum, and state apartments of Franz Joseph and Elisabeth.",
      externalUrl: "https://www.sisimuseum-hofburg.at",
      source: "user",
    },
    {
      id: "stop-d4-3",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 3,
      name: "Cripta Imperial (Kapuzinergruft)",
      category: "museum",
      address: "Tegetthoffstraße 2, 1010 Wien",
      lat: 48.2056,
      lng: 16.3698,
      plannedStart: "12:15",
      plannedEnd: "13:00",
      durationMinutes: 45,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: "a",
      estimatedCostEur: 15,
      priceInfoPt: "15 € (-2 € c/ VCC)",
      priceInfoEn: "€15 (-€2 w/ VCC)",
      openingHoursNotePt: "10:00–18:00",
      openingHoursNoteEn: "10:00–18:00",
      notesPt: "Túmulos monumentais da dinastia dos Habsburgos (Maria Teresa, Francisco José e Sisi).",
      notesEn: "Monumental sarcophagi of the Habsburg dynasty (Maria Theresa, Franz Joseph, and Sisi).",
      externalUrl: "https://www.kapuzinergruft.com",
      source: "user",
    },
    {
      id: "stop-d4-2b",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 2,
      name: "Cafés Históricos & Passagens Imperiais (DECENTRAL / Ferstel Passage)",
      category: "food",
      address: "Freyung 3/1 & Herrengasse 14, 1010 Wien",
      lat: 48.2112,
      lng: 16.3658,
      plannedStart: "10:45",
      plannedEnd: "12:45",
      durationMinutes: 120,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "free",
      optionKey: "b",
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre (consumo livre)",
      priceInfoEn: "Free entry (pay as you order)",
      openingHoursNotePt: "Aberto toda a manhã e tarde",
      openingHoursNoteEn: "Open morning & afternoon",
      notesPt:
        "Manhã sem pressa num café vienense histórico (DECENTRAL no Palais Harrach ou Café Landtmann), galerias da Ferstel Passage e exterior de Hofburg.",
      notesEn:
        "Unhurried morning in a classic Viennese coffeehouse (DECENTRAL at Palais Harrach or Café Landtmann), Ferstel Passage arcades, and Hofburg courtyards.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d4-4",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 4,
      name: "LEPORELLO Buchhandlung, Stephansdom & Igreja Ortodoxa Grega",
      category: "shop",
      address: "Singerstraße 7 & Fleischmarkt 13, 1010 Wien",
      lat: 48.2078,
      lng: 16.3736,
      plannedStart: "13:00",
      plannedEnd: "14:15",
      durationMinutes: 75,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "LEPORELLO 09:00–18:00",
      openingHoursNoteEn: "LEPORELLO 09:00–18:00",
      notesPt:
        "Reencontro do grupo! Postais ilustrados na LEPORELLO, interior da Stephansdom, Holy Trinity Greek Orthodox Church (Fleischmarkt 13) e almoço antes do Belvedere.",
      notesEn:
        "Group regroup! Illustrated Vienna postcards at LEPORELLO, Stephansdom interior, Holy Trinity Greek Orthodox Church (Fleischmarkt 13), and lunch before Belvedere.",
      externalUrl: "",
      source: "user",
    },
    {
      id: "stop-d4-5",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 5,
      name: "Palácio Belvedere (Upper Belvedere) & Mercado de Natal",
      category: "palace",
      address: "Prinz-Eugen-Straße 27, 1030 Wien",
      lat: 48.1915,
      lng: 16.3809,
      plannedStart: "15:00",
      plannedEnd: "16:45",
      durationMinutes: 105,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "required_online",
      optionKey: null,
      estimatedCostEur: 24,
      priceInfoPt: "24 € online (incluído no Flexi PASS; -2 € c/ VCC)",
      priceInfoEn: "€24 online (included in Flexi PASS; -€2 w/ VCC)",
      openingHoursNotePt: "Museu até 18:00 · Mercado 11:00–22:00",
      openingHoursNoteEn: "Museum until 18:00 · Market 11:00–22:00",
      notesPt:
        "Coleção de Gustav Klimt (O Beijo) seguida do Mercado de Natal do Belvedere junto ao espelho de água iluminado.",
      notesEn:
        "Gustav Klimt collection (The Kiss) followed by the Belvedere Christmas market beside the illuminated reflecting pool.",
      externalUrl: "https://www.belvedere.at",
      source: "user",
    },
    {
      id: "stop-d4-6",
      tripId,
      dayId: "day-viena-4",
      clusterId: "cluster-viena-4",
      sortOrder: 6,
      name: "KLANGLICHT im Park & Schwarzenbergplatz",
      category: "event",
      address: "Schwarzenberggarten, Prinz-Eugen-Straße 25, 1030 Wien",
      lat: 48.1942,
      lng: 16.3775,
      plannedStart: "17:15",
      plannedEnd: "19:00",
      durationMinutes: 105,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "required_online",
      optionKey: null,
      estimatedCostEur: 14.9,
      priceInfoPt: "14,90 € dia útil (-15% código SOL15 c/ VCC)",
      priceInfoEn: "€14.90 weekday (-15% code SOL15 w/ VCC)",
      openingHoursNotePt: "Em dezembro abre às 16:30",
      openingHoursNoteEn: "Opens earlier at 16:30 in December",
      notesPt:
        "Colado ao Belvedere. Passagem por Schwarzenbergplatz e jantar de despedida (ex.: Salm Bräu, a 10 min de casa).",
      notesEn:
        "Right next to Belvedere. Walk past Schwarzenbergplatz and farewell dinner (e.g. Salm Bräu, 10 min from the apartment).",
      externalUrl: "",
      source: "user",
    },

    // DAY 5
    {
      id: "stop-d5-1",
      tripId,
      dayId: "day-viena-5",
      clusterId: "cluster-viena-5",
      sortOrder: 1,
      name: "Saída do 4 Beds and More → Aeroporto de Viena (Terminal 1)",
      category: "transit",
      address: "Flughafen Wien, Terminal 1, 1300 Schwechat",
      lat: 48.1197,
      lng: 16.5636,
      plannedStart: "04:55",
      plannedEnd: "05:40",
      durationMinutes: 45,
      isLocked: false,
      isIndoor: true,
      bookingStatus: "on_site",
      optionKey: null,
      estimatedCostEur: 10.5,
      priceInfoPt: "~10,50 € VAL 1 (ou ~2,30 € extensão Railjet c/ passe)",
      priceInfoEn: "~€10.50 VAL 1 bus (or ~€2.30 Railjet extension w/ pass)",
      openingHoursNotePt: "Voo FR 9704 parte às 07:40",
      openingHoursNoteEn: "Flight FR 9704 departs at 07:40",
      notesPt:
        "Metro U1 (~05:00) até Wien Hauptbahnhof + autocarro expresso Vienna Airport Lines (VAL 1) às 05:15 direto ao Terminal 1 (~25 min), ou 1.º ÖBB Railjet às 05:42.",
      notesEn:
        "U1 metro (~05:00) to Wien Hauptbahnhof + express Vienna Airport Lines (VAL 1) bus at 05:15 direct to Terminal 1 (~25 min), or first ÖBB Railjet at 05:42.",
      externalUrl: "",
      source: "user",
    },

    // OPTIONAL PLACES (dayId: null)
    {
      id: "stop-pool-1",
      tripId,
      dayId: null,
      clusterId: null,
      sortOrder: 1,
      name: "Gartenpalais Liechtenstein",
      category: "palace",
      address: "Fürstengasse 1, 1090 Wien",
      lat: 48.2224,
      lng: 16.3594,
      plannedStart: "",
      plannedEnd: "",
      durationMinutes: 60,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Jardins gratuitos · Visita interior só em sextas selecionadas (25 €)",
      priceInfoEn: "Gardens free · Interior guided tours on select Fridays only (€25)",
      openingHoursNotePt: "Sem abertura diária regular no interior",
      openingHoursNoteEn: "No regular daily walk-in interior hours",
      notesPt:
        "O interior barroco e coleção principesca só abrem em visitas guiadas públicas em sextas selecionadas às 14:00 (ou marcação privada). O jardim e fachada ficam a 10 min a pé da Votivkirche.",
      notesEn:
        "The Baroque staterooms only open on public guided tours on selected Fridays at 14:00 (or private group booking). The palace park and facade are a 10-min walk from Votivkirche.",
      externalUrl: "https://www.palaisliechtenstein.com",
      source: "user",
    },
    {
      id: "stop-pool-2",
      tripId,
      dayId: null,
      clusterId: null,
      sortOrder: 2,
      name: "Pötzleinsdorfer Schlosspark",
      category: "park",
      address: "Geymüllergasse 1, 1180 Wien",
      lat: 48.2414,
      lng: 16.3036,
      plannedStart: "",
      plannedEnd: "",
      durationMinutes: 90,
      isLocked: false,
      isIndoor: false,
      bookingStatus: "free",
      optionKey: null,
      estimatedCostEur: 0,
      priceInfoPt: "Entrada livre",
      priceInfoEn: "Free entry",
      openingHoursNotePt: "Exposto a temperaturas negativas (~1h de transportes públicos)",
      openingHoursNoteEn: "Exposed to freezing temperatures (~1h by public transit)",
      notesPt:
        "Mantido nos locais opcionais caso haja uma tarde de sol e energia extra (acesso pelo elétrico 41).",
      notesEn:
        "Kept in optional places in case of a sunny afternoon with extra energy (reached via tram 41).",
      externalUrl: "",
      source: "user",
    },
  ]);

  await db.insert(passRecommendations).values([
    {
      id: "pass-7tage",
      tripId,
      name: "7 Tage WIEN (App WienMobil)",
      priceEur: 25.2,
      verdict: "recommended",
      targetOptionKey: null,
      coverageSummaryPt:
        "Transportes públicos ilimitados em toda a cidade de Viena (metro, elétricos e autocarros) durante 7 dias. Base recomendada para todo o grupo.",
      coverageSummaryEn:
        "Unlimited public transit across Vienna (metro, trams, and buses) for 7 days. Recommended transit base for the whole group.",
      mathBreakdownPt:
        "25,20 € (substitui os antigos passes 48h/72h descontinuados) + 2,30 € de extensão Railjet do aeroporto.",
      mathBreakdownEn:
        "€25.20 (replaces the discontinued 48h/72h passes) + €2.30 airport Railjet extension.",
    },
    {
      id: "pass-flexi-5",
      tripId,
      name: "Vienna Flexi PASS (5 Visitas)",
      priceEur: 92.0,
      verdict: "recommended",
      targetOptionKey: "a",
      coverageSummaryPt:
        "Ideal para «Museus, Palácios e Carruagens»: inclui Schönbrunn (40 €), Kaiserliche Wagenburg (12 €), KHM (22 €), Hofburg (25 €) e Upper Belvedere (24 €) sem obrigar a dias consecutivos.",
      coverageSummaryEn:
        "Best match for 'Museums, Palaces & Carriages': covers Schönbrunn (€40), Kaiserliche Wagenburg (€12), KHM (€22), Hofburg (€25), and Upper Belvedere (€24) across non-consecutive days.",
      mathBreakdownPt:
        "92,00 € vs. 123,00 € comprando os 5 bilhetes separados — poupança líquida de ~31 € por pessoa (combinar com o 7 Tage WIEN de 25,20 €).",
      mathBreakdownEn:
        "€92.00 vs. €123.00 buying the 5 tickets separately — saves ~€31 per person (pair with the €25.20 7 Tage WIEN transit pass).",
    },
    {
      id: "pass-vcc",
      tripId,
      name: "Vienna City Card (7 Dias)",
      priceEur: 39.0,
      verdict: "conditional",
      targetOptionKey: "b",
      coverageSummaryPt:
        "Inclui 7 dias de transportes + pequenos descontos em NHM (-4 €), Belvedere (-2 €), KLANGLICHT (-2,25 € c/ código SOL15) e Prunksaal (-1,50 €).",
      coverageSummaryEn:
        "Includes 7 days of transit + small discounts at NHM (-€4), Belvedere (-€2), KLANGLICHT (-€2.25 w/ code SOL15), and Prunksaal (-€1.50).",
      mathBreakdownPt:
        "No «Ritmo Leve» os descontos somam ~9,75 €, ficando abaixo do custo extra de 13,80 € face ao 7 Tage WIEN. Só compensa se acrescentarem mais 2 museus pagos.",
      mathBreakdownEn:
        "On 'Lighter Pace' discounts total ~€9.75, slightly less than the €13.80 premium over 7 Tage WIEN. Only worth it if adding 2 more paid museums.",
    },
    {
      id: "pass-sisi",
      tripId,
      name: "Sisi Pass",
      priceEur: 56.5,
      verdict: "conditional",
      targetOptionKey: "a",
      coverageSummaryPt:
        "Inclui Schönbrunn Palace Ticket + Hofburg (Museu Sisi) + Möbelmuseum (56,50 € com desconto VCC; 69,00 € tarifa normal).",
      coverageSummaryEn:
        "Includes Schönbrunn Palace Ticket + Hofburg (Sisi Museum) + Furniture Museum (€56.50 with VCC discount; €69.00 standard).",
      mathBreakdownPt:
        "Superado pelo Vienna Flexi PASS (5 visitas) para quem também visita KHM, Wagenburg e Belvedere.",
      mathBreakdownEn:
        "Outperformed by the 5-visit Vienna Flexi PASS if you are also visiting KHM, Wagenburg, and Belvedere.",
    },
    {
      id: "pass-viennapass",
      tripId,
      name: "Vienna PASS (3 Dias Consecutivos, sem metro)",
      priceEur: 165.0,
      verdict: "skip",
      targetOptionKey: null,
      coverageSummaryPt:
        "Exige dias consecutivos (domingo + segunda + terça = 3 dias) e não inclui metro, Light of Creation nem KLANGLICHT.",
      coverageSummaryEn:
        "Requires consecutive calendar days (Sun + Mon + Tue = 3 days) and excludes metro transit, Light of Creation, and KLANGLICHT.",
      mathBreakdownPt:
        "Mesmo na opção de museus (~141 € de atrações cobertas em 3 dias), custa 165 € e perde claramente para o Vienna Flexi PASS (92 €).",
      mathBreakdownEn:
        "Even on the museum track (~€141 of covered sights across 3 days), €165 loses clearly to the €92 Vienna Flexi PASS.",
    },
  ]);

  await db.insert(tripAlerts).values([
    {
      id: "alert-sbahn",
      tripId,
      dayId: null,
      severity: "critical",
      category: "transit",
      titlePt: "Corte da S-Bahn (Stammstrecke Set 2026 – Out 2027)",
      titleEn: "S-Bahn Trunk Line Closure (Sep 2026 – Oct 2027)",
      bodyPt:
        "Linha principal encerrada entre Wien Hauptbahnhof e Wien Praterstern. Não usar S7 nem CAT; usar sempre ÖBB Railjet + Metro U1.",
      bodyEn:
        "Main S-Bahn corridor closed between Wien Hauptbahnhof and Wien Praterstern. Skip S7 and CAT; always use ÖBB Railjet + U1 metro.",
    },
    {
      id: "alert-departure-dawn",
      tripId,
      dayId: "day-viena-5",
      severity: "critical",
      category: "transit",
      titlePt: "Madrugada do regresso (FR 9704 às 07:40 · 9 pessoas)",
      titleEn: "Early-morning departure (FR 9704 at 07:40 · 9 travelers)",
      bodyPt:
        "Apanhar o 1.º metro U1 (~05:00 em Altes Landgut) até Wien Hauptbahnhof para o autocarro expresso VAL 1 das 05:15 (chegada ~05:40 ao Terminal 1) ou o 1.º ÖBB Railjet às 05:42.",
      bodyEn:
        "Catch the first U1 metro (~05:00 at Altes Landgut) to Wien Hauptbahnhof for the 05:15 VAL 1 express airport bus (arrives ~05:40 at Terminal 1) or the 05:42 ÖBB Railjet.",
    },
    {
      id: "alert-passes-48-72",
      tripId,
      dayId: null,
      severity: "warning",
      category: "booking",
      titlePt: "Passes 48h/72h da Wiener Linien descontinuados",
      titleEn: "Wiener Linien 48h/72h passes discontinued",
      bodyPt:
        "Para 4 noites comprar o passe digital 7 Tage WIEN (25,20 €) na app WienMobil ou o Vienna City Card 7 dias (39,00 €).",
      bodyEn:
        "For 4 nights buy the digital 7 Tage WIEN pass (€25.20) in the WienMobil app or the 7-day Vienna City Card (€39.00).",
    },
    {
      id: "alert-closures",
      tripId,
      dayId: null,
      severity: "warning",
      category: "closure",
      titlePt: "Locais encerrados / obras em Nov–Dez 2026",
      titleEn: "Closures & renovations in Nov–Dec 2026",
      bodyPt:
        "Hermesvilla e Kutschenmuseum Laa (~1h25 fora de Viena) fechados no inverno; Gartenpalais Liechtenstein só abre interior em visitas guiadas em sextas selecionadas; Café Central em obras (usar pop-up DECENTRAL em Freyung 3/1); Ährnst só abre qui–sáb 09:00–12:00.",
      bodyEn:
        "Hermesvilla and Kutschenmuseum Laa (~1h25 outside Vienna) closed for winter; Gartenpalais Liechtenstein interior open on select Friday tours only; Café Central under renovation (visit DECENTRAL at Freyung 3/1); Ährnst open Thu–Sat 09:00–12:00 only.",
    },
    {
      id: "alert-weekday-rules",
      tripId,
      dayId: "day-viena-3",
      severity: "tip",
      category: "closure",
      titlePt: "Regras de encerramento: Domingo, Segunda e Terça",
      titleEn: "Weekday closure rules: Sunday, Monday & Tuesday",
      bodyPt:
        "Dom 29: comércio e Justizpalast fechados (Výtopna abre às 12:00). Seg 30: Prunksaal e KHM fechados (NHM e Justizpalast abertos). Ter 01: NHM fechado, Prunksaal aberta e KLANGLICHT com tarifa reduzida (14,90 €) desde as 16:30.",
      bodyEn:
        "Sun 29: shops & Justizpalast closed (Výtopna opens 12:00). Mon 30: Prunksaal & KHM closed (NHM & Justizpalast open). Tue 01: NHM closed, Prunksaal open, KLANGLICHT weekday rate (€14.90) from 16:30.",
    },
  ]);

  await db.insert(weatherCache).values([
    {
      id: "w-viena-1",
      tripId,
      date: "2026-11-28",
      hourlyJson: makeHourly("2026-11-28", -4, 0, 71, 45),
      sunrise: "07:20",
      sunset: "16:05",
      tempMin: -4,
      tempMax: 0,
      precipProbMax: 45,
      weatherCode: 71,
      fetchedAt: now,
    },
    {
      id: "w-viena-2",
      tripId,
      date: "2026-11-29",
      hourlyJson: makeHourly("2026-11-29", -5, 0, 71, 40),
      sunrise: "07:21",
      sunset: "16:04",
      tempMin: -5,
      tempMax: 0,
      precipProbMax: 40,
      weatherCode: 71,
      fetchedAt: now,
    },
    {
      id: "w-viena-3",
      tripId,
      date: "2026-11-30",
      hourlyJson: makeHourly("2026-11-30", -4, 1, 2, 15),
      sunrise: "07:22",
      sunset: "16:04",
      tempMin: -4,
      tempMax: 1,
      precipProbMax: 15,
      weatherCode: 2,
      fetchedAt: now,
    },
    {
      id: "w-viena-4",
      tripId,
      date: "2026-12-01",
      hourlyJson: makeHourly("2026-12-01", -5, -1, 3, 20),
      sunrise: "07:24",
      sunset: "16:03",
      tempMin: -5,
      tempMax: -1,
      precipProbMax: 20,
      weatherCode: 3,
      fetchedAt: now,
    },
    {
      id: "w-viena-5",
      tripId,
      date: "2026-12-02",
      hourlyJson: makeHourly("2026-12-02", -4, 1, 3, 20),
      sunrise: "07:25",
      sunset: "16:03",
      tempMin: -4,
      tempMax: 1,
      precipProbMax: 20,
      weatherCode: 3,
      fetchedAt: now,
    },
  ]);

  await db.insert(groupSuggestions).values([
    {
      id: "sug-viena-1",
      tripId,
      placeName: "Parémi Boulangerie",
      address: "Bäckerstraße 10, 1010 Wien",
      lat: 48.2088,
      lng: 16.3766,
      authorName: "João Sabino",
      authorInitials: "JS",
      note: "Alternativa de pastelaria artesanal ao Ährnst, a menos de 300 m a pé da Stephansdom.",
      status: "open",
      suggestedDayId: "day-viena-4",
      createdAt: now,
    },
    {
      id: "sug-viena-2",
      tripId,
      placeName: "Salm Bräu",
      address: "Rennweg 8, 1030 Wien",
      lat: 48.1957,
      lng: 16.3822,
      authorName: "João Sabino",
      authorInitials: "JS",
      note: "Cervejaria tradicional colada ao Belvedere (400 m a pé) para o jantar de despedida de terça.",
      status: "open",
      suggestedDayId: "day-viena-4",
      createdAt: now,
    },
  ]);

  void suggestionVotes;

  backfillSampleTripAssets();

  console.log("Seeded Vienna 2026 (viena-2026) successfully.");
}

const SAMPLE_TRIP_COVER = "/images/vienna/vienna-graben-lights.jpg";

const SAMPLE_DAY_COVERS: Record<string, string> = {
  "day-viena-1": "/images/vienna/vienna-graben-lights.jpg",
  "day-viena-2": "/images/vienna/schoenbrunn-advent.jpg",
  "day-viena-3": "/images/vienna/rathausplatz-icerink.jpg",
  "day-viena-4": "/images/vienna/belvedere-twilight.jpg",
  "day-viena-5": "/images/vienna/vienna-railjet-winter.jpg",
};

const SAMPLE_STOP_IMAGES: Record<string, string> = {
  "stop-d1-1": "/images/vienna/vienna-railjet-winter.jpg",
  "stop-d1-2": "/images/vienna/vienna-graben-lights.jpg",
  "stop-d1-3": "/images/vienna/demel-kaiserschmarrn.jpg",
  "stop-d1-5": "/images/vienna/freyung-christmas-market.jpg",
  "stop-d2-1": "/images/vienna/schoenbrunn-advent.jpg",
  "stop-d2-1a": "/images/vienna/hofburg-winter.jpg",
  "stop-d2-2": "/images/vienna/vytopna-miniature-train.jpg",
  "stop-d2-3a": "/images/vienna/nhm-vienna-hall.jpg",
  "stop-d3-2": "/images/vienna/nhm-vienna-hall.jpg",
  "stop-d3-3": "/images/vienna/spittelberg-twilight.jpg",
  "stop-d3-5": "/images/vienna/votivkirche-lightshow.jpg",
  "stop-d3-6": "/images/vienna/rathausplatz-icerink.jpg",
  "stop-d4-1": "/images/vienna/prunksaal-library.jpg",
  "stop-d4-2": "/images/vienna/hofburg-winter.jpg",
  "stop-d4-2b": "/images/vienna/demel-kaiserschmarrn.jpg",
  "stop-d4-5": "/images/vienna/belvedere-twilight.jpg",
  "stop-d5-1": "/images/vienna/vienna-railjet-winter.jpg",
};

const SAMPLE_STOP_TRANSIT_HINTS: Record<string, { pt: string; en: string }> = {
  "stop-d1-2": {
    pt: "Metro U1 direto (Altes Landgut → Stephansplatz, ~12 min)",
    en: "Direct U1 metro (Altes Landgut → Stephansplatz, ~12 min)",
  },
  "stop-d2-1": {
    pt: "Metro U1 até Karlsplatz + U4 até Schönbrunn (~30 min)",
    en: "U1 metro to Karlsplatz + U4 to Schönbrunn (~30 min)",
  },
  "stop-d2-2": {
    pt: "Metro U4 direto (Schönbrunn → Kettenbrückengasse, ~10 min)",
    en: "Direct U4 metro (Schönbrunn → Kettenbrückengasse, ~10 min)",
  },
  "stop-d2-4": {
    pt: "Metro U1 direto até Praterstern (~8–14 min)",
    en: "Direct U1 metro to Praterstern (~8–14 min)",
  },
  "stop-d3-1a": {
    pt: "Metro U1 direção Oberlaa (2 paragens, ~6 min)",
    en: "U1 metro toward Oberlaa (2 stops, ~6 min)",
  },
  "stop-d3-2": {
    pt: "Metro U1 direto desde Oberlaa até Karlsplatz / Museumsquartier (~22 min)",
    en: "Direct U1 metro from Oberlaa to Karlsplatz / Museumsquartier (~22 min)",
  },
  "stop-d3-1": {
    pt: "Metro U1 até Stephansplatz + U3 até Volkstheater (~20 min)",
    en: "U1 metro to Stephansplatz + U3 to Volkstheater (~20 min)",
  },
  "stop-d3-3": {
    pt: "Elétrico 46 desde Volkstheater (~12 min)",
    en: "Tram 46 from Volkstheater (~12 min)",
  },
  "stop-d3-4": {
    pt: "Elétrico 43 ou 44 até Schottentor (~10 min)",
    en: "Tram 43 or 44 to Schottentor (~10 min)",
  },
  "stop-d4-1": {
    pt: "Metro U1 direto até Karlsplatz / Stephansplatz (~15 min)",
    en: "Direct U1 metro to Karlsplatz / Stephansplatz (~15 min)",
  },
  "stop-d4-5": {
    pt: "Elétrico D até Schloss Belvedere (~12 min)",
    en: "Tram D to Schloss Belvedere (~12 min)",
  },
  "stop-d5-1": {
    pt: "Metro U1 + Autocarro VAL 1 (05:15) ou ÖBB Railjet (~35 min)",
    en: "U1 metro + VAL 1 airport bus (05:15) or ÖBB Railjet (~35 min)",
  },
};

const SAMPLE_SUGGESTION_IMAGES: Record<string, string> = {
  "sug-viena-1": "/images/vienna/demel-kaiserschmarrn.jpg",
  "sug-viena-2": "/images/vienna/belvedere-twilight.jpg",
};

let sampleAssetsBackfilled = false;

/**
 * Idempotently populates curated media, transit hints, and legacy metadata on
 * the bundled sample trip if those columns are still empty in SQLite.
 */
export function backfillSampleTripAssets() {
  if (sampleAssetsBackfilled) return;
  sampleAssetsBackfilled = true;

  sqlite
    .prepare(
      "UPDATE trips SET invite_code = CASE WHEN invite_code IS NULL OR invite_code = 'mI8d10' THEN 'VN26K8' ELSE invite_code END, organizer_name = CASE WHEN organizer_name = '' THEN 'João Sabino' ELSE organizer_name END, cover_image_url = CASE WHEN cover_image_url = '' THEN ? ELSE cover_image_url END WHERE slug = 'viena-2026'"
    )
    .run(SAMPLE_TRIP_COVER);

  const updateDayCover = sqlite.prepare(
    "UPDATE days SET cover_image_url = ? WHERE id = ? AND cover_image_url = ''"
  );
  for (const [dayId, url] of Object.entries(SAMPLE_DAY_COVERS)) {
    updateDayCover.run(url, dayId);
  }

  const updateStopImage = sqlite.prepare(
    "UPDATE stops SET image_url = ? WHERE id = ? AND image_url = ''"
  );
  for (const [stopId, url] of Object.entries(SAMPLE_STOP_IMAGES)) {
    updateStopImage.run(url, stopId);
  }

  const updateStopTransit = sqlite.prepare(
    "UPDATE stops SET transit_hint_pt = CASE WHEN transit_hint_pt = '' THEN ? ELSE transit_hint_pt END, transit_hint_en = CASE WHEN transit_hint_en = '' THEN ? ELSE transit_hint_en END WHERE id = ?"
  );
  for (const [stopId, hint] of Object.entries(SAMPLE_STOP_TRANSIT_HINTS)) {
    updateStopTransit.run(hint.pt, hint.en, stopId);
  }

  const updateSuggestionImage = sqlite.prepare(
    "UPDATE group_suggestions SET image_url = ? WHERE id = ? AND image_url = ''"
  );
  for (const [sugId, url] of Object.entries(SAMPLE_SUGGESTION_IMAGES)) {
    updateSuggestionImage.run(url, sugId);
  }
}

export const seedSampleTrip = seedVienna2026;

if (require.main === module) {
  seedVienna2026()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
