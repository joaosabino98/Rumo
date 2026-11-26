# Rumo — Product & Technical Specification

**Rumo** is a bilingual (`pt-PT` and `en`), offline-capable Progressive Web App (PWA) for collaborative group trip planning and on-the-ground daily navigation. It combines deterministic spatial clustering and live weather data with a local Large Language Model (`Ternary-Bonsai-2.5-27B`) running on macOS, exposed securely over HTTPS via Tailscale Funnel.

---

## 1. Core Capabilities

1. **Trip Configuration & Logistics**
   - Captures group size, arrival/departure windows (entered directly as dates/times, flight numbers, or parsed from raw booking text via the local LLM), and accommodation details (`Stay`).
   - Uses the accommodation address as the daily departure and return anchor, factoring in check-in mode and arrival/departure luggage logistics.
2. **Place Collection & Real-Time AI Discovery**
   - **Manual & Batch Entry:** Organizers search places via live geocoding autocomplete (Photon / OpenStreetMap) or paste multi-line lists of places with custom notes and constraints.
   - **Real-Time AI Discovery:** Organizers query the backend in natural language during initial planning or on an active itinerary (for example, *"historic palaces with royal carriages"* or *"warm traditional cafés near afternoon stops"*). The backend queries Bonsai 2.5 27B, verifies every candidate via Photon geocoding for valid coordinates, calculates proximity to existing day clusters, and returns actionable cards indicating the best-fit day/cluster with a one-tap **Add to Day** button.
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
7. **Bilingual Experience (`pt-PT` & `en`)**
   - Supports **European Portuguese (`pt-PT`)** and **English (`en`)** across the entire UI and AI-generated content.
   - Preserves authentic local spelling for venue names, squares, and transit stations so labels match physical street signage at the destination.
8. **Offline-First PWA**
   - Installs to iOS and Android home screens via Web App Manifest and caches the application shell plus the latest synced trip and weather payloads in IndexedDB / Cache Storage for instant underground or airplane access.

---

## 2. Visual Design System

Rumo's visual identity draws inspiration from **European railway departure boards and modern alpine cartography**: crisp structural rules, high-contrast legibility outdoors, expressive editorial headings, tabular numerals, and vibrant transit-line colors that carry semantic meaning across both the timeline and map.

### Color Palette

| Token | Hex | Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F6F7F9` | Crisp snow-white page background for high outdoor legibility |
| `--bg-surface` | `#FFFFFF` | Primary card, sheet, and modal surface |
| `--border-hairline` | `#E2E6EE` | Structural dividers, card borders, and timeline rails |
| `--ink-primary` | `#0F172A` | Deep night-rail ink for headings, stop titles, and times |
| `--ink-secondary` | `#475569` | Supporting descriptions, addresses, and transit metadata |
| `--cluster-line-1` | `#E11D48` | Day 1 / Cluster A accent (Signal Crimson) |
| `--cluster-line-2` | `#059669` | Day 2 / Cluster B accent (Emerald Line) |
| `--cluster-line-3` | `#7C3AED` | Day 3 / Cluster C accent (Violet Line) |
| `--cluster-line-4` | `#D97706` | Day 4 / Cluster D accent (Amber Signal) |
| `--cluster-line-5` | `#0284C7` | Day 5 / Cluster E accent (Danube Blue) |

### Typography

- **Display & Headings (`Bricolage Grotesque`):** Used for trip titles, destination headers, day titles, and stop names.
- **Interface & Timetables (`Schibsted Grotesk`):** Used for body copy, transit instructions, badges, and numerical data with `font-variant-numeric: tabular-nums` enforced on timestamps (`09:30`), flight codes (`FR 9705`), durations, prices, and temperatures (`-3 °C`).
- **Copy & Iconography Rules:**
  - Sentence case across buttons, tabs, and badges; active-voice verbs on all controls (*"Start day"*, *"Add to Day 2"*, *"Lock time"*).
  - Line-art SVG icons (Lucide / custom transit glyphs) across the entire interface—weather states, transport modes, lock indicators, and upvote controls use crisp vector icons and typographic counters rather than emojis.
  - Line lengths capped below 75 characters for effortless scanning.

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
- **Local AI Engine:**
  - **Runtime:** `/Users/joasabino/.local/bin/bonsai-serve` (`llama-server` serving `Ternary-Bonsai-2.5-27B-PQ2_0-mtp` on `127.0.0.1:8080` with `BONSAI_CTX=32768` and `-np 1`).
  - **Queue & Structured Output:** Because `bonsai-serve` runs a single parallel slot (`-np 1`), Rumo routes all LLM calls through an in-process **FIFO execution queue** (`concurrency = 1`) using OpenAI-compatible `/v1/chat/completions` with strict `json_schema` response formatting, explicit `max_tokens` caps, and live status polling/SSE so clients always see queue progress.

---

## 4. Data Model (SQLite / Drizzle)

- **`trips`**: `id`, `slug` (unguessable share slug, e.g. `dest-2026-x9k2`), `title`, `destinationName`, `centerLat`, `centerLng`, `countryCode`, `timezone`, `travelerCount`, `startDate`, `endDate`, `defaultLocale` (`pt-PT` | `en`), `organizerPinHash` (optional per-trip PIN), `createdAt`, `updatedAt`.
- **`stays`**: `id`, `tripId`, `name`, `address`, `lat`, `lng`, `checkInNote`, `luggageStrategyNote`, `startDate`, `endDate`.
- **`transport_legs`**: `id`, `tripId`, `direction` (`arrival` | `departure`), `mode` (`flight` | `train` | `bus` | `other`), `code` (e.g. flight number), `departureTime`, `arrivalTime`, `terminalOrStation`, `transferSummaryPt`, `transferSummaryEn`.
- **`days`**: `id`, `tripId`, `dayIndex`, `date` (`YYYY-MM-DD`), `titlePt`, `titleEn`, `themeColorHex`, `summaryPt`, `summaryEn`.
- **`clusters`**: `id`, `tripId`, `dayId`, `namePt`, `nameEn`, `colorHex`, `transitHintPt`, `transitHintEn`, `centroidLat`, `centroidLng`.
- **`stops`**: `id`, `tripId`, `dayId` (nullable if in candidate pool), `clusterId`, `sortOrder`, `name`, `category` (`museum` | `palace` | `market` | `church` | `park` | `food` | `shop` | `event` | `transit` | `stay`), `address`, `lat`, `lng`, `plannedStart` (`HH:MM`), `plannedEnd` (`HH:MM`), `durationMinutes`, `isLocked` (boolean), `isIndoor` (boolean), `bookingStatus` (`required_online` | `recommended_online` | `on_site` | `free`), `priceInfoPt`, `priceInfoEn`, `openingHoursNotePt`, `openingHoursNoteEn`, `notesPt`, `notesEn`, `externalUrl`, `source` (`user` | `ai_recommended` | `group_suggestion`).
- **`pass_recommendations`**: `id`, `tripId`, `name`, `priceEur`, `verdict` (`recommended` | `conditional` | `skip`), `CoverageSummaryPt`, `CoverageSummaryEn`, `mathBreakdownPt`, `mathBreakdownEn`.
- **`trip_alerts`**: `id`, `tripId`, `dayId` (nullable for trip-wide alerts), `severity` (`critical` | `warning` | `tip`), `category` (`transit` | `closure` | `weather` | `booking`), `titlePt`, `titleEn`, `bodyPt`, `bodyEn`.
- **`group_suggestions`**: `id`, `tripId`, `placeName`, `address`, `lat`, `lng`, `authorName`, `authorInitials`, `note`, `status` (`open` | `approved` | `archived`), `suggestedDayId`, `createdAt`.
- **`suggestion_votes`**: `id`, `suggestionId`, `voterToken` (device UUID), `voterName`, `voterInitials`, `createdAt` (unique on `suggestionId + voterToken`).
- **`weather_cache`**: `tripId`, `date`, `hourlyJson`, `sunrise`, `sunset`, `tempMin`, `tempMax`, `precipProbMax`, `weatherCode`, `fetchedAt`.
- **`ai_jobs`**: `id`, `tripId`, `jobType` (`full_plan` | `reoptimize_day` | `discover_places` | `parse_flight`), `status` (`queued` | `running` | `completed` | `failed`), `inputJson`, `resultJson`, `error`, `createdAt`, `completedAt`.

---

## 5. AI Workflows (`Ternary-Bonsai-2.5-27B`)

All AI endpoints require a valid Organizer session cookie (unlocked via `ADMIN_PIN` or the trip's `organizerPin`).

1. **Real-Time Place Discovery (`POST /api/trips/[slug]/ai/discover`)**
   - **Input:** Natural-language prompt (e.g., *"palaces with royal carriages"*), active `locale`, trip destination coordinates, and existing stop names (to prevent duplicates).
   - **Process:**
     1. Bonsai generates 3–5 structured candidates (`name`, `searchQuery`, `category`, `isIndoor`, `estimatedDurationMinutes`, `whyItFits`, `ticketTip`).
     2. Backend queries Photon within a bounding box around the destination for each candidate, keeping verified matches with real `(lat, lng)` coordinates.
     3. Backend calculates Haversine/walking distance from each verified candidate to every existing day's cluster centroids and Stay, tagging the closest match (e.g., *"Best fit: Day 2 · Cluster West (350m away)"*).
   - **Output:** Verified candidate cards ready for one-tap insertion into the suggested day or candidate pool.

2. **Single-Day Re-optimization (`POST /api/trips/[slug]/ai/reoptimize-day`)**
   - **Input:** Selected `dayId`, list of stops on that day (marking `isLocked: true` stops as immovable constraints), day weather forecast + sunset time, weekday name, and Stay coordinates.
   - **Process:** Bonsai re-sequences unlocked stops to minimize backtracking, respects opening windows and dusk transitions, updates `plannedStart`/`plannedEnd`, and flags any scheduling conflicts.

3. **Full Trip Plan Generation (`POST /api/trips/[slug]/ai/generate-plan`)**
   - **Input:** Traveler count, arrival/departure legs, Stay coordinates, candidate stops + user notes, Open-Meteo multi-day forecast, and pre-computed spatial K-Means clusters.
   - **Process:** Runs asynchronously via `ai_jobs` queue. Bonsai assigns clusters to days respecting weekday closures, proposes 3–6 high-value missing landmarks/markets nearby, generates pass comparisons, creates logistics/weather alerts, and outputs bilingual (`pt-PT` and `en`) summaries.

4. **Flight / Booking Text Parser (`POST /api/ai/parse-logistics`)**
   - Extracts flight codes, departure/arrival timestamps, and terminals from pasted confirmation text into structured `transport_legs` fields.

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

## 7. Local Deployment & Unattended Mac Mini Setup

To run reliably on an unattended Apple Silicon Mac Mini (16 GB unified memory) throughout a multi-day trip:

1. **Environment Configuration (`.env.local`):**
   - `ADMIN_PIN=<4-to-8-digit-pin>`
   - `SESSION_SECRET=<32-byte-hex-secret>`
   - `BONSAI_BASE_URL=http://127.0.0.1:8080/v1`
   - `DATABASE_URL=./data/rumo.db`
2. **Process Management (`launchd` + `caffeinate`):**
   - **`com.rumo.bonsai.plist`:** Runs `/Users/joasabino/.local/bin/bonsai-serve` with `BONSAI_PORT=8080` and `BONSAI_CTX=32768`, `RunAtLoad=true`, `KeepAlive=true`.
   - **`com.rumo.web.plist`:** Runs `npm run start -- -H 127.0.0.1 -p 3000` inside `/Users/joasabino/Documents/Dev/rumo`, `RunAtLoad=true`, `KeepAlive=true`.
   - **`scripts/trip-mode.sh`:** Starts/verifies both `launchd` services, enables `tailscale funnel --bg 3000`, prints the permanent `https://<hostname>.<tailnet>.ts.net` share URL, and launches `caffeinate -dims` so the Mac Mini stays awake while plugged into AC power.
   - **macOS Power Settings Checklist:** Enable *"Prevent automatic sleeping when the display is off"* and *"Start up automatically after a power failure"* in System Settings → Energy.

---

## 8. Implementation Milestones

1. **Phase 1 — Foundation & Design Tokens:** Initialize Next.js (TypeScript, Tailwind CSS), configure `Bricolage Grotesque` + `Schibsted Grotesk` fonts, define CSS custom properties, set up bilingual `pt-PT` / `en` dictionaries, and configure SQLite + Drizzle schema with seed runner (loading initial trip data from standalone seed files such as `VIENNA_2026.md`).
2. **Phase 2 — Core Read/Offline Itinerary & Interactive Map:** Build the shareable `/t/[slug]` view, departure-board day tabs, collapsible/split `MapLibre GL` vector map with color-coded cluster lines and synchronized stop cards, Apple/Google Maps deep-link bar, Pass comparison drawer, Alerts banner, and PWA Service Worker + IndexedDB offline cache.
3. **Phase 3 — Group Suggestions & Organizer Mode:** Implement PIN authentication (`ADMIN_PIN` + per-trip PIN), inline stop editing/locking, Photon place autocomplete + batch import, and the Group Suggestions Board with typographic initials upvoting and one-tap organizer approval.
4. **Phase 4 — Bonsai 2.5 27B AI Integration & Open-Meteo:** Implement the single-concurrency FIFO LLM queue, real-time natural-language Place Discovery with Photon coordinate verification and cluster-fit badges, single-day AI re-optimization, full trip plan generator, flight text parser, and 2-hour Open-Meteo weather sync.
5. **Phase 5 — Production Hardening & Tailscale Funnel:** Build production bundle, verify mobile/desktop layouts and offline airplane-mode behavior, generate `launchd` plists and `scripts/trip-mode.sh`, and verify live HTTPS access via Tailscale Funnel.
