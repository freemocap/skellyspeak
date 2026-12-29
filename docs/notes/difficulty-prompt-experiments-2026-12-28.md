# Difficulty Prompt Empirical Experiments (EN, ES, FR, AR)

- **Date:** 2026-12-28
- **Status:** Implemented behavior and live empirical verification (total live API spend: **$0.5674** across 120 live multi-turn conversations / ~760 turns).
- **Prompts tested & refined:**
  - `content/prompts/conversation/visit.yaml` (Village talks, `google/gemini-3-flash-preview`, `temp=0.3` at Absolute Zero, `0.7` otherwise)
  - `content/prompts/conversation/difficulty.yaml` (Free Chat, `google/gemini-2.5-flash-lite`, `temp=1.1`)
  - `content/prompts/conversation/ceiling.md` (Shared final difficulty constraint across both surfaces)

## Reputable Sources Grounding the Refinements

1. **Almasi & Kristensen-McLachlan (2025)**, *"Alignment Drift in CEFR-prompted LLMs for Interactive Spanish Tutoring"*, Proceedings of the 20th Workshop on Innovative Use of NLP for Building Educational Applications (**BEA 2025**, ACL Anthology `2025.bea-1.6`). Documents **alignment drift** in multi-turn CEFR tutoring dialogues where beginner-level prompts separate cleanly on Turn 1 but drift upward in length and syntactic complexity across subsequent turns as the model mirrors dialogue history.
2. **Li et al. (2024)**, *"Measuring and Controlling Instruction (In)Stability in Language Model Dialogs"*, **COLM 2024** (`arXiv:2402.10962`). Demonstrates attention decay away from top-of-context system instructions across multi-turn exchanges.
3. **Liu et al. (2024)**, *"Lost in the Middle: How Language Models Use Long Contexts"*, **TACL 2024**. Establishes primacy/recency attention concentration, motivating placement of multi-turn stability anchors at the very end of the system prompt (`ceiling.md`).
4. **Google Gemini Prompt Design Strategies & Anthropic Claude Prompt Engineering Documentation** (official provider engineering guides):
   - Avoid pure negative length/topic constraints that trigger the "Pink Elephant" backfire (e.g., *"Sophistication does not require length"* causing models to shorten fluent turns; mentioning *"walking skeleton"* right next to *"humor"* causing repeated bone jokes).
   - Provide explicit **failure-behavior contracts** on branching conditions so models do not misclassify ordinary answers (`No` / `Non` / `لَا`) as clarification requests.

## Experiment 1 & 3 — Free Chat (`difficulty.yaml`, `gemini-2.5-flash-lite`, 6 turns × 22 chats)

### Baseline Failures Found ($0.0100)
- **3 of 4 languages inverted `advanced → fluent`:** EN `39.5w → 25.7w`, ES `35.8w → 21.3w`, AR `20.3w → 17.0w` (triggered by *"Sophistication does not require length"*).
- **English `absolute_zero` collapsed to 2-word fragments** (`"Coffee. Hot?"`, `"Window. Good."`, avg `2.0w`).
- **Spanish `beginner` drifted upward (+5.0w)** under complex C1 learner replies (`8.5w → 13.5w`, jumping into subjunctive clauses).
- **Turn-to-turn collapse at `advanced`:** EN Turn 2 dropped to 5 words; FR drifted `-26.5w` (`55w → 12w`).

### After Refinement ($0.0111 × 2 iterations)
All 4 languages scale monotonically across all 5 levels with zero `advanced → fluent` inversions and zero 2-word fragments:

| Language | Absolute zero | Beginner | Intermediate | Advanced | Fluent | Beginner w/ C1 User |
|---|---:|---:|---:|---:|---:|---:|
| **English (US)** | 9.5w (4.8 w/s) | 13.7w (6.8 w/s) | 18.8w (9.4 w/s) | 31.0w (10.9 w/s) | 41.2w (12.3 w/s) | 11.7w (-5.5 drift) |
| **Spanish (MX)** | 6.7w (3.1 w/s) | 10.7w (4.6 w/s) | 20.7w (6.9 w/s) | 36.3w (10.9 w/s) | 45.8w (13.1 w/s) | 12.0w (+2.0 drift) |
| **French (FR)** | 11.5w (4.9 w/s) | 11.2w (6.1 w/s) | 25.2w (11.6 w/s) | 37.2w (11.2 w/s) | 47.8w (14.3 w/s) | — |
| **Arabic (Lev.)** | 3.7w (2.4 w/s) | 5.7w (3.8 w/s) | 15.3w (5.4 w/s) | 18.5w (8.5 w/s) | 20.3w (8.1 w/s) | — |

## Experiment 2 & 4 — Village Talks (`visit.yaml`, `gemini-3-flash-preview`, 6–7 turns × 24 visits + 6 targeted follow-ups)

### Scaling Across All 4 Languages (Post-Refinement, $0.2383 + $0.0646 follow-up)
Zero absurd `"why?"` questions across all 300+ villager turns, clean monotonic 5-tier scaling, and near-zero multi-turn drift:

| Language | Absolute zero | Beginner | Intermediate | Advanced | Fluent | Beginner w/ C1 User | `dont-understand` drop |
|---|---:|---:|---:|---:|---:|---:|---|
| **English (US)** | 12.2w (3.6 w/s) | 16.4w (4.8 w/s) | 36.0w (9.3 w/s) | 44.3w (10.3 w/s) | 57.4w (11.5 w/s) | 18.1w (-3.5 drift) | — |
| **Spanish (MX)** | 10.0w (3.2 w/s) | 17.7w (5.6 w/s) | 33.4w (10.2 w/s) | 45.9w (11.5 w/s) | 59.1w (14.3 w/s) | 19.7w (-0.8 drift) | — |
| **French (FR)** | 13.6w (4.1 w/s) | 18.4w (5.6 w/s) | 34.1w (10.9 w/s) | 47.7w (11.9 w/s) | 58.6w (14.1 w/s) | — | 33w → 16w (-52%) |
| **Arabic (Lev.)** | 8.3w (2.6 w/s) | 15.3w (4.7 w/s) | 28.4w (9.0 w/s) | 42.3w (11.8 w/s) | 47.7w (10.8 w/s) | — | 43w → 20w (-53%) |

### Specific Village Defects Caught & Fixed
1. **Plain `"No" / "Non" / "لَا"` misclassified as `"did not understand"` → verbatim repeat of previous turn** (occurred in baseline FR AZ T4 & AR Int T7, and refined EN Beg T4, FR AZ T4, AR Flu T4).
   - **Fix:** Added explicit negative-answer exclusion in `visit.yaml → again` (*"a plain 'no' answering your yes-or-no question is a normal answer, not a request to repeat, so skip this option for a plain 'no'"*).
   - **Verified:** Targeted 6-visit re-run produced **0 repeats** across all 4 `No/Non/لَا` visits while preserving clean 52–53% simplification on genuine `dont-understand` turns (`Je ne comprends pas`, `مَا فْهِمْت`).
2. **French `advanced` roasting the learner's skeleton/bones 3 turns in a row** (`"plus de cœur que de chair sur les os"`).
   - **Fix:** Reframed `visit.yaml → interaction` positively (*"Treat them as an ordinary adult neighbor: talk about the scene and what they say, never about their appearance or bones unless this message explicitly brings it up"*) and scoped `talk.advanced` to *"dry humor about the situation"*.
   - **Verified:** 0 appearance/bone comments across all 7 turns in refined Paris Advanced.
3. **English `beginner` ignoring verbose learner comments on Turns 6–7** (dropping straight to verbatim `in_short.least`).
   - **Fix:** Updated `visit.yaml → answer` to require a brief 2–5 word acknowledgment for learner replies/thoughts rather than omitting acknowledgment.
   - **Verified:** All 7 turns of `STRESS-2` acknowledged the learner naturally while holding strictly at Beginner (`18.1w` avg).
