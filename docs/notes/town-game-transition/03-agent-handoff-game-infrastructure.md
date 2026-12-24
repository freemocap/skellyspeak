# Agent Handoff: Building SkellySpeak's Stardew-Style Town Game Infrastructure

- **Status:** Superseded as a status report by [04-what-is-built.md](04-what-is-built.md) (2026-12-24), which also answers the questions in section 4. Kept as the original plan of 2026-12-23; its file names, format numbers and phase order were proposals and differ from what was built.
- **Target audience:** Next engineering agent spun up to design and implement the game-based infrastructure in SkellySpeak.
- **Read first:**
  1. [AGENTS.md](../../../AGENTS.md) — Working agreement, architecture ownership, language-independent rule, SQLite migration rules, Git commit policy (never commit without explicit instruction).
  2. [01-vision-and-behavioral-architecture.md](01-vision-and-behavioral-architecture.md) — Product vision, World Map / Town game loop, and the updated **Open-Book Behavioral Shaping** philosophy.
  3. [02-ayoships-behavioral-research-appendix.md](02-ayoships-behavioral-research-appendix.md) — Behavioral mechanics catalog.
  4. [README.md](../../../README.md) — Current implemented architecture (Rust/Tauri native core, SQLite format 54, React/Zustand UI, FastAPI server).

---

## 1. Current Baseline on Disk (What You Are Building On)

SkellySpeak already has a strong, working voice-conversation and learning backend. **Do not rebuild the AI/voice/coaching core—wrap and extend it:**

- **Native core (`native/src/`):**
  - `conversations/`: Turn execution, prompt assembly (`content/prompts/conversation/`), voice transcription → auto-send → partner reply → TTS playback, word glosses, reply translation.
  - `partners/`: Persona definitions (`persona/`), generation, and reactions (`partner_reaction.rs`).
  - `learning/`: Coaching (`coaching/`), learner model (`learner/`), rewards (`rewards/reward_settings.rs`, `rewards/skill_level_events.rs`).
  - `speech/`: Native/mobile recording, silence/fluency analysis (`analysis/`), playback cache.
  - `storage/`: SQLite persistence (`skellyspeak.sqlite3`, currently **format 54**, consecutive migration chain from format 45).
  - `configuration/`: Loads and validates declarative YAML from root `content/`.
- **Frontend (`ui/src/`):**
  - `features/conversation/`, `features/skills/`, `features/settings/`.
  - `domain/learning/` and `domain/rewards/` (presentation geometry kept separate from learning evidence).
  - `state/`: Thin Zustand projections of Rust snapshots.
  - `generated/`: `ts-rs` Rust-exported TypeScript contracts (`npm run contracts`).
- **Editable data (`content/`):**
  - Language configs (`content/languages/`), conversation prompts (`content/prompts/conversation/`), speech routing (`content/speech/`).

---

## 2. Non-Negotiable Repo Invariants

Before proposing schemas or writing code, honor these constraints from [AGENTS.md](../../../AGENTS.md):
1. **Rust owns durable state:** All town state, currency balances, inventory, building upgrades, NPC relationship levels, and behavioral-shaping state live in SQLite with a consecutive migration (`54 → 55+`). React holds only UI/rendering state and drafts.
2. **Language-independent code:** Never add `if language == "es"` branches. Towns, world-map coordinates, locations, NPCs, shops, and items must be **declarative YAML** under `content/world/` keyed by language/variety IDs.
3. **Domain vs. Presentation separation:** Keep economy ledgers, town upgrade tiers, and learner capacity metrics cleanly separated from 2D map coordinates, sprite/tile assets, and animations.
4. **Open-book behavioral shaping:** Put all difficulty-pacing rules, churn/re-entry thresholds, streak rules, and variable reward drop tables into declarative, human-readable YAML (`content/policy/behavioral_shaping.yaml`) so they can be audited and surfaced in-app.
5. **Verification:** Run `npm run check:fast`, `npm run contracts:check`, `cargo test --manifest-path native/Cargo.toml --lib`, and `npm test` / `npm run build` as appropriate.
6. **Git:** Never create a commit unless explicitly instructed by the user.

---

## 3. Staged Implementation Roadmap

Build this in **vertical, testable slices** so existing voice conversation keeps working at every checkpoint:

### Phase 0: Declarative World & Policy Schemas + Persistence (Rust + `content/`)
- **Declarative content (`content/world/`):**
  - `world_regions.yaml`: Geographic regions/pins for the cartoonified globe mapped to default language/variety IDs and cultural/architectural flavor seeds (while always allowing learner language overrides at configuration time).
  - `village_templates.yaml` & `towns/<town_id>.yaml`: Reusable location archetypes (`shop`, `home`, `cafe`, `plaza`), upgradeable building tiers (currency costs, unlocked locations/features), shop item archetypes, and generation prompts for creating new localized villages on demand (plus optional curated starter towns).
  - `content/policy/behavioral_shaping.yaml`: Declarative pacing rules (`easy_win` / `flow` / `stretch` / `challenge` thresholds), soft re-entry rules, streak/momentum rules, and variable reward tables.
- **SQLite migration (format `54 → 55`):**
  - `villages` / `town_progress` (generated village definition, globe coordinates/region, configured language/variety, location-keyed town level, unlocked buildings/tiers, local momentum/streak).
  - `currency_ledger` (append-only, source-referenced to `turn_id` / `observation_id` / `transaction_id`, preserving one-time credit and auditability).
  - `inventory` (items purchased via shop conversations, decorations, key items).
  - `npc_relationships` (friendship/trust XP, recent story hooks, last visited timestamp).
  - `behavioral_state` (local return-odds/friction indicators, consecutive easy/hard turns, onboarding script progress).
- **Contracts:** Export new Rust structs/commands to `ui/src/generated/` via `npm run contracts`.

### Phase 1: Location-Aware Conversations & Dynamic Difficulty Director
- **Context injection into native prompt composer (`native/src/conversations/`):**
  - Attach `LocationContext` (town, building, role, shop inventory/prices, active local goal/favor) to conversation turns.
  - Add a **Difficulty Director** in Rust (`native/src/learning/`) that reads the learner's capacity (`ConstructState` + recent fluency/support metrics + turn index in session) and emits a `TurnChallengeTarget` (`easy_win` | `flow` | `stretch` | `challenge`, plus optional target/due construct or recently repaired phrase for immediate reuse).
  - Inject `TurnChallengeTarget` into the partner prompt so the NPC naturally modulates sentence length, vocabulary, and conversational challenge turn-by-turn.
- **Action-coupled conversational outcomes:**
  - Extend structured turn/coach evaluation to detect communicative game actions (e.g., `shop_item_requested`, `shop_purchase_agreed`, `favor_completed`, `topic_explored`) validated in Rust before mutating inventory or currency.

### Phase 2: Economy, Shop Transactions & Town Upgrades
- **Evidence → Currency pipeline (`native/src/learning/rewards/`):**
  - Map validated `SkillObservation`, self-repairs, communicative understanding, and completed location goals into deterministic currency awards + transparent variable bonus rolls from `behavioral_shaping.yaml`.
  - Support both **Global** progression (overall learner capacity & world-map unlocks) and **Location-Keyed** progression (town level, building upgrades, NPC friendship).
- **Shop & Upgrade commands:**
  - Native commands for executing a validated shop purchase (triggered from in-language shopkeeper dialogue), spending currency on a town/building upgrade, and querying town/world snapshots.

### Phase 3: Interactive Cartoonified Globe, Village Configurator & 2D Town UI (`ui/src/`)
- **Cartoonified Globe / World Map ("What do you want to do today?" screen):** Interactive stylized globe where learners can jump back into existing villages (showing local level, upgrades, and waiting town events) or click any part of the world to start a new localized village.
- **Intermediate Village Configuration screen:** Clicking a new location on the globe opens a pre-generation config screen with the region's default language/variety pre-selected—letting the learner override the language/variety, adjust difficulty/vibe, and confirm to trigger village generation (persisted to SQLite and pinned on the globe).
- **2D Town view:** Interactive Stardew-style town canvas/map showing buildings (reflecting current upgrade tiers), NPCs stationed at locations (shop, house, café, plaza), and visual cues for waiting story hooks or shop goals.
- **Seamless conversation entry:** Clicking/walking up to an NPC opens the existing voice-first conversation + private coach surface scoped to that NPC and location, with a compact game HUD (currency, turn-arc progress, active shop/town goal, reward pops).
- **Quiet-mode fallback:** 1-tap toggle for low-friction text/listening interactions when the learner cannot speak out loud.

### Phase 4: Behavioral-Shaping Loop & Open-Book Inspector
- **Scripted first-session onboarding:** Guided 3-minute arrival arc (greet neighbor → buy first item in target language → complete first visible town upgrade).
- **Churn-aware soft re-entry & async town life:** Local return-gap detector that triggers a warm-up greeting and surfaces lightweight async town updates (shop restock, neighbor follow-up) on return.
- **Open-book transparency view:** In-app inspector showing the learner their current `behavioral_shaping.yaml` rules, difficulty pacing state, and return-loop settings—keeping behavioral engineering consensual and tuneable.

---

## 4. Open Questions for the Next Agent to Confirm with the User

Before writing Phase 0/3 code, confirm these concrete product choices with the user:
1. **Village generation vs. curated starters:** For the first vertical slice, should clicking a globe region generate the village via an AI generation operation (like SkellySpeak's existing persona generation, persisted to SQLite), or start from deterministic YAML templates with optional AI flavor?
2. **Globe & 2D Town rendering stack:** Preference for the cartoonified globe (e.g., interactive 2D stylized SVG/Canvas world map vs. lightweight 3D WebGL/Three.js cartoon globe) and the 2D Stardew-style town view (HTML5 Canvas/PixiJS tilemap vs. illustrated SVG/DOM map)?
3. **Shop transaction strictness:** When buying an item at the shop, should the shopkeeper require a clean target-language request (with graduated coach help if stuck), or allow partial/gesture-assisted success at beginner levels?
4. **Notification / reminder channel:** Are OS-level local notifications (Android/iOS/Desktop via Tauri notification plugin) in scope for Phase 4, or should Phase 0–3 focus strictly on in-app pull first?
5. **Dual-mode navigation:** Should the classic chat/workspace view remain accessible as a secondary mode during transition, or should the Town/World Map become the primary home screen right away?
