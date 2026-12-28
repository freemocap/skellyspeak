# Track 3 Research Pack: Town Message Board / Postman Network, Cross-Language Mediation & Bilingual Moderators

- **Status:** Research synthesis, codebase audit, and architecture/cost proposal (2026-12-28). **No code changes authorized yet.**
- **Part of:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md) (Track 3 / Pillar 3).
- **Follows:** [30-motivation-return-and-meaningful-play-research.md](30-motivation-return-and-meaningful-play-research.md).

---

## 1. Codebase Audit (What Already Exists to Plug Into)

### 1.1 AI Graph & Storage Constraints (`docs/notes/ai-graph-foundations.md`, `schema.rs`)
- Any new board AI workflow **must** be defined as versioned executable AI-graph operations with typed ports, explicit data/control edges, `Activation::OnDemand` (explicit learner `Demand`), transactional `Adoption` separate from computation (G6), single accounting (`Reuse::Exact` for shared reading ops, G7), and redacted metadata retention on failure (G8–G9). No ad-hoc side-channel provider calls and no hidden SQLite reads inside guards (G3).
- Current workspace format is **`SCHEMA_VERSION = 86`**. Any new board/news/moderator tables require a consecutive migration (`v87+`) with recovery copy, single transaction, rollback test, and fresh-DB equivalence test.

### 1.2 Diegetic Town Hook & Existing Economy (`village-templates.yaml`, `behavioral-shaping.yaml`, `economy.rs`, `earnings.rs`)
- **Built-in narrative home:** Every full village already has a **`plaza` (Town Square)** slot (locked behind 3 thorns; Tier 1 free once cleared, Tier 2 = 115 coins, Tier 3 = 160 coins), and `greeter-neighbor` at the plaza **already** has `occupation: "Looks after the notice board on the square"` (`vibe: [⛲, 📌, 👋]`).
- **Existing coin faucets:** Answered turns pay `5` (said) / `4` (typed) / `3` (built) / `2` (picked) + `2.52` EV variable tip drop; finished visit = `10` (+`5`/step above easiest); goodbye = `5`; wish = `10`; gift = `5`; self-repair = `8`; new heart = `25`. **Typical 5-turn visit earns ~45–55 coins** (~70–80 with a heart/wish).
- **Existing coin sinks:** Café `3–6` coins; gifts `15–90` (half price in L2); new lots `60–80`; upgrades `115–205` (~1,975 coins to max one village). **Economic gap:** After building out favorite villages, recurring sinks are thin—making board deliveries and bilingual moderator hiring/upgrades an ideal mid/late-game sink.
- **Ledger schema note:** `currency_ledger` has a `CHECK` constraint on `reason` and `source_kind` plus an immutability trigger (`earnings.rs` currently differentiates fine-grained actions via `metadata_json.kind`).

### 1.3 Real Multilingual Overlap Zones Already in `content/world/tongues.yaml`
`tongues.yaml` defines **406 tongue centers** with spherical reach decay (`BESIDE = 0.38`, returning up to 4 languages per point). Auditing `content/world/cities.yaml` (**803 cities**) shows **244 cities (30.4%) are already naturally multilingual**:
- **Spanish + English (`es + en`, 14+ cities):** San Antonio, Austin, Belmopan, Belize City, Los Angeles, Miami, San Diego, Tijuana, Mexicali, New York, Houston, Phoenix, Las Vegas, Fort Worth, Nassau.
- **Spanish + Arabic (`es + ar`, 2 cities):** Tangier, Laayoune.
- **Arabic + French (`ar + fr`, 7 cities):** Rabat, Casablanca, Algiers, Tunis, Fes, N'Djamena.
- **English + French (`en + fr`, 7 cities):** Montréal, Ottawa, Boston, Douala, Saint John's.
- **Mandarin + English (`zh + en`, 3 cities):** Singapore, Hong Kong, Batam.
- **Other notable overlaps:** Spanish + Quechua (Quito, Arequipa, Cochabamba, Sucre), Arabic + Hebrew (Jerusalem, Tel Aviv, Ramallah), French + German (Bern), Dutch + French (Brussels), Basque + Spanish (San Sebastián).
- **Non-adjacent pairs with 0 direct overlap (e.g., `ar↔en`, `ja↔en`, `de↔en`):** Already solved language-independently by `native/src/world/guests.rs`, where café visitors have `learned: bool` (*speaks both home language and village language*) and deterministic lazy daily rotation via `CAST(julianday(date('now','localtime','-4 hours')) - 2440587.5 AS INTEGER)`.

### 1.4 Reusable Reading UI & Real Production Cost Telemetry
- **`ReadingLanguageScope` + `TargetMessage` (`ui/src/components/reading/`):** Already surface-agnostic and multi-language/BiDi-safe. A single thread can render Spanish (LTR), Arabic (RTL), and English side-by-side with per-post `--script-scale`, `lang`, TTS read-aloud, and strictly **lazy on-tap** `reading.gloss` / `reading.translate` backed by `workspace_reading_cache`.
- **Recorded production costs (`village-talks` fixtures & `model_routing.py`):**
  - `conversation.generate-prose` (`google/gemini-3-flash-preview`, $0.50 in / $3.00 out per 1M): **~$0.00078–$0.00102 / call**.
  - `reading.translate` (`google/gemini-2.5-flash-lite`, $0.10 in / $0.40 out per 1M): **~$0.000056–$0.000068 / call**.
  - `reading.gloss` (`google/gemini-3-flash-preview`): **~$0.00287–$0.00308 / call** (**~50× more expensive than translate**!).
  - `conversation.hear-message` (`typesafe/jev-1.16`): **~$0.000044–$0.000074 / call**.

---

## 2. Empirical & Game-Design Research Synthesis

### 2.1 Cross-Linguistic Mediation & Plurilingual Identity in SLA
- **CEFR Mediation as a core communicative mode:** The CEFR Companion Volume (2020) [@cefr2020] (Section 3.4, pp. 90–122) and North & Piccardo (2016) [@north_piccardo2016] elevate **cross-linguistic mediation**—specifically *Relaying specific information in writing*, *Translating a written text*, *Facilitating pluricultural space*, and *Acting as an intermediary in informal situations*—into a primary communicative skill scaling cleanly from A2 to C2.
- **Authentic meaning relay, not rote word-for-word drills:** Stathopoulou (2015) [@stathopoulou2015] shows cross-language mediation demands active extraction, paraphrasing, and audience-aware relay across languages.
- **Translanguaging & learner identity:** García & Li Wei (2014) [@garcia_liwei2014] reframe multilingual learners as holistic communicators. Letting Skelly bridge Spanish- and Arabic/English-speaking villagers shifts identity from "novice student" to **valued plurilingual intermediary**.

### 2.2 Social Micro-Reading & Lowering Affective Filter
- **Extensive micro-reading:** Nation (2015) [@nation2015], Grabe & Stoller (2020) [@grabe_stoller2020], and Day & Bamford (2002) [@day_bamford2002] show frequent, low-stress, self-selected exposure to short, level-appropriate texts from familiar contexts drives word-recognition automaticity and incidental vocabulary consolidation.
- **Anxiety reduction:** Saito, Horwitz & Garza (1999) [@saito_horwitz_garza1999] and MacIntyre & Gardner (1994) [@macintyre_gardner1994] identify oral apprehension and unfamiliar-script opacity as major affective barriers. Short asynchronous social posts with one-tap gloss/romanization/TTS give learners a welcoming **low-pressure check-in** on days they aren't ready to speak aloud.

### 2.3 Living NPC Communities & Anti-Slop Design
- **Compact structured memory over raw transcripts:** Park et al. (2023) [@park_et_al2023] show believable NPC social life requires salience-ranked structured memory rather than raw transcript dumps.
- **Asymmetric local gossip & story sifting:** Ryan et al. (2015, 2016) [@ryan_et_al2016] (*Talk of the Town*) show social worlds feel alive when characters carry asymmetric local knowledge across towns; Kreminski, Dickinson & Mateas (2021) [@kreminski_dickinson_mateas2021] (*Winnow*) show deterministic **story sifting** (picking high-salience real events first, then generating short text) prevents generic "AI slop".
- **Scarcity + priority reactivity + non-punitive rhythm:** Following *Hades*' priority-queued hub reactions and empirical *Animal Crossing* retention studies [@hammad_harpstead_hammer2021; @yee_sng2022], a beloved living board requires: (1) **strict daily scarcity** (1–4 crisp posts/day, never infinite filler), (2) **concrete reactions to the player's real deeds outranking ambient chatter**, and (3) **tidy bounded catch-up** after a long absence rather than inbox overwhelm or guilt.

### 2.4 Balanced Closed-Economy Sinks
- Adams & Dormans (2012) [@adams_dormans2012] and Lehdonvirta & Castronova (2014) [@lehdonvirta_castronova2014] emphasize pairing healthy faucets with **meaningful recurring + structural sinks**. Because SkellySpeak is local-only and zero-monetization, coins represent practice effort; spending them on extra postman deliveries and bilingual moderator upgrades turns speaking volume directly into richer social world life.

---

## 3. Concrete Architecture, Mechanics & Cost-Model Proposal

### 3.1 Unlock, Lazy Daily Clock & Coin Sink (Zero Background Daemon)
- **Unlock:** Permanently unlocks when the learner clears the brambles from their first village's **`plaza` (Town Square)** (`greeter-neighbor` posts the first welcome notice).
- **Lazy Daily Clock (reusing `guests.rs`):**
  - Compute local day index via `CAST(julianday(date('now','localtime','-4 hours')) - 2440587.5 AS INTEGER)`.
  - Opening the board on the same day triggers **0 AI calls** (renders directly from SQLite).
  - Opening on a new day (`elapsed >= 1`) triggers **at most 1 bounded wave** (`min(elapsed, 1)`, or 1 slightly richer `cap + 1` digest if `elapsed >= 3`)—eliminating multi-week catch-up cost spikes and spam walls.
- **Stochastic Met-NPC Author Selection:**
  - Eligible authors: **met NPCs only** (`contact_id IS NOT NULL`, >=1 turn).
  - Deterministic-seeded daily draw weighted by unmentioned recent player deeds, recency, and friendship hearts, capped by Board Tier.
  - Each post is calibrated to the learner's current pacing level **in that author's language** (`AbsoluteZero/Beginner`: 8–18 words; `Intermediate`: 18–35 words; `Advanced/Fluent`: 25–50 words; replies: 6–25 words).
- **Coin Sink — "Call the Postman" (On-Demand Refresh):**
  - Spend **15 coins** (~1/3 of one visit) to trigger an immediate fresh wave (1 new post + 1–2 replies on open threads), capped at **3 paid deliveries/day** (configurable in `behavioral-shaping.yaml`, debited atomically on valid adoption per G6).

### 3.2 Reputation & Shared Memory ("Your Story Precedes You")
- **Durable `world_news_ledger` (Zero Extra LLM Calls to Record):** Deterministically appends compact structured events in Rust during `settle_world`: `place_freed`, `deed_done`, `wish_decided`, `building_upgraded`, `heart_reached`, `post_mediated`, `moderator_hired`.
- **Bounded Sifting:** Each board wave receives **<=4 sifted 1-line facts** (~80–120 tokens) on a typed input port.
- **Closing the loop back into village talks:** `facts.rs::known()` injects **1–2 concise lines** from recent board chatter or neighboring `world_news_ledger` events (within `TIP_RANGE_KM = 900 km` or shared board threads), so newly met villagers naturally recognize Skelly's reputation.

### 3.3 Cross-Language Mediation & Bilingual Moderator Quest Loop
- **Enforced Monolingual Barrier (in Rust, never left to LLM memory):** A monolingual NPC in Language B **cannot** reply to a post in Language A until an accepted mediation/translation into Language B is attached.
- **Manual Skelly Mediation (CEFR Mediation Task):**
  1. Learner clicks **Bridge to [Language B]** on an untranslated post and writes/builds a short relay in Language B (keeping full on-tap gloss access to the source post).
  2. `board.check-mediation` verifies (a) Target Language B and (b) core meaning preserved (even as an informal A2/B1 relay).
  3. **On pass:** Attaches Skelly's mediation card (`mediated_by: "learner"`), pays **`+12 coins`** (one-time per `(post_id, target_language)`), records domain learning credit, and **immediately triggers 1 cross-language reply** from a met NPC in Language B reacting to what Skelly bridged!
  4. **On miss:** Shows a brief non-punitive hint of what was missed; zero penalty to retry.
- **Bilingual Recruitment Quest (Driven by Real `tongues.yaml` Overlaps + Café Guests):**
  - For overlapping pairs (`es↔en` Miami/San Diego/San Antonio/Belmopan; `es↔ar` Tangier/Laayoune; `ar↔fr` Rabat/Algiers/Tunis; `en↔fr` Montréal/Ottawa; `zh↔en` Singapore/Hong Kong), the Translators view gives a geographic clue computed dynamically from `Tongues::heard_at`.
  - For non-adjacent pairs (`ar↔en`, `ja↔en`, `de↔en`), two language-independent paths work out of the box: **(a) recruiting bilingual café travelers (`guests.rs`, `learned == true`)**, and/or **(b) 2-hop relay chains** (e.g., `ar↔es` + `es↔en`).
  - Hiring requires **>=1 finished visit** with the bilingual NPC + coins.
- **Open-Book Upgrade Ladder (All Numbers in `behavioral-shaping.yaml`):**

| Network Tier | Unlock Requirement | Daily Free Cap (Posts / Replies) | Cross-Language Capability | Coin Sink |
| --- | --- | --- | --- | --- |
| **Tier 1: Village Notice Board** | Clear thorns from 1st `plaza` | 2 posts + 1 reply / day | Monolingual threads + **manual Skelly mediation** across any met languages | 0 coins (15 coins/extra delivery) |
| **Tier 2: Postman Relay** | Hire 1st bilingual Translator (>=1 finished visit + **90 coins**) | 3 posts + 2 replies / day | Auto-translates **1 post/day** across that pair (`reading.translate`), unlocking cross-language replies | 90 coins per translator |
| **Tier 3: Town Forum & Moderators** | Upgrade Translator to Moderator (**140 coins**) or `plaza` Tier 2+ | 4 posts + 4 replies / day (2–3 turn mini-debates/recipe swaps) | Auto-translates up to **2 posts/day** per pair; seeds cross-cultural prompts & expands preceding-reputation reach | 140 coins per moderator upgrade |

*(Manual mediation always remains open on unbridged posts so hired translators expand capacity without stealing agency from the learner.)*

### 3.4 AI-Graph Design & Audited Monthly Cost Model

**Two new versioned graph ops + two reused existing ops:**
1. `board.generate-wave` (v1, `standard` = `gemini-3-flash-preview`, `Activation::OnDemand`): Generates an entire daily wave (2–4 short posts + replies) in **1 batched structured JSON call**.
2. `board.check-mediation` (v1, `decisions` = `typesafe/jev-1.16` or `fast` = `gemini-2.5-flash-lite`, `Reuse::Exact`): Evaluates language + meaning preservation of Skelly's relay.
3. Reused as-is: `reading.translate` (`gemini-2.5-flash-lite`, `Reuse::Exact`, used for both on-tap translation and hired translator auto-bridges) and `reading.gloss` (`gemini-3-flash-preview`, `Reuse::Exact`, **strictly lazy on learner tap only**).

| Activity | Model | Est. Cost / Event | Est. Monthly Freq | Monthly Cost / Active Learner |
| --- | --- | --- | --- | --- |
| Daily lazy wave (batched 1 call) | `gemini-3-flash-preview` | **$0.00165** | 30 / mo | **$0.0495** |
| Coin-triggered refresh ("Call the Postman") | `gemini-3-flash-preview` | **$0.00142** | 10 / mo | **$0.0142** |
| Hired moderator auto-translation | `gemini-2.5-flash-lite` | **$0.000064** | 25 / mo | **$0.0016** |
| Manual learner mediation (check + 1 reply) | `jev-1.16`/`flash-lite` + `flash` | **$0.00086** | 15 / mo | **$0.0129** |
| Lazy on-tap Translate | `gemini-2.5-flash-lite` | **$0.000064** | 40 / mo | **$0.0026** |
| Lazy on-tap Word Gloss | `gemini-3-flash-preview` | **$0.00290** | 15 / mo | **$0.0435** |
| **Total (Generation + Mediation)** | — | — | — | **~$0.078 / month (~8¢)** |
| **Total (With Lazy Reading Aids)** | — | — | — | **~$0.124 / month (~12¢)** |

**Critical cost guardrail:** Never pre-gloss board posts on generation (pre-glossing 5 posts/replies per day would add **~$0.45/month** alone—nearly 4× the rest of the entire feature).

### 3.5 UI / Phone Space Discipline (`AGENTS.md`, `space:check`, `words:check`)
- Single `.one-row` header at all widths (`[Back]` · `Board` · `[Language]` · `[Translators]` · `[New mail · 15]`).
- Plain labels <=6 words, zero marketing copy.
- Each post/reply wrapped in `<ReadingLanguageScope>` with `dir="auto"` so RTL Arabic and LTR Spanish/English mix safely on phone widths; replies >2 fold behind a compact count toggle; translator roster opens behind one press.

---

## 4. Open Decisions for Review

1. **Can Skelly author original top-level posts in v1, or keep v1 strictly to reading + cross-language mediation?** (Read + mediate keeps v1 tight and clearly distinct from 1-on-1 villager talks.)
2. **Non-adjacent language pairs (`ar↔en`, `ja↔en`, `de↔en`):** Use **bilingual café travelers (`guests.rs`)**, **2-hop translator relays**, or **both**?
3. **`currency_ledger` in migration v87:** Reuse existing `reason`/`source_kind` with `metadata_json.kind` tags (zero changes to `currency_ledger` table/trigger), or migrate `currency_ledger` to add first-class board reason enums?
4. **Pilot scope:** Launch with `es↔en` (14 verified overlap cities in `tongues.yaml`) while keeping all Rust/SQL/UI code 100% language-independent so Arabic, French, etc. work automatically?
5. **Mediation check model:** `typesafe/jev-1.16` (cheapest, ~$0.00006/call, fixed-choice hints) or `gemini-2.5-flash-lite` (~$0.00008/call, brief 1-sentence specific hint of missed meaning)?
