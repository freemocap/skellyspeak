# Track 3 Implementation Spec: Town Message Board / Postman Network, Cross-Language Mediation & Bilingual Moderators

- **Status:** Implemented & Automated/Visual Verification Complete (2026-12-28). Schema `v89`, Old-Reddit Board UI built on `<ReadingLanguageScope>` + `<TargetMessage>`, lazy daily cadence, 15-coin Postman refresh, original Skelly posts, cross-language mediation, bilingual translators & 2-hop relays, `world_news_ledger`. *(Live 20-wave generated-feed anti-slop audit pending live provider run.)*
- **Research basis:** [34-town-message-board-and-mediation-research.md](34-town-message-board-and-mediation-research.md).
- **Parent blueprint:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md).
- **Locked user decisions (2026-12-28):**
  - **Full v1 scope ("all of the above"):** Daily lazy stochastic board waves + coin refresh ("Call the Postman") + **original Skelly top-level posts** + **Skelly cross-language mediation** + **bilingual translator & moderator recruitment/upgrades** (using `tongues.yaml` overlap zones + `guests.rs` bilingual café travelers + 2-hop relays for non-adjacent pairs) + compact `world_news_ledger` ("your story precedes you").
  - **Latency / TTFT sacred:** Opening the board renders persisted SQLite threads **immediately (0 ms)**; any lazy daily wave streams/loads asynchronously without blocking UI, village navigation, or chat replies. Injecting <=2 news lines into `facts.rs` adds **0 sequential LLM calls** and **<1 ms** local Rust work.
  - **Strict aesthetics & anti-slop gate:** `.one-row` header, BiDi RTL/LTR safe `<ReadingLanguageScope>` threads, `words:check`, `space:check` phone+desktop+German+Arabic screenshots, and live generated-feed anti-slop audit before shipping.

---

## 1. Core Board Loop, Lazy Daily Clock & Coin Sink

### 1.1 Unlock & Entry Point
- Permanently unlocks when the learner clears brambles from their first village's **`plaza` (Town Square)** (`archetype_id = 'plaza' AND tier >= 1`).
- Anchored diegetically to `greeter-neighbor` (whose existing `village-templates.yaml` occupation is *"Looks after the notice board on the square"*), who posts an authored/seeded first welcome notice.
- Reachable from any open town square and via one compact key once unlocked.

### 1.2 Lazy Daily Cadence (Zero Background Daemon)
- Uses the exact SQLite day boundary already in `native/src/world/guests.rs`:
  `CAST(julianday(date('now','localtime','-4 hours')) - 2440587.5 AS INTEGER)`.
- On board open:
  1. **Instant paint (0 ms):** Render all stored threads/posts/mediations from SQLite immediately.
  2. If `today == board_state.last_generated_day`: **0 AI calls**.
  3. If `elapsed = today - last_generated_day >= 1`: Fire **1 bounded asynchronous wave** (`min(elapsed, 1)` wave; or `cap + 1` digest posts if `elapsed >= 3`) so returning after weeks away never causes a cost spike or spam wall.
- **Stochastic Met-NPC Selection:**
  - Eligible authors: met NPCs (`village_npcs.contact_id IS NOT NULL`, >=1 turn, non-archived village).
  - Deterministic-seeded weighted draw (prioritizing unmentioned recent player deeds, recency, and hearts) capped by Network Tier.
  - Per-language length & register calibrated to `pace::current` for that author's `(language_id, variety_id)`:
    - `AbsoluteZero/Beginner`: 8–18 words (1–2 short sentences)
    - `Intermediate`: 18–35 words (2–3 sentences)
    - `Advanced/Fluent`: 25–50 words (2–4 natural sentences)
    - Replies: 6–25 words (1–2 short sentences)

### 1.3 Coin Sink — "Call the Postman"
- Learner can spend **15 coins** to request an immediate fresh wave (1 new thread + 1–2 replies on open threads), capped at **3 paid deliveries per local day** (configured in `content/policies/behavioral-shaping.yaml`).
- Coin debit occurs atomically inside the `AdoptBoardWave` transaction (AI-graph G6) only after a valid wave is produced—never charging on provider failure.

---

## 2. Original Skelly Posts & Cross-Language Mediation

### 2.1 Original Skelly Top-Level Posts (Included in v1)
- Learner clicks **Post** on the board, picks one of their network languages, and writes, builds, or speaks a short update/question (e.g., asking for a recipe, sharing where they traveled, or mentioning a landmark from Track 2's Atlas).
- **Immediate local append:** Skelly's post appears on the board right away (zero wait), while the AI graph asynchronously runs:
  1. Reused `learning.assess-message` / `learning.observe-message` (domain learning evidence + `+8 coins` once understood, capped at 3 rewarded learner posts/day).
  2. `board.reply-to-learner` (1 batched call generating **1–2 short replies** from met NPCs who speak that language—or bridged languages if a hired Translator covers it—reacting directly to what Skelly said, capped at 3 replied learner posts/day to keep costs bounded).
- Records a `learner_posted` entry in `world_news_ledger` so villagers met later can reference what Skelly shared.

### 2.2 Cross-Language Mediation (CEFR Mediation Loop)
- **Hard monolingual barrier enforced in Rust:** A monolingual NPC in Language B is never eligible to reply to a Language A thread until an accepted mediation into Language B exists in `board_mediations`.
- **Manual Skelly Mediation:**
  1. Untranslated cross-language posts show a compact action: `Bridge to [Language B]`.
  2. Learner writes/builds a short relay in Language B (retaining full on-tap gloss/TTS access on the source post).
  3. `board.check-mediation` (`gemini-2.5-flash-lite`, `Reuse::Exact`, ~$0.00008/call) checks: (a) written in Language B, (b) preserves core meaning (`full | partial | missed`), and (c) if `missed`, returns a brief 1-sentence plain hint of what was left out (non-punitive retry, zero penalty).
  4. **On `full` or `partial`:**
     - Atomically commits `board_mediations(mediated_by = 'learner')`, awards **`+12 coins`** (one-time per `(post_id, target_language_id)`), records domain mediation credit, logs `post_mediated` to `world_news_ledger`, and asynchronously triggers **1 cross-language NPC reply** in Language B reacting to Skelly's relay!

---

## 3. Bilingual Translator & Moderator Quest + Upgrade Ladder

### 3.1 Language-Independent Bilingual Discovery
- **Direct multilingual overlap regions (`content/world/tongues.yaml`):** Computed dynamically via `Tongues::heard_at(lat, lon)` (already 244 of 803 cities = 30.4%, including 14+ `es↔en` cities like Miami, San Diego/Tijuana, San Antonio, Belmopan, Belize City; `es↔ar` Tangier/Laayoune; `ar↔fr` Rabat/Algiers/Tunis; `en↔fr` Montréal/Ottawa; `zh↔en` Singapore/Hong Kong). The **Translators** drawer shows a geographic clue pointing toward real overlap zones for any unbridged pair in the learner's network.
- **Non-adjacent pairs with 0 direct overlap (`ar↔en`, `ja↔en`, `de↔en`):** Both language-independent mechanisms work automatically:
  1. **Bilingual Café Travelers (`native/src/world/guests.rs`):** Visiting café guests with `learned == true` speak both their home language and the host village's language and can be hired directly in the café.
  2. **2-Hop Relay Chains:** E.g., an `ar↔es` translator + an `es↔en` translator automatically bridges `ar↔en` on the board.
- **Hiring requirement:** Complete **>=1 finished visit** with the bilingual NPC + spend coins.

### 3.2 Open-Book Network Upgrade Ladder (`content/policies/behavioral-shaping.yaml`)

| Network Tier | Requirement | Daily Free Cap (Posts / Replies) | Cross-Language & World Reach | Coin Sink |
| --- | --- | --- | --- | --- |
| **Tier 1: Village Notice Board** | Clear thorns on 1st `plaza` | 2 posts + 1 reply / day | Monolingual threads + manual Skelly posts & mediation across any met languages | 0 coins (15 coins/extra delivery) |
| **Tier 2: Postman Relay** | Hire 1st bilingual Translator (>=1 visit + **90 coins**) | 3 posts + 2 replies / day | Auto-translates **1 overflow post/day** per hired pair (`reading.translate`) + unlocks cross-language replies | 90 coins / translator |
| **Tier 3: Town Forum & Moderators** | Upgrade Translator to Moderator (**140 coins**) or `plaza` Tier 2+ | 4 posts + 4 replies / day (2–3 turn mini-threads) | Auto-translates up to **2 overflow posts/day** per pair; seeds cross-cultural prompts (recipes, local crafts from Track 2 Dossiers) & widens preceding-reputation reach | 140 coins / moderator upgrade |

*(Manual Skelly mediation stays available first on unbridged posts so hired translators scale capacity rather than stealing player agency.)*

---

## 4. Reputation Ledger ("Your Story Precedes You"), AI Graph & SQLite Migration (`v88 -> v89`)

### 4.1 Compact `world_news_ledger` (Zero Extra LLM Cost to Record)
- Deterministically appended in Rust during `settle_world` for: `place_freed`, `deed_done`, `wish_decided`, `building_upgraded`, `heart_reached`, `atlas_discovered` (Track 2 synergy!), `learner_posted`, `post_mediated`, `moderator_hired`.
- **Into Board waves:** Rust sifts <=4 unreferenced/highest-salience 1-line facts (~80–120 tokens) onto typed graph input ports (no hidden SQLite reads inside guards, per AI-graph G3).
- **Back into Village talks (`facts.rs::known()`):** Injects **<=2 concise lines** from recent board threads or neighboring `world_news_ledger` events (within `TIP_RANGE_KM = 900 km` or shared board threads) so newly met villagers recognize Skelly—adding **<1 ms** local Rust work and **0 extra LLM calls**.

### 4.2 AI-Graph Operations & Audited Cost Guardrails (`docs/notes/ai-graph-foundations.md`)
All calls run as versioned, inspectable, redacted AI-graph operations with transactional adoption (G1–G11):
1. `board.generate-wave` (v1, `standard` = `gemini-3-flash-preview`, `Activation::OnDemand`): 1 batched structured JSON call per wave (~$0.00165/wave).
2. `board.reply-to-learner` (v1, `standard` = `gemini-3-flash-preview`, `Activation::OnDemand`): 1 batched call generating 1–2 NPC replies to Skelly's post (~$0.0011/post).
3. `board.check-mediation` (v1, `fast` = `gemini-2.5-flash-lite`, `Reuse::Exact`, `Activation::OnDemand`): checks language + meaning preservation + optional 1-sentence hint (~$0.00008/check).
4. **Reused existing ops:** `reading.translate` (`gemini-2.5-flash-lite`, `Reuse::Exact` — for on-tap translation & hired translator auto-bridges, ~$0.000064/call) and `reading.gloss` (`gemini-3-flash-preview`, `Reuse::Exact` — **strictly lazy on learner tap only**; NEVER pre-glossed!).
- **Audited monthly budget:** **~$0.10–$0.16 / active learner / month** (including learner posts, daily waves, paid refreshes, mediations, and lazy reading aids).

### 4.3 SQLite Migration `v89_town_message_board` (`v88 -> v89`)
Additive consecutive migration (single transaction, recovery copy, rollback + equivalence tests; reuses existing `currency_ledger` with distinct `metadata_json.kind` tags so the immutable ledger trigger stays untouched):
- `world_news_ledger(id, learner_id, event_kind, village_id, npc_id, language_id, summary_key, args_json, salience, times_referenced, created_at)`
- `board_state(learner_id PRIMARY KEY, unlocked_at, last_generated_day, paid_refreshes_day, paid_refreshes_count, learner_posts_day, learner_posts_count)`
- `board_threads(id, learner_id, author_kind CHECK(author_kind IN ('npc','learner')), author_npc_id, village_id, language_id, variety_id, topic_tag, body, created_day, created_at, archived)`
- `board_replies(id, thread_id REFERENCES board_threads(id) ON DELETE CASCADE, author_kind, author_npc_id, village_id, language_id, variety_id, body, created_at)`
- `board_mediations(id, thread_id REFERENCES board_threads(id) ON DELETE CASCADE, target_language_id, target_variety_id, mediated_by CHECK(mediated_by IN ('learner','translator')), translator_npc_id, body, quality, created_at, UNIQUE(thread_id, target_language_id))`
- `board_translators(id, learner_id, npc_id, village_id, lang_a, lang_b, tier CHECK(tier IN (1,2)), hired_at, upgraded_at, UNIQUE(learner_id, npc_id))`
- Active feed retains last 60 threads (`archived = 0`) for fast 0 ms reads without deleting durable ledger/learning records.

---

## 5. UI, Aesthetics & Anti-Slop Verification Plan (When Implementation Is Authorized)

1. **Strict `.one-row` header & minimal visual chrome (`ui/README.md`, `space:check`, `words:check`):**
   - Header: `[Back]` · `Board` · `[Language]` · `[Translators]` · `[Post]` · `[Mail · 15]` (collapsing secondary keys cleanly into a single menu on narrow phone widths so nothing ever wraps to 2 lines!).
   - Plain functional labels <=6 words, zero marketing copy, zero fake social-media vanity clutter (no upvote counters, no fake follower counts, no infinite scroll).
   - Every post/reply/mediation renders inside `<ReadingLanguageScope language={...} variety={...}>` with `dir="auto"` and `<TargetMessage layout="compact" lookupWords />`—ensuring Arabic RTL and Spanish/English LTR mix cleanly on phone viewports.
   - Replies beyond 2 fold behind one press (`2 more replies`); translator roster lives in a clean `DetailDialog` / fold behind `[Translators]`.
2. **Pre-Ship Live Anti-Slop Feed Audit:**
   - Generate **>=20 sample daily waves + Skelly-post replies + cross-language mediated threads** across Spanish, English, and Arabic at Beginner, Intermediate, and Advanced levels.
   - Audit every generated post/reply for: (a) conciseness within word budget, (b) genuine grounding in `world_news_ledger` / Track 2 Place Dossiers rather than generic AI pleasantries, (c) strict language barrier adherence, and (d) zero leaked prompt instructions.
3. **Automated & Visual Gates:**
   - Native tests: deterministic selection, catch-up cap `min(elapsed, 1)`, coin reservation/refund on failure, monolingual reply guard, 2-hop relay resolution, `v88 -> v89` migration rollback & equivalence.
   - AI-graph contract & redaction tests (`graph_evidence::failure`, `Reuse::Exact`).
   - UI tests + `npm run check:fast`, `npm run build`, and `npm run space:check -- --pictures` inspected visually on phone + desktop in English, German, and Arabic.
