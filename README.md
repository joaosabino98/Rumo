# Rumo

**Rumo** is a multi-trip, destination-agnostic, offline-capable Progressive Web App (PWA) designed as a shared travel journal and daily city companion for group trips.

Instead of treating a trip like a spreadsheet, Rumo presents each day as an illustrated chapter with editorial photography, daylight-to-dusk awareness, walking and public-transit connections, an interactive vector pocket atlas, a group wishlist board, and city pass comparisons.

---

## Architectural Principles

- **Generic Multi-Trip Platform (Never Single-Destination):** Rumo is built to host any number of past, active, and future trips across any city or country. The bundled `viena-2026` seed ([VIENNA_2026.md](VIENNA_2026.md), `src/db/seed.ts`, `public/images/vienna/`) is strictly one example trip dataset — UI components, media resolution, traveler rosters, sunset/weather banners, and pass breakdowns must always be driven by trip data rather than hardcoded destination copy or fallback Vienna photography.
- **Locale-Agnostic & Extensible Internationalization:** Interface strings and trip content must remain parameterized and destination-neutral rather than baking city names, venue title lookup tables, or fixed two-column locale assumptions into components. Authentic local venue and transit names are preserved to match street signage on the ground.
- **Model- & Runtime-Agnostic AI:** Place discovery, schedule optimization, and booking parsing run identically against cloud providers (such as **Gemini Neon** via the Gemini Interactions API) or any remote/local OpenAI-compatible server, without coupling the app to a specific machine or local daemon.
- **Human, Non-Technical UI Copy:** User-facing copy never exposes internal data structures, algorithms, model IDs, ports, or third-party infrastructure names (see [.agents/rules/ui-language.md](.agents/rules/ui-language.md)).
- **Editorial Experience Over Dashboard Clutter:** Rumo is designed to feel like an illustrated travel magazine in your pocket—full-bleed photography, fluid motion, tactile controls, and short, clear messages rather than dense descriptions or status widgets (see [AGENTS.md](AGENTS.md)).

---

## Highlights

- **Editorial Day Chapters & Sunset Awareness** — Full-bleed chapter headers, live weather and sunset times via Open-Meteo, and an explicit dusk transition marking evening markets and night installations.
- **Public Transit & Walkable Connections** — Automatically links consecutive stops on foot when under `1 km` and via public transit (metro, tram, train, or bus) for longer hops, with one-tap deep links to **Apple Maps** and **Google Maps**.
- **Interactive Vector Atlas** — Synchronized `MapLibre GL` map with Stay basecamp marker, color-coded daily route lines, and photographic stop preview cards.
- **Group Ideas & Voting** — Frictionless shared link (`/t/[slug]`) where travelers pick their name on their device to suggest places and vote on ideas with clean typographic initials.
- **Passes, Flights & Basecamp** — Side-by-side city pass math, flight/train transfer summaries, and check-in / arrival luggage notes.
- **Model-Agnostic Travel Assistant** — Supports natural-language place discovery, single-day schedule adjustments, full itinerary reorganization, and booking confirmation parsing on **Gemini Neon** (`gemini-4-neon` via `GEMINI_API_KEY`) or any cloud/local OpenAI-compatible endpoint (`AI_BASE_URL` / `AI_MODEL`).
- **Offline-First PWA** — Caches the app shell and latest synced trip payload in `IndexedDB` + `Cache Storage` for underground or airplane access.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, React 19, TypeScript)
- **Styling:** Tailwind CSS v4 (`Newsreader` + `Schibsted Grotesk`)
- **Database:** SQLite (`better-sqlite3`, WAL mode) + Drizzle ORM
- **Maps & Geocoding:** MapLibre GL JS (OpenFreeMap vector tiles) + Photon (OpenStreetMap)
- **Weather:** Open-Meteo Forecast API

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and set your organizer PIN and session secret:

```bash
cp .env.example .env.local
```

```ini
ADMIN_PIN=2026
SESSION_SECRET=replace-with-32-byte-hex-secret
DATABASE_URL=./data/rumo.db

# Cloud Gemini Neon (auto-selected when GEMINI_API_KEY is set)
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-4-neon

# Or any remote/local OpenAI-compatible endpoint:
# AI_PROVIDER=openai-compatible
# AI_BASE_URL=http://127.0.0.1:8080/v1
# AI_API_KEY=
# AI_MODEL=Ternary-Bonsai-2.5-27B
```

### 3. Seed sample trip data & run locally

The database schema and sample **Vienna · Advent 2026** (`viena-2026`) trip are created automatically on first boot when the database is empty, or manually via:

```bash
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or go directly to [http://localhost:3000/t/viena-2026](http://localhost:3000/t/viena-2026)).

### 4. Production build

```bash
npm run build
npm run start
```

---

## Project Structure

```text
├── public/
│   ├── images/vienna/      # Local editorial photography for offline & fast delivery
│   ├── manifest.json       # Web App Manifest
│   └── sw.js               # Offline-first Service Worker
├── src/
│   ├── app/                # Next.js App Router pages & REST API routes
│   ├── components/         # Editorial UI, Pocket Atlas, Group Board & Passes views
│   ├── db/                 # SQLite connection, Drizzle schema & Vienna 2026 seed
│   └── lib/                # Bilingual dictionary, transit/walk routing, geocoding & offline DB
└── VIENNA_2026.md          # Complete reference notes for the Vienna Advent 2026 trip
```
