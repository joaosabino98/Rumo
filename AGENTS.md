# Rumo — Agent & Contributor Guide

## 1. Project Scope & Purpose

**Rumo** is a multi-trip, destination-agnostic, offline-capable collaborative travel companion (Next.js App Router, React 19, TypeScript, Tailwind CSS v4, SQLite + Drizzle ORM, MapLibre GL).

It exists to **enhance the live travelling experience** for small groups—helping friends anticipate a trip together, choose their pace, navigate between neighborhoods effortlessly, vote on ideas, and compare passes—**not** to act as an administrative dashboard, spreadsheet, or control panel.

---

## 2. Aesthetic & Experience Philosophy

Every screen, interaction, and line of copy must uphold four core design principles:

1. **Editorial Travel Journal, Never a Dashboard**
   - Frame days as illustrated chapters and places as tactile vignettes, not data rows, KPI widgets, or dense control toolbars.
   - Never surface system health indicators, queue counters, sync diagnostics, model names, ports, or internal terminology in the UI (see [.agents/rules/ui-language.md](.agents/rules/ui-language.md)).
2. **Full-Bleed Photography & Warm Archival Surfaces**
   - Lead key moments (trip covers, day chapters, onboarding choices, highlight stops) with full-bleed photography, subtle dark dusk gradients, and focal-point framing.
   - Pair photography with warm paper and stone surfaces (`--bg-canvas: #FAF8F5`, `--bg-stone: #F1ECE3`, `--bg-surface: #FFFFFF`, `--bg-night: #101826`) and purposeful editorial accents (`--accent-garnet: #8E1B2E`, `--accent-brass: #A67C2E`, plus per-day route colors).
   - Use **Newsreader** (`--font-display`) for expressive headings and **Schibsted Grotesk** (`--font-sans`) with `tabular-nums` for times, prices, temperatures, and transit cues.
3. **Fluid Motion & Premium Tactile Feel**
   - Use deliberate, unhurried transitions: gentle hero image settles, subtle photographic hover zoom, smooth sheet/card reveals, and crisp frosted-glass pills (`backdrop-blur-md`).
   - Always respect `prefers-reduced-motion`.
4. **Simple, Clear Messages — No Walls of Text**
   - Travelers read Rumo while walking in the cold, boarding a train, or chatting with friends. Avoid extensive text descriptions, long-winded subtitles, and repetitive helper disclaimers.
   - Prefer short, direct, evocative phrases. If a badge, price pill, or map pin already communicates a fact, do not repeat it in a prose paragraph next to it.

---

## 3. Core Architectural Invariants

- **Destination- & Trip-Agnostic Components:** UI components, navigation helpers, and AI workflows must be driven by trip database records. Bundled seed trips (such as `viena-2026` in `src/db/seed.ts` and `public/images/vienna/`) are trip data, never hardcoded global defaults for other destinations.
- **Authentic Local Signage & Clean Localization:** Keep UI strings concise and destination-neutral in `src/lib/i18n.ts` (`pt-PT` and `en`), while preserving authentic local names for streets, monuments, and stations so they match real-world street signs.
- **Provider-Agnostic AI (`src/lib/ai.ts`):** All AI features (`discover_places`, `reoptimize_day`, `generate_plan`, `parse_logistics`) run through `src/lib/ai.ts`, supporting both Gemini Interactions API (`GEMINI_API_KEY`) and OpenAI-compatible endpoints (`AI_BASE_URL`).
- **Offline Reliability:** Keep core itinerary reading, daily navigation links, and cached trip state working cleanly offline via `src/lib/offline-db.ts` and `public/sw.js`.

---

## 4. Branch, Environment & Version Release Workflow

- **`main` (Production):** Root workspace (`/Users/joasabino/Documents/Dev/rumo`). Powers the live deployment (`port 3000`, `data/rumo.db`, Cloudflare Tunnel). Keep `main` stable, clean, and production-ready at all times—never develop directly on `main`.
- **`develop` (Ongoing Development):** Isolated worktree at `.worktrees/develop` with its own local SQLite database (`data/rumo.db`) and local dev port (`3001`).

### Release & Approval Flow

1. **Implement in `.worktrees/develop`:** All new features, fixes, schema migrations, and UI changes happen on `develop` inside `.worktrees/develop`.
2. **Verify in `develop`:** Run `npm run typecheck` and `npm run build` inside `.worktrees/develop`.
3. **Provide Localhost Command for Testing:** Give the user the command to run `.worktrees/develop` locally (e.g. `cd .worktrees/develop && npm run dev -- -p 3001`) so the user can test on `http://127.0.0.1:3001` and request refinements before release.
4. **Wait for Explicit Approval:** Do **not** merge into `main`, tag, or deploy until the user has tested and approved the changes.
5. **Commit, Merge, Tag & Push Release:** Once approved:
   - Commit all verified changes on `develop`.
   - Fast-forward merge `develop` into `main` in the root repository.
   - Create an annotated version tag on `main` (e.g. `git tag -a 0.2 -m "..."`, incrementing `0.1` → `0.2` → `0.3` → `1.0`).
   - Push `main`, `develop`, and the new release tag to `origin` (`git push origin main develop <tag>`).
6. **Build & Deploy Production:** Run `npm run build` in the root repository (`main`), restart the production web server on port `3000` (behind `com.rumo.cloudflared`), and verify live HTTP health on `http://127.0.0.1:3000/`.

---

## 5. Engineering Philosophy & Simplicity

- **Prefer Elegant Solutions:** Always strive for simple, clean, and maintainable implementations over heavy or over-engineered ones.
- **Flag Complexity Spikes Early:** If solving a problem requires a significant increase in complexity (in logic, state management, architecture, or UI), pause and raise the issue before implementing it—and proactively suggest simpler alternatives, whether by rethinking the **UX** or adjusting the underlying **logic**.
