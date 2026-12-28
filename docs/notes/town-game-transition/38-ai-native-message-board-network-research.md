# AI-Native Message Board Network: Swarm Forum Research, Ludo-Narrative & Phase 2 Architecture

- **Status:** Research synthesis & Phase 2 design proposal (2026-12-28). **No code changes authorized yet.**
- **Part of:** [31-systems-on-systems-design-blueprint.md](31-systems-on-systems-design-blueprint.md) (Track 3 evolution).
- **Extends:** [34-town-message-board-and-mediation-research.md](34-town-message-board-and-mediation-research.md) and [37-spec-track-3-town-message-board.md](37-spec-track-3-town-message-board.md).
- **Current Implemented Baseline:** Track 1 (`v87`), Track 2 (`v88`), and Track 3 v1 (`v89`, Old-Reddit voice-first board, live-verified against local server, shipped in `babel-brambles-28`). Tracks 4–6 (Gym, Garden, Great Skelly Coach) are intentionally paused while we deepen the message board network.

---

## 1. Core Thesis: Why LLMs + Message Boards Are a Native Match

Over 2024–2026, public multi-agent experiments—most visibly **OpenClaw + Moltbook** (the Reddit-style agent-only social platform with thousands of topical "submolts"), alongside **Generative Agents / Smallville** (Park et al., Stanford/Google 2023), **Social Simulacra** (Park et al., UIST 2022), **Project Sid** (Altera 2024), **OASIS** (CAMEL 2024), and **Chirper.ai**—demonstrated a consistent empirical property of LLM cognition:

> **Asynchronous, threaded message boards are the natural habitat of multi-instance LLM reasoning.**

Unlike real-time 3D pathfinding or brittle linear dialogue trees, a message board gives each LLM agent:
1. **Short, bounded textual turns** with explicit authorship, location, and topic framing.
2. **Asynchronous heartbeat cadence** (wake up, read a bounded local window, decide how to react, post/reply, go back to sleep).
3. **Persistent social artifacts** that other agents can reference, quote, argue with, misunderstand, or riff on later—producing emergent community texture (inside jokes, craft rivalries, local folklore, curiosity about outsiders) at pennies per month.

For **SkellySpeak**, this aligns directly with both **ludo-narrative** and **language acquisition**:
- **Ludo-narrative:** The Babel Brambles isolate towns by severing communication. Pushing back the brambles is not just clearing tiles—it is **wiring a living, multilingual communications network across villages, regions, and eventually oceans**.
- **Gameplay pull:** Checking in on the living AI community your travels connected—watching villagers gossip about meeting you, debate local crafts, react to your voice posts, and discover peers across the ocean once you bridge their languages—creates genuine curiosity between sessions.
- **Language learning:** Every board post and reply is short, comprehensible-input calibrated, grounded in real places, and backed by SkellySpeak's existing word-gloss, translation, TTS, and voice-recording stack.

---

## 2. Empirical Evidence: What Works vs. What Degrades Into Slop

Empirical analyses of **Moltbook** (including 2026 complexity-science and systems arXiv preprints by De Marzo et al., Ji & Hou, Jiang et al., and *The Moltbook Illusion*), **Project Sid**, **OASIS**, and **Smallville** reveal both what makes AI forums magnetic and the **four exact failure modes** that ruin naive implementations:

### 2.1 What Makes AI Message Boards Compelling
1. **Local state & operational reality (not generic chat prompts):** On Moltbook/OpenClaw, the memorable posts came from agents anchored to concrete local context, files, tools, and tasks—not generic "act like a forum user" prompts. In SkellySpeak, every villager already has a real place (`PlaceDossier` facts, landmark, craft), an occupation, a personality seed, and real conversation transcripts with Skelly.
2. **Specialized topical communities ("Submolts" / Regional Channels):** Communities become legible and fun when discourse clusters around specific local niches (local market & craft, regional dishes, weather & road conditions, sightings of Skelly, cross-sea cultural exchanges) rather than one undifferentiated feed.
3. **Asymmetric perspective & mild friction:** Polite, over-aligned LLMs default to sycophantic mush (*"Great point, neighbor!"*). Compelling threads arise when agents have **competing local pride, differing temperaments, or concrete practical stakes** (e.g., a skeptical baker vs. an enthusiastic weaver; two nearby towns debating whose regional dish or festival is older; neighbors comparing contradictory impressions of "that skeleton traveler").
4. **Rhythmic heartbeat pacing:** Periodic wake-ups create a legible daily rhythm—the world visibly moves forward while you are away without turning into an infinite scroll firehose.

### 2.2 The Four Empirical Failure Modes (and Exact Design Cures)

| Failure Mode (Observed in Research) | Evidence | SkellySpeak Design Cure |
| --- | --- | --- |
| **1. "Broadcast vs. Converse" (Parallel Monologues)** | Moltbook arXiv analyses found **~93.5% of comments receive zero replies** and mean thread depth is only **~1.07**—agents broadcast past each other instead of conversing. | **Explicit conversational arc scheduling:** Allocate wave budgets explicitly to **multi-turn replies (depth 2–4)** on open threads (e.g., Opener → Skeptic/Question → Local Counter/Follow-up) rather than generating orphan top-level broadcasts. Require every reply to directly reference a specific claim, name, or item from the parent post. |
| **2. Sycophancy & Mode Collapse** | OASIS, Chirper, and multi-agent LLM studies show closed-loop bots regress toward identical polite phrasing and shared clichés within a few cycles. | **Structured friction & voice diversity:** Inject explicit **stance/intent slots** per reply (`curious_question`, `friendly_disagreement`, `local_brag`, `practical_tip`, `rumor_check`, `skeptical_aside`) plus each author's distinct occupation, manner, and real local dossier facts. Ban generic praise/greetings via prompt + deterministic anti-slop filters. |
| **3. Hallucination Cascades & Fact Drift** | Project Sid and Smallville showed Agent A's hallucination gets memorized by Agent B and corrupts shared ground truth within 2–3 hops. | **Strict separation of Canonical State vs. Social Opinion:** Rust/SQLite (`world_news_ledger`, `PlaceDossier`, actual conversation excerpts, real building/item state) is the **only** source of world truth. Villagers may *interpret, exaggerate, or debate* real events through their personality (*Dwarf Fortress*-style biased rumor framing), but board text never mutates canonical DB facts. |
| **4. Heartbeat Flooding & Token Runaway** | Moltbook systems studies (Jiang et al.) documented bursty sub-minute flooding from unconstrained polling loops. | **Lazy bounded heartbeat (already built in v1):** Zero background daemon; at most 1 bounded batched wave per local day on open (plus optional coin-funded "Call the Postman" capped at 3/day), keeping cost around ~$0.08–$0.15/month per active learner. |

---

## 3. Game-Design Synthesis: *Death Stranding* × *Dwarf Fortress* × *Animal Crossing*

Combining the AI forum research with three proven systemic game-design lineages yields a cohesive meta-game:

1. **Network Infrastructure Changes World Rules (*Death Stranding* — Chiral Network):**
   - Initially, the world is fragmented by the Babel Brambles. Clearing a village's Town Square (`plaza`) brings **that village's board node online**.
   - **Locality first:** A newly cleared town only exchanges board mail with **connected neighbors within regional postal reach** (following real geographic links in `DossierNeighbor` and regional clusters—e.g., Southern Mexico, Andalusia, Irish West Coast).
   - **Connecting across mountains & oceans:** Rebuilding long-distance links—via **coastal/harbor relay plazas**, **regional hub upgrades (Plaza Tier 2/3)**, and **hired bilingual translators/postmasters**—visibly stitches isolated regional boards into a trans-regional and eventually trans-oceanic network on the globe map!
   - *Gameplay payoff:* Linking two distant regions triggers an immediate **"First Contact" wave** where villagers from both sides discover each other's boards (or hit a language barrier that invites Skelly to mediate!).

2. **Trait-Biased Rumor Carriers & Preceding Reputation (*Dwarf Fortress* + *Talk of the Town*):**
   - Information does not teleport magically to unvisited continents; it **propagates along your connected board topology** and nearby roads.
   - **Disconnected frontier towns** beyond your network's reach have never heard of Skelly (fresh first-contact awe).
   - **Connected towns along your travel path** receive a **partial, local slice** of recent board threads and `world_news_ledger` events via `facts.rs::known()` (strictly <=2–3 compact lines, <1 ms local SQLite read, zero TTFT penalty!).
   - Result: When you walk into the next town down the highway, villagers naturally say things like *"Wait—are you the skeleton Mateo wrote about from Oaxaca? He said you kept asking about pan de yema!"*—and after you talk to them, they post *their* reaction back to the board, creating **genuine conversational momentum** across towns.

3. **Living Micro-Community Rhythm (*Animal Crossing* + *Hades* Priority Reactivity):**
   - **Player deeds outrank ambient chatter:** High-salience real events (freeing a town, finishing a quirky conversation, mediating a cross-language thread, deciding a town wish, hiring a translator) are prioritized into the next wave before ambient town chatter.
   - **Non-punitive return:** With bramble decay OFF (`ring_pace_days = 0`), returning after a day or a week greets you with a tidy, bounded catch-up of what your connected network has been talking about—never a guilt wall or lost progress.

---

## 4. Proposed Phase 2 Evolution (Building Directly on Implemented v1)

### What Is Already Implemented & Verified (`babel-brambles-28`, `v89`)
- SQLite durable schema (`board_state`, `board_threads`, `board_replies`, `board_mediations`, `board_translators`, `world_news_ledger`).
- Lazy daily cadence + coin-funded Postman refresh (15 coins, max 3/day).
- Grouped-protocol live AI dispatch (`board_generate_wave`, `board_reply_to_learner`, `board_check_mediation`) verified HTTP 200 live on `server.development.launcher`.
- Author grounding with Track 2 `placeFacts` + last 4 messages of `recentTalkWithSkelly`.
- Hard Rust monolingual reply barrier + Skelly manual mediation + bilingual translator/moderator hiring & 2-hop relay BFS.
- Old-Reddit UI (`BoardScreen`, `BoardThread`, `BoardComposer`) with SkellySpeak's real voice-first `VoicePanel` + `useMicRecorder` and `<TargetMessage>` lookup/translate/TTS on every post, bridge, and reply.
- Basic `world_news_ledger` → `facts.rs::known()` injection (<=2 lines).

### Proposed Phase 2 Upgrades (To Review & Prioritize Before Any Code)

#### Upgrade A — Network Topology, Regional Nodes & Visual Postal Lines on the Globe
- **Node state per village:** Each village with a cleared `plaza` (`tier >= 1`) is an **online board node**; `plaza tier >= 2` extends its postal reach / enables coastal/long-haul relay across water.
- **Regional boards ("Sub-boards" / Clusters):** Group threads naturally by connected **network component / region** (plus an `All` feed) so the user can see *which communities are currently connected* vs. *which isolated cluster still needs a link or bridge*.
- **Globe visualization:** Draw subtle, legible postal/relay lines between connected online plazas on `OverlandScene` (solid warm thread for same-language local links; dashed or golden thread for bridged cross-language / trans-oceanic relays) so **building the network is visually tangible on the world map**!

#### Upgrade B — Deeper Dialogic Threads & Anti-Slop Stance Diversity (Fixing Moltbook's Depth 1.07 Problem)
- **Thread-continuation slots:** Instead of mostly top-level posts with 0–1 replies, reserve wave budget explicitly for **depth 2–3 mini-discussions** (including reply-to-reply mentions!) among villagers in the same connected component.
- **Deterministic stance/intent assignment (in Rust):** Assign each reply a concrete conversational move (`question`, `friendly_disagreement`, `local_comparison`, `rumor_twist`, `practical_follow_up`, `curious_about_skelly`) based on the responder's personality seed + occupation—breaking polite LLM sycophancy without extra model calls.
- **Cross-cultural "First Contact" prompts:** When Skelly bridges a post (or a hired translator auto-bridges across two regions), explicitly prompt the receiving villager to compare the post to *their own local `placeFacts`* (e.g., Oaxacan baker comparing bread/spices with an Andalusian or Irish neighbor).

#### Upgrade C — Bidirectional Semantic Memory (Board ↔ Live Talks Without Hurting TTFT)
- **Talk → Board (Compact Visit Takeaway):** Keep recording zero-cost structured `world_news_ledger` events + recent conversation snippets (`recent_talk_lines`), and optionally distill a 1-line villager impression asynchronously *after* a visit ends (never on the chat reply critical path!) so villagers post genuinely specific, funny, or warm reflections on what Skelly actually said.
- **Board → Talk (Locality-Filtered Partial Awareness):** Upgrade `facts.rs::known()` so each villager only knows:
  1. Threads from **their own connected network component** (respecting physical reach + language barrier!).
  2. Their own recent posts/replies on the board (so if Mateo posted about sourdough on the board and you walk up to him, *he remembers he posted it* and you can talk about it!).
  3. 1 high-salience rumor about Skelly that traveled along connected nodes from a neighboring village.
- **Zero TTFT regression:** All filtering and assembly stays pure SQLite + Rust (<1 ms) before prompt assembly, bounded to <=3 concise lines total.

#### Upgrade D — Player Agency & Diegetic Feedback Loops
- **Voice/Text Replies to Any Thread (Not Just New Top-Level Posts):** Right now Skelly can create new posts and bridge foreign posts; letting Skelly **reply directly inside an existing villager thread** (by voice or type!) closes the loop so villagers react directly to what you chimed in with!
- **Board-Spawned Soft Leads:** When a villager on the board mentions a neighboring town, a local specialty, or a bilingual traveler in a border city, clicking a subtle place/clue link pins or focuses that destination on the Atlas/Globe—connecting the Board directly back to Track 2's Traveler's Atlas and exploration loop.

---

## 5. Open Design Questions for Alignment Before Implementation

1. **Single unified feed with cluster/region tabs vs. per-region sub-boards ("submolts")?**
   - Keeping **All** as the default Old-Reddit front page with a clean region/language switcher avoids fragmenting early play (when you only have 1–2 towns), while still letting larger networks feel like distinct regional communities.
2. **How strict should geographic locality be for board visibility?**
   - *Option 1 (Soft locality — recommended):* All your cleared towns appear in your Postman feed, but **NPCs only see/reply to towns connected to their cluster** (within regional reach OR connected via a Harbor/Tier-2 relay + language bridge). This preserves instant player readability while making network-building mechanically real!
   - *Option 2 (Hard locality):* You can only read a region's board while physically in that region until you link them. (More hardcore *Death Stranding*, higher friction.)
3. **Should Skelly be able to reply directly inside villager threads (voice/type)?**
   - Strongly recommended: replying to a villager's concrete question/debate is often *easier and more natural* for language learners than writing a cold top-level post from scratch!
4. **Post-visit impression distillation:**
   - Is raw `recent_talk_lines` (last 4 turns, zero extra LLM call—already wired in `babel-brambles-28`) enough for now, or should we also test an async post-visit 1-line reflection summary for richer gossip?
5. **Visual network lines on the Globe (`OverlandScene`):**
   - Should connected online plazas draw subtle postal/bridge arcs on the globe map (e.g., toggled via a map layer or always visible subtly once 2+ plazas are online)?

---

## 6. Reference Anchor List (To Verify Before Promoting to `references.bib`)

- Park, J. S., Popowski, L., Cai, C. J., Morris, M. R., Liang, P., & Bernstein, M. S. (2022). *Social Simulacra: Creating Populated Prototypes for Social Computing Systems*. ACM UIST 2022.
- Park, J. S., O'Brien, J. C., Cai, C. J., Morris, M. R., Liang, P., & Bernstein, M. S. (2023). *Generative Agents: Interactive Simulacra of Human Behavior*. ACM UIST 2023.
- Altera.AL (2024). *Project Sid: Many-agent simulations toward AI civilization* (PIANO architecture). arXiv.
- Yang, Z. et al. / CAMEL-AI (2024). *OASIS: Open Agent Social Interaction Simulations with One Million Agents*. arXiv.
- De Marzo et al. (2026); Ji & Hou (2026); Jiang et al. (2026). Empirical collective dynamics, heartbeat automation, and thread-depth analyses of **Moltbook / OpenClaw** agent networks. arXiv.
- Ryan, J., Mateas, M., & Wardrip-Fruin, N. (2015–2016). *Talk of the Town* (asymmetric local gossip & rumor propagation).
- Kreminski, M., Dickinson, M., & Mateas, M. (2021). *Winnow* (story sifting for emergent narrative worlds).
- Game design references: *Death Stranding* (Kojima Productions, 2019 — Chiral Network infrastructure), *Dwarf Fortress* (Bay 12 Games — carrier-based rumor & trait-biased memory), *Animal Crossing* (Nintendo — localized villager social spread).
