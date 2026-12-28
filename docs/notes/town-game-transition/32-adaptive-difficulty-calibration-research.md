# Track 1 Research Pack: Empirical Bidirectional Adaptive Difficulty & Free-Help Calibration

- **Status:** Research synthesis, codebase audit, and specification proposal (2026-12-28). **No code changes authorized yet.**
- **Part of:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md) (Track 1 / Pillar 5).
- **Follows:** [19-difficulty-follows-you.md](19-difficulty-follows-you.md) and [30-motivation-return-and-meaningful-play-research.md](30-motivation-return-and-meaningful-play-research.md).

---

## 1. Codebase Audit (Implemented Behavior Today)

### 1.1 Current Pacing Engine (`native/src/learning/learner/pacing/`, `world/pace.rs`, `behavioral-shaping.yaml`)
- **Two independent axes (`rule.rs`):**
  - `Side::Understanding` — 5 steps (`0..=4`): `absolute_zero` (~6–12 words), `beginner` (~20 words), `intermediate` (~30 words), `advanced` (~44 words), `fluent` (~60 words) (`content/prompts/conversation/visit.yaml`).
  - `Side::Speaking` — 3 steps (`0..=2`): `word`, `sentence`, `reason` (`(AbsoluteZero, Reason)` clamps to `Sentence`).
- **Talk-level stability:** A talk locks `(step, below)` on `Cause::Began`; turns write idempotent rows to `pacing_moves`; `Place::after` groups turns by conversation (`LEAST = 2`).
- **Current talk rules (`rule.rs:78–86`):** `Went::Badly` = `hard >= 2 && hard > good`; `Went::Well` = `hard == 0 && good >= 2 && good >= nothing`; `Went::Neither` = everything else. Speeds: `slow: (3, 3)`, `normal: (2, 2)`, `fast: (1, 1)`.

### 1.2 Seven Confirmed Structural Defects in the Current Implementation

| # | Defect | Exact Location | Behavioral Consequence |
| --- | --- | --- | --- |
| **1** | **Upward-only ratchet on `Side::Understanding` outside Pick mode** | `evidence.rs:64–79`, `121–145` | `Cause::shown()` maps only `Missed` (wrong line picked in Pick mode) and `NotMadeOut` (Speaking only) to `Shown::Hard`. All help signals (`Lost`, `Translated`, `LookedUp`, `AlwaysTranslated`, `Given`) map to `Shown::Nothing`. A learner who speaks, types, or builds can press "I don't understand" and read full translations on 100% of turns forever and **mathematically can never step down**. |
| **2** | **Zero free-help allowance (even 1 word gloss voids turn credit)** | `evidence.rs:131–133`, `rule.rs:82` | `if said.looked_up > 0 { return Some(Cause::LookedUp); }` turns the turn into `Shown::Nothing`. Looking up **1 word in 3 of 5 messages** (~96–98% known) gives `good = 2, nothing = 3` (`good < nothing` -> `Went::Neither`), stalling progression indefinitely. |
| **3** | **Symmetric staircase targets 50%, not optimal 75–85% learning band** | `behavioral-shaping.yaml:113–116`, `rule.rs:152–166` | Symmetric `(2, 2)` / `(3, 3)` converges to **50%** decisive-talk success rather than Levitt's 70.7% (2-down/1-up) / 79.4% (3-down/1-up) [@levitt1971] or Wilson et al.'s ~85% optimal learning rate [@wilson_et_al2019]. |
| **4** | **Telemetry conflation: toggling all inline word glosses reports as full translation** | `ui/src/components/reading/TargetMessage.tsx:187` | `useAllLookedUp(...)` fires `lookingUp.all(text)` for **both** `translationOverride === true` (full L1 translation) and `wordsOverride === true` (all inline word glosses). |
| **5** | **Missing lexical-unit denominator + non-space script mismatch** | `useLookedUp.ts:7–19`, `evidence.rs:163–171` | `LookedUp` sends `{ words: u32, translation: bool }` with no denominator `units`. Separately, Rust's `unicode_words()` splits each CJK character into a word, whereas UI `SavedGlossText` (`glossDisplayGroups`) and `UnannotatedText` (`Intl.Segmenter`) count at the **clickable lexical/clitic-group** level. |
| **6** | **Speaking stagnation when retreating to Ready phrases** | `evidence.rs:148–159` | At `Speaking >= 1`, relying on `Words::Ready` (phrasebook/coach suggestions) on every turn logs `Given` (`Nothing`) forever, never offering to ease back to `A word`. |
| **7** | **14-day warmup ignores severe struggle; no in-talk/post-talk Adaptive controls** | `record.rs`, `PaceScreen.tsx`, `world/levels.rs` | Warmup talks (`below = 1`) are filtered out of `record::own`, so even a completely `Strained` warmup snaps Talk 2 right back up to the old high tier. And `levels::next` only offers adjustments in Fixed mode. |

### 1.3 Available Per-Turn Data vs. Small Additions Needed
- **Already available per turn:** `modality`, `way` (`Said`/`Typed`/`Built`/`Picked`), `missed`, `looked_up: { words, translation }` (deduplicated per UTF-16 offset, click immediate / hover >=1000 ms), `always_translated` (distinct from per-message `translation`), `village_heard.turn` (`lost`, `leaving`, etc.), `understandability`, and the preceding villager text in `messages`.
- **Small clean additions needed when implementing:**
  1. `LookedUp.units: Option<u32>` emitted from the exact same `glossDisplayGroups` / `Intl.Segmenter` interactive word list the learner clicks (100% unit-consistent across Mandarin, Japanese, Thai, Arabic, Spanish, English).
  2. Separate `LookedUp.all_words: Option<bool>` to untangle `wordsOverride` from `translationOverride`.

---

## 2. Verified Empirical Research Synthesis

### 2.1 Lexical Coverage & L2 Comprehension Thresholds
- **Nation (2006)** [@nation2006]: **98% lexical coverage** is the benchmark for comfortable unassisted comprehension (~1 unknown word per 50).
- **Laufer & Ravenhorst-Kalovski (2010)** [@laufer_ravenhorst_kalovski2010]: **Two-threshold model** — **98% optimal** (smooth unassisted) and **95% minimal** (~1 unknown word per 20, adequate comprehension with light support).
- **Schmitt, Jiang & Grabe (2011)** [@schmitt_jiang_grabe2011]: Linear comprehension growth across 90%–100% coverage; rapid degradation below 90%.
- **van Zeeland & Schmitt (2013)** [@vanzeeland_schmitt2013]: Directly testing spoken narratives at 90%/95%/98%/100%, **95% yields strong listening comprehension with low variance**, while at **90% variance spikes sharply** and breakdown begins for many learners.

**Implication:** Looking up **<=10% of units** (1–2 words in a 20–30 word turn; up to 4 words in a 44-word turn) corresponds to **90–95%+ unglossed coverage**—the exact empirical sweet spot for supported learning, *not* failure. Looking up **>=25% of units** (<75% coverage) is unambiguously below the 90% floor.

### 2.2 Hypertext Glosses vs. Full L1 Translation (Involvement Load)
- **Yanagisawa, Webb & Uchihara (2020)** [@yanagisawa_webb_uchihara2020] (meta-regression of 42 studies): Glossed reading dramatically boosts incidental vocabulary learning (**45.3% vs. 26.6%** immediate; **33.4% vs. 19.8%** delayed); L1 glosses outperform L2 glosses below advanced proficiency.
- **Abraham (2008)** [@abraham2008] and **Taylor (2006)** [@taylor2006]: Instant pop-up CALL glosses yield large vocabulary gains and medium comprehension gains while preserving reading flow.
- **Laufer & Hulstijn (2001)** [@laufer_hulstijn2001] (*Involvement Load Hypothesis*): Targeted single-word glossing preserves **Need + Search + Evaluation** (the learner still parses the L2 sentence and integrates the word to reply). By contrast, toggling a **full L1 parallel translation** bypasses L2 syntactic/lexical decoding; helpful as an occasional safety net, but recurring reliance signals the input tier exceeds comfortable L2 processing.

### 2.3 Psychometric Staircases & the 85% Optimal Learning Rule
- **Levitt (1971)** [@levitt1971] & **Kaernbach (1991)** [@kaernbach1991]: Symmetric staircases converge to **50%** (good for psychometric thresholds, demoralizing for practice). Asymmetric rules converge to the productive zone: 2-down/1-up = **70.7%**, 3-down/1-up = **79.4%**, 4-down/1-up = **84.1%**.
- **Wilson et al. (2019)** [@wilson_et_al2019] (*Nature Communications*): Proves mathematically that learning speed peaks at an **~85% success rate** (~15.87% error rate).
- **Klinkenberg, Straatemeier & van der Maas (2011)** [@klinkenberg_et_al2011] (*Math Garden*) & **Pelánek (2016)** [@pelanek2016]: Adaptive practice should target **~75–85% success** (not 50%) with visible learner-selectable comfort bands. Because SkellySpeak has 5 discrete prompt tiers (`talk`) and 3 discrete question tiers (`ask`) plus an open-book transparency invariant, a **discrete asymmetric talk-level staircase** achieves the 75–85% target while staying explainable in 3 plain lines on `PaceRule.tsx`.

### 2.4 Transparency, Self-Report & Non-Punitive Player Agency
- **Denisova & Cairns (2015, 2019)** [@denisova_cairns2015; @denisova_cairns2019], **Alexander, Sear & Oikonomou (2013)** [@alexander_sear_oikonomou2013], and **Frommel et al. (2018)** [@frommel_et_al2018]: Enjoyment tracks *felt comfort* and transparent agency more strongly than opaque optimization; pairing behavioral telemetry with lightweight player self-reports ("I don't understand", post-talk comfort offers) beats silent guesswork.
- **Non-punitive game benchmarks (*Celeste* Assist Mode, *Hades* God Mode):** Stepping down never reduces coins, friendship XP, bramble clearing, or streaks, and is framed as **finding a comfortable fit**, never demotion.

---

## 3. Concrete Proposed Specification

### 3.1 Language-Independent Free-Help Allowance
Compute `units` from the UI's exact clickable lexical list (`glossDisplayGroups` when glossed; `Intl.Segmenter` word segments otherwise; `unicode_words()` fallback).
- **Free productive lookup cap:** `free_cap(u) = max(1, floor(u * 0.10))` for `u >= 4` (0 for tiny 1–3 unit greetings):
  - `Absolute Zero` (~8u): **1 word free** (87.5% known)
  - `Beginner` (~20u): **2 words free** (90% known)
  - `Intermediate` (~30u): **3 words free** (90% known)
  - `Advanced` (~44u): **4 words free** (90.9% known)
  - `Fluent` (~60u): **5–6 words free** (90–92% known)
  - Plain UI copy: **"Looking up ~1 word in 10 is always free."**
- **Heavy-lookup strain threshold:** `k >= 3 && k * 4 >= u` (**>=25% of units looked up AND >=3 words**, i.e., `<75%` lexical coverage).

### 3.2 Three-Tier Turn Signal Taxonomy (`Good`, `Assisted`, `Strained`)

#### `Side::Understanding` (Precedence Top -> Bottom)
| Priority | Turn Condition | Proposed `Cause` | `Shown` | Rationale |
| --- | --- | --- | --- | --- |
| 1 | `Leaving`, `Undecided`, or revision | *(none)* | `None` | Non-diagnostic. |
| 2 | `said.lost == true` ("I don't understand") | `Lost` | **`Strained`** | Direct self-report (buffered by talk rule; 1 press never drops). |
| 3 | `said.missed == true` (wrong line picked first) | `Missed` | **`Strained`** | Demonstrated miscomprehension. |
| 4 | `said.translated == true` (per-message full L1 translation) | `Translated` | **`Strained`** | Bypassed L2 parsing; 1 toggle in 5 turns = `Steady`, >=3 (> good) = `Strained` talk. |
| 5 | `said.all_words == true` (toggled all inline word glosses) | `AllWords` | **`Strained`** | Untangled from `Translated`; same load tier. |
| 6 | `k >= 3 && k * 4 >= u` (>=25% of units looked up) | `HeavyLookup` | **`Strained`** | Below 75% lexical coverage (well under 90% spoken floor). |
| 7 | `k > free_cap(u)` (10% < density < 25%) | `LookedUp` | **`Assisted`** | Working hard with dictionary support: negates upward credit, **never** causes drop. |
| 8 | `said.always_translated == true` | `AlwaysTranslated` | **`Assisted`** | Permanent subtitle preference: cannot verify unassisted comprehension, never forces drop. |
| 9 | `said.words == Words::Ready` | `Given` | **`Assisted`** | Pre-baked line; non-punitive. |
| 10 | `k <= free_cap(u)` AND understood | `Answered` / `WholeSentence` | **`Good`** | **90–100% unglossed coverage!** Free productive scaffolding keeps full upward credit. |

#### `Side::Speaking`
- `Words::Own` + understood -> `Answered` / `WholeSentence` (**`Good`**)
- `Words::Own` + `made_out == Some(false)` -> `NotMadeOut` (**`Strained`**)
- `Words::Ready` (coach/phrasebook bailout) -> `ReadyUsed` (**`Assisted`**; if a whole talk at `Speaking >= 1` has `0` own-word turns and `>= 3` `ReadyUsed` turns, surface a post-talk offer to ease `Speaking` by 1 step)
- `Words::Chosen` (Pick/Build) -> `Given` (**`Assisted`**; neutral modality choice, never demotes `Speaking`)

### 3.3 Bidirectional Talk Rule & Recommended Control Architecture (Option B)
With `LEAST = 2` diagnostic turns per talk:
- **`Went::Well`:** `strained == 0 && good >= 2 && good >= assisted` *(free lookups <=10% count as `good`!)*
- **`Went::Strained`:** `strained >= 2 && strained > good` *(1 occasional "lost", 1 full translation, or 1 garbled reply in 5 turns **never** makes a talk `Strained`!)*
- **`Went::Steady`:** Everything else (hysteresis band; leaves streaks unchanged).

**Recommended Hybrid Control (Option B):**
1. **Symmetric initial calibration (`guess == true`):** `1 Well` (with `WholeSentence`) -> `+1`; **`1 Strained` -> `-1`** (and sets `found = true`), so over-placed learners aren't trapped.
2. **Calm automatic staircase:** `slow: (3 up, 2 down)`, `normal: (2 up, 2 down)`, `fast: (1 up, 1 down)`.
3. **Post-talk 1-tap collaborative offer (after 1 `Strained` talk):** If a talk ends `Strained` (and hasn't already auto-stepped), OR if a 14-day warmup talk (`below = 1`) went `Strained`, show a single non-punitive chip: *"That felt dense — try [Beginner] next?"* `[Try Beginner]` `[Keep Intermediate]`.
4. **In-talk quick control:** Tapping `PaceGauge` (keeping `TalkHead` strictly `.one-row`) opens a compact quick-adjust with one-tap **Easier / Harder** + Adaptive/Fixed toggle.

### 3.4 Six Scenario Traces (Summary under Option B, `Normal` Speed)
1. **Fluent speaker starting fresh (`step 0, guess = true`):** 0–3 lookups/turn (`<=10%`) + whole sentences -> reaches `Fluent` in **4 talks** (no longer stalled by looking up 1–2 regional words).
2. **Intermediate learner looking up 1–2 words/turn (~93–95% coverage):** 4–5 turns stay `Good` -> **2 `Well` talks advance smoothly to `Advanced`** (fixing today's permanent stall).
3. **Overwhelmed learner using full translations every turn (`Advanced`):** Talk 1 (`4 Translated, 1 Good`) -> `Went::Strained` -> immediate 1-tap offer to try `Intermediate`; if ignored and Talk 2 is also `Strained` -> **auto-calibrates to `Intermediate`** for Talk 3.
4. **Beginner in Pick/Build mode:** Clean picks advance `Understanding` while keeping `Speaking` neutral (`Steady`); missing >=3 picks marks `Understanding` `Strained`; commuters using Pick/Build on a noisy bus are **never** demoted on `Speaking`.
5. **True beginner pressing "I don't understand":** 1 press in 5 turns = `Steady` (zero punishment); 3 presses in 5 turns = `Strained` (immediate step down if `guess == true`, post-talk offer after Talk 1 / auto-drop after Talk 2 if `found == true`; floor at `0` pairs with Track 5 Great Skelly Coach).
6. **Returning player after 21 days (`Advanced`, warmup at `Intermediate`):** Smooth warmup resumes `Advanced` on Talk 2; **Strained warmup** offers *"Stay at Intermediate while you warm up?"* instead of blindly snapping back to `Advanced`.

---

## 4. Open Trade-Offs for Review

| # | Decision Point | Option 1 (Suggested Default) | Option 2 |
| --- | --- | --- | --- |
| **T1** | **Per-message full translation (`Translated`)** | **`Strained` at turn level** (1 toggle in 5 turns = `Steady`; >=3 or 2 + 1 `Lost` = `Strained` talk). | `Assisted` at turn level + separate talk-level override (>=3 translations). |
| **T2** | **Normal-speed auto downshift (`hard_talks`)** | **`normal: (2 up, 2 down)` + 1-talk post-talk offer** (calmer auto, immediate 1-tap relief). | **`normal: (2 up, 1 down)` pure Levitt** (faster automatic relief targeting ~71% decisive-talk / ~85% turn rate). |
| **T3** | **Free gloss allowance** | **`max(1, floor(u * 0.10))`** (90%+ unglossed = free; ~1 word in 10). | Tighter `max(1, floor(u / 12))` capped at 4 (~92–95% unglossed). |
| **T4** | **`needs_clarification` on `Speaking`** | Keep both `needs_clarification` and `unrecoverable` as `Strained`. | Only `unrecoverable` is `Strained`; `needs_clarification` is `Assisted`. |
| **T5** | **SQLite migration (`pacing_moves`)** | Clean consecutive migration adding `all_words`, `heavy_lookup`, and `message_units` for clear `PaceHistory` auditability. | Reuse existing `Cause` enum + `policy_id` bump only (zero migration, coarser history). |
