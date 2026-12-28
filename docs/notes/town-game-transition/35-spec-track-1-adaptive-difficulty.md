# Track 1 Implementation Spec: Empirical Bidirectional Adaptive Difficulty & Free-Help Calibration

- **Status:** Implemented & Verified (2026-12-28). Schema `v87`, policy `open-book-town-v12`, native + UI + visual checks passing.
- **Research basis:** [32-adaptive-difficulty-calibration-research.md](32-adaptive-difficulty-calibration-research.md).
- **Parent blueprint:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md).
- **Locked user decisions (2026-12-28):**
  - Calm automatic staircase (`2 up / 2 down` at Normal) + **1-tap post-talk offer** after 1 strained talk + **in-talk quick adjust** behind `PaceGauge`.
  - Empirically grounded free allowance for light word glossing (`~1 word in 10`), separating productive lookups from heavy reliance (full translation, all-words toggle, "I don't understand").
  - **0 ms added TTFT/TTFR** on conversation replies; strict `.one-row`, `words:check`, and `space:check` aesthetic discipline.

---

## 1. Exact Scope & Non-Goals

### In Scope
1. Fix all 7 defects identified in [Note 32](32-adaptive-difficulty-calibration-research.md): upward-only comprehension ratchet, zero free-help allowance, `TargetMessage.tsx` telemetry conflation (`wordsOverride` vs. `translationOverride`), missing lexical-unit denominator (`units`), Speaking `Words::Ready` stagnation, asymmetric initial `guess` calibration, and ignored `Strained` 14-day warmup talks.
2. Add a clean consecutive SQLite migration (**`v86 -> v87`**) updating `pacing_moves` with `message_units` and explicit `all_words`, `heavy_lookup`, and `ready_used` causes.
3. Add a compact **in-talk quick adjust** popover from `PaceGauge` (keeping `TalkHead` strictly `.one-row`) and a single **non-punitive post-talk calibration chip** after 1 `Strained` talk (or strained 14-day warmup / repeated `ReadyUsed` Speaking talk).
4. Update `PaceRule.tsx`, `PaceHistory.tsx`, and `content/policies/behavioral-shaping.yaml` so every number remains open-book and readable in <=3 plain lines.

### Explicit Non-Goals
- No changes to LLM prompts (`visit.yaml`) or `talk`/`ask` tier definitions in Track 1.
- No mid-talk automatic level jumps (level stays locked from `Cause::Began` unless the learner explicitly clicks Easier/Harder).
- No reduction of coins, friendship XP, dewdrop/bramble progress, or streaks when stepping down.

---

## 2. Data Contracts & Schema Migration (`v86 -> v87`)

### 2.1 UI -> Native Per-Turn Telemetry (`InputEvidence.looked_up`)
Extend `LookedUp` (Rust + TS generated contract via `export-contracts`):
```ts
export interface LookedUp {
  /** Distinct interactive lexical units clicked or hovered >= 1000ms in the villager's last message. */
  words: number
  /** Total interactive lexical units in that villager message (glossDisplayGroups or Intl.Segmenter word count). */
  units?: number
  /** True only when the learner explicitly toggled per-message full L1 translation. */
  translation: boolean
  /** True only when the learner explicitly toggled all inline word glosses on that message. */
  allWords?: boolean
}
```
- **UI seam fixes:**
  - `ui/src/components/reading/looking-up.ts`: Split `LookingUp` into `{ word(text, start), translation(text), allWords(text), units(text, count) }` (keeping backwards-compatible defaults where omitted).
  - `ui/src/components/reading/TargetMessage.tsx`: Fire `translation(text)` **only** for `translationOverride === true && shownTranslation !== null`, and `allWords(text)` **only** for `wordsOverride === true && known.length > 0`. Emit `units(text, count)` directly from `glossDisplayGroups.length` (when glossed) or `readingWords(text, locale).filter(p => p.word).length` (`Intl.Segmenter`) so numerator and denominator are **100% script-identical** across Mandarin, Japanese, Thai, Arabic, Spanish, and English.
  - Fallback in Rust when `units` is absent (legacy replays/tests): `their_text.unicode_words().count()`.

### 2.2 SQLite Migration `v87_pacing_calibration` (`native/src/storage/store/migrations/`)
Per `AGENTS.md` workspace migration rules (single transaction, recovery copy, rollback test, fresh-DB equivalence test):
- Recreate `pacing_moves` preserving all existing rows unchanged (`message_units = 0` default for historical rows):
  - Add column: `message_units INTEGER NOT NULL DEFAULT 0 CHECK(message_units >= 0)`.
  - Extend `cause` `CHECK` constraint with `'all_words'`, `'heavy_lookup'`, `'ready_used'`.
- Bump `policy_id` in `content/policies/behavioral-shaping.yaml` (e.g., `open-book-town-v12`) so new calibration arithmetic applies cleanly from this boundary forward without rewriting historical moves.

---

## 3. Exact Policy Numbers & Calibration Math

### 3.1 Declarative Policy (`content/policies/behavioral-shaping.yaml`)
```yaml
difficulty:
  speeds:
    slow: { good_talks: 3, hard_talks: 2 }
    normal: { good_talks: 2, hard_talks: 2 }
    fast: { good_talks: 1, hard_talks: 1 }
  free_lookup:
    min_message_units: 4
    max_ratio_percent: 10     # free_cap = max(1, floor(units * 10 / 100)); 0 if units < 4
  heavy_lookup:
    min_words: 3
    min_ratio_percent: 25     # k >= 3 && k * 100 >= units * 25 -> Strained
  ready_speaking_offer_min_turns: 3
  after_a_break: { days: 14, steps: 1 }
  new_variety_below: 2
  whole_sentence: { words: 5, letters: 12 }
```

### 3.2 Turn Outcome Mapping (`native/src/learning/learner/pacing/evidence.rs`)
Rename internal `Shown` variants to `Good`, `Assisted` (formerly `Nothing`), and `Strained` (formerly `Hard`).

**`Side::Understanding` (top-to-bottom precedence):**
1. `Leaving`, `Undecided`, or edited/revised turn -> `None`
2. `said.lost` ("I don't understand") -> `Cause::Lost` -> `Strained`
3. `said.missed` (picked wrong line first) -> `Cause::Missed` -> `Strained`
4. `said.translated` (per-message full L1 translation) -> `Cause::Translated` -> `Strained`
5. `said.all_words` (all inline word glosses toggled) -> `Cause::AllWords` -> `Strained`
6. `said.looked_up >= 3 && said.looked_up * 100 >= units * 25` -> `Cause::HeavyLookup` -> `Strained`
7. `said.looked_up > free_cap(units)` -> `Cause::LookedUp` -> `Assisted`
8. `said.always_translated` -> `Cause::AlwaysTranslated` -> `Assisted`
9. `said.words == Words::Ready` -> `Cause::Given` -> `Assisted`
10. `said.made_out == Some(true)` (with `looked_up <= free_cap(units)`) -> `Cause::WholeSentence` / `Cause::Answered` -> `Good` *(persist actual `looked_up` and `message_units` on the row for full auditability)*
11. Otherwise -> `None`

**`Side::Speaking`:**
1. `Leaving` or `said.lost` -> `None`
2. `Words::Own` + `made_out == Some(true)` -> `WholeSentence` / `Answered` -> `Good`
3. `Words::Own` + `made_out == Some(false)` -> `NotMadeOut` -> `Strained`
4. `Words::Ready` -> `ReadyUsed` -> `Assisted`
5. `Words::Chosen` (`Built`/`Picked`) -> `Given` -> `Assisted` (never penalizes commuters/quiet-mode users)
6. Otherwise -> `None`

### 3.3 Talk Evaluation & Transitions (`native/src/learning/learner/pacing/rule.rs`)
- `LEAST = 2` diagnostic turns in a talk:
  - `Went::Well`: `strained == 0 && good >= 2 && good >= assisted`
  - `Went::Strained`: `strained >= 2 && strained > good`
  - `Went::Steady`: everything else (does not reset streaks).
- **Transitions in `Place::after`:**
  - **Initial guess (`guess == true`):** `1 Well` (with `whole == true`) -> `step + 1`; **`1 Strained` -> `step.saturating_sub(1)` and `found = true`** (symmetric fast exit from over-placement).
  - **Settled (`guess == false`):** `well >= enough.up` -> `step + 1`; `strained_talks >= enough.down` -> `step.saturating_sub(1)`.
- **Post-Talk Collaborative Offer (`PaceOffer`, computed deterministically in `world/pace.rs` & exposed in `WorldSnapshot`):**
  Emits at most **1** lightweight offer for the just-finished talk when:
  1. `Understanding`: talk went `Strained`, learner is in Adaptive mode, `step > 0`, and automatic step-down did **not** already fire on this talk -> offer `step - 1` (e.g., *"Try Beginner next?"*).
  2. `Understanding` 14-day warmup: `below > 0` AND warmup talk itself went `Strained` -> offer staying at `step - below` with `found = false` (so 1 strong talk restores the prior tier!).
  3. `Speaking`: `step > 0`, `good == 0`, and `ready_used >= 3` -> offer `step - 1` on `Speaking`.

---

## 4. UI, Aesthetics & Latency Guarantees

### 4.1 Latency Budget (TTFT / TTFR)
- **0 ms added to conversation reply streaming:** All `units` counting happens synchronously in React during message render; all pacing arithmetic runs locally in Rust SQLite after the turn is heard/assessed (<1 ms). Zero extra LLM or network calls.

### 4.2 Aesthetics & Space Discipline (`ui/README.md`, `space:check`, `words:check`)
- **`TalkHead.tsx` stays strictly `.one-row`:** No new buttons added to the top bar. Tapping the existing `<PaceGauge />` opens a compact popover (max 3 clean controls):
  - One-tap **Simpler** / **Richer** step buttons for the current language (applies immediately to the next villager reply, or opens full `PaceScreen` via a `Details` link).
  - **Adaptive / Fixed** switch.
- **Post-talk offer chip (non-intrusive, anti-slop):** Shown only in the village/card area (or talk foot after goodbye), never interrupting mid-talk and never popping a blocking modal:
  - Copy obeys strict `words:check` limits (label <=6 words, note <=12 words, zero praise/guilt/exclamation marks):
    - Note: *"That talk had many new words."*
    - Actions: `[Try Beginner]` · `[Keep Intermediate]`
- **Updated `PaceRule.tsx`:** Explains the full rule in 3 plain lines (e.g., *"Looking up 1 word in 10 is free. Two smooth talks step up; two dense talks step down."*) and `PaceHistory.tsx` displays exact causes cleanly (*"Read translation"*, *"All words shown"*, *"Many words looked up"*).

---

## 5. Verification Results (2026-12-28)

All automated and visual gates passed after implementation:
1. **Native (`vcvars64.bat`):**
   - `storage::store::migrations::tests`: **58 passed, 0 failed** (`v86 -> v87` migration, rollback, preserved historical rows, new causes, full baseline upgrade equivalence).
   - `learning::learner::pacing::tests`: **16 passed, 0 failed** (free ~10% lookup cap vs. assisted vs. heavy-lookup/translation/all-words strained classification, symmetric `guess` step-down, script-independent unit counting, warmup, `ready_used`).
   - `world::tests::`: **131 passed, 0 failed** (including `PaceOffer` strained understanding, strained 14-day warmup with `finding: true` recovery, and `ReadyUsed` speaking offers).
   - `configuration::` tests, `audit-content --check`, `inspect-content --check`, `export-contracts --check`, `cargo fmt --check`, and `cargo clippy --lib --tests -- -D warnings`: **all passed with 0 errors and 0 warnings**.
2. **UI & Static Gates:**
   - `npm run test --workspace @skellyspeak/ui` on `src/features/world/pace`, `src/features/world/town`, `src/features/world/talk`, `src/components/reading`, `src/features/conversation/reading/useLookedUp.test.ts`: **all passed** (382+ tests across pacing, reading telemetry, talk, and town suites).
   - `npm run build --workspace @skellyspeak/ui` (`tsc && vite build`): **passed**.
   - `npm run check:fast` (Rust fmt, 8 locales / 2,652 UI strings, usage audit with 0 removal candidates, `words:check`, `styles:check`, `rows:check`, diagnostic policy, 42 validation regression tests): **passed**.
   - `npm run space:check -- --pictures` across English desktop (`1280×860`), English phone (`390×844`), German phone (`360×780`), and Arabic RTL phone (`360×780`): **0 faults across all 96 screen captures**; screenshots visually inspected confirming razor-thin `.one-row` `TalkHead`, clean quick-adjust popover flow, and legible 3-line `PaceRule` in all 3 languages.
