# Systems on Systems: Master Design Blueprint & Research Roadmap

- **Status:** Planning & Design Capture (2026-12-28). **No code changes authorized yet.**
- **Follows:** [30-motivation-return-and-meaningful-play-research.md](30-motivation-return-and-meaningful-play-research.md).
- **Purpose:** Capture the user's high-level game design vision into one structured, auditable blueprint, map each concept onto existing SkellySpeak foundations, flag open design questions, and decompose the upcoming research/specification work into parallel tracks suitable for multi-agent work.

---

## 1. Guiding Design Principles

1. **Empirical game design:** Ground difficulty calibration, procedural generation, coaching pedagogy, and return loops in empirical SLA, cognitive-psychology, and game-design research rather than ad-hoc intuition.
2. **Systems on systems with clocks:** Layer interlocking systems on distinct rhythms (single turn → single visit → daily board cadence → multi-town travel arc → long-term Atlas & town growth) so players have varied, authentic reasons to return—while every system still drives real language practice.
3. **Depth first (Spanish & English pilot):** Build deeper Wikipedia/Wikidata grounding and prove the new loops in **Spanish and English** before scaling extraction across all 6,981 places and 27+ languages.
4. **No background daemons required for clocks:** Daily/async rhythms (message board posts, visitors, events) resolve **lazily when opened** using elapsed wall-clock time, with optional coin-funded triggers.
5. **Reuse existing core infrastructure:** Build on the existing token-level gloss/translation reading stack, the existing `drill/` speaking/practice tools, the existing multilingual language-reach map (`tongues.yaml`), the opening lore's Great Skelly (`beginning/story.ts`), and the [AI graph foundations](../ai-graph-foundations.md).

---

## 2. Directional Decisions Captured (2026-12-28)

| Area | Captured Direction | Status |
| --- | --- | --- |
| **Between-session pull** | Build **both** a **Traveler's Atlas** and **cross-town real-world travel/story chains** together | Direction agreed; needs spec |
| **Real-world grounding** | Deeper Wikipedia/Wikidata grounding, **depth-first for Spanish and English** before global extraction | Direction agreed; needs deep research + schema |
| **Bramble time decay** | **Turn off** time-based bramble regrowth; replace with welcoming async visitors, events, and living town updates | Direction agreed; needs spec |
| **Adaptive difficulty** | Fix the upward-only ratchet; keep it obvious/transparent and empirically grounded (free light help like 1–2 word glosses vs. heavier reliance like full translations) | Direction agreed; early high-leverage fix after empirical rule review |
| **Cross-town social loop** | Add a **Reddit-style Town Message Board** unlocked via the village square, with daily stochastic NPC posts, coin-triggered updates, cross-language mediation, and recruitable bilingual moderators | New concept captured; needs architecture + cost/AI-graph spec |
| **Diegetic practice mini-games** | Re-integrate older drill/practice tools as a town **Gym** (repeat phrases encountered in talks) and an unlockable **Garden** (flashcard/recognition weeding against encroaching brambles/beetles) | New concept captured; needs design spec |
| **True-zero onboarding** | Reconsider "Absolute Zero" chat alone as unrealistic for true beginners; use the **giant world-scale Skelly** from the opening as a diegetic, word-by-word **"Ratatouille-style" coach** (with future FreeMoCap animation) | New concept captured; needs pedagogy + UX spec |

---

## 3. How the Systems Interlock ("Systems on Systems")

```mermaid
flowchart LR
  Map["Real-World Map & Place Dossiers\n(Spanish & English pilot)"] --> Space["Grounded Spaces & Indexical Props"]
  Space --> Talk["Grounded Storylet & Info-Gap Talks"]
  Skelly["Great Skelly Coach\n(True-Zero Ratatouille Aid + future FreeMoCap)"] -.-> Talk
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

### Pillar 7: The Great Skelly as "Ratatouille-Style" True-Zero Coach (+ Future FreeMoCap)
- **Pedagogical insight:** Relying on ultra-restricted "Absolute Zero" NPC dialogue alone is unrealistic when a learner has **literally zero background** in a language (especially non-cognate languages or unfamiliar scripts). True beginners need an explicit, patient outside guide explaining what is happening at every step.
- **Ludonarrative solution:**
  - Use the **giant world-scale skeleton ("All of Skelly")** already introduced in `ui/src/features/world/beginning/story.ts` as the diegetic embodiment of the Coach.
  - When the learner asks for coaching help, an animation calls in the Great Skelly to lean in and deliver **tight, "Ratatouille-style" handholding**: breaking down what the villager just said word-by-word, explaining each grammatical turn, and walking through how to build and pronounce a response.
  - **Future roadmap hook:** Author expressive motion-captured animations for the Great Skelly (both in Coaching and in the Gym) using **FreeMoCap**.
- **Research & design needed:**
  - SLA/instructional design research on **true-zero (pre-A1) conversational scaffolding** (translanguaging, explicit micro-explanations, progressive fading of support as competence grows).
  - Clear boundary between the villager's voice (natural target language) and the Great Skelly's voice (learner's interface language, step-by-step scaffolding), plus how this interacts with Adaptive Difficulty (Pillar 5) and `space:check` on phone screens.

---

## 5. Multi-Agent Research & Specification Tracks (Before Any Code)

Each track below is scoped so it can be researched and specified independently (including in parallel across dedicated research/planning agents), producing concrete specs for user review before implementation begins:

| Track | Scope | Research / Spec Deliverable | Suggested Priority |
| --- | --- | --- | --- |
| **Track 1: Empirical Adaptive Difficulty** | Free-help thresholds (glosses vs. full translation vs. "lost"), bidirectional math replacing the one-way ratchet, transparent UI + in-talk/post-talk control | Research note + exact proposed rule table & state-transition spec | **1 (Fastest high-leverage fix)** |
| **Track 2: Grounded Procedural Generation (Deep Dive)** | Real-world Place Dossier pipeline (Wikipedia/Wikidata/GeoNames/OSM — Spanish & English pilot), geography-to-space indexical generation, storylet/information-gap LLM conversation architecture | Deep-dive research report + dossier schema + conversation generation architecture proposal | **1 (Core fun & anti-repetition lever)** |
| **Track 3: Town Message Board & Bilingual Network** | Daily lazy cadence, stochastic post budget, coin sink, AI-graph generation design, player mediation, bilingual NPC discovery via `tongues.yaml`, moderator upgrade tree | Architecture & economy spec + AI-graph cost/latency estimate | **2 (Core between-session pull)** |
| **Track 4: Traveler's Atlas, Story Chains & Async Return** | Atlas artifact design, cross-town reputation & linked travel threads, turning off bramble decay, positive async visitors/events | Design spec + data-model impact review | **2 (Coupled with Tracks 2 & 3)** |
| **Track 5: Great Skelly True-Zero Coach** | Pre-A1 scaffolding pedagogy, Ratatouille-style step-by-step coaching flow, UI/animation contract (and FreeMoCap export format hook for later) | Pedagogy research + UX flow spec | **3** |
| **Track 6: Diegetic Gym & Garden Mini-Games** | Mapping existing `drill/` speaking tools to the Gym and spaced-repetition recognition to Garden weeding/beetles + shared resource economy | Design spec + existing `drill/` reuse audit | **3** |

---

## 6. Suggested Next Moves (Still Planning / Research Phase)

No code will be modified until specs are reviewed and approved. Good immediate next steps are:
1. **Launch parallel deep-dive research runs on Track 1 (Empirical Adaptive Difficulty) and Track 2 (Grounded Procedural Generation for Spaces & Conversations)**—the two tracks you specifically called out as needing deep empirical grounding—and optionally **Track 3 (Town Message Board architecture & cost modeling)** alongside them.
2. Or walk through any single pillar above first to refine the concept before kicking off the research tracks.
