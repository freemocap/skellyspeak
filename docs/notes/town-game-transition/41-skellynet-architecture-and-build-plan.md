# 41 — SkellyNet: Multi-Scale Network, Upgrade Economy & Build Plan

- **Date:** 2026-12-28
- **Status:** **Agreed Creative Direction & Proposed Implementation Spec** (awaiting Slice 3A code green-light)
- **Supersedes / Consolidates:** Terminology from Notes 39 & 40 ("Chiral" retired in favor of **SkellyNet**; visual direction locked to **Living Globe & Golden Roads**; board threading locked to **Explicit Tree-Arrow Threading**).
- **Grounded In:**
  - `content/world/cities.yaml` (`people` in thousands for ~800 real cities + `lat`/`lon`/`capital`)
  - `native/src/world/overland.rs` (`OverlandPlaceView.reach_km`, `WorldPlace.people`)
  - `native/src/world/board/` (Track 3 `v89` board, mediation, translators, ledger)
  - `docs/notes/town-game-transition/40-chiral-board-network-pitch-and-experiments.md` (verified live AI telemetry: depth-3 Storyteller at `~$0.0015/wave`, 405 ms mediation check at `$0.000025`, 0/1/∞-hop Board → Talk continuity with 0 extra TTFT round-trips)

---

## 1. World Premise & Core Loop — SkellyNet

- **Premise:** The world is full of primates speaking hundreds of languages, being slowly cut off by **Babel Brambles** born of isolation and lack of understanding.
- **Player Role:** As Skelly, you travel the Living Globe clearing brambles through real conversation and wiring communities into **SkellyNet** — linking small local villages into regional city hubs, bridging language borders through bilingual translators and your own mediation, and laying undersea cables across oceans so communities share understanding and push the brambles back together.
- **Interlocking Motivation Loop:**
  1. **Talk in villages** → clear brambles, earn coins, generate real quotes & local deeds.
  2. **Wire & upgrade SkellyNet** → spend coins on Node Ranks (longer links & bigger territory), Undersea Cables (cross-ocean links), Heartbeat upgrades (richer board waves), and Bilingual Translators (automated cross-language bridges with small per-translation fees).
  3. **Read & participate on the Tree-Threaded Town Board** → villagers across connected towns argue, compare dishes/landmarks, gossip about Skelly, and cross language barriers; Skelly replies by voice/type (+coins) and manually mediates for free (+coins).
  4. **Return to the Living Globe & travel onward** → newly linked towns ahead of you already know your reputation (1–2 hop neighbor rumor), unlinked frontier towns react with fresh surprise (∞ hops), and Babel Borders beckon you to cross into a new language.

---

## 2. Multi-Scale Geography & Weighted Power Voronoi

A flat uniform circle per village breaks at both local zoom (overlapping muddle) and continental zoom (tiny villages looking equal to Tokyo or Mexico City). SkellyNet uses a **multi-scale weighted model** driven by real population data already present in `content/world/cities.yaml` (`people`, in thousands):

### 2.1 Node Influence & Max Connection Length Formula (Pure Rust, Deterministic, `< 1 ms`)

For every online village/city node $v$:
- **Population weight** $P(v)$ (smooth logarithmic scale so villages stay meaningful while megacities act as true regional anchors):
  - Rural / wilderness village (`people: None` or `< 20k`): `base_radius_km = 55`, `base_link_km = 140`
  - Small town (`20k–250k`, e.g. Dingle, Antigua, Flores, Belize City): `base_radius_km = 55 + 32 * ln(1 + people/20)` (~80–140 km)
  - Regional city (`250k–3M`, e.g. Oaxaca, Puebla, Veracruz, Mérida, Galway, Cádiz): ~140–240 km
  - Major metropolis / capital (`3M–37M`, e.g. Mexico City, New Orleans, London, Cairo, Tokyo): capped gracefully around ~260–340 km base so no single city swallows an entire continent unupgraded.
- **Node Rank multiplier** $R(\text{rank})$ (player-upgradeable Ranks 1 → 4):
  - Rank 1 (Local Post, free on plaza clear): `1.00×` radius, `1.00×` max link length
  - Rank 2 (Relay Station): `1.35×` radius, `1.55×` max link length
  - Rank 3 (Regional Exchange): `1.75×` radius, `2.20×` max link length
  - Rank 4 (Grand Hub / Cable Landing): `2.20×` radius, `3.00×` max link length + unlocks Undersea Cable terminations
- **Feeder-Town Synergy** $S(v)$ ("connecting small towns to a larger node makes the whole thing stronger"):
  - Each smaller feeder node directly linked to hub $v$ grants `+8%` effective radius and `+10%` effective link range to $v$ (diminishing cap at `+50%`), plus adds its villagers to the hub's local board cluster capacity.
  - Result: Exploring the countryside around Oaxaca or Veracruz isn't busywork—every small town you clear visibly feeds golden capillary strands into the regional hub, swelling the hub's cleared territory and pushing its reach out to the next major city or Babel Border.

### 2.2 Multi-Scale Living Globe Rendering (`OverlandScene` — Living Globe & Golden Roads)

Using SkellySpeak's existing sunlit globe palette + twilight-violet Babel Brambles, rendered with zoom-adaptive LOD:
- **Close / Local Zoom:** Shows every small village, golden curved capillary feeder roads flowing into the nearest hub, smooth translucent Voronoi borders, and all local town labels (collision-free).
- **Regional Zoom:** Emphasizes upgraded regional hubs & city-to-city golden trunk roads, clearly highlights glowing violet dashed **Babel Border** seams between language territories, and softens feeder capillaries into clean secondary gold filaments.
- **Continental / Global Zoom:** Highlights Rank 3–4 Hubs, regional clusters as unified sunlit cleared territories, and luminous turquoise-gold **Undersea Cables** arcing smoothly across the Atlantic, Pacific, Gulf, and Mediterranean; minor feeder labels fold cleanly under their hub to keep zero label overlap.

---

## 3. SkellyNet Economy, Upgrades & Maintenance Loop

All coin flows reuse `currency_ledger` (`native/src/world/earnings.rs`) with atomic SQLite transactions and zero punishing decay or debt spirals:

| System | Action | Cost / Fee (Proposed Starting Balance) | Gameplay & Graph Effect |
| :--- | :--- | :--- | :--- |
| **Node Rank Upgrade** | Upgrade any online village/hub (Rank 1 → 2 → 3 → 4) | `60` / `140` / `280` coins | Expands node Voronoi territory, increases max land connection length (`1.0× → 3.0×`), amplifies feeder synergy, and at Rank 4 unlocks Undersea Cable landings. |
| **Undersea Cable** | Lay permanent sea cable between two coastal/port hubs (both Rank ≥ 3, or Rank ≥ 2 for short straits like Gibraltar / Yucatán Channel) | Distance-scaled: `120` (strait) / `260` (regional sea) / `450` (trans-oceanic) coins | Creates a permanent **small-world bridge edge** across water; triggers a **First Contact** Storyteller wave on the board. |
| **Heartbeat Upgrade** | Upgrade SkellyNet global cadence (Level 1 → 4) | `90` / `200` / `380` coins | Raises automatic wave richness (more active villager slots, higher depth-3/4 reply budget, more cross-town spark events per cycle). On-demand 15-coin Postman pulse remains available anytime. |
| **Hire Bilingual Translator** | Recruit a bilingual villager found in a border or port town (`ES ↔ EN`, `ES ↔ AR`, etc.) | One-time hire: `80` coins (upgrade tier: `120` / `220`) | Enables **automated** cross-language translation on bridged threads for that language pair, unlocking two-way foreign replies without manual mediation every time. |
| **Translator Operating Fee** | Automatic per-translation fee when a hired translator bridges a new thread or reply | `3` coins per auto-translated message (reducible to `2` / `1` with translator tier upgrade) | Gives SkellyNet a tangible, living operating economy funded by talking & practicing. **Zero soft-lock rule:** if purse `< fee`, auto-translation pauses cleanly (`Paused — low coins`) with zero penalty or network loss; **Skelly's manual voice/type mediation is always free and earns `+10` coins.** |

---

## 4. Explicit Tree-Arrow Town Board & Storyteller

- **Visual Threading (`ui/src/features/world/board/BoardThread.tsx` + `board.css`):**
  - Replace indentation-only rails with a true recursive reply tree (`parent_reply_id: Option<String>`).
  - Render continuous color-coded vertical trunks per active depth level, rounded 90° elbows, and crisp solid arrowheads (`├─▶` / `└─▶`) pointing directly into each child reply card.
  - Show explicit `↳ to <author>` chips and `[−]` / `[+ N]` subtree fold buttons.
  - Keep 100% reuse of `<TargetMessage>` (tap-to-gloss, read aloud, add to drill, translate) and `BoardComposer` (voice-first `useMicRecorder` + `VoicePanel`).
- **RimWorld Board Storyteller (`native/src/world/board/storyteller.rs`):**
  - Deterministic Rust director (0 extra LLM calls) picks graph-grounded sparks (`cross_town_rivalry`, `reputation_echo`, `border_curiosity`, `first_contact`, `cable_landfall`) and assigns explicit reply stances (`friendly_disagreement`, `local_comparison`, `rumor_twist`, `curious_followup`) with strict existing `threadId` / `parentReplyId` anchors.
- **Board → Live Talk Continuity (`native/src/world/facts.rs::known()`):**
  - Inject ≤2 graph-routed board gossip lines (`< 1 ms` local SQLite query, 0 extra LLM calls on TTFT):
    - `0 hops`: NPC recalls their own recent board posts & Skelly's direct replies.
    - `1–2 hops`: Neighbor gossip & regional headlines precede Skelly down the road.
    - `3+ hops`: Stylized distant legend across cables/relays.
    - `∞ hops` (unconnected / unbridged): Empty — clean first-contact surprise.

---

## 5. Four Playable Production Slices (Each Ships as a Verified `.exe` + `.apk` Checkpoint)

### Slice 3A — Multi-Scale SkellyNet Graph, Living Globe Roads & Explicit Tree-Arrow Board
- **Backend (`native/src/world/board/network.rs` + migration `v90`):**
  - Add `parent_reply_id` and `stance` columns to `board_replies`, plus `board_node_state` (`place_id`, `rank`) and `board_cables` (`id`, `place_a`, `place_b`, `kind`, `created_at`).
  - Pure deterministic `compute_network()` using real `cities.yaml` `people` + `node_rank` + feeder synergy → weighted Voronoi territories, Gabriel/Delaunay golden road edges, Babel Border seams, undersea cables, connected components, and BFS hop distances (`< 1 ms`).
  - Expose Skelly **direct voice/type replies** inside any thread (targeting either root post or a specific reply via `parent_reply_id`, earning `+6` coins).
- **Frontend:**
  - Upgrade `BoardThread.tsx` & `board.css` to **explicit SVG tree-arrow threading** (`├─▶` / `└─▶`, `↳ to <author>`, subtree `[−]` folding, voice/type reply button on root + replies).
  - Add toggleable **SkellyNet (Living Globe & Golden Roads)** layer to `OverlandScene` with zoom-adaptive multi-scale LOD (feeder capillaries at close zoom, golden highways & Babel Borders at regional zoom, cluster territories & cables at global zoom).

### Slice 3B — RimWorld Board Storyteller & Hop-Scoped Board → Talk Continuity
- **Backend:**
  - Replace flat wave prompt in `native/src/world/board/cadence.rs` + `ai.rs` with the deterministic **Board Storyteller** (depth 2–4 arc slots, stance directives, strict `parent_reply_id` validation, zero sycophancy).
  - Wire `< 1 ms` hop-scoped board gossip into `native/src/world/facts.rs::known()` so live village talk reflects 0-hop self-memory, 1–2 hop preceding reputation, and ∞-hop clean surprise with zero TTFT regression.
- **Verification:** Live local-server multi-turn test proving depth ≥ 2–3 replies and 0/1/∞-hop live talk behavior.

### Slice 3C — SkellyNet Upgrade & Operating Economy (Node Ranks, Undersea Cables, Heartbeat & Translator Upkeep)
- **Backend (`native/src/world/board/upgrades.rs` + `translators.rs`):**
  - Atomic coin commands for **Upgrade Node Rank** (1→4), **Lay Undersea Cable** (between eligible coastal hubs, firing a `First Contact` wave), and **Upgrade Heartbeat** (1→4).
  - Implement **per-translation coin fee** (`3 → 2 → 1` coins by translator tier) for automated translator bridges with graceful non-punitive pause when coins are low, while manual Skelly voice/type mediation stays free and coin-earning.
- **Frontend:**
  - Compact **SkellyNet Upgrade & Cable Inspector** drawer from the Globe/Board (one thin header row, zero clutter, `space:check` verified on phone/German/Arabic).

### Slice 3D — Regional Sub-Boards, Narrative Framing & Polish
- **Frontend + Backend:**
  - Old-Reddit regional cluster tabs (`All` + connected components, Soft Locality default).
  - Clickable board town/border mentions that fly the Living Globe straight to that village or Babel Border.
  - Cohesive **SkellyNet** onboarding/narrative copy across intro, plaza unlock, and first cable landfall (plain functional text per `AGENTS.md`).

---

## 6. Pending Confirmations Before Writing Slice 3A Code

1. **Green-light Slice 3A** (`network.rs` multi-scale population×rank graph + `v90` migration + Living Globe & Golden Roads overlay + Explicit Tree-Arrow Board + Skelly direct voice replies)?
2. **Any tweaks to the proposed coin economy / per-translation translator upkeep numbers** (e.g., `3` coins/translation with graceful pause when low vs. manual mediation free + `+10` coins)?
3. **Git checkpoint boundary before Slice 3A:** Should we first commit/push the completed `babel-brambles-28` state (Tracks 1–3 + parallel Save Slots together, or Tracks 1–3 only; `main` only vs. release tag), or start Slice 3A directly on top of the current checkout?
