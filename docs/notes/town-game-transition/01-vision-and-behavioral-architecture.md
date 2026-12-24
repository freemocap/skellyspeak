# SkellySpeak Town-Game Transition: Vision & Behavioral Architecture

- **Status:** Proposal / User-Directed Vision (2026-12-23)
- **Scope:** Product direction, philosophical orientation, game loop, and behavioral-shaping architecture for transitioning SkellySpeak into a Stardew Valley–style language-learning mobile/desktop game.
- **Implementation status:** The globe, villages, coins, shop, gifts and building are implemented. Adaptive difficulty, soft return, quiet mode, town events and notifications are not. [04-what-is-built.md](04-what-is-built.md) says exactly which; this note stays the statement of intent.
- **Related notes:**
  - [02-ayoships-behavioral-research-appendix.md](02-ayoships-behavioral-research-appendix.md) — Empirical reverse-engineering corpus (12 apps/games) informing the behavioral-shaping engine.
  - [04-what-is-built.md](04-what-is-built.md) — Current state, decisions made, and what is left.
  - [03-agent-handoff-game-infrastructure.md](03-agent-handoff-game-infrastructure.md) — The original phased roadmap, superseded as a status report.
  - [coaching-plan.md](../docs-site-archive/coaching-plan.md) — Prior conviviality, learner-model, and game-layer plan (see §1 below for explicit revisions).

---

## 1. Philosophical Revision: Open-Book Behavioral Shaping

> **Explicit policy update (user-directed, 2026-12-23):** This proposal intentionally revises the blanket anti-dark-pattern exclusions in [coaching-plan.md §11.3 & §11.6](../docs-site-archive/coaching-plan.md) (`excluded: [loss_framed_streaks, near_miss_effects, random_rewards, push_guilt_notifications, ...]`).

### Core Premise
SkellySpeak's ultimate desideratum is **helping the learner acquire a language**. Because speaking practice volume and consistent daily return are the primary drivers of spoken fluency, **maximally deploying proven behavioral-shaping methodologies**—including mechanics commonly labeled "dark patterns" in extractive mobile games—is explicitly authorized when aimed at getting the learner to return and speak more.

### Ethical Grounding: Radical Transparency Over Secrecy
What makes mobile game dark patterns harmful in commercial apps is that they are **secretly optimized for extraction** (ad eCPM, IAP spend) against the user's own interest. SkellySpeak resolves this ethics boundary through two commitments:
1. **No unnecessary deception:** Do not lie to the learner when it can be avoided. Proficiency estimates and learning evidence remain truthful; NPCs are clearly charming game characters rather than disguised fake humans.
2. **Open-book algorithms:** Publish the exact behavioral-shaping rules, pacing curves, churn/return-odds heuristics, and reward tables openly—both in the open-source repository (`content/policy/behavioral_shaping.yaml`) and in an inspectable in-app view. Behavioral shaping becomes an **explicit, consensual agreement** and an ongoing open conversation with the user base: a voluntary behavioral exoskeleton the learner *wants* pulling them back to practice.

---

## 2. Core Game Concept: World Map & Localized Towns

Transition SkellySpeak from a utility chat workspace into a **Stardew Valley–style cozy mobile/desktop game** where language practice *is* how you inhabit, explore, and grow a living world.

### 2.1 Cartoonified Globe & On-Demand Localized Village Generation
- **The "What do you want to do today?" entry loop:** The learner starts on a **cartoonified interactive globe / world map** where they can either return to an already-built village (seeing its local level, upgrades, and waiting NPC hooks) or click any part of the world to explore somewhere new.
- **Intermediate Village Configuration screen:** Clicking a region/place on the globe opens a lightweight configuration screen *before* the village is generated:
  - **Location-keyed language default:** The region automatically pre-selects the matching language and regional variety (e.g., clicking Mexico or Guatemala → Spanish; clicking the West Bank, Damascus, or Beirut → Levantine Arabic).
  - **Learner override & customization:** Before confirming, the learner can change the target language/variety (even to a language not native to that spot if they want), adjust starting difficulty/coach settings, or tweak village flavor/name.
- **Village generation & persistence:** Confirming generates the localized village (culturally grounded locations, NPCs, shop goods, and local flavor) and persists it to SQLite as a permanent pin on the learner's globe that grows as they return and upgrade it.
- **Language-independent architecture (per [AGENTS.md](../../../AGENTS.md)):** Region-to-language defaults, village templates, building archetypes, and generation prompts are **declarative data** under `content/world/` keyed to language/variety IDs—never hardcoded per-language branches in Rust or React.

### 2.2 Locations & Contextual Conversations
Inside a town, the learner moves between concrete **locations** (shop, home, café, market stall, plaza, workshop, garden) where **townspeople (NPCs)** live and work:
- **Location sets conversational context automatically:**
  - Talking to the **shopkeeper in the shop** → naturally centers on browsing, prices, quantities, requests, and buying items.
  - Visiting a **neighbor at their house** → naturally centers on family, daily routines, food, stories, and hospitality.
  - Meeting someone in the **plaza / café** → casual small talk, local rumors, town events, opinions.
- **Action-coupled language use:** To buy an item at a shop, commission a town upgrade, or advance a local favor, the learner **speaks to the NPC in the target language** and successfully communicates the request (e.g., asking for the specific item/quantity). The conversation *is* the game mechanic.

### 2.3 Dual-Layer Progression & Town Economy
Conversation outcomes feed two complementary progression layers:

| Layer | Scope | What Drives It | What It Unlocks |
| :--- | :--- | :--- | :--- |
| **Global Progression** | Across the entire learner profile | Validated language capacity (`ConstructState`, fluency timing, total speaking volume, cross-town exploration) | Global learner rank, travel to new towns/regions, advanced narrative roles, meta-achievements |
| **Location-Keyed Progression** | Specific to one town / village | Local conversations, shop transactions, NPC relationship milestones, local quests/favors | Town upgrades (repairing/expanding buildings, decorating the plaza, unlocking new shops/NPCs, growing the village) |

- **Evidence → Currency:** Validated conversational moments—being understood, exploring new topics, demonstrating or repairing constructs, completing a shop request—accrue **points/currency** (e.g., coins, town materials, friendship hearts) alongside XP.
- **Currency → Visible World Growth:** Currency is spent back in the town (buying goods at shops, upgrading buildings, unlocking new areas and storylines), turning abstract language practice into a tangible, cozy world you care about returning to.

---

## 3. Adaptive Challenge & Behavioral-Shaping Engine

To solve SkellySpeak's current "bounciness" (high initiation friction, flat session pacing, zero between-session pull), the game layer integrates the highest-leverage behavioral-shaping mechanics observed in [02-ayoships-behavioral-research-appendix.md](02-ayoships-behavioral-research-appendix.md)—repurposed for **speaking volume and mastery**:

### 3.1 Real-Time Difficulty Shaping ("Pass Proximity" / Zone of Proximal Development)
*Inspired by Candy Crush's per-move `pass proximity` and Block Blast's `boost-then-kill` pacing.*
- Maintain a durable, local **Learner Capacity Model** (extending `ConstructState` + speech fluency metrics + recent support/repair rates).
- On every conversational turn, the Coach/Director computes a **turn challenge target** (`easy_win` | `flow` | `stretch` | `challenge`) and injects it into the NPC's prompt:
  - **Turns 1–2 (`easy_win` / `flow`):** Slightly below the learner's current capacity so speaking feels immediate, rhythmic, and confidence-building.
  - **Turns 3–5 (`stretch` / `challenge`):** Steers naturally into target/due constructs (`construct.opportunity`) where the learner must work slightly to succeed—maximizing genuine competence and reward prediction error.
  - **Dynamic rescue:** If local signals indicate struggle (long pauses, discarded recordings, repeated hints), automatically step down the NPC's next turn to offer a clear conversational handhold. If the learner is cruising effortlessly, step up complexity.

### 3.2 Scripted Onboarding Euphoria & Soft Re-Entry
*Inspired by Monopoly GO's scripted first 80 rolls, Hinge's `new user boost` / `churn auto boost`, Block Blast's `FailStreakStrategyTrait`, and Clash Royale's loss-streak pity.*
- **First-Session Hook:** Script the learner's opening 3–5 minutes in a new town so they experience a fast, exhilarating loop: arrive → short guided greeting → speak to buy their first item at the shop → trigger their first visible town upgrade.
- **Churn-Aware Soft Re-Entry:** Track local return-odds signals (days since last visit, prior session friction, audio/app errors—mirroring Duolingo's `churn` folder). After a gap or rough session, automatically lower Turn-1 difficulty and present an inviting, high-success warm-up interaction in town.

### 3.3 Immediate Payoff for New Skills
*Inspired by Clash Royale's post-upgrade validation loop.*
- Right after a learner completes a self-repair, learns a new word gloss, or unlocks a new town feature, bias the very next NPC interaction to create a natural, high-payoff opportunity to **use that exact phrase/construct** and immediately see it work in the world.

### 3.4 Streaks, Loss Aversion, Near-Miss Tension & Variable Rewards
*Inspired by Duolingo, Royal Kingdom, Matchington Mansion, and Monopoly GO—deployed openly.*
- **Streaks & Visible Stakes:** Support daily/weekly practice streaks and visible town momentum (e.g., shopkeeper streak bonuses, town garden/festival momentum) with transparent stakes and grace/recovery mechanics.
- **Truthful Near-Miss Framing:** Explicitly surface proximity to the next tangible unlock (*"1 more shop conversation to repair the bakery roof"*, *"2 phrases away from unlocking the plaza café"*).
- **Variable Rewards:** Layer surprise bonus drops onto earned conversational wins (rare town decorations, unexpected NPC gifts, secret local recipes/stories) with published drop tables.

### 3.5 Async Town Life, Habit-Timed Nudges & Low-Friction Modes
*Inspired by Monopoly GO's timed world events, Duolingo's habit-window notifications, and TikTok's physical-state awareness.*
- **Living Town Between Sessions:** While the learner is away, lightweight local town events advance (a shop restocks a requested item, a neighbor follows up on yesterday's story, a festival approaches), creating a concrete reason to check in.
- **Context-Timed Nudges:** Learn locally when the user typically succeeds and send opt-in notifications aligned to that window (with transparent, learner-configurable tone—from purely factual to playful/urgent).
- **Environment-Aware "Quiet Mode":** Because speaking out loud isn't always possible in public, offer a fast, low-friction text/listening town check-in so learners don't bounce completely when they can't use the microphone.

---

## 4. Key Architectural Principles to Preserve

Even as SkellySpeak transitions into a Stardew-style game, the core engineering strengths of the repo remain:
1. **Rust owns durable state:** World state, town upgrades, inventory, currency ledgers, NPC relationships, and behavioral-shaping metrics live in SQLite (with proper consecutive migrations from format 54).
2. **Domain vs. Presentation separation:** Evidence (`SkillObservation`, `ConstructState`) and economy ledgers remain independent of the 2D town renderer so art, tilemaps, and UI themes can evolve freely.
3. **Voice conversation stays first-class:** The town and world map are the *wrapper and motivational engine* that launch you into rich, low-latency voice conversations—never a replacement for actual speaking practice.
4. **Everything inspectable:** `content/world/*.yaml` and `content/policy/behavioral_shaping.yaml` stay human-readable, versioned, and auditable.
