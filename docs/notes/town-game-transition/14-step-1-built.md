# Step 1: one zoom — what is built

> Since 2026-12-26 the land comes from real measurements; see [21-the-real-earth.md](21-the-real-earth.md). What is said here about `survey-globe.ts` and the
> shape of the land is superseded.

- **Status:** Implemented behavior and verification results, 2026-12-25, in `main` since that night, with what came after it:
  camps, sights, empty lots, rings that fade (format 82) and real towns. It was made on the branch `procedural-world`.
- **Scope:** Step 1 ("one zoom") of [12-plan-central-america.md](12-plan-central-america.md) and
  [13-handoff-build-the-world.md](13-handoff-build-the-world.md), Parts A (A1–A7) and B (B1–B4,
  plus automated and browser-preview verification for B5).
- **Not tried yet:** live AI conversations through `npm run server:local` in the isolated desktop
  capture build, and running on macOS, Linux, Android, or iPhone.

## What is in force

1. **The land and globe grid (A1).** `ui/src/domain/world/land.ts` and `globe-grid.ts` port the
   sketch's procedural land, rivers, and 2,400×1,200 RGB grid, built into `ui/public/world/land.png`
   by `ui/tools/survey-globe.ts` (loaded via `<img>`, respecting Tauri's `connect-src` CSP, with no
   `DecompressionStream`).
2. **Places (A2).** `content/world/places.yaml` (42 Central America places + 76 global landing
   places) and `content/world/places-by-chance.yaml` (4,711 generated places), validated in Rust by
   `native/src/configuration/places.rs` with generated schemas in `content/rust-schemas/`.
3. **Languages on the globe (A3).** `content/world/tongues.yaml` (382 languages) with matching
   implementations in `native/src/configuration/tongues.rs` and `ui/src/domain/world/tongues.ts`,
   verified against a shared 200-point parity fixture (`ui/tests/fixtures/tongues-parity.json`).
4. **Ring rules (A4).** `native/src/world/ring.rs` owns great-circle distance, sight (`reach - 13.5 km`),
   connected rings (`(a + b) * 0.96`), hearts, and outermost-loss selection without splitting rings.
5. **Map pages, worker, and caught places (A5–A6).** `ui/src/features/world/overland/page.ts` paints
   168×128 tile pages as a generator; `page-worker.ts` runs it in a module Web Worker with automatic
   `paced()` main-thread fallback; `ui/src/features/world/art/snared.ts` and `sights.ts` draw caught
   places and sight markers.
6. **Save format 81 (B1).** `native/src/storage/schemas/overland.sql` and `migrations/v81_overland.{rs,sql}`
   add `villages.{kind, seed}`, `village_npcs.{look_json, voice, romanized_name}`, and append-only
   `place_marks` (`seen`, `told`, `planted`, `freed`, `lost`). Existing villages migrate as `seen`
   (oldest per learner as `heart = 1`) and `freed` when their square (`plaza`) is already open.
7. **Overland state and `enter_place` (B2).** `native/src/world/overland.rs` settles `place_marks`
   during `store::open_world`, exposes `OverlandSnapshot` on `WorldSnapshot`, adds `kind`, `seed`,
   `look`, and `timeZone` directly to `VillageView` (removing all six UI `regionOf` dependencies),
   and provides the `enter_place` command choosing `harbor-market`, `hillside-hamlet`, or
   `cozy-crossroads` from coastal/land hints.
8. **Question marks from conversations (B3).** `native/src/world/visits.rs` and
   `conversations/visit_prompt.rs` append a one-line prompt cue on a visit's goodbye turn naming the
   nearest unseen, untold place within 900 km. When `overland::settle` sees a finished visit, it
   records a `told` mark linked to that closing turn so `PlaceCard` shows the villager's actual
   message.
9. **Overland view in the app (A7, B4).** `WorldPage.tsx` replaces `GlobeScene` and `PostcardStrip`
   with `OverlandScene`, entering places via double-click, right-click, long press, Enter, or
   zooming past closest, and leaving villages via the road/Map button, Escape, or zooming out past
   the widest village zoom, bridged by a closing-circle transition (`Passage` in `circle` mode).
   All overland UI text is localized across all 8 interface locales (`english`, `spanish`, `arabic`,
   `mandarin`, `cantonese`, `french`, `german`, `portuguese`), and styles live in
   `ui/src/styles/features/world/overland.css`. Both `ui/tools/overland-preview.html` and
   `ui/tools/world-preview.html` remain playable.

## Verification

Verified on **Windows** (branch `procedural-world`, uncommitted Part B changes on top of committed
Part A + merges of `babel-brambles` and `main`):

- `npm run check:fast`: passed (Rust formatting, 8 locales / 2,003 messages / 0 removal candidates,
  diagnostic policy, 74 stylesheets, 20/20 validation tests).
- `npm run contracts:check && npm run content:check`: passed.
- `npm run build` (`tsc && vite build`): passed (including `page-worker` bundle).
- `cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings`: passed (0 warnings).
- Rust tests:
  - `storage::store::migrations::tests::world_game`: 10/10 passed (formats 45–81).
  - `world::`, `configuration::places`, `configuration::tongues`, `conversations::visit_prompt`:
    112/112 passed (1 server-dependent test ignored).
- UI tests (Vitest, 3 shards): 370/370 files, 3,101/3,101 tests passed (including `WorldPage.test.tsx`,
  `App.world.test.tsx`, `globe/engine.test.ts`, `ipc/world.test.ts`, and all overland/land/tongues/snared
  suites).
- Live browser check on Windows (`http://127.0.0.1:4179/tools/world-preview.html` and
  `?villages=oaxaca-valley`): verified globe render, landing into `Saint-Louis` through the closing
  circle into `TownScene`, leaving `Oaxaca Valley` back to the painted overland tile page, with 0
  console or page errors.

## Not tried yet

- Running the isolated Tauri desktop build with a live AI visit via `npm run server:local` (for a
  real end-to-end conversation producing a question mark from an LLM reply).
- macOS, Linux, Android, and iPhone builds (including Web Worker behavior on those WebViews).
- Step 2 (wilderness scenery, `plant_flag`, wild encounters, pushing toward question marks) and
  Steps 3–6.
