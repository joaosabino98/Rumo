# Rumo — Product & Technical Specification

**Rumo** is a multi-trip, destination-agnostic, offline-capable Progressive Web App (PWA) for collaborative group trip planning and on-the-ground daily navigation. It combines spatial route grouping and live weather data with a model- and runtime-agnostic AI layer (supporting **Gemini Neon** via the Gemini Interactions API as well as any cloud or local OpenAI-compatible endpoint).

---

## 0. Core Architectural Invariants

1. **Destination- & Trip-Agnostic Design**
   - Rumo is a **generic multi-trip application**, never a single-trip or single-city microsite. Any trip-specific dataset (such as [VIENNA_2026.md](VIENNA_2026.md), `src/db/seed.ts`, and `public/images/vienna/`) exists strictly as seed data for one trip record.
   - Components (`HomeExperience`, `TripWorkspace`, `DiscoverAiPanel`, `GroupBoard`, `PassesDrawer`, `AddStopModal`), API routes, and AI prompts must derive all copy, coordinates, dates, traveler rosters, transit notes, and media from database records rather than hardcoding Vienna landmarks, traveler names, or Vienna fallback photos onto other trips.
   - **Media & Place Imagery:** Stop, suggestion, and chapter imagery must be trip-scoped or place-resolved (e.g., per-stop/per-suggestion `imageUrl` fetched from place/commons APIs or uploaded per trip), degrading cleanly to typographic card layouts when a place has no verified photo rather than showing unrelated stock images from another city.
2. **Extensible, Destination-Neutral Localization**
   - Do not hardcode destination names inside UI translation strings or rely on static per-venue translation maps in code.
   - Keep UI dictionaries parameterized and avoid cementing rigid locale assumptions that prevent supporting additional trip locales or single-locale trips in the future. Always preserve authentic local spelling for venue names, squares, and transit stations so labels match physical street signage.
3. **Model- & Runtime-Agnostic AI**
   - AI features (`discover_places`, `reoptimize_day`, `full_plan`, `parse_flight`) must work identically regardless of where Rumo is hosted (local machine, container, VPS, or cloud) and regardless of model provider (`GEMINI_API_KEY` with `gemini-4-neon` over the Gemini Interactions API, or any remote/local OpenAI-compatible `/v1/chat/completions` server).
4. **Plain, Non-Technical User Interface Language**
   - Never expose internal data structures, algorithmic concepts, model names/IDs, ports, or third-party infrastructure terms in user-facing UI copy (see [.agents/rules/ui-language.md](.agents/rules/ui-language.md)).

---

## 1. Core Capabilities

1. **Trip Configuration & Logistics**
   - Captures group size, arrival/departure windows (entered directly as dates/times, flight numbers, or parsed from raw booking text via the local LLM), and accommodation details (`Stay`).
   - Uses the accommodation address as the daily departure and return anchor, factoring in check-in mode and arrival/departure luggage logistics.
2. **Place Collection & Real-Time AI Discovery**
   - **Manual & Batch Entry:** Organizers search places via live geocoding autocomplete (OpenStreetMap / Photon, configurable via `GEOCODER_BASE_URL`) or paste multi-line lists of places with custom notes and constraints.
   - **Real-Time AI Discovery:** Organizers query the backend in natural language during initial planning or on an active itinerary (for example, *"sheltered museums or galleries"* or *"warm historic cafés near afternoon stops"*). The backend queries the configured AI provider (`src/lib/ai.ts`), verifies candidates in parallel via geocoding (with destination-bounded coordinate fallback), calculates proximity to existing daily zones/stops, and returns actionable cards indicating the closest day with a one-tap **Add to Day** button.
3. **Spatial Clustering & Time-Slotted Scheduling**
   - Groups stops into coherent geographic clusters aligned with transit corridors and walking radii.
   - Schedules stops into realistic daily timelines accounting for opening hours, weekday closures, sunset times (prioritizing indoor venues during cold/wet hours and illuminated outdoor experiences after dusk), group size pacing, and locked time anchors (`isLocked`).
   - Supports **Single-Day AI Re-optimization**, recalculating times for one modified day in seconds while keeping locked stops and all other days untouched.
4. **Proactive Pass, Weather & Local Alerts**
   - Evaluates public transit passes and attraction bundles against the selected stops, trip duration, and group composition, presenting clear cost breakdowns.
   - Fetches hourly temperature, precipitation/snow, wind, and sunset forecasts via Open-Meteo, highlighting weather-sensitive outdoor stops and surfacing local transit or venue advisories.
5. **Interactive Day Map & One-Tap Navigation**
   - Displays an interactive vector map (`MapLibre GL JS`) color-coded by day and cluster, showing numbered stop pins, route polylines, and the Stay anchor.
   - Provides one-tap deep links to **Apple Maps** and **Google Maps**:
     - **Start Day:** Launches transit or walking directions from current GPS position (or Stay) to the day's first stop in the user's preferred maps app.
     - **Full Day Route:** Opens the day's complete multi-stop waypoint route in Google Maps.
     - **Navigate Here:** Launches direct point-to-point navigation on any individual stop card.
6. **Frictionless Sharing & Group Suggestions Board**
   - Generates a shareable link (`/t/[shareSlug]`) granting instant read and offline access to all travelers without account creation.
   - Prompts travelers for a lightweight display name on their first interaction (stored locally on their device) to post new ideas on the **Group Suggestions Board** and upvote peers' suggestions using a clean typographic counter with contributor initials (`+4 · MM, JS`).
   - Protects trip creation, itinerary edits, suggestion approval, and all local LLM calls behind an organizer PIN (`ADMIN_PIN` plus optional per-trip PIN).
7. **Localization & Internationalization**
   - Currently ships with `pt-PT` and `en` UI dictionaries, designed to remain destination-neutral and extensible to additional locales without hardcoding city names or static venue-name lookup tables in code.
   - Preserves authentic local spelling for venue names, squares, and transit stations so labels match physical street signage at the destination.
8. **Offline-First PWA**
   - Installs to iOS and Android home screens via Web App Manifest and caches the application shell plus the latest synced trip and weather payloads in IndexedDB / Cache Storage for instant underground or airplane access.

---

## 2. Visual Design System

Rumo's visual identity blends **editorial travel magazines with crisp European wayfinding**: full-bleed photography, warm archival paper surfaces, fluid motion, expressive serif headings, tabular numerals, and concise, scannable copy—never a dense SaaS dashboard or wall of text (see [AGENTS.md](AGENTS.md)).

### Color Palette

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FAF8F5` | Warm archival paper background |
| `--bg-stone` | `#F1ECE3` | Subtle secondary stone surface |
| `--bg-surface` | `#FFFFFF` | Primary card, sheet, and modal surface |
| `--bg-night` | `#101826` | Deep dusk backdrop for full-bleed photographic heroes |
| `--border-hairline` | `#E5DFD4` | Warm structural dividers and card borders |
| `--ink-primary` | `#141B26` | Primary ink for headings, stop titles, and times |
| `--ink-secondary` | `#525D6E` | Supporting notes, addresses, and transit cues |
| `--accent-garnet` | `#8E1B2E` | Primary editorial accent & Track A signature |
| `--accent-brass` | `#A67C2E` | Warm brass highlight accent |
| `--cluster-line-1..5` | `#B91C3C` · `#156F52` · `#5B3896` · `#B46914` · `#18649A` | Semantic daily route & zone colors |

### Typography & Copy

- **Display & Headings (`Newsreader`):** Expressive optical-sized serif for trip titles, day chapters, and stop names.
- **Interface & Timetables (`Schibsted Grotesk`):** Clean sans-serif for body copy, badges, and numerical data with `tabular-nums` enforced on timestamps (`09:30`), flight codes (`FR 9705`), prices, and temperatures (`-3 °C`).
- **Concise Copy & Iconography:**
  - Prefer short, direct, evocative messages over multi-sentence explanations or disclaimers; never duplicate facts already shown in badges or price pills.
  - Sentence case across buttons, tabs, and badges; active-voice verbs on controls (*"Iniciar dia"*, *"Direções"*).
  - Crisp line-art SVG icons (Lucide) rather than emojis.

### Responsive Layout

**Mobile Portrait (On-the-Ground View):**
```text
+---------------------------------------+
| Rumo · Destination     [PT|EN] [Sync] |
| [Sat 28] [Sun 29*] [Mon 30] [Tue 01]  | <-- Departure-board day tabs
+---------------------------------------+
|                                       |
|        INTERACTIVE VECTOR MAP         | <-- 38vh collapsible map
|     [Stay] ---> (1) ---> (2) ---> (3) |     Tap [Expand] for 100vh
|                            [Expand v] |
+---------------------------------------+
| [Start Day -> Stop 1]   [Full Route]  | <-- Sticky quick-nav bar
+---------------------------------------+
| 09:30  (1) Stop Title          [Lock] | <-- Left rail colored by
|   |    Cluster badge · -2°C · Ticket  |     day's transit-line hex
|   |    Concise note & booking status  |
|   |    [Navigate here]                |
| 13:15  (2) Next Stop Title            |
+---------------------------------------+
| [Itinerary]  [Discover AI]  [Group +] | <-- Bottom navigation bar
+---------------------------------------+
```

**Desktop / Tablet Landscape (Planning Studio View):**
```text
+-----------------------------------+-----------------------------------+
| Header · Trip Switcher · [PT|EN]  |                                   |
| Day Tabs: [All] [Day 1] [Day 2].. |                                   |
+-----------------------------------+                                   |
| Action Bar:                       |      FULL-HEIGHT VECTOR MAP       |
| [Start Day] [Full Route] [+ Stop] |   Synchronized hover & selection  |
| [AI Real-Time Search Input     ]  |   Cluster hulls & transit routes  |
+-----------------------------------+                                   |
| Scrollable Day Timeline           |                                   |
| - Weather & Local Alerts Banner   |                                   |
| - Chronological Stop Cards        |                                   |
| - Passes & Group Suggestions Tabs |                                   |
+-----------------------------------+-----------------------------------+
```

---

## 3. System Architecture & Tech Stack

- **Framework:** Next.js (App Router, TypeScript, React) running as a single Node.js production server on `127.0.0.1:3000`.
- **Styling:** Tailwind CSS configured with custom CSS variables for the Rumo color and typography tokens.
- **Database:** Local SQLite (`better-sqlite3` with WAL mode enabled) managed via **Drizzle ORM** (`./data/rumo.db`).
- **Maps & Geocoding:**
  - **Map Rendering:** `MapLibre GL JS` with OpenFreeMap vector tiles (no API key required).
  - **Geocoding & Place Search:** Photon API (`photon.komoot.io`) biased toward the trip destination's bounding box, cached locally in SQLite.
- **Weather Service:** Open-Meteo Forecast API (`api.open-meteo.com`), refreshed every 2 hours on the server and persisted in SQLite + client IndexedDB.
- **AI Provider Layer (`src/lib/ai.ts`):**
  - **Cloud Gemini API (Default when `GEMINI_API_KEY` is set):** Uses the GA **Gemini Interactions API** (`POST /v1/interactions`) defaulting to **Gemini Neon** (`gemini-4-neon`) with configurable `thinking_level` and strict JSON Schema `response_format`, executing concurrently (`concurrency = 6`).
  - **OpenAI-Compatible Endpoints (Remote or Local):** Supports any remote provider (OpenRouter, OpenAI, vLLM) or local single-GPU server (`AI_BASE_URL` / `BONSAI_BASE_URL`, automatically serialized at `concurrency = 1` on loopback hosts) with `json_schema` and automatic `json_object` fallback.

---

## 4. Data Model (SQLite / Drizzle)

> **Multi-Trip & Media Status:** Vienna-specific media and transit hints have been fully decoupled into database-backed fields (`trips.coverImageUrl`, `days.coverImageUrl`, `stops.imageUrl`, `stops.transitHintPt/En`, `group_suggestions.imageUrl`) with centralized, swappable `EDITORIAL_PLACEHOLDERS` in `src/lib/media.ts`. Remaining evolutions (per-trip `trip_travelers`, organizer user accounts, and locale-keyed content maps beyond `pt-PT`/`en`) are tracked in the Release Roadmap below.

- **`trips`**: `id`, `slug` (unguessable share slug, e.g. `dest-2026-x9k2`), `titlePt`, `titleEn`, `destinationName`, `centerLat`, `centerLng`, `countryCode`, `timezone`, `travelerCount`, `startDate`, `endDate`, `datesFlexible` (boolean), `defaultLocale` (`pt-PT` | `en`), `isPublic`, `isFeatured`, `status` (`active` | `archived`), `closingNote`, `coverImageUrl`, `inviteCode`, `organizerName`, `organizerPinHash` (optional per-trip PIN), `createdAt`, `updatedAt`.
- **`stays`**: `id`, `tripId`, `name`, `address`, `lat`, `lng`, `externalUrl`, `checkInNotePt/En`, `luggageStrategyNotePt/En`, `startDate`, `endDate`.
- **`transport_legs`**: `id`, `tripId`, `direction` (`arrival` | `departure`), `mode` (`flight` | `train` | `bus` | `other`), `code` (e.g. flight number), `departureTime`, `arrivalTime`, `terminalOrStation`, `transferSummaryPt`, `transferSummaryEn`.
- **`days`**: `id`, `tripId`, `dayIndex`, `date` (`YYYY-MM-DD` or `""` when `datesFlexible`), `titlePt`, `titleEn`, `themeColorHex`, `summaryPt`, `summaryEn`, `coverImageUrl`.
- **`clusters`**: `id`, `tripId`, `dayId`, `namePt`, `nameEn`, `colorHex`, `transitHintPt`, `transitHintEn`, `centroidLat`, `centroidLng`.
- **`stops`**: `id`, `tripId`, `dayId` (nullable if optional place), `clusterId`, `sortOrder`, `name`, `category` (`museum` | `palace` | `market` | `church` | `park` | `food` | `shop` | `event` | `transit` | `stay`), `address`, `lat`, `lng`, `plannedStart` (`HH:MM`), `plannedEnd` (`HH:MM`), `durationMinutes`, `isLocked` (boolean), `isIndoor` (boolean), `bookingStatus` (`required_online` | `recommended_online` | `on_site` | `free`), `optionKey` (`null` | `a` | `b`), `estimatedCostEur`, `priceInfoPt`, `priceInfoEn`, `openingHoursNotePt`, `openingHoursNoteEn`, `notesPt`, `notesEn`, `transitHintPt`, `transitHintEn`, `externalUrl`, `imageUrl`, `imageAttribution`, `source` (`user` | `ai_recommended` | `group_suggestion`).
- **`pass_recommendations`**: `id`, `tripId`, `name`, `priceEur`, `verdict` (`recommended` | `conditional` | `skip`), `targetOptionKey`, `coverageSummaryPt`, `coverageSummaryEn`, `mathBreakdownPt`, `mathBreakdownEn`.
- **`trip_alerts`**: `id`, `tripId`, `dayId` (nullable for trip-wide alerts), `severity` (`critical` | `warning` | `tip`), `category` (`transit` | `closure` | `weather` | `booking`), `titlePt`, `titleEn`, `bodyPt`, `bodyEn`.
- **`group_suggestions`**: `id`, `tripId`, `placeName`, `address`, `lat`, `lng`, `authorName`, `authorInitials`, `note`, `imageUrl`, `imageAttribution`, `status` (`open` | `approved` | `archived`), `suggestedDayId`, `createdAt`.
- **`suggestion_votes`**: `id`, `suggestionId`, `voterToken` (device UUID), `voterName`, `voterInitials`, `createdAt` (unique on `suggestionId + voterToken`).
- **`weather_cache`**: `tripId`, `date`, `hourlyJson`, `sunrise`, `sunset`, `tempMin`, `tempMax`, `precipProbMax`, `weatherCode`, `fetchedAt`.
- **`ai_jobs`**: `id`, `tripId`, `jobType` (`full_plan` | `bootstrap_itinerary` | `reoptimize_day` | `discover_places` | `recommend_areas` | `parse_flight` | `trip_chat`), `status` (`queued` | `running` | `completed` | `failed`), `inputJson`, `resultJson`, `error`, `createdAt`, `completedAt`.

---

## 5. AI Workflows (`src/lib/ai.ts`)

All AI endpoints require a valid Organizer session cookie (unlocked via `ADMIN_PIN` or the trip's `organizerPin`) and run through the provider-agnostic `runAiJob` abstraction.

1. **Real-Time Place Discovery (`POST /api/trips/[slug]/ai/discover`)**
   - **Input:** Natural-language prompt (e.g., *"sheltered museums or historic cafés"*), active `locale`, trip destination coordinates, and existing stop names (to prevent duplicates).
   - **Process:**
     1. The configured model generates 3–5 structured candidates (`name`, `searchQuery`, `addressHint`, `lat`, `lng`, `category`, `isIndoor`, `estimatedDurationMinutes`, `whyItFits`, `ticketTip`).
     2. Backend verifies candidates in parallel via geocoding within a bounding box around the destination (with destination-bounded coordinate fallback if the geocoder misses a niche venue).
     3. Backend calculates Haversine distance from each verified candidate to daily zone/stop centroids and Stay, tagging the closest match.
   - **Output:** Verified candidate cards ready for one-tap insertion into the suggested day or optional places.

2. **Single-Day Re-optimization (`POST /api/trips/[slug]/ai/reoptimize-day`)**
   - **Input:** Selected `dayId`, list of stops on that day (marking `isLocked: true` stops as immovable constraints), day weather forecast + sunset time, weekday name, and Stay coordinates.
   - **Process:** Re-sequences unlocked stops to minimize backtracking, respects opening windows and dusk transitions, updates `plannedStart`/`plannedEnd`, and flags any scheduling conflicts.

3. **Full Trip Plan Generation (`POST /api/trips/[slug]/ai/generate-plan`)**
   - **Input:** Traveler count, arrival/departure legs, Stay coordinates, candidate stops + user notes, Open-Meteo multi-day forecast, and pre-computed spatial clusters.
   - **Process:** Assigns stops to days respecting weekday closures and locked anchors, generates contrasting parallel route options (`a` vs `b`) where appropriate, creates logistics/weather alerts, and outputs localized day summaries.

4. **Flight / Booking Text Parser (`POST /api/ai/parse-logistics`)**
   - Extracts flight codes, departure/arrival timestamps, and terminals from pasted confirmation text into structured `transport_legs` fields (supports pre-trip preview during `/new` or saving directly to an existing trip).

5. **Accommodation Neighborhood Advisor (`POST /api/ai/recommend-areas`)**
   - Recommends 2–3 well-placed neighborhoods based on destination, group size, budget tier, experience styles, and traveler wishlist notes, returning verified coordinates and pre-filtered Booking, Airbnb, and Google Hotels links.

6. **First-Draft Trip Bootstrap (`POST /api/trips/[slug]/ai/bootstrap-itinerary` + silent `POST /api/trips/[slug]/media/enrich`)**
   - Generates a coherent multi-day draft itinerary (with optional A/B parallel rhythms for groups of 3+) from traveler preferences, arrival/departure windows, and freeform notes, then silently resolves and caches highlight stop/day photography in the background.

7. **Conversational Local Guide (`POST /api/trips/[slug]/ai/chat`)**
   - Unified conversational travel guide inside the Discover tab with trip context, geocoded candidate cards, and parallel alternative insertion.

---

## 6. Navigation Deep Links Specification

Each traveler selects their preferred map app (`apple` or `google`, defaulting to `apple` on iOS devices with a one-tap toggle in the header, persisted in `localStorage`).

- **Start Day (Origin → First Stop of Day):**
  - **Google Maps:** `https://www.google.com/maps/dir/?api=1&destination={lat},{lng}&travelmode=transit`
  - **Apple Maps:** `https://maps.apple.com/?daddr={lat},{lng}&dirflg=r`
- **Full Day Multi-Stop Route (Google Maps):**
  - `https://www.google.com/maps/dir/?api=1&origin={stayLat},{stayLng}&destination={lastLat},{lastLng}&waypoints={stop1Lat},{stop1Lng}|{stop2Lat},{stop2Lng}|...&travelmode=transit`
- **Individual Stop ("Navigate Here"):**
  - Opens direct transit/walking directions from current location to `{stop.lat},{stop.lng}` in the user's selected map provider.

---

## 7. Local Deployment & Unattended Mac Setup

To run reliably on an unattended Apple Silicon Mac throughout a multi-day trip:

1. **Environment Configuration (`.env.local`):**
   - `ADMIN_PIN=<4-to-8-digit-pin>`
   - `SESSION_SECRET=<32-byte-hex-secret>`
   - `DATABASE_URL=./data/rumo.db`
   - `GEMINI_API_KEY=<api-key>` (or `AI_BASE_URL` for an OpenAI-compatible server)
2. **Process Management (`launchd` + `caffeinate`):**
   - **`com.rumo.web.plist`:** Runs `npm run start -- -H 0.0.0.0 -p 3000` inside `/Users/joasabino/Documents/Dev/rumo`, `RunAtLoad=true`, `KeepAlive=true`.
   - **`com.rumo.cloudflared.plist`:** Maintains the Cloudflare Tunnel to `127.0.0.1:3000`.
   - **`scripts/trip-mode.sh`:** Starts/verifies services, brings up the Cloudflare Tunnel, prints shareable URLs, and runs `caffeinate -dims` on AC power.

---

## 8. Release Roadmap (`0.1` → `1.0`)

### `0.1` · Foundation & Hardening *(Released)*
- Security hardening (`isSameOriginRequest`, `httpOnly` signed cookies, safe URLs, rate limits), unambiguous `A-Z0-9` invite codes (`/join/[code]`), mobile Web Share, and initial Vienna decoupling.

### `0.2` · Editorial Homepage & Journal Closure *(Released)*
- Editorial landing page, post-trip journal closure modal (`CloseTripModal`), public guide anonymization (hiding private accommodation, flights, names, and suggestions), place map links, and CLI showcase curation (`npm run feature-trip`).

### `0.3` · Guided Trip Creation & Full Decoupling *(In `develop`, ready for release)*
- Complete Vienna decoupling (`EDITORIAL_PLACEHOLDERS`, DB-backed `days.coverImageUrl` & `stops.transitHintPt/En`, removal of hardcoded `"16:04"` dusk fallback).
- Full-screen multi-step trip creation wizard (`/new`) informed by [PERSONAS.md](PERSONAS.md): MapLibre `flyTo` destination selector (locality-only geocoding + auto timezone + non-blocking cover photo), fixed & flexible dates (`dates_flexible`) with quick times or booking paste, experience styles + unified language-friendly wishlist input, AI neighborhood recommendations with interactive map & pre-filtered Booking/Airbnb/Google links, calibrated slow progress curve with delayed-response reassurance, and progressive first-draft generation + silent background photo enrichment.
- Trip deletion (`DELETE /api/trips/[slug]`) with orphan media-cache cleanup, `thumb.wikimedia.org` local caching fix, 100% same-origin protection across mutation endpoints, and network-first `sw.js` (`v8`).

### `0.4` · Full Multi-Trip Editing, Background Generation & PWA Push *(Next)*
- **Complete post-creation CRUD:** Add, edit, and delete stays (`stays`), manual transport legs (`transport_legs`), city passes (`pass_recommendations`, including AI pass evaluation for new cities), and local alerts (`trip_alerts`); edit trip metadata (title, fixed dates, traveler count, adding/removing days).
- **Resilient server-side background generation (Phase B):** Make `bootstrap-itinerary` asynchronous (`202 Accepted` + `ai_jobs` polling + `sessionStorage` resume) so locking the phone, switching apps, or refreshing never interrupts notebook generation; trigger `media/enrich` automatically server-side on completion.
- **PWA Push Notifications (Phase C):** Optional Web Push (`web-push` + VAPID keys + `push_subscriptions` table + `sw.js` `push`/`notificationclick` handlers) offering an explicit *"Avisar-me quando estiver pronto"* opt-in when running as an installed PWA.
- **Photo management & astronomical sunset:** Allow uploading/swapping trip cover, day covers, and stop photos; compute exact solar sunset locally from `(lat, lng, date)` for dated trips beyond Open-Meteo's 16-day forecast horizon.
- **Operational hygiene:** Automated SQLite backup script (`sqlite3 .backup`) and baseline automated tests (cost calculations, schedule resequencing, auth/security helpers, and core API smoke tests).

### `0.5` · Multi-City Journeys & Deeper Group Collaboration
- **Multi-city trips:** Ordered multi-destination selector in `/new` with night splits per city, per-day city/coordinate context (`days.cityName/centerLat/centerLng`) for daily weather & local search, and date-scoped active stay resolution in `TripWorkspace` / `TripMap`.
- **Per-trip traveler roster (`trip_travelers`):** Lightweight traveler list showing who joined and which pace (A/B) each friend prefers.
- **Offline polish:** Clean offline state for the map canvas (when external vector tiles are unreachable) and queued offline mutations for group votes/suggestions.

### `1.0` · Organizer Accounts & Subscription Plan
- Replace global `ADMIN_PIN` with proper user accounts (`users`, `trip_members`) and strict per-organizer isolation across private trips.
- Clean separation between free traveler/notebook access and the **Organizer plan** (advanced AI planning, multi-trip quotas, and group tools).
- Extensible multi-locale content storage beyond fixed `pt-PT`/`en` columns.
