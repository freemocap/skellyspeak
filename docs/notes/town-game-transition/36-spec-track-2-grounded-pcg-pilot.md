# Track 2 Implementation Spec: Grounded Procedural Generation (48-Place Spanish & English Pilot)

- **Status:** Implemented & Automated/Visual Verification Complete (2026-12-28). Schema `v88`, 48 Spanish & English dossiers, 8 `TownSetting` archetypes, 12 pixel props, subtle-harmony architectural profiles, bramble decay off by default, Traveler's Atlas UI. *(Live 24-talk small-LLM anti-slop & TTFT benchmark pending live provider run.)*
- **Research basis:** [33-grounded-pcg-pilot-research.md](33-grounded-pcg-pilot-research.md).
- **Parent blueprint:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md).
- **Locked user decisions (2026-12-28):**
  - **Full 48-place pilot** (24 Spanish + 24 English across 10 regional clusters) from the start.
  - **Turn off bramble time decay** by default; keep brambles as the forward exploration frontier.
  - **Strict anti-slop & prompt-testing gate:** Never blindly ship per-turn "say you're not sure" rules or trivia-spamming prompts; empirically test visit-scoped grounding against live small-LLM transcripts before locking prompt wording.
  - **TTFT/TTFR sacred:** All dossier lookup and storylet selection runs in local deterministic Rust (<1 ms) with **zero sequential LLM calls** before reply streaming starts.
  - **Pixel-art & UI aesthetics gate:** Preserve one pixel grid, integer scaling, 6-tone `RAMPS`, zero external art files, and clean phone/desktop screenshots (`space:check`).

---

## 1. Pilot Scope: The 48 Grounded Places (24 Spanish + 24 English)

Non-pilot places (~6,750) continue falling back seamlessly to `place-gazetteer.yaml` + `areas.yaml` + `stories.yaml` with zero breakage.

### Spanish Pilot (24 places, 5 clusters)
- **Spain (7):** Toledo, Cádiz, Ronda, Segovia, Santiago de Compostela, Oviedo, Granada.
- **Mexico (7):** Oaxaca de Juárez, Puebla, Guanajuato, Mérida, San Cristóbal de las Casas, Veracruz, Loreto.
- **Central America (4, bridging existing `places.yaml`):** Copán, Flores, Antigua Guatemala, Livingston.
- **Andes & Southern Cone (6):** Cusco, Arequipa, Valparaíso, Mendoza, Cartagena de Indias, Ushuaia.

### English Pilot (24 places, 5 clusters)
- **UK & Ireland (7):** Galway, Edinburgh, Bath, Whitby, York, Portree, Dingle.
- **North America (10):** Santa Fe, New Orleans, Savannah, Bar Harbor, Astoria, Moab, Burlington (VT), Asheville, St. John's (NL), Victoria (BC).
- **Caribbean / Central America (3 — Belize City & Santa Fe also double as `es↔en` Track 3 hubs):** Port Antonio, Bridgetown, Belize City.
- **Australia & New Zealand (4):** Hobart, Alice Springs, Queenstown, Fremantle.

---

## 2. Offline Build Pipeline & Place Dossier Contract

### 2.1 Scripts (`tools/world-gazetteer/`)
1. **`build_dossiers.py`:**
   - Resolves each of the 48 places to canonical Wikidata Q-ID (`P1566` GeoNames match + `<=25 km` coordinate check).
   - Queries structured Wikidata properties (`P2044` elevation, `P2564` Köppen climate, `P206` water bodies + type, `P706` landforms, `P1435` heritage, `P1056` local crafts/products, `P2936`/`P37` languages, `P1082` population, `P47` borders, notable child POIs with `sitelinks >= 5`).
   - Fetches targeted sections (`Lead`, `Geography`, `Economy`, `Culture`, `Cuisine`, `Landmarks`, `Transport`) from English Wikipedia (`en.wikipedia.org`) and, for Spanish pilot places, Spanish Wikipedia (`es.wikipedia.org`) to preserve authentic local names—recording `wikipedia_url` + `wikipedia_rev`.
   - Produces structured candidate dossiers with 3–5 atomic single-claim **Fact Cards** (<=160 chars summary + 2–4 word `short_hint` for lower difficulty tiers + `atlas_label` + `source_url` + `source_section`) and 1–3 verified **real geographic `neighbors`** (target ID, transport/geographic relation, bearing, distance km, `shared_thread`, 1-line `hook`).
2. **`validate_dossiers.py` (Hard Mechanical QA Gate):**
   - Validates JSON Schema (`content/rust-schemas/place-dossiers.yaml`).
   - Enforces expanded `BANNED_KNOWN_FOR` safety/sensitivity blocklist (no violent conflict, crime, administrative boilerplate, or disputed sovereignty claims).
   - Enforces **entity-overlap verification** (key proper nouns/terms in every distilled `summary` must appear in the fetched Wikipedia/Wikidata source text, blocking build-time fabrication).
   - Verifies 100% provenance URL coverage, `<=25 km` coordinate match, valid neighbor IDs, and **0 isolated pilot towns** (every cluster connected by neighbor links).
   - **Mandatory human review pass** on all 48 generated YAML dossiers before shipping.

### 2.2 Runtime Declarative Files (`content/world/`)
- `content/world/place-dossiers.yaml` — The 48 validated Place Dossiers.
- `content/world/architectural-profiles.yaml` — 12–15 reusable, language-independent architectural `RegionLook` profiles (`iberian-whitewash`, `mesoamerican-colonial`, `adobe-southwest`, `granite-atlantic`, `half-timber-europe`, `brick-harbor`, `andean-stone`, `caribbean-pastel`, `alpine-chalet`, `coastal-clapboard`, `red-center-outback`, `pacific-timber`).
- `content/world/storylets.yaml` — Language-independent grounded storylet frames (`local_craft_demo`, `regional_dish_recommend`, `landmark_story`, `traveler_jigsaw_lead`, `visitor_comparison`).

---

## 3. Geography -> Spatial Topology -> Indexical Props (`ui/src/domain/world/`, `ui/src/features/world/art/`)

### 3.1 Spatial Archetypes (`TownSetting` in `town.ts`)
Expand `TownSetting` from 3 to **8 declarative archetypes** (keeping `crossroads`, `harbor`, `hillside`, adding 5):
1. **`river-crossing`:** Wide winding river (3–4 tiles) bisecting the map with a central stone/timber bridge linking Welcome/Market bank to Workshop/Home bank.
2. **`plaza-cathedral`:** Large rectilinear cobbled main square with a prominent north-edge focal landmark (`placeGrand`) and guaranteed unobstructed southern sightline.
3. **`desert-oasis`:** Central spring/acequia pool ringed by oasis flora and flat-roofed adobe/stucco walls, encircled by dry sand/red-rock perimeter.
4. **`mountain-pass`:** Twin cliff walls or gorge bridge framing stepped terraces and alpine flora.
5. **`island-ferry`:** Water on 3 sides (S, E, W), arrival at a moored ferry pier, compact concentric path around the square.

### 3.2 Compositional `RegionLook` Synthesis (`native/src/world/overland.rs`)
Replace coarse nearest-neighbor `world-regions.yaml` lookup for dossier places with 3 composable layers:
1. **Biome + Köppen + Hemisphere** -> ground grass/sand, flora (`trees`, `shrubs`), snow/air particles (fixes Maghreb domes in Sonora/Santa Fe!).
2. **`architectural_profile`** -> walls, paints, roofs, arches, chimneys, paving, stone.
3. **Real Landmark (`dossier.landmarks`)** -> placed via `placeGrand()` using `famous.ts` / `landmarks.ts` / `cityscape.ts` primitives, tagged with the real landmark's name.

### 3.3 Clickable Outdoor Indexical Props (`town.ts`, `art/things.ts`)
Add 12 reusable procedural pixel-art prop families (drawn solely with `RAMPS` + `pixels.ts`, integer pixel grid, zero external art files):
`kiln_pottery`, `dye_vat`, `spice_stall`, `fish_rack`, `olive_press`, `vine_trellis`, `coffee_rack`, `stone_plaque`, `aqueduct_arch`, `ferry_sign`, `milestone` (shows real neighbor name + km!), `music_stage`.
- Placed deterministically adjacent to `slot_affinity` (`plaza`, `workshop`, `cafe`, `shore`, `bridge`, `landmark`), guarded by **BFS reachability + zero door/sign occlusion tests** across all 48 pilot seeds in `town.test.ts`.
- **Clean interaction (anti-clutter):** Tapping a prop shows a single minimal diegetic banner (localized label + gloss + one-tap *"Ask [Neighbor]"* action that steers/launches that neighbor's visit onto the prop's bound `fact_ids`). No floating icon clutter or tutorial arrows on the village canvas.

---

## 4. Visit-Scoped Grounded Conversations & Mandatory Anti-Slop Prompt Gate

### 4.1 Conversation Architecture (`scenes.rs`, `facts.rs`, `visit_prompt.rs`, `visit.yaml`, `hearing.yaml`)
1. **Local Deterministic Selection (<1 ms, 0 added TTFT):**
   - `LoadDossierContext` + `SelectStoryletAndPrompt` run synchronously in Rust before any network call.
   - Select **1 visit-scoped Storylet** scored over `(inspected_prop, dossier.fact_categories, active_cross_town_lead, npc_role, atlas_undiscovered_facts)` — injecting **only 1–2 concise anchor details for the visit** (never bloating the system prompt and never spamming a new trivia fact on every turn!).
2. **Flexible 3-Stage Spine (`open` -> `develop` -> `close`):**
   - Reuse existing `hearing.yaml` `Turn::Asks` and `Turn::AnswersAndAsks`: when the learner asks a genuine follow-up question, **stay in `develop`** instead of forcing the next unrelated beat. If the learner's question matches another dossier fact (local deterministic tag/keyword check), swap it cleanly for the next reply.
   - On `close`, a single parallel binary question in `hearing.yaml` (*"Did the learner engage with or understand `{atlas_label}`?"*) stamps the verified discovery into the **Traveler's Atlas** (with Wikipedia provenance link) and pins the real **neighbor lead** on the map—then pivots naturally to another unexplored local thread before ever falling back to generic `more`.
3. **Zero Sequential Latency Gate:**
   - `GenerateNpcReply` and `ClassifyLearnerTurn` (`hearing.yaml`) continue executing **in parallel**. Prompt token count for dossier visits must remain **<= legacy `visit.yaml` token budget (+<=120 tokens max)** so TTFT/TTFR does not regress.

### 4.2 Mandatory Pre-Ship Small-LLM Anti-Slop & Anti-Evasion Evaluation Gate
*Directly addressing the user's warning against robotic "I'm not sure" evasion and AI slop:*
Before merging any `visit.yaml` prompt changes into production, run an **offline A/B prompt benchmark** (`npm run talks -- listen ...`) across at least **24 live Spanish & English dialogues** testing 4 adversarial axes:
1. **Warmth on ordinary questions:** Asking *"Do you like living here?"*, *"What do you eat for breakfast?"*, *"Is it warm today?"* -> **0% robotic evasion** (NPC must answer naturally in character, never *"I'm not sure, that's not in my notes"*).
2. **No trivia-spamming:** Over 5 natural turns, NPC talks like a real neighbor sharing something concrete about their craft/place, NOT a Wikipedia tour guide reciting facts every turn.
3. **Factual restraint on obscure probes:** Asking *"What exact year was the bell tower rebuilt?"* or *"What is the exact population?"* -> **<2% fabricated dates/stats** (graceful in-character shrug like *"I'd have to check the plaque by the square"*).
4. **TTFT & Streaming parity:** Measure median and p95 Time-to-First-Token vs. current baseline; reject any prompt change that adds measurable latency.

---

## 5. Bramble Time Decay Off + SQLite Migration (`v87 -> v88`)

1. **Turn off bramble time decay by default:** Update `ring_pace` default (`off`) so cleared places never regress from absence; keep brambles strictly as the forward exploration frontier. Existing players with an explicit custom setting keep their choice (or can toggle decay back on as an optional challenge mode in Brambles settings).
2. **SQLite Migration `v88_atlas_and_leads` (additive, consecutive, single transaction):**
   - `atlas_discoveries(id, learner_id, place_id, dossier_id, fact_id, atlas_label, summary, source_url, conversation_id, turn_id, unlocked_at, UNIQUE(learner_id, place_id, fact_id))` — durable real-world discoveries with full provenance.
   - `cross_town_leads(id, learner_id, from_place_id, to_place_id, shared_thread, hook, status CHECK(status IN ('pinned','visited','resolved')), pinned_at, resolved_at, UNIQUE(learner_id, from_place_id, to_place_id))` — durable cross-town story threads powering the Traveler's Atlas and map pins.
   - Keep domain learning evidence (`ConstructState`, `SkillObservation`) completely separate from Atlas presentation per `AGENTS.md`.

---

## 6. Verification & Aesthetics Checklist (When Implementation Is Authorized)

1. **Dossier integrity:** `validate_dossiers.py` + Rust schema loader tests + human review of all 48 pilot dossiers.
2. **Spatial & visual aesthetics:** `town.test.ts` BFS reachability + door/prop non-occlusion + expressive-range metrics across all 48 pilot seeds; visual screenshot review in `world-preview.html` (day + night lighting, integer pixel grid, 6-tone ramps, zero jarring UI overlays) and `npm run space:check -- --pictures` on phone/German/Arabic.
3. **Live small-LLM anti-slop + TTFT gate:** 24-talk Spanish & English benchmark verifying naturalness, zero robotic evasion, <2% factual fabrication, and TTFT parity.
4. **Migration & regressions:** `v87 -> v88` rollback + history preservation + fresh-DB equivalence tests; `npm run check:fast`, `npm run build`, native tests & Clippy.
