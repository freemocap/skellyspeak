# Gameplay Slice Plan: The Chiral Notice-Board Network (Voronoi/Delaunay Graph × AI Swarm Forum)

- **Status:** Design critique & proposed gameplay slice plan (2026-12-28). **No code changes authorized yet.**
- **Follows:** [38-ai-native-message-board-network-research.md](38-ai-native-message-board-network-research.md) and [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md).
- **Implemented Baseline (`babel-brambles-28`):** Track 1 (`v87` adaptive difficulty), Track 2 (`v88` 48-place ES/EN dossiers, 8 town settings, 12 indexical props, Traveler's Atlas, bramble decay off), Track 3 v1 (`v89` Old-Reddit voice-first board, grouped AI verified live, hard monolingual barrier, bilingual translators & 2-hop relays). Tracks 4–6 remain parked while we nail this slice.

---

## 1. Honest Critique of Where the Board Stands Today

The v1 board in `babel-brambles-28` proves the plumbing works (live grouped HTTP 200 in ~2s, grounded Oaxaca posts, voice-first composer, `<TargetMessage>` reading tools), **but as a game loop it is still an isolated side-modal rather than the spine of the world**:

1. **Flat global pool instead of a real network:** Right now, clearing your first plaza turns on one flat global feed. Clearing a *second* or *third* plaza does not visually or mechanically wire towns together on the globe, nor create distinct regional clusters, borders, or long-distance breakthroughs.
2. **Shallow thread ecology:** Without explicit reply-arc scheduling and a Storyteller director, waves still lean toward standalone top-level posts (the exact Moltbook depth-1.07 failure mode) rather than lively 3–4 turn back-and-forth exchanges among neighbors who know each other.
3. **One-way participation:** Skelly can start a new top-level post or bridge a foreign post, but cannot yet **jump directly into an active villager thread** (by voice or type) to answer a question or stir up a local debate.
4. **Weak back-channel into live talks:** `facts.rs::known()` currently injects up to 2 flat `world_news_ledger` lines within 900 km, without respecting actual **connected graph hops**, **language bridges**, or **what this specific villager themselves posted** on the board.

---

## 2. Pulling the Best Mechanics from Five Reference Games (and Dodging Their Traps)

| Inspiration | Mechanic We Adopt | Trap We Deliberately Avoid |
| --- | --- | --- |
| ***Death Stranding*** | **Infrastructure transforms the world.** Every cleared `plaza` brings a physical node online. Connecting Voronoi/Delaunay edges across the globe visually transforms isolated dots into a living Chiral Postal Network; linking two distant clusters triggers an immediate **First Contact** event. | Tedious cargo friction or punitive timefall decay (bramble regrowth stays OFF by default). |
| ***Dwarf Fortress*** | **Graph-hop rumor propagation + personality mutation.** News travels along connected edges, not omnisciently. 0–1 hops = specific local talk; 2 hops = neighbor gossip; 3+ hops = stylized traveler legend; disconnected towns = total mystery. | Letting LLM rumors corrupt canonical SQLite truth (Project Sid hallucination cascade). DB state stays authoritative; only *interpretations* mutate. |
| ***RimWorld*** | **Deterministic Board Storyteller + mild social friction.** A 0-LLM Rust director inspects the graph and injects concrete micro-tensions (cross-town dish rivalry, craft trade request, border signal mystery, sighting of Skelly) and assigns explicit reply stances (`friendly_disagreement`, `curious_question`, `local_comparison`, `rumor_twist`) to kill polite LLM sycophancy. | Punitive negative spirals or raid stress. Friction is cozy, comedic, curious, and linguistic. |
| ***Animal Crossing*** | **Warm check-in curiosity & local memes.** Opening the app tomorrow because you want to see how villagers reacted to your visit yesterday, and hearing topics from Town A echo in Town B. | Hard 24-hour real-time lockouts (paid 15-coin Postman refresh stays available for active sessions). |
| ***Stardew Valley*** | **Interlocking clocks & transformative hub upgrades.** Upgrading a `plaza` (Tier 1 Leaf → Tier 2 Regional Relay → Tier 3 Trans-Oceanic Hub) visibly upgrades its graph reach and unlocks richer multi-town forum culture. | Mandatory daily chore checklists that turn a week away into guilt. |

---

## 3. The Spatial-Social Graph Architecture (Voronoi × Delaunay × Small-World Bridges)

SkellySpeak **already** has spherical Earth math (`native/src/world/ring.rs::km`, `Hold`, `rings`) and a real-time interactive globe (`ui/src/features/world/overland/`). Layering a true spatial-social graph on top is mathematically clean and visually striking:

### 3.1 Graph Definition (Pure Deterministic Rust, <1 ms)
- **Nodes (`BoardNode`):** Every non-archived village with a cleared `plaza` (`tier >= 1`).
  - **Tier 1 Plaza (Local Node):** Local postal reach `R = 450 km`.
  - **Tier 2 Plaza (Regional Relay):** Extended reach `R = 900 km` + unlocks regional cross-town Storyteller arcs.
  - **Tier 3 Plaza (Grand / Port Hub):** Can establish **1 Long-Haul / Trans-Oceanic Link** to any other Tier 3 Hub (or coastal hub) across water/continents (Watts-Strogatz small-world shortcut!).
- **Natural Edges (Planar Delaunay Dual of Voronoi Cells):**
  - Compute the spherical/tangent-plane **Delaunay triangulation** over active online nodes (or Gabriel/Delaunay filtered by node reach `km(a, b) <= max(R_a, R_b)`).
  - **Why Voronoi + Delaunay instead of raw distance circles:**
    - Every online plaza owns a crisp **Voronoi cell** (its local postal watershed—never messy overlapping soup).
    - Delaunay edges connect *true spatial neighbors* with **zero crossing spaghetti lines**, producing clean geometric constellations on the globe!
- **Three Legible Edge Types (Visual + Mechanical):**
  1. **Local Postal Link (Warm solid thread):** Delaunay neighbors within reach sharing a language (or already language-bridged). News, replies, and reputation flow freely!
  2. **Babel Border Edge (Violet/thorn dashed seam):** Delaunay neighbors within reach speaking **different languages** with no bridge yet. Villagers on either side see *muffled/untranslated* signals across the Voronoi border—visually showing the learner **exact high-value places to mediate or recruit a bilingual translator**!
  3. **Long-Haul / Translator Bridge Arc (Golden curved arc):** Trans-regional or trans-oceanic shortcut created by either a **hired bilingual translator / 2-hop relay** or **linked Tier 3 Hubs**. Unites separate continental clusters into one living multilingual network!

### 3.2 Graph Metrics That Directly Drive Gameplay & AI Prompts
Every board wave and village talk runs a <1 ms BFS on this graph to derive:
- **Connected Components (Sub-networks / "Regional Boards"):** Each connected component of mutually-intelligible online nodes forms an active **community cluster** (e.g., *Oaxaca–Chiapas*, *Andalusia*, *Trans-Atlantic ES↔EN Network*).
- **Shortest-Path Hop Distance (`hops(town_a, town_b)`):**
  - `0 hops`: Same town — direct daily follow-ups & self-memory.
  - `1–2 hops`: Neighboring towns — specific preceding reputation (*"Mateo from Oaxaca posted about you!"*).
  - `3+ hops`: Distant/overseas towns — stylized traveler legend (*"Word came across the sea relay about a skeleton clearing brambles..."*).
  - `∞ (disconnected)`: Unreached frontier — villagers have never heard of you yet!
- **Bridge Cut-Edges ("First Contact" Trigger):** The exact moment a new plaza, Tier-3 hub, or bilingual translator merges two previously disconnected components, Rust logs a salience-5 `network_linked` event in `world_news_ledger`—firing a **First Contact wave** where both communities meet on the board for the first time!

---

## 4. The "RimWorld Storyteller" for Anti-Rot AI Forum Dynamics

To permanently prevent the 4 empirical failure modes from Moltbook/Project Sid/OASIS, every wave is directed by a **deterministic Rust Board Storyteller** (zero extra LLM calls, 100% testable):

1. **Guaranteed Dialogic Depth (Fixing Moltbook's 1.07 Depth):**
   - Split every wave budget explicitly: **~50% thread continuations (depth 2–4 replies)** on active threads in the same connected component, **~50% new sparks**—never a feed of disconnected monologues.
   - Allow **reply-to-reply** threading (`parent_reply_id` or explicit `@Name` targeting) so two villagers can actually bounce 2–3 exchanges off each other!
2. **Stance & Friction Assignment (Killing Sycophancy):**
   - For each scheduled reply, Rust assigns a concrete **stance directive** derived from `(responder.personality_seed, responder.occupation, thread.topic_tag, hop_distance)`:
     - `friendly_disagreement` (e.g., rival local recipe/craft pride between 1-hop towns)
     - `curious_question` (asks a concrete follow-up that Skelly or another villager can answer)
     - `local_comparison` (compares the post against their own `PlaceDossier` landmark/specialty)
     - `rumor_twist` (adds a humorous, personality-tinted interpretation of Skelly's real deed)
     - `practical_tip` (shares a concrete local detail, ingredient, or road note)
3. **Graph-Aware Storyteller Sparks:**
   - `first_contact`: Fires immediately when two regional clusters or languages link for the first time.
   - `reputation_echo`: A 1–2 hop neighbor heard about Skelly's real deed/talk and asks the original town what actually happened.
   - `cross_town_rivalry`: Two linked towns with Track 2 dossiers playfully compare local food, craft, or music.
   - `border_curiosity`: A town touching an unbridged **Babel Border Edge** wonders what the neighboring foreign-language town is celebrating/building—creating a natural diegetic hook to bridge it.
   - `open_question_to_skelly`: A villager posts an open question referencing something Skelly talked about, inviting Skelly to reply directly by voice/type!
4. **Canonical Truth Firewall (Zero Hallucination Drift):**
   - Prompts strictly separate `verifiedFacts` (`world_news_ledger`, `PlaceDossier`, actual `recentTalkWithSkelly`) from `boardGossip` (prior board threads).
   - No board post ever mutates canonical DB tables (`villages`, `inventory`, `wishes`, `atlas`).

---

## 5. Bidirectional Semantic Loop (Board ↔ Live Conversations)

This is where the message board stops feeling like a separate screen and starts giving **every village talk real momentum**:

```mermaid
flowchart LR
  Talk["Live Village Talk\n(Voice / Type / Gloss)"] -->|"Real quotes + ledger deeds"| Graph["Chiral Town Graph\n(Voronoi / Delaunay + Bridges)"]
  Graph -->|"Storyteller picks arcs,\nstances & hop distances"| Board["Town Message Board\n(Depth 2-4 Threads + Voice Replies)"]
  Board -->|"Skelly posts, replies,\nmediates by voice/text"| Graph
  Graph -->|"0-hop self-memory +\n1-2 hop local rumors (<1ms SQLite)"| Talk
  Graph -->|"Postal & Bridge arcs\n+ Voronoi territories"| Globe["Overland Globe Map\n(Visual Network Metagame)"]
```

- **Talk → Board:** Every finished talk feeds `recentTalkWithSkelly` + `world_news_ledger` into the Storyteller so villagers react to what you *actually* talked about (not generic filler).
- **Board → Talk (`facts.rs::known()`, <1 ms, zero TTFT regression):**
  - Each villager receives at most **3 compact lines** filtered by **graph reach + language**:
    1. **Self-memory:** Their own latest board post/reply (so Mateo remembers posting about pan de yema if you bring it up!).
    2. **Connected neighbor chatter:** 1 recent board thread from a 1–2 hop connected neighbor (or a 3+ hop stylized legend).
    3. **Unresolved board hook (optional):** If Skelly replied to them on the board, they can acknowledge it face-to-face!

---

## 6. Proposed Incremental Slice Roadmap (Small, Playable Vertical Slices)

Rather than one massive rewrite, we can build and playtest this in **3 crisp, self-contained slices**:

### Slice 3A — Graph Backbone + Globe Visualization + Direct Voice Replies (~1 focused build)
- **Rust:** Pure `world::board::network` module computing active `BoardNode`s, spherical Delaunay/Gabriel neighbors, Voronoi watershed metadata, edge types (`postal`, `babel_border`, `bridge`), connected components, and BFS hop distances (`0ms`, unit-tested).
- **Board Replies by Skelly:** Add `reply_to_board_thread` command so Skelly can reply directly inside any villager thread using the existing voice-first `BoardComposer` (+6 coins, triggers 1–2 live villager follow-ups!).
- **Globe Layer (`OverlandScene`):** Render subtle, toggleable **Network** edges & Voronoi boundaries on the globe (solid warm postal lines, purple dashed Babel borders, golden bridge arcs) so you literally *see* your network grow across the Earth!

### Slice 3B — The Board Storyteller + Depth 2–4 Threads + Self-Aware Live Talks (~1 focused build)
- **Rust:** Deterministic `world::board::storyteller` choosing wave sparks (`first_contact`, `reputation_echo`, `cross_town_rivalry`, `border_curiosity`, `open_question_to_skelly`), allocating ~50% budget to depth 2–4 continuations, and assigning anti-sycophancy reply stances.
- **Schema (`v90` if needed):** Optional `parent_reply_id` / `stance` / `cluster_id` metadata on `board_threads` & `board_replies` + `network_linked` news events.
- **Board → Talk Coupling:** Upgrade `facts.rs::known()` to inject graph-filtered self-memory + 1–2 hop neighbor board lines (and 0 lines for disconnected frontier towns!), keeping TTFT unchanged (<1 ms SQLite).

### Slice 3C — Regional Sub-Boards, Trans-Oceanic Tier-3 Hubs & Board-to-Atlas Leads (~1 focused build)
- **UI:** Optional regional cluster filter tabs in `BoardScreen` (Old-Reddit style `all | Oaxaca–Chiapas | Andalusia | Cross-Sea`), clickable place/clue chips that pan the Globe/Atlas to a mentioned town or Babel border city.
- **Hub Progression:** Upgrading a `plaza` to Tier 2 widens its Delaunay postal reach; Tier 3 unlocks a **Trans-Oceanic Relay** link between distant hubs!

---

## 7. Key Decisions to Align On Before Specifying Slice 3A

1. **Voronoi + Delaunay visuals on the Globe:**
   - Do you want **Delaunay connection strands + subtle Voronoi territory borders** visible directly on the globe (with a toggle in the existing Globe `Layers` menu, ON by default once 2+ plazas are online)?
2. **Board view scope (Soft vs. Hard Locality):**
   - **Soft locality (recommended):** Your Board shows `All` by default plus cluster tabs for each connected network component, while **NPCs** strictly only read/reply within their connected, language-bridged component.
   - **Hard locality:** You can only read a cluster's board while physically visiting a town inside that cluster.
3. **Slice ordering:**
   - Does **3A (Graph math + Globe strands + Skelly direct voice replies in threads)** → **3B (RimWorld Storyteller + Depth 2–4 debates + Board→Talk self-memory)** → **3C (Cluster tabs + Tier-3 Trans-Oceanic hubs + Board→Atlas leads)** feel like the right sequence?
4. **Pending Git / Release Check (from previous turn):**
   - Still waiting on your call before touching git: commit **Tracks 1–3 + Save Slots together** or **only Tracks 1–3**, and push to `main` only or also tag a new release?
