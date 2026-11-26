# Rumo

**Rumo** is a bilingual (`pt-PT` / `en`), offline-capable Progressive Web App (PWA) designed as a shared travel journal and daily city companion for group trips.

Instead of treating a trip like a spreadsheet, Rumo presents each day as an illustrated chapter with editorial photography, daylight-to-dusk awareness, walking and public-transit connections, an interactive vector pocket atlas, a group wishlist board, and city pass comparisons.

---

## Highlights

- **Editorial Day Chapters & Sunset Awareness** — Full-bleed chapter headers, live weather and sunset times via Open-Meteo, and an explicit dusk transition marking evening markets and night installations.
- **Public Transit & Walkable Connections** — Automatically links consecutive stops on foot when under `1 km` and via public transit (metro, tram, train, or bus) for longer hops, with one-tap deep links to **Apple Maps** and **Google Maps**.
- **Interactive Vector Atlas** — Synchronized `MapLibre GL` map with Stay basecamp marker, color-coded daily route lines, and photographic stop preview cards.
- **Group Ideas & Voting** — Frictionless shared link (`/t/[slug]`) where travelers pick their name on their device to suggest places and vote on ideas with clean typographic initials.
- **Passes, Flights & Basecamp** — Side-by-side city pass math, flight/train transfer summaries, and check-in / arrival luggage notes.
- **Optional Local LLM Assistant** — Supports natural-language place discovery, single-day schedule adjustments, and booking confirmation parsing when paired with an OpenAI-compatible local server (`BONSAI_BASE_URL`).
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
BONSAI_BASE_URL=http://127.0.0.1:8080/v1
DATABASE_URL=./data/rumo.db
```

### 3. Seed initial trip data & run locally

The database schema and initial **Vienna · Advent 2026** (`viena-2026`) itinerary are created automatically on first boot, or manually via:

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
