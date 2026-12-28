# Systems on Systems: Master Design Blueprint & Research Roadmap

- **Status:** Tracks 1 (`v87`), 2 (`v88`), and 3 (`v89`) Implemented & Verified (2026-12-28); ready for hands-on playtesting & live-LLM anti-slop tuning before Tracks 4–6.
- **Follows:** [30-motivation-return-and-meaningful-play-research.md](30-motivation-return-and-meaningful-play-research.md).
- **Purpose:** Capture the user's high-level game design vision into one structured, auditable blueprint, map each concept onto existing SkellySpeak foundations, flag open design questions, and decompose the upcoming research/specification work into parallel tracks suitable for multi-agent work.

---

## 1. Guiding Design Principles

1. **Empirical game design:** Ground difficulty calibration, procedural generation, coaching pedagogy, and return loops in empirical SLA, cognitive-psychology, and game-design research rather than ad-hoc intuition.
2. **Systems on systems with clocks:** Layer interlocking systems on distinct rhythms (single turn → single visit → daily board cadence → multi-town travel arc → long-term Atlas & town growth) so players have varied, authentic reasons to return—while every system still drives real language practice.
3. **Depth first (Spanish & English pilot):** Build deeper Wikipedia/Wikidata grounding and prove the new loops in **Spanish and English** before scaling extraction across all 6,981 places and 27+ languages.
4. **No background daemons required for clocks:** Daily/async rhythms (message board posts, visitors, events) resolve **lazily when opened** using elapsed wall-clock time, with optional coin-funded triggers.
5. **Reuse existing core infrastructure:** Build on the existing token-level gloss/translation reading stack, the existing `drill/` speaking/practice tools, the existing multilingual language-reach map (`tongues.yaml`), the opening lore's Great Skelly (`beginning/story.ts`), and the [AI graph foundations](../ai-graph-foundations.md).
6. **Latency & snappiness are non-negotiable (TTFT / TTFR):** Never add sequential LLM calls, extra network hops, or prompt bloat onto the conversation reply path. Dossier lookup, storylet selection, pacing math, and board-state checks stay local deterministic Rust (<1 ms). Existing board threads render immediately from SQLite; lazy daily generation streams/loads asynchronously without blocking navigation or chat. Any new step between a learner message and its reply must appear in timing instrumentation.
7. **Continuous anti-slop & aesthetics gate:** Every new prompt rule, generated text, pixel-art prop/archetype, and UI surface must pass concrete aesthetic and anti-slop checks before shipping: live small-LLM transcript tests (catching robotic evasion, trivia-spam, or AI mush), strict `.one-row` / `words:check` / `space:check` phone+desktop+German+Arabic screenshot reviews, and integer-pixel 6-tone palette discipline. No cluttered HUD overlays or ugly bolted-on modals.
8. **Focused scope (Tracks 1–3 first):** Lock down and complete Tracks 1, 2, and 3 cleanly before spreading into Tracks 4–6.

---

## 2. Directional Decisions Captured (2026-12-28)

| Area | Captured Direction | Status |
| --- | --- | --- |
| **Between-session pull** | Build **both** a **Traveler's Atlas** and **cross-town real-world travel/story chains** together | **Implemented & verified** ([Note 36](36-spec-track-2-grounded-pcg-pilot.md)) |
| **Real-world grounding** | Deeper Wikipedia/Wikidata grounding, **full 48-place Spanish & English pilot** (24 Spanish + 24 English) from the start | **Implemented & verified** ([Note 36](36-spec-track-2-grounded-pcg-pilot.md)) |
| **Bramble time decay** | **Turn off** time-based bramble regrowth by default; replace with welcoming async visitors, events, and living town updates | **Implemented & verified** (`ring_pace_days = 0` default; [Note 36](36-spec-track-2-grounded-pcg-pilot.md)) |
| **Adaptive difficulty** | Calm auto (`2 up / 2 down` at Normal) + 1-tap post-talk offer after 1 strained talk + in-talk quick adjust; free gloss allowance (`~1 word in 10`) separated from heavy reliance | **Implemented & verified** ([Note 35](35-spec-track-1-adaptive-difficulty.md)) |
| **Cross-town social loop** | Full v1 **Town Message Board** ("all of the above"): lazy daily waves, coin refresh, original Skelly posts, Skelly cross-language mediation, bilingual translators/moderators (`tongues.yaml` + café travelers + 2-hop relays), and `world_news_ledger` | **Implemented & verified** (Old-Reddit layout reusing `<TargetMessage>`; [Note 37](37-spec-track-3-town-message-board.md)) |
| **Diegetic practice mini-games** | Re-integrate older drill/practice tools as a town **Gym** (repeat phrases encountered in talks) and an unlockable **Garden** (flashcard/recognition weeding against encroaching brambles/beetles) | Deferred until Tracks 1–3 complete |
| **True-zero onboarding** | Reconsider "Absolute Zero" chat alone as unrealistic for true beginners; use the **giant world-scale Skelly** from the opening as a diegetic, word-by-word **"Ratatouille-style" coach** (using synthetic skeleton keyframes for now, designed to swap in offline FreeMoCap-generated motion-capture assets later) | Deferred until Tracks 1–3 complete |

---

## 3. How the Systems Interlock ("Systems on Systems")

```mermaid
flowchart LR
  Map["Real-World Map & Place Dossiers\n(Spanish & English pilot)"] --> Space["Grounded Spaces & Indexical Props"]
  Space --> Talk["Grounded Storylet & Info-Gap Talks"]
  Skelly["Great Skelly Coach\n(True-Zero Ratatouille Aid + future mocap assets)"] -.-> Talk
  Pace["Empirical Bidirectional\nAdaptive Difficulty"] <--> Talk

  Talk --> Atlas["Traveler's Atlas &\nCross-Town Story Chains"]
  Talk --> Coins["Coins & Resources"]
  Talk --> Phrases["Encountered Phrases &\nVocabulary Evidence"]

  Atlas --> Map
  Talk --> Board["Town Message Board\n(Daily Lazy Cadence + Reputation)"]
  Coins --> Board
  Map -->|"Bilingual regions"| Bilingual["Find & Hire Bilingual\nTranslators / Moderators"]
  Coins --> Bilingual
  Bilingual -->|"Unlocks cross-language\nthreads & capacity"| Board
  Board -->|"Reputation precedes Skelly\n& seeds new leads"| Talk

  Phrases --> Gym["Town Gym\n(Speak & Repeat Mini-Game)"]
  Phrases --> Garden["Town Garden\n(Recognition / Weeding Mini-Game)"]
  Gym --> Coins
  Garden --> Coins
```

---

## 4. Detailed Capture of the Seven Pillars

### Pillar 1: Sophisticated Grounded Procedural Generation (Geography, Space & Conversations)
*Flagged by user for a dedicated deep-dive research pass before design.*

- **Problem to solve:** Current procedural spaces and conversations feel uniform and disconnected from the real Earth data already shipped in `ui/public/world/{land,outlines}.png`, `content/world/place-gazetteer.yaml`, and `content/world/areas.yaml`. Conversations also feel awkward or repetitive when small models juggle rigid linear beat sheets plus generic small-talk fallbacks.
- **Vision:**
  - Upgrade offline extraction (`tools/world-gazetteer/`) to build rich, verifiable **Place Dossiers** from Wikipedia, Wikidata, GeoNames, and OpenStreetMap/geographic features—piloted **depth-first in Spanish and English**.
  - Couple physical geography and local facts directly to **town layout, landmarks, and interactive props** so two towns feel structurally distinct.
  - Replace rigid 4-beat generic small talk with **grounded conversational generation** (storylets, local facts, information-gap goals, and real conversational responsiveness).
- **Deep-dive research required:**
  - State of the art in **grounded PCG for narrative spaces** (combining real-world geographic/knowledge graphs with rule-based/constraint spatial layouts and storylet engines without falling into "10,000 bowls of oatmeal" or LLM hallucination).
  - Best practices for **small/fast LLM dialogue architecture** that preserves communicative naturalness, stays grounded in verified local facts, and supports learner-driven questions without breaking pacing or word-level difficulty constraints.

---

### Pillar 2: Traveler's Atlas & Cross-Town Real-World Story Chains
- **Vision:** Combine a persistent **Traveler's Atlas** with **cross-town travel/story chains** so every conversation connects to a larger real-world journey and gives players something compelling to think about between sessions.
- **Core mechanics:**
  - **Traveler's Atlas / Field Journal:** Populates entries *only* as you uncover real facts, local customs, dishes, landmarks, and regional expressions through conversation—creating an intrinsic collection artifact.
  - **Cross-Town Chains & Preceding Reputation:** Actions and conversations in one town propagate along real geographic neighbors so when you arrive somewhere new, locals already have context (*"You're that skeleton who helped Manuel over in [nearby town]"*).
  - **Open Leads:** Pin 1–2 concrete, player-chosen leads on the map at the end of a session so reopening tomorrow picks up an intriguing thread rather than a generic chore.
- **Existing assets:** `content/world/place-gazetteer.yaml`, `native/src/world/{facts,overland,here}.rs`, `ui/src/features/world/overland/`.

---

### Pillar 3: The Town Message Board / Postman Network (Reddit-Style Cross-Town Forum)
- **Vision:** Once you set up/open the village square (town center), it unlocks a shared **Reddit-style town message board** connecting the NPCs you have spoken with across your freed places.
- **Core mechanics:**
  - **Connected NPC community:** Met NPCs post about their lives, local culture, shared interests (e.g., regional food), their towns, the brambles, and their experiences talking with Skelly—making your story precede you across the world.
  - **Lazy daily cadence (no background daemon):** When you open the board on a new day, each met NPC has a stochastic probability to contribute 1 short post (keeping generation bounded and fast).
  - **Coin sink for fresh updates:** Players can spend coins to trigger a new board update/batch on demand.
  - **Native-language reading via existing token infrastructure:** Posts appear in each NPC's natural language using SkellySpeak's existing translatable/glossable message-token UI, so browsing the board is itself authentic, supported reading practice.
  - **Cross-language mediation (Skelly as bridge):** When your network spans multiple languages (e.g., English, Spanish, Arabic), monolingual NPCs cannot read each other's posts. Skelly can supply/append translations to enable cross-language dialogue between characters from different cultures.
  - **Quest loop — Recruiting Bilingual Translators & Moderators:**
    - Use SkellySpeak's real-world multilingual map (`content/world/tongues.yaml`, where overlapping language reaches already identify multilingual regions) to figure out where bilingual NPCs are likely to live.
    - Travel there, meet bilingual villagers, and **hire them with coins** as board **translators and moderators**.
    - **Board upgrades under the hood:** Recruiting translators/moderators expands board capacity—unlocking automatic cross-language threads, more frequent updates, higher post volume, and longer multi-NPC discussions.
- **Key architectural constraints & open questions:**
  - Must use the [AI graph architecture](../ai-graph-foundations.md) with strict token/cost budgets, durable SQLite tables (consecutive format migration), and redaction/observability compliance.
  - Need to specify: exact post-generation cap per day, how player-authored translations are validated (meaning check vs. gloss assist), how NPC memory/reputation summaries stay compact so prompts don't bloat, and how multi-language thread rendering stays clean on phone widths (`space:check`).

---

### Pillar 4: Turning Off Bramble Time Decay & Adding Positive Async World Life
- **Decision:** Turn **off** time-based bramble regrowth. Keep brambles strictly as the **forward exploration frontier** (uncovering new territory by communicating).
- **Replacement return hooks:**
  - Daily lazy updates on the **Town Message Board** (Pillar 3).
  - **Async visitors & events:** Visiting travelers from other real towns appearing in your café, seasonal/regional moments, and NPC follow-ups on decisions you made earlier.
  - Returning after a day or a week feels welcoming and curious rather than punitive.
- **Existing assets:** `native/src/world/{ring,guests,wishes}.rs`, `content/policies/behavioral-shaping.yaml`.

---

### Pillar 5: Empirical Bidirectional Adaptive Difficulty & Free-Help Calibration
*Flagged by user as an early, high-leverage fix once the empirical rule is nailed down.*

- **Problem confirmed in code:** In `native/src/learning/learner/pacing/{evidence,rule}.rs`, mapping all help signals (`LookedUp`, `Translated`, `Lost`, `AlwaysTranslated`, `Given`) to `Shown::Nothing` makes downward movement mathematically impossible for `Side::Understanding` outside Pick mode (`Cause::Missed`).
- **User direction:**
  - Keep it **obvious/transparent** and **empirically grounded**.
  - Allow a **free allowance of light help** (e.g., 1–2 word gloss lookups per message/talk should not penalize or count against progress).
  - Distinguish light lookup from heavy reliance (e.g., toggling a **full translation** or pressing **"I don't understand"**), which may negate upward credit and/or signal that difficulty should calibrate downward—without feeling punitive.
  - Give players clear, direct control over difficulty.
- **Focused research needed before spec:**
  - SLA empirical thresholds for lexical coverage and gloss usage (e.g., 90–98% coverage bands, Nation / van Zeeland & Schmitt / Laufer; when gloss lookups support incidental vocabulary acquisition vs. signal comprehension overload).
  - Psychometric staircase / Bayesian / Elo / PFA pacing models vs. simple transparent talk-level rules (balancing mathematical soundness with human readability on the Difficulty screen).
  - Non-punitive framing & player-agency controls (in-talk one-tap simpler/richer + collaborative post-talk calibration offers).

---

### Pillar 6: Diegetic Mini-Games — The Gym & The Garden
- **Vision:** Reclaim and modernize the older drill/practice mechanics by embedding them directly into living town spaces that reward resources/coins and feed back into the main world economy.
- **The Gym (Speaking & Repetition Mini-Game):**
  - Reuses the existing speaking/repetition drill infrastructure (`ui/src/features/drill/`, audio recording/transcription/pronunciation pipelines).
  - Pulls **phrases you actually encountered in your conversations** so practice is personally meaningful rather than generic textbook lines.
  - Completing speaking sets yields coins/resources usable in the world (e.g., triggering message board updates, hiring moderators, upgrading buildings).
- **The Garden (Flashcard / Recognition / Weeding Mini-Game):**
  - Unlockable town garden space.
  - Frame spaced-repetition recognition drills diegetically as **weeding encroaching Babel brambles or fending off "Babel beetles"** trying to overtake the garden.
  - Keeps domain learning evidence (`ConstructState`, review scheduling) cleanly separated from the garden presentation metaphor (per `AGENTS.md`).
- **Open questions:** What exact resource loop links Gym + Garden to the Town Message Board and village growth without turning either mini-game into mandatory grind?

---

### Pillar 7: The Great Skelly as "Ratatouille-Style" True-Zero Coach (+ Future Mocap Assets)
- **Pedagogical insight:** Relying on ultra-restricted "Absolute Zero" NPC dialogue alone is unrealistic when a learner has **literally zero background** in a language (especially non-cognate languages or unfamiliar scripts). True beginners need an explicit, patient outside guide explaining what is happening at every step.
- **Ludonarrative solution:**
  - Use the **giant world-scale skeleton ("All of Skelly")** already introduced in `ui/src/features/world/beginning/story.ts` as the diegetic embodiment of the Coach.
  - When the learner asks for coaching help, an animation calls in the Great Skelly to lean in and deliver **tight, "Ratatouille-style" handholding**: breaking down what the villager just said word-by-word, explaining each grammatical turn, and walking through how to build and pronounce a response.
  - **Animation asset strategy (future, not now):** For now, use synthetic/procedural skeleton keyframes just like the opening intro. Keep the skeletal animation asset format clean and swappable so that in the future, full-body human motion-capture assets generated offline with **FreeMoCap** can drop in to replace the synthetic keyframes for both Coaching and the Gym—with no FreeMoCap runtime dependency in the app.
- **Research & design needed:**
  - SLA/instructional design research on **true-zero (pre-A1) conversational scaffolding** (translanguaging, explicit micro-explanations, progressive fading of support as competence grows).
  - Clear boundary between the villager's voice (natural target language) and the Great Skelly's voice (learner's interface language, step-by-step scaffolding), plus how this interacts with Adaptive Difficulty (Pillar 5) and `space:check` on phone screens.

---

## 5. Multi-Agent Research & Specification Tracks (Before Any Code)

Each track below is scoped so it can be researched and specified independently (including in parallel across dedicated research/planning agents), producing concrete specs for user review before implementation begins:

| Track | Scope | Research & Spec Deliverables | Status |
| --- | --- | --- | --- |
| **Track 1: Empirical Adaptive Difficulty** | Free-help thresholds (`~1 word in 10`), bidirectional math replacing the one-way ratchet, `v87` migration, calm `2/2` auto + 1-tap post-talk offer + in-talk quick adjust | Research: [32](32-adaptive-difficulty-calibration-research.md) · **Spec: [35](35-spec-track-1-adaptive-difficulty.md)** | **Spec ready for sign-off (Build 1st)** |
| **Track 2: Grounded Procedural Generation (48-Place Pilot)** | 48 Spanish & English Place Dossiers, 5 new spatial archetypes, 12 clickable indexical props, visit-scoped storylet talks + live anti-slop/TTFT prompt gate, bramble decay off, `v88` Atlas/leads migration | Research: [33](33-grounded-pcg-pilot-research.md) · **Spec: [36](36-spec-track-2-grounded-pcg-pilot.md)** | **Spec ready for sign-off (Build 2nd)** |
| **Track 3: Town Message Board & Bilingual Network** | Full v1 board: lazy daily waves, coin sink, original Skelly posts, Skelly cross-language mediation, bilingual translators/moderators, `world_news_ledger`, `v89` migration, anti-slop feed audit | Research: [34](34-town-message-board-and-mediation-research.md) · **Spec: [37](37-spec-track-3-town-message-board.md)** | **Spec ready for sign-off (Build 3rd)** |
| **Track 4: Traveler's Atlas UI & Async Visitors** | Full Atlas browser UI + positive async seasonal events (building directly on `v88` Atlas/leads tables) | Deferred until Tracks 1–3 land | Deferred |
| **Track 5: Great Skelly True-Zero Coach** | Pre-A1 scaffolding pedagogy, Ratatouille-style step-by-step coaching flow, swappable skeletal animation asset format (synthetic keyframes now, offline FreeMoCap-generated mocap assets later) | Deferred until Tracks 1–3 land | Deferred |
| **Track 6: Diegetic Gym & Garden Mini-Games** | Mapping existing `drill/` speaking tools to the Gym and spaced-repetition recognition to Garden weeding/beetles + shared resource economy | Deferred until Tracks 1–3 land | Deferred |

---

## 6. Execution Sequence (Pending Final User Sign-Off)

No application code is modified until the user reviews and approves the locked specs ([35](35-spec-track-1-adaptive-difficulty.md), [36](36-spec-track-2-grounded-pcg-pilot.md), [37](37-spec-track-3-town-message-board.md)):
1. **Build Track 1 (`v87`)** — smallest, cleanest self-contained win fixing the adaptive difficulty ratchet, free gloss allowance, and learner controls.
2. **Build Track 2 (`v88`)** — offline 48-place Spanish & English Place Dossier pipeline (with human review), spatial archetypes/indexical props (with pixel-art & `space:check` review), bramble decay off, and visit-scoped grounded storylet talks gated by a live 24-talk small-LLM anti-slop & TTFT benchmark.
3. **Build Track 3 (`v89`)** — full v1 Town Message Board (lazy daily waves, coin sink, Skelly posts, cross-language mediation, bilingual translators/moderators, `world_news_ledger`), gated by a 20-wave anti-slop feed audit and phone/RTL screenshot checks.
