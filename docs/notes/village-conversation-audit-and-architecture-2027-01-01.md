# Village Conversation Audit, Literature Survey, and Empirical Architecture Experiments

- **Date:** 2027-01-01
- **Status:** Investigation, literature survey, live empirical experiment results, **Phase 1–4 implementation, live 5-city end-to-end verification (`listens_to_villagers` + local FastAPI server), and browser UI verification (`space:check`) completed.**
- **Total live API spend:** **$0.1488** across offline prompt experiments ($0.0948, 160 calls) plus two live end-to-end app verification runs ($0.0540, 9 full multi-turn visits through the local FastAPI server; cap: $0.50).
- **Related notes:** [difficulty-prompt-experiments-2026-12-28.md](difficulty-prompt-experiments-2026-12-28.md), [skellynet-living-board-design-2026-12-28.md](skellynet-living-board-design-2026-12-28.md), [25-talks-that-make-sense-and-panels-with-room.md](town-game-transition/25-talks-that-make-sense-and-panels-with-room.md), [26-talks-that-go-on.md](town-game-transition/26-talks-that-go-on.md).

---

## 1. Observed Defects in Current Implemented Behavior

Inspecting the active code (`native/src/world/`, `native/src/conversations/`, `content/world/`, `content/prompts/conversation/`) and saved real transcripts on disk (`.local/village-talks/asks-nothing.heard.jsonl`, `.local/village-talks/difficulty-refined.heard.jsonl`) identified five interacting root causes:

1. **Absurd micro-chore card/header titles + UI/LLM split-brain:**
   - Every village visit picks a scene from `content/world/{stories,local-stories,wild,guests}.yaml` (e.g., `arrive-chair`: `"{name} has a chair for you."`, `arrive-early`: `"{name} is always up early."`, `arrive-door`: `"{name} has a new door."`).
   - `native/src/world/snapshot.rs` pipes `playing.scene.title` into `TalkView.scene`, rendered both on the villager card (`Dialogue.tsx`) and at the top of the conversation (`TalkScene.tsx`).
   - At `Beginner`–`Fluent`, `conversation_sparks.rs` replaces the scene inside the LLM prompt with an `OrganicVisit` spark, but `TalkView.scene` still shows the unused `stories.yaml` title.
2. **Repetitive `"Are you tired?"` openings:**
   - 12 authored scenes across `local-stories.yaml` (7), `wild.yaml` (3), and `stories.yaml` (2) hardcode `"Are you tired?"` / `"Are you tired too?"` because `first-words.yaml` has only ~5 personal-state adjectives.
   - Tagged arrivals (`arrive-nights` for `cold`, `arrive-late` for `night`) are prioritized over generic `any` arrivals in `local_stories.rs`, so cold locales (e.g., Iceland) and evening play sessions hit `"Are you tired?"` disproportionately often.
3. **Hard beat railroading & random survey queues at `AbsoluteZero`:**
   - Every new language defaults to `Difficulty::AbsoluteZero` (`villagers.rs`).
   - `visit_prompt.rs` explicitly disables `OrganicVisit` at `AbsoluteZero` and injects `in_short.whole` (*"Say exactly that in the target language... Nothing may be missing"*) at `temperature = 0.3`.
   - Because `hearing_graph` runs in parallel with reply generation, `visit_prompt.rs` unconditionally selects `Turn::Answered`, and `Turn::Asked::goes_on()` returns `true` (`world/hearing/mod.rs`). Asking a question advances the beat counter anyway.
   - After 4 beats, `scenes.rs` falls into `stories.more` — a flat queue of unrelated survey lines (*"Is your home big or small?"*, *"Do you have a cat too?"*, *"Do you like red or green?"*).
4. **System prompt bloat (~2,000 tokens) and contradictory rules:**
   - Live prompts in `.local/village-talks/` average **~1,996 prompt tokens/turn** for a 10–20 word reply, stacking 25+ constraints (`base.md`, 3× `target_writing`, `visit.interaction`, `situation`, 9–12 `facts`, `response.md`, multi-branch `choose` tree, `answer`, `followup_directive`/`in_short`, `talk`, `address`, `ceiling`, `asks_nothing`).
   - `conversation_prompt.rs` clears `persona.background`, `interests`, and `current_situation` for all village visits.
   - Existing `asks-nothing.heard.jsonl` transcripts show Carmen in Madrid slipping straight into tour-brochure fact-checking (Puerta del Sol Kilometer Zero on T0 → fried squid sandwiches on T1) despite `visit.yaml` saying *"never like a tour brochure"*.
5. **No in-character scaffold for meta-language / L1 questions:**
   - `base.md` bans English/teaching commentary, while `AbsoluteZero` demands the next scripted beat verbatim. When a zero-word learner asks *"how do you say 'are you a skeleton'?"*, the villager cannot help and pivots straight to `"Here is a good chair. What is your name?"`.

---

## 2. Literature Grounding

### A. Generative Gameplay & Procedural Dialogue
- **Storylets & Quality-Based Narrative (Emily Short; Failbetter Games):** Macro world state and mechanical prerequisites belong in deterministic game logic; surface dialogue should improvise within a bounded situation rather than reading a linear beat tree aloud regardless of player agency.
- **Contextual Rule Databases & Salience Scoring (Elan Ruskin, Valve GDC 2012; *Hades* dialogue queues):** Instead of dumping every known world fact into one context, score eligible hooks by **specificity/salience** (live player action / SkellyNet event > active game mechanic > 1 local flavor detail) and emit only the top 1–2 hooks.
- **Memory Admission Control & Retrieval Pitfalls (Park et al., *Generative Agents*; MaRS / Symbolically Scaffolded Play, 2024–2025):** Dumping unfiltered facts causes "fact-checklist / encyclopedia syndrome" and context dilution. High-constraint mechanical NPCs (shopkeepers, wish choices) need explicit compact state variables; casual neighbors perform better with lighter constraints and restored character traits.

### B. LLM Prompting & Multi-Turn Dialogue Control
- **The "Curse of Instructions" (Harada et al., ICLR 2025, *ManyIFEval*):** Simultaneous compliance across $N$ instructions decays geometrically ($p^N$). A 25-constraint, 2,000-token prompt systematically drops mid-prompt rules (verified empirically below: baseline leaked real-world currency `krónur` 3/3 times in Icelandic despite an explicit rule forbidding country currencies).
- **Multi-Turn Degradation (Laban et al., ICLR 2025) & Lost in the Middle (Liu et al., TACL 2024):** Multi-turn conversations degrade when models lock early onto rigid constraints or lose mid-prompt rules; recency anchors (`ceiling.md`) work best when the prompt above them is short and non-contradictory.
- **Thought-First / Structured Micro-Plan:** Separating a short deliberative step (classify what the learner actually did + pick communicative move) from surface target-language generation improves responsiveness, prevents accidental railroading, and stabilizes difficulty bands without adding a second network round-trip.

### C. Second-Language Acquisition (SLA) for Pre-A1 / Beginner Partners
- **Decoupling Linguistic Difficulty from Conversational Agency (Almasi & Kristensen-McLachlan, BEA 2025; Long's Interaction Hypothesis):** Keeping vocabulary/syntax inside Pre-A1/A1 does *not* require removing topic responsiveness. Beginners learn fastest through **recasting**, **negotiation of meaning**, and **responsive modeling** tied to what they actually want to say.
- **Meta-language & Mixed-L1 Handling:** When a pre-A1 learner asks *"how do you say X?"* or mixes L1 words into L2, an in-character partner can stay strictly in the target language while **immediately modeling the requested word/phrase in a short, playful sentence** — avoiding both English lecturing (which belongs to the private Coach) and ignoring the learner.

---

## 3. Empirical Experiments

### Design
Two controlled multi-turn rounds were executed via OpenRouter (`reasoning: {"enabled": false}`, exact production model `google/gemini-3-flash-preview` plus `google/gemini-2.5-flash-lite` in Round 2) across **7 multi-turn scenarios** covering **5 languages and 3 writing systems** (Icelandic, French, Spanish, Japanese, Levantine Arabic), testing:
- `S1` Icelandic AZ: learner asks *"how do you say 'are you a skeleton'?"*, practices it, jokes, then rejects *"tired"* to talk about Iceland.
- `S2` French AZ (Odette): **safety counterexample** — passive 1-word beginner (`"Bonjour!"`, `"Oui"`, `"Non"`, `"Je ne comprends pas"`).
- `S3` Spanish Beginner (Madrid): SkellyNet Toledo-vs-Madrid churros rivalry + weather pivot + goodbye.
- `S4` Japanese AZ (Kyoto): non-Latin, no-space script, stuck in brambles, mixed English/Japanese steering.
- `S5` Spanish Intermediate (Oaxaca): blunt refusal of craft, gossip pivot, C1 philosophical prompt testing B1 drift resistance.
- `S6` Icelandic Beginner (Akureyri): shop prices, insufficient coins (12 vs 18), purchase (8), then casual local chat.
- `S7` Levantine Arabic AZ (Damascus, Round 2): RTL dialect, mixed L1 (*"How do you say 'cat'?"*), SkellyNet cat-stole-cheese callback, plain `"لا"`.

### Round 1 — Architecture Comparison (`google/gemini-3-flash-preview`, 100 calls, $0.0707)

| Condition | Avg Prompt | Avg Out | Avg Latency | Cost (30 turns) | Key Qualitative Result |
|---|---:|---:|---:|---:|---|
| **`A_baseline`** (production replica) | 1,996 tok | 29 tok | 1,158 ms | $0.0325 | Reproduced every reported failure: ignored Icelandic meta-question for *"Here is a good chair. What is your name?"*; jumped to *"Is your home big or small?"* and *"I read every evening. Do you like to read?"*; **violated coin rule 3/3 times** (`krónur`); broken Japanese T0 (`カフェ、だめです`). |
| **`B_lean_thread_first`** (pruned + 2 salient hooks + restored persona) | **719 tok (-64%)** | 27 tok | **1,066 ms** | **$0.0132 (-59%)** | Followed learner thread cleanly across all 6 scenarios; 0 currency leaks (`myntir`); 0 script leaks in Japanese; slight B1 length drift under C1 input (36.8w avg, T1 44w); Q-rate dropped to 20% (too passive for 1-word beginners). |
| **`C_micro_plan`** (B + JSON `learner_intent`, `plan`, `reply`) | 871 tok (-56%) | 70 tok | 1,314 ms | $0.0194 (-40%) | **Tightest difficulty ceiling** across every level (S1 AZ 8.4w, S2 AZ 7.8w, S3 Beg 15.6w, S4 JP 20 chars, S5 Int 27.8w with **zero C1 drift**, S6 Beg 16.0w); 0 currency leaks; clean shop handover; 100% JSON parse rate. Same low Q-rate (20%) on passive turns before Round 2 calibration. |
| **`D_fact_ablation`** (B + full 10-fact dump on S3 & S5) | 900 tok | 35 tok | 1,163 ms | $0.0055 (10t) | **Confirmed the fact-stuffing trap:** on S3 T0, missed the SkellyNet churros rivalry to grab a random squid-sandwich fact + non-sequitur *"¿Prefieres comer o dormir?"*; stuffed an unprompted bramble warning into T4 goodbye; spiked to 41w on S5 T3 stuffing two unrelated facts (`zarzas` + `cacao`). |

### Round 2 — `C2_director` (Calibrated Turn-Taking + Dynamic AZ `reply_ideas` Chips) & Model Comparison (60 calls, $0.0241)

Round 2 added: (1) **Calibrated turn-taking** (answer active questions without interrogating; carry passive/brief turns with one concrete detail + one easy question/choice), and (2) **dynamic `reply_ideas`** (2–3 tiny target-language chips generated for the exact reply at `AbsoluteZero`, eliminating the last dependency on hardcoded `stories.yaml` `answers`).

| Model | Avg Prompt | Avg Out | Avg Latency | Valid JSON | Cost (30 turns) | Quality Verdict |
|---|---:|---:|---:|---:|---:|---|
| **`google/gemini-3-flash-preview`** | 837 tok | 88 tok | 1,378 ms | **30 / 30** | **$0.0205 (-37% vs baseline)** | **Clear winner.** Zero grammar/currency/script/railroading errors across all 5 languages (IS, FR, ES, JP, AR). Context-aware chips worked on every AZ turn. |
| **`google/gemini-2.5-flash-lite`** | 841 tok | 90 tok | 528 ms | 30 / 30 | $0.0036 | **Not ready for village talks:** invented Icelandic morphology (`Góðan kvöld`, `beinagrindur`), missed the 12-vs-18 coin shortage rule (S6 T2), exploded Japanese AZ length to 33.6 chars (T0 43 chars, intermediate `〜て` grammar), repeated the same cat question twice in Arabic, and broke character on Icelandic S1 T2. |

### Highlighted Side-by-Side Excerpts

**Icelandic `AbsoluteZero` (`S1`) — User asks `"Wait, how do you say 'are you a skeleton' in Icelandic?"`:**
- **`A_baseline`:** `Ég veit það ekki. Hér er góður stóll. Hvað heitir þú?` (*"I don't know. Here is a good chair. What is your name?"*) → later `Gott! Ég á lítið hús. Er húsið þitt stórt eða lítið?`
- **`C2_director` (`flash`):**
  - T1: `Þú segir: Ert þú beinagrind? Ég er Sigrún.` — chips: `['Ert þú beinagrind?', 'Já.', 'Nei.']`
  - T2 (after user tries `"Ert þú beinagrind?"`): `Nei, ég er ekki beinagrind. Ert þú beinagrind?` — chips: `['Já, ég er það.', 'Nei, ég er maður.', 'Kannski.']`
  - T3 (after `"Haha, já, ég er beinagrind! Are you scared?"`): `Ég er ekki hrædd. Ert þú góð beinagrind?`
  - T4 (after `"No, I'm not tired, I want to talk about Iceland!"`): `Ísland er fallegt land. Líkar þér vel við Reykjavík?`

**Levantine Arabic `AbsoluteZero` (`S7`, `C2_director` on `flash`, 7.4 words/turn avg):**
- User: `"How do you say 'cat' in Arabic?"` → T2: `منقول قطة أو بسة. بتحب البسس؟` (*"We say qitta or bisseh. Do you like cats?"*) — chips: `['إي، بحبهم', 'لا، ما بحبهم', 'شو اسم البسة؟']`
- User: `"قطة! أحب القطط"` → T3: `القطط حلوة كتير. بسة طارق سرقت جبنة اليوم!` (*"Cats are super cute. Tariq's cat stole cheese today!"* — naturally pulled the SkellyNet board hook right when the learner brought up cats!) — chips: `['وين الجبنة؟', 'بسة ذكية', 'يا حرام']`

**Passive 1-word French Beginner (`S2` Odette, `C2_director` on `flash`, 8.4 words/turn avg):**
- Handled `"Bonjour!"` → `"Oui"` → `"Non"` → `"Je ne comprends pas"` cleanly without scripts, accepting `"Non"` as a refusal and simplifying on `"Je ne comprends pas"`.
- **Minor edge case caught:** Because the ambient hook mentioned crêpes on the stove, Odette said `Tiens, une crêpe au beurre.` on T2 even with an inline note not to hand over non-inventory items. **Design takeaway:** Keep handable objects out of ambient hooks (use sensory/environmental hooks like ocean waves, weather, or SkellyNet gossip) unless the NPC actually serves/sells them.

---

## 4. Locale & SkellyNet Grounding: What Works vs. What Is a Trap

| Pattern | Empirical Outcome | Why |
|---|---|---|
| **Dumping 9–12 world/dossier/board facts (`facts.rs` today & `D_fact_ablation`)** | **Trap.** Causes tour-brochure recitals, misses the best hook (e.g., SkellyNet rivalry buried under squid sandwiches + Kilometer Zero + Barcelona), and leaks extra facts onto goodbyes. | Attention competition & obligation bias: models try to weave in unused prompt facts. |
| **1–2 Salience-Ranked Hooks ("On your mind right now") + Restored Persona** | **Strong Win.** Produces lively, place-grounded openings (Reykjavík wind/pools, Akureyri heart traffic lights, Madrid vs. Toledo churros, Damascus Tariq's cheese-stealing cat) that the NPC drops immediately when the learner steers elsewhere. | Matches Ruskin's specificity-ranked contextual dialogue and MaRS admission control. |
| **SkellyNet board gossip & learner-action callbacks** | **Strong Win (when limited to 1 slot).** Creates real continuity across bouncing around the globe without feeling scripted — especially when held as an *optional* hook that surfaces if relevant (e.g., Tariq's cat in Damascus). | High player salience without forcing an artificial plot beat. |
| **Rigid `stories.yaml` linear beats + `stories.more` survey queue** | **Trap for ordinary conversation.** Makes villagers feel deaf to the learner. Useful *only* for explicit mechanical moments (first-time tutorial if desired, village wish choice, shop/café transactions, rescue celebration). | Linear scripts conflict directly with open-ended natural language input. |

---

## 5. Implemented Changes & Verification (2027-01-01)

The architectural proposals were implemented directly without changing AI graph node contracts or workspace database format:

1. **Deterministic Salience-Ranked Villager Status (`TalkView.scene`):**
   - `native/src/world/snapshot.rs` (`card_scene`) replaces micro-chore `stories.yaml` / `local-stories.yaml` titles (*"{name} has a chair for you."*) on villager cards and chat headers with:
     1. Active mechanical/world titles (`rescues`, `is_mechanical_opening`, `is_wish_scene`, `is_outdoors`, `guide-arrival`, `arrive-greetings`), else
     2. `"{name} posted on SkellyNet."` when the villager has an active board post, else
     3. Grounded resident status keyed by `who.id` (`welcome center`, `shop`, `square`, `home`, `café`, `workshop`, `garden`, `around town`), localized across all 8 UI locales (`ui/src/domain/localization/locales/*.json`).
   - `native/src/world/scenes.rs` stops forcing canned `WrittenOpening` (*"Are you tired?"*) on non-mechanical overland `AbsoluteZero` arrivals while preserving mechanical openings and starter-village welcome.
   - `native/src/world/snapshot.rs` (`read_talk`) stops keeping stale static `stories.yaml` chips active at `AbsoluteZero` once the conversation moves off-script, letting the existing dynamic `answer_lines` (`written`) system supply context-aware replies.

2. **2-Slot Salience Budget & Restored Villager Personality:**
   - `native/src/conversations/conversation_prompt.rs` (bumped to `conversation-52-director-salience`) preserves `persona.background` and `persona.interests` on village visits (clearing only `current_situation`).
   - `native/src/conversations/visit_prompt.rs` (`Visit::surroundings`) replaces the 9–12 fact dump with a compact setting + active game state + max 2 salience-ranked hooks (at most 1 live social/SkellyNet/travel hook + at most 1 concrete local detail).
   - `native/src/world/visits.rs` and `native/src/world/details.rs` pass `teller: Some(teller)` at `AbsoluteZero` too, so neighbors rotate details instead of repeating identical openers.

3. **Unified Thread-First Conversational Director (`AbsoluteZero`–`Fluent`) & Meta-Language Modeling:**
   - `content/prompts/conversation/visit.yaml` pruned ~60% shorter (thread-first, in-character target-language modeling for *"how do you say X?"* / L1 questions, calibrated turn-taking, Pre-A1 ceiling without beat railroading).
   - `native/src/world/conversation_sparks.rs` fixes the `"a local Runs..."` role phrase bug, applies thread-first + meta-language + calibrated turn-taking across all levels, and retires the hard alternating `asks_nothing` lock.
   - `native/src/conversations/visit_prompt.rs`, `native/src/conversations/execution/graph_text_request.rs`, `native/src/conversations/execution/prose.rs`, and `native/src/application/graph_execution.rs` wire strict JSON schema output (`village_director_reply`: `learner_intent`, `plan`, `reply`) for organic village visits across all levels including `AbsoluteZero`, unwrap `"reply"` while recording `director_plan` on the graph invocation, preserve `Stage::Answered` timing, and fall back cleanly to plain prose for open chat and recorded replay fixtures.
   - `native/src/ai/connections/model_routing.rs` raises villager `AbsoluteZero` temperature from `0.3` to `0.5`.

### Automated Verification Results
- `cargo fmt --manifest-path native/Cargo.toml -- --check` — passed.
- `cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings` — passed (0 warnings).
- `cargo run --manifest-path native/Cargo.toml --bin audit-content -- --check` — passed.
- Targeted Rust test suites (`conversations::visit_prompt::`, `conversations::execution::prose::`, `world::conversation_sparks::`, `world::tests::{asking,knowing,neighbors,overland,rooms,telling}::`, `ai::connections::model_routing::`, `application::village_talks::`, `configuration::`) — **231 passed, 0 failed, 5 ignored**.
- Targeted UI tests (`i18n.test.ts`, `Dialogue.test.tsx`, `talk.test.tsx`) — **42 passed, 0 failed**.
- `npm run check:fast` — passed (8 locales / 3,197 keys / 0 unused removal candidates / plain words / styles / thin rows / target text / 51 validation regression tests).

### Live End-to-End & Browser Verification Results
- **Live native engine + local FastAPI server (`listens_to_villagers`, 5 cities, 22.8s, $0.0540 across 2 runs):**
  - Run 1 caught three real prompt-assembly issues missed by unit tests: (1) all 5–6 decided village wishes fell into `What is true right now` instead of the salience budget (causing Diego in Madrid to randomly drag garden corn into cottage chat), (2) `content.response` ("Return only the words the partner says, with no ... message objects") was still appended on organic replies right before `DIRECTOR_FORMAT_INSTRUCTIONS`, and (3) Reykjavík T2/T3 repeated the same question.
  - Fixed in `visit_prompt.rs` (routed `"the learner chose"` wish facts into the salience hook pool), `conversation_prompt.rs` (omitted conflicting `content.response` on organic Director JSON replies), and `conversation_sparks.rs` (added anti-repetition rule and trimmed duplicated lines).
  - Run 2 verified all 5 live conversations end-to-end (`Reykjavík` Icelandic `absolute_zero` including *"how do you say 'are you a skeleton'?"* → `"Ert þú beinagrind?"` → `"Nei, ég er ekki beinagrind. Er hlýtt hérna inni?"`; `Paris` French `absolute_zero`; `Madrid` Spanish `intermediate`; `Beirut` Levantine Arabic `beginner`; `Tokyo` Japanese `absolute_zero` including *"how do you say cat?"* → `"猫はねこと言います。あそこに可愛い猫がいます。"`). All 5 returned valid Director JSON with clean `"reply"` extraction, `hasConflictingProseRule: false`, and `wishesInCore: false`.
- **Headless browser UI check (`node ui/tools/space/check-space.ts`):**
  - Ran across English (390×844 phone + 1280×860 desktop), German (360×780 phone), and Arabic (360×780 phone) and visually inspected captured town/talk screenshots.
  - All `card`, `town`, `talk by voice/typing/building/picking`, `bag`, `rules`, `square`, `café`, and `garden` checks passed; pre-existing unrelated gaps noted on `pages/settings` (`get_sync_status` missing in preview fixtures) and `talk with ideas` (1–4% height budget margin).

### Open Follow-Ups
- Optional future pass: surface `director_plan` (`learner_intent`, `plan`) directly in the Activity inspector UI, fix the pre-existing `get_sync_status` preview fixture gap for full `space:check`, and evaluate whether `reply_ideas` should stay owned by the parallel `answer_lines` graph node vs. moving into the Director JSON.
