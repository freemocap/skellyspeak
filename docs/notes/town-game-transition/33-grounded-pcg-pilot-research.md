# Track 2 Research Pack: Grounded Procedural Generation (Geography, Space & Conversations — Spanish & English Pilot)

- **Status:** Research synthesis, codebase audit, and architecture proposal (2026-12-28). **No code changes authorized yet.**
- **Part of:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md) (Track 2 / Pillar 1).
- **Follows:** [30-motivation-return-and-meaningful-play-research.md](30-motivation-return-and-meaningful-play-research.md).

---

## 1. Codebase Audit (Implemented Behavior Today)

### 1.1 Offline Data Pipeline (`tools/world-gazetteer/`)

| Script | Inputs | Output | Kept Today | Discarded / Missing |
| --- | --- | --- | --- | --- |
| `fetch_places.py` | GeoNames `cities5000.zip`, `admin1CodesASCII.txt`, `countryInfo.txt`; 20 Wikidata SPARQL class queries (`Q46169` parks, `Q9259` UNESCO WHS, `Q8072` volcanoes, `Q23413` castles, `Q44613` monasteries, `Q839954` archaeological sites, etc.); English Wikipedia `exintro` (`exchars=900` / `1400`). | Raw JSON for offline distillation. | `matched_name`, `country`, `admin1`, `population`, `matched_lat/lon`, `distance_km`, `source`, `wikipedia_title`, `wikipedia_url`, `extract`. | **Almost all structured Wikidata knowledge is discarded:** SPARQL selects only `?coord ?article ?sitelinks` (no elevation, water bodies, climate, heritage status, local products/crafts, languages, or neighboring places). Wikipedia pulls only the 900-char intro and drops `Geography`, `Culture`, `Economy`, `Cuisine`, `Landmarks`, and `Transport`. |
| `validate_and_export.py` | Distilled JSON + `places-by-chance.yaml`. | `content/world/place-gazetteer.yaml` (**6,794** entries: 4,559 with `known_for`, 4,428 with `wikipedia_url`). | `id`, `name`, `known_for` (<=120 chars), `who`, `source`, `wikipedia_url`. | **Safety/quality gates to preserve:** `is_state_or_admin_article()`, `page_matches_city()` (<=85 km coordinate verification blocking homonyms), `BANNED_KNOWN_FOR` (blocks administrative boilerplate + violent/traumatic terms), `LEADING_FILLER`, and `quality == "thin"` clearing. |
| `build_cities.py` | `cities-1..5.txt`, `stations.txt`, GeoNames `cities15000.zip`, `ui/public/world/land.png`. | `content/world/cities.yaml` (**803** cities) + Antarctica in `tongues.yaml`. | `id`, `name`, `own`, `lat/lon`, `people`, `capital`, `land`, `icon`, `known_for`, `who`. | Still compressed to a single `known_for` string + single `who` string; no landmarks, dishes, neighbors, or structured physical traits. |
| `add_people.py` | GeoNames `cities15000.zip` + `place-gazetteer.yaml`. | Adds `people` (thousands). | Population (used for map sizing & `metropolis`/`city`/`town` tag thresholds). | Elevation, feature code, timezone, endonyms. |

### 1.2 World Content & Spatial Rendering (`content/world/`, `ui/src/domain/world/`, `ui/src/features/world/art/`)

**Strong existing foundations to preserve:**
- **Zero-external-art-files procedural pixel-art engine:** `palette.ts` (hue-shifted 6-tone `RAMPS`), `buildings.ts` (wall material, roof style, arches, chimneys, tiers 1–3), `cityscape.ts` (16 monument silhouettes), `landmarks.ts` (37 parametric pixel landmarks), `famous.ts` (56 iconic world monuments), and `grand.ts` (`placeGrand` slots a famous monument into a town without blocking doors).
- **Interactive prop precedent (`interior.ts`):** Rooms already define clickable `Named` hotspots (`id`, bounding box, `stop` tile) converted into walkable `Plot` targets.
- **Terrain-driven wilderness (`wild.ts`):** `layWild` already consumes globe-grid signals (`kind`, `high`, `sea`, `river`, `west`) to carve cliffs, winding rivers, ponds, coastlines, and biome-matched flora.

**Why towns still feel uniform ("10,000 bowls of oatmeal"):**
1. **`layTown()` (`ui/src/domain/world/town.ts`) ignores real local terrain:** `TownPlan` takes only `{ setting: 'crossroads' | 'harbor' | 'hillside', slots, seed, grand }`. Every `crossroads` town gets the same 40×30 grid and fixed stream at `W - 2.6`; every `harbor` gets water along the southern 5.6 rows; every `hillside` gets a horizontal cliff across row ~10.
2. **`choose_template()` (`native/src/world/overland.rs`) collapses Earth into 3 buckets:** coastal -> `harbor-market`, rock/snowcap/volcano -> `hillside-hamlet`, everything else -> `cozy-crossroads`. A desert oasis, a river bridge town, a walled cathedral town, and an island ferry port all look like `cozy-crossroads`.
3. **`look_for_place()` (`overland.rs`) uses nearest-neighbor lookup across 47 regions** (with only Desert -> `maghreb-oasis` and Ice/Tundra/Taiga -> `bavaria-alpine`), giving Mexican/US Southwest deserts Maghreb domes.
4. **Outdoor props in `town.ts` are role-bound, not place-bound:** Only wells, fountains, boards, woodpiles, and generic café tables exist outdoors. Nothing outdoors signals a real craft, dish, or landmark, and nothing outdoors can be clicked to start a grounded conversation.

### 1.3 Prompt Assembly & Conversation Loop (`scenes.rs`, `here.rs`, `facts.rs`, `visit.yaml`, `hearing.yaml`)

1. **Geography is explicitly relegated to passive wallpaper:** `content/prompts/conversation/visit.yaml` instructs the NPC: *"The time of day, your work and what this village is known for make your words fit the place. Use them where they belong to what you are talking about, and never as a subject of their own."*
2. **Rigid linear beat cursor fights learner curiosity:** `Playing::step()` advances linearly through `scene.beats[0..N]` whenever `goes_on()` holds. Even though `hearing.yaml` already classifies `Turn::Asks` and `Turn::AnswersAndAsks`, asking a curious question about the place still forces the NPC to append the next unrelated scripted beat (`arrive-tea`, `arrive-soup`, door color).
3. **Exhausting 4 beats dumps every town into identical small talk:** `stories.yaml` explicitly notes that `then` (7 questions) and `more` (19 questions) must not depend on the place, weather, or person. After 4 turns, Toledo, Oaxaca, Galway, and Santa Fe all ask if you like ice cream or have a cat.
4. **Hard-won small-LLM guardrails that MUST be preserved:** Parallel prose + compact `hearing.yaml` classification, priority-ordered `choose`/`deeds` handling before the next directive, explicit "answer first" placement, and `talk`/`ask` difficulty calibration.

---

## 2. Empirical & Game-Design Research Synthesis

### 2.1 Open Knowledge Graphs & Multi-Facet Orchestration
- **Open-data adventure generation:** Barros, Liapis & Togelius (2016) and Barros et al. (2019) [@barros_et_al2019] show that Wikidata/Wikipedia + OpenStreetMap can drive *structural game mechanics* (clue graphs, entity chains, verifiable facts, connected towns) rather than surface text—provided an offline deterministic filter strips noisy or sensitive triples.
- **Orchestrating facets through one intermediate model:** Liapis et al. (2019) [@liapis_et_al2019] show multi-facet PCG breaks immersion when visuals, topology, and narrative generate independently (e.g., fishing talk in an inland town). All facets must compile from a single shared intermediate representation—our proposed **Place Dossier**.
- **Semantic urban abstractions:** Teng & Bidarra (2017) [@teng_bidarra2017] show that extracting *semantic spatial archetypes* (historic plaza core, river crossing, waterfront promenade, terraced hillside) preserves real-world recognizability at stylized scales far better than literal 1:1 GIS footprints.

### 2.2 Escaping "10,000 Bowls of Oatmeal" in Spatial PCG
- **Macro-structural contrast over parameter jitter:** Compton (2016) [@compton2016] and Shaker, Togelius & Nelson (2016) [@shaker_togelius_nelson2016] establish that seed noise on identical layouts creates mathematical uniqueness without perceptual uniqueness. Players remember **macro-silhouettes, water/elevation barriers, focal landmarks, and distinct affordances**.
- **Mission-Space coupling:** Dormans (2010) [@dormans2010] decouples the *mission/experience graph* from the *space grammar*, then maps experiential beats (arrive at ferry -> inspect stone plaque -> cross bridge to workshop) onto physical topology.
- **Indexical storytelling & constraint placement:** Fernández-Vara (2011) [@fernandez_vara2011] shows environmental props act as Peircean indices inviting active interpretation before dialogue even starts; Karth & Smith (2017) [@karth_smith2017] frame layout placement as declarative constraint solving (adjacency + reachability invariants).
- **Indie benchmarks:** *Caves of Qud* [@grinblat_bucklew2017] grounds small visible relics in compact historical anchors; *Dwarf Fortress* / *Wildermyth* derive physical traces and scored narrative frames from place/character traits; *A Short Hike* proves a small map feels unforgettable with **one unmistakable macro-landmark visible on arrival** and short sightline discoveries.

### 2.3 Grounded Small-LLM Dialogue & Storylets
- **Storylets over linear scripts:** Kreminski & Wardrip-Fruin (2018) [@kreminski_wardrip_fruin2018] and Evans & Short (2014) [@evans_short2014] (*Versu*) replace rigid linear sequences with state-gated modular storylets and social practices reactive to world state, inspected props, and prior discoveries.
- **Retrieve-before-generate for small models:** Dinan et al. (2019) [@dinan_et_al2019] (*Wizard of Wikipedia*) show small models perform vastly better when deterministic retrieval selects **1–2 exact atomic fact cards** per turn rather than searching background paragraphs.
- **Preventing hallucination & preserving epistemic trust:** Dziri et al. (2022) [@dziri_et_al2022] and Sun et al. (2023) [@sun_et_al2023] show noisy/unused background context *increases* hallucination, while bounded-scope rules cut it sharply. Akoury, Yang & Iyyer (2023) [@akoury_yang_iyyer2023] show players quickly spot and disengage from generic low-specificity "AI mush", and Yin et al. (2024) [@yin_et_al2024] warn that when players expect real-world accuracy, even minor plausible fabrications erode trust.
- **Compact structured memory:** Park et al. (2023) [@park_et_al2023] show salience-ranked structured memory keeps NPCs coherent across sessions without stuffing transcripts into prompts; Wang & Carey [@wang_carey_aiide] confirm asynchronous post-turn state updates preserve low latency on small real-time models (matching SkellySpeak's parallel `hearing` design).

### 2.4 Task-Based Language Teaching (TBLT): Information-Gap & Jigsaw Tasks
- **Why information gaps beat small talk:** Pica, Kanagy & Falodun (1993) [@pica_kanagy_falodun1993] proved **two-way jigsaw** and **information-gap** tasks (convergent, required information exchange with a concrete outcome) generate the highest rates of negotiation of meaning and modified L2 output, while open-ended small talk (`more`) generates the lowest.
- **Strong empirical effect size:** Bryfonski & McKay's (2019) meta-analysis of 52 studies [@bryfonski_mckay2019] found a large positive effect of TBLT on L2 learning (**Cohen's $d = 0.93$**), reinforced by Ellis (2003) [@ellis2003] and Long (2015) [@long2015]: authentic tasks need a **gap** and a **clear non-linguistic outcome** (stamping an Atlas discovery, verifying a cross-town route, delivering a real clue).
- **Spatial grounding boosts negotiation:** Yan, Grant & Huang (2025) [@yan_grant_huang2025] found information-gap tasks in virtual spaces where learners inspect visual cues and discuss them with interlocutors trigger significantly richer negotiation of meaning than disembodied chat.

---

## 3. Concrete Architecture Proposal (Spanish & English Depth-First Pilot)

All proposed logic stays **100% language-independent** in Rust/TypeScript (declarative YAML under `content/`), preserves **zero external art files**, requires **verified source URLs** for every real-world claim, and integrates cleanly with [ai-graph-foundations.md](../ai-graph-foundations.md).

### 3.1 Rich "Place Dossier" Pipeline & Schema (`content/world/place-dossiers.yaml`)

#### Proposed Pilot Roster: 48 Real Places (24 Spanish + 24 English)
Chosen for maximal ecological, architectural, and dialectal contrast plus dense geographic chains:
- **Spanish (24 across 5 clusters):**
  - *Spain (7):* Toledo, Cádiz, Ronda, Segovia, Santiago de Compostela, Oviedo/Ribadesella, Granada.
  - *Mexico (7):* Oaxaca de Juárez, Puebla, Guanajuato, Mérida, San Cristóbal de las Casas, Veracruz, Loreto/Álamos.
  - *Central America (4, linking to existing `places.yaml`):* Copán, Flores, Antigua Guatemala, Livingston.
  - *Andes & Southern Cone (6):* Cusco, Arequipa, Valparaíso, Mendoza, Cartagena de Indias, Ushuaia.
- **English (24 across 5 clusters):**
  - *UK & Ireland (7):* Galway, Edinburgh, Bath, Whitby/St Ives, York, Portree/Inverness, Dingle.
  - *North America (10):* Santa Fe, New Orleans, Savannah, Bar Harbor, Astoria/Port Townsend, Moab/Sedona, Burlington VT, Asheville/Charleston, St. John's NL, Victoria BC.
  - *Caribbean (3):* Port Antonio/Kingston, Bridgetown, Belize City/Nassau *(Belize City & Santa Fe also double as natural `es↔en` bilingual zones for Track 3!)*.
  - *Australia & New Zealand (4):* Hobart, Alice Springs, Queenstown, Fremantle.

#### 3-Stage Offline Build Pipeline (`tools/world-gazetteer/build_dossiers.py` + `validate_dossiers.py`)
1. **Stage 1 — Structured Wikidata Harvest (CC0 1.0):** Resolve canonical Q-ID via GeoNames `P1566` + <=25 km check. Query `P2044` (elevation), `P2564` (Köppen climate), `P206` (adjacent water bodies + type), `P706` (landforms), `P1435` (heritage designations), `P1056` (local crafts/products), `P2936`/`P37` (languages), `P1082` (population), `P47` (borders), and notable child POIs (`?poi wdt:P131 wd:<place>` with `sitelinks >= 5`).
2. **Stage 2 — Targeted Wikipedia Section Pull (CC BY-SA 4.0):** Fetch `Lead`, `Geography`, `Economy`, `Culture`, `Cuisine`, `Landmarks`, and `Transport` from English Wikipedia (and `es.wikipedia.org` for Spanish places to preserve authentic local dish/craft names), recording `wikipedia_url` + `wikipedia_rev`.
3. **Stage 3 — Bounded Distillation & Mechanical Verification Gate (`validate_dossiers.py`):**
   - Distill 3–5 atomic single-claim **Fact Cards** (<=160 chars each, plus a 2–4 word `short_hint` for lower difficulty tiers).
   - **Hard validation checks:** Expanded `BANNED_KNOWN_FOR` sensitivity/boilerplate blocklist; mandatory `source_url` + `wikidata_qid`/`wiki_section` on every card; **deterministic entity-overlap gate** requiring key proper nouns/entities in every distilled summary to appear in the fetched Wikipedia/Wikidata text (blocking build-time fabrication); valid neighbor IDs with computed bearing and distance; plus human review of the 48 pilot dossiers before scaling.

#### Proposed Schema Excerpt (`content/world/place-dossiers.yaml`)
```yaml
dossiers:
  - id: oaxaca-valley
    name: "Oaxaca de Juárez"
    endonym: "Oaxaca de Juárez"
    wikidata_qid: "Q131429"
    geonames_id: 3522507
    wikipedia_url: "https://en.wikipedia.org/wiki/Oaxaca_City"
    wikipedia_rev: 1265000000
    languages: ["spanish"]
    variety: "spanish-mexico"
    geography:
      elevation_m: 1555
      koppen: "BSh"
      biome: "savanna"
      water_feature: "river"          # none | river | lake | coast | bay | island | oasis_spring
      water_name: "Atoyac River"
      relief: "valley"                # flat | valley | hillside | gorge | mountain_pass | coastal_cliff | island
      spatial_archetype: "plaza-cathedral"
      architectural_profile: "mesoamerican-colonial-stucco"
    landmarks:
      - id: santo-domingo
        name: "Templo de Santo Domingo"
        pixel_kind: "abbey"           # maps to landmarks.ts / cityscape.ts / famous.ts
        placement: "plaza_north"
        source_section: "Landmarks"
    indexical_props:
      - id: clay-kiln
        prop_kind: "kiln_pottery"
        slot_affinity: "workshop"
        label_key: "pottery-kiln"
        fact_ids: ["fact-barro-negro"]
      - id: market-canopy
        prop_kind: "spice_stall"
        slot_affinity: "plaza"
        label_key: "market-stall"
        fact_ids: ["fact-seven-moles"]
    facts:
      - id: "fact-barro-negro"
        category: "craft"             # geography | landmark | food | craft | music | nature | travel
        summary: "Potters near Oaxaca make barro negro, glossy black clay pottery burnished with quartz stone."
        short_hint: "black clay pottery"
        npc_roles: ["artisan", "shopkeeper"]
        atlas_label: "Barro negro pottery"
        source_url: "https://en.wikipedia.org/wiki/Barro_negro_pottery"
      - id: "fact-seven-moles"
        category: "food"
        summary: "Oaxaca is called the land of seven moles, rich sauces blending chilies, spices, and cacao."
        short_hint: "chili and cacao sauce"
        npc_roles: ["barista", "home-neighbor"]
        atlas_label: "Seven moles"
        source_url: "https://en.wikipedia.org/wiki/Oaxacan_cuisine"
    neighbors:
      - target_id: "city-puebla"
        relation: "mountain_highway"  # river_downstream | ferry | coastal_road | mountain_pass | valley_road | railway
        bearing: "northwest"
        distance_km: 340
        shared_thread: "colonial_tile_and_mole"
        hook: "Puebla over the mountains also claims the best mole and covers its churches in blue-and-white Talavera tiles."
```

### 3.2 Geography -> Spatial Topology -> Indexical Props (`town.ts`, `grand.ts`)

1. **Expand `TownSetting` from 3 to 7 Declarative Spatial Archetypes** (reusing existing `Ground` tiles + optional `bridge`):
   - *Existing (3):* `crossroads`, `harbor`, `hillside`.
   - *New (4–5):*
     - **`river-crossing`** (`water: river` — York, Toledo, New Orleans, Astoria): wide winding river bisecting the town with a central stone/timber bridge linking the two banks.
     - **`plaza-cathedral`** (urban landmark + valley/flat — Oaxaca, Puebla, Santiago, Bath, Savannah): rectilinear cobbled civic square framed by a prominent north-edge real landmark with guaranteed southern sightline.
     - **`desert-oasis`** (`biome: desert` / `oasis_spring` — Santa Fe, Alice Springs, Mendoza, Loreto): central spring/acequia pool ringed by palms/cottonwoods and flat-roofed adobe surrounded by arid perimeter.
     - **`mountain-pass`** (`gorge` / `mountain_pass` / `>=1800 m` — Ronda, Cusco, San Cristóbal, Queenstown): twin cliff walls or gorge bridge with stepped terraces and alpine flora.
     - **`island-ferry`** (`island` / lake islet — Flores, Portree, Victoria): water on 3 sides, arrival at a moored ferry pier, concentric town path.
2. **Compositional `RegionLook` Synthesis:** Replace nearest-neighbor lookup with 3 composable layers: **(a) Biome + Köppen + hemisphere** (flora/ground/snow — no Maghreb domes in Sonora!), **(b) ~12–15 reusable `architectural-profiles.yaml` grammars** (`iberian-whitewash`, `mesoamerican-colonial`, `adobe-southwest`, `granite-atlantic`, `half-timber-europe`, `brick-harbor`, `andean-stone`, `caribbean-pastel`, `coastal-clapboard`, etc.), and **(c) Real Landmark placement via `placeGrand()`**.
3. **Clickable Outdoor Indexical Props (12–16 reusable procedural pixel prop families):** `kiln_pottery`, `dye_vat`, `spice_stall`, `fish_rack`, `olive_press`, `vine_trellis`, `coffee_rack`, `stone_plaque`, `aqueduct_arch`, `ferry_sign`/`milestone` (showing real neighbor town + km!), `music_stage`. Placed deterministically beside matching slots with BFS reachability invariants. Clicking a prop shows a 1-line target-language label with gloss and lets the learner **ask the nearby NPC directly about it**.

### 3.3 Storylet + Fact-Card + Information-Gap Conversation Engine

Evolve `scenes.rs` + `facts.rs` + `visit.yaml` while **preserving all existing small-LLM reliability guardrails**:

1. **Storylet Selection (`content/world/storylets.yaml`):** Scored by preconditions over `(inspected_prop, dossier.fact_categories, active_cross_town_lead, npc_role, atlas_undiscovered_facts, bramble_state)`:
   - `local_craft_demo`, `regional_dish_recommend`, `landmark_story`, `traveler_jigsaw_lead` (two-way TBLT jigsaw linking Town A -> Town B!), and `visitor_comparison` (comparing this town with a place already in the learner's Atlas).
2. **Visit-Scoped Grounding — Empirically Tested Against Robotic Evasion & Trivia Spam (Updated 2026-12-28):**
   - **Critical playtest risk flagged by user:** Injecting a new FactCard every single turn or adding a heavy-handed *"if not in your notes, say you're not sure"* rule risks turning small models into either a trivia-spamming tour guide or a robotic broken record that refuses normal everyday questions (matching the negative-example regression already seen in [note 28](28-answers-before-the-story.md)).
   - **Design rule:** Keep grounding **visit-scoped and compact** (1–2 natural local anchor details for the visit, zero new prompt bloat hurting TTFT, never forcing a new trivia fact on every turn). Only treat factual-boundary wording as a **hypothesis to A/B test on live small-LLM runs** (`npm run talks`) against both ordinary personal questions (*"Do you like living here?"* — must answer warmly, never evade!) and obscure factual probes (*"What year was the bell tower rebuilt?"* — must not fabricate dates). Reject any prompt wording that produces stiff, evasive, or repetitive AI slop.
   - **Latency constraint:** All dossier lookup and storylet selection runs in local deterministic Rust (<1 ms) with **zero sequential LLM calls** before reply streaming starts, preserving Time-to-First-Token (TTFT).
3. **Flexible 3-Stage Spine + Curiosity Detours (Replacing Rigid Beat Advance):**
   - **Anchor (`open`):** Ground the talk in the visible prop/place + real topic.
   - **Explore / Negotiate (`develop`):** Leverage existing `hearing.yaml` `Turn::Asks` / `Turn::AnswersAndAsks`. When the learner asks a curious follow-up, **stay in `develop`** instead of jumping to an unrelated beat—and deterministically swap in another matching dossier `FactCard` if they ask about a different local feature.
   - **Resolve (`close` -> Atlas Unlock):** A compact parallel `hearing` binary question (*"Did the learner engage with or acknowledge `{atlas_label}`?"*) stamps the verified discovery into the **Traveler's Atlas** (with Wikipedia provenance link!) and/or pins the **neighbor lead** on the map. Afterwards, pivot to another unexplored dossier fact in that town before ever falling back to generic `more`.
4. **AI-Graph Compatibility (`ai-graph-foundations.md`):**
   - `LoadDossierContext` (deterministic local op) -> `SelectStoryletAndPrompt` (deterministic local op) -> parallel fan-out (`GenerateNpcReply` + `ClassifyLearnerTurn` with optional `discovery_check`) -> `AdoptVisitOutcome` (transactional commit of turn, Atlas entry, and pinned neighbor lead).
5. **Beginner Compatibility:** Each `FactCard` carries a 2–4 word `short_hint`, and answer chips can include 1–2 concrete place-specific nouns with instant glosses so even beginners talk about the real town.

---

## 4. Risks, Verification Plan & Open Decisions

### Key Risks & Mitigations
- **Real-world hallucination on follow-ups:** Mitigated by 1-fact-card pruning, explicit "say you're not sure" rule, deterministic fact-card swap on topic shift, and adversarial follow-up tests in `village-talks` (target <2% unsupported factual claims).
- **Wikipedia bias / sensitivity:** Mitigated by expanded `validate_dossiers.py` safety blocklist, entity-overlap verification, revision-pinned source URLs, and human review of all 48 pilot dossiers.
- **Spatial/phone regressions:** Mitigated by BFS reachability + door/prop non-occlusion tests across all 48 seeds in `town.test.ts` and `npm run space:check` on phone/German/Arabic viewports.
- **Backward compatibility:** Non-pilot places (~6,750) cleanly fall back to `place-gazetteer.yaml` + `areas.yaml` + `stories.yaml` until the pilot validates.

### Open Decisions for Review
1. **Pilot scope:** **48 places (24 Spanish + 24 English)** across 10 clusters, or an even tighter initial corridor (e.g., 20–30 places along *Central America -> Mexico -> US Southwest* and *Ireland -> UK -> Spain*)?
2. **Atlas stamping UX:** Automatic stamp via parallel `hearing` detection (zero friction), or a brief 1-tap learner confirmation/summary check (stronger active recall / closed TBLT outcome)?
3. **Offline distillation method:** Offline LLM-assisted distillation strictly checked by deterministic entity-overlap validation + human pilot review, or purely deterministic rule extraction?
4. **Iteration 1 visual scope:** Ship **3 new spatial archetypes** (`river-crossing`, `plaza-cathedral`, `desert-oasis` -> 6 total) + **6–8 indexical prop families** first, deferring `mountain-pass` and `island-ferry` to Iteration 2?
