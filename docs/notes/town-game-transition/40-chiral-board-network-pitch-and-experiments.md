# 40 — Town Board Network: Creative Pitch & Live Empirical AI Experiments

- **Date:** 2026-12-28
- **Status:** **Proposal + Verified Live Experiment Results** (no Phase 2 application code written yet)
- **Companion Interactive Pitch Deck:** `chiral-board-network-pitch.html` (artifact in session directory)
- **Prior Notes:**
  - `38-ai-native-message-board-network-research.md` (OpenClaw/Moltbook, Smallville, Project Sid, OASIS synthesis)
  - `39-chiral-board-network-gameplay-slice.md` (5-game DNA synthesis, Voronoi/Delaunay + bridge topology, RimWorld Board Storyteller, Slices 3A/3B/3C)

---

## 1. Purpose

Before implementing Phase 2 of SkellySpeak's Town Message Board ("The Town Board Network"), we ran a live multi-turn empirical experiment against the local development server (`server.development.launcher`, `POST /v1/operations`) to test whether the proposed **RimWorld Board Storyteller**, **stance-seeded threaded replies**, **Skelly cross-language mediation**, and **hop-scoped Board → Talk semantic continuity** actually solve the empirical failure modes observed in AI-native forums (specifically Moltbook's 93.5% zero-reply broadcast collapse, prompt sycophancy, and disconnected town conversations).

All results below are **verified, unedited live model outputs** captured on 2026-12-28 (`experiment_results.json` in session scratch). Every quote embedded in the interactive pitch deck comes verbatim from this run.

---

## 2. Live Experiment Harness & Telemetry

- **Server:** Local FastAPI runtime (`server.development.launcher`, HTTP 200 on all 8 calls)
- **Models:**
  - `google/gemini-3-flash-preview` for board waves, first-contact bursts, and live NPC talk turns
  - `google/gemini-2.5-flash-lite` for structured mediation verification
- **Grounding:** Real place facts and village coordinates drawn from `content/world/place-dossiers.yaml` and `content/world/cities.yaml` (Oaxaca, Puebla, San Cristóbal de las Casas, Mérida, Belize City, Dingle, Galway).

### Exact Quantitative Results (8 Live API Calls)

| Experiment | Purpose | Model | Latency (ms) | Prompt Tokens | Completion Tokens | Cost (USD) | Verified Outcome |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| **A — Baseline** | Flat wave prompt (current Track 3 pattern) | `gemini-3-flash-preview` | 3,989 | 1,044 | 268 | `$0.001326` | 3 standalone posts + 1 reply with **hallucinated `threadId: "panadería"`** → dropped by ID validator (**0 valid replies, effective depth 1.0**) |
| **B1 — Storyteller Day 1** | Storyteller beats (`cross_town_rivalry`, `reputation_echo`) | `gemini-3-flash-preview` | 3,354 | 1,074 | 134 | `$0.000939` | 2 sharp, grounded openings (Mateo in Oaxaca, Rosario in San Cristóbal) |
| **B2 — Storyteller Day 2** | Post-Skelly reply wave with explicit thread IDs + stances | `gemini-3-flash-preview` | 3,275 | 1,753 | 422 | `$0.002143` | **3/3 valid threaded replies (depth 3)** + 1 Belize Babel Border curiosity post; zero sycophancy |
| **C1 — Mediation Check** | Verify Skelly's Spanish → English bridge summary | `gemini-2.5-flash-lite` | 405 | 185 | 17 | `$0.000025` | `{"quality": "full", "hint": ""}` |
| **C2 — First Contact** | Cross-language burst after bridge opens | `gemini-3-flash-preview` | 3,019 | 1,241 | 227 | `$0.001302` | 2 grounded English replies (Marcus in Belize City, Siobhán in Dingle) responding to Mateo's Spanish thread via Skelly's translation |
| **D1 — Talk (0 hops)** | Mateo (Oaxaca) live greeting after board debate | `gemini-3-flash-preview` | 1,617 | 251 | 47 | `$0.000267` | Recalls Diego's Talavera brag and his own barro negro defense naturally |
| **D2 — Talk (1 hop)** | Rosario (San Cristóbal, never met Skelly) live greeting | `gemini-3-flash-preview` | 1,379 | 205 | 40 | `$0.000223` | Opens with Carmen's board rumor (*"Con razón Carmen me avisó..."*) — reputation precedes Skelly |
| **D3 — Talk (∞ hops)** | Niamh (Galway, disconnected frontier) live greeting | `gemini-3-flash-preview` | 1,313 | 126 | 41 | `$0.000186` | Clean first-contact surprise; zero leakage from Mexico cluster |
| **Total (8 calls)** | — | — | — | **5,879** | **1,196** | **`$0.006409`** | **100% HTTP 200** |

### Cost & TTFT Projection

- Running one Storyteller board wave per day plus occasional mediation checks costs **`~$0.002–$0.003/day`**, or roughly **`~$0.11/month`** for an active daily learner.
- **Zero TTFT regression on live village talk:** Board → Talk continuity injects 1–2 concise SQLite-cached board gossip lines (75–125 extra prompt tokens) directly into the existing NPC turn prompt. No extra LLM round-trip occurs when entering a conversation (measured 1,313–1,617 ms total turn latency).

---

## 3. Qualitative Findings (Empirical A/B Proof)

### Finding 1 — Flat Wave Prompts Empirically Reproduce Moltbook's Zero-Reply Failure
In **Experiment A (Baseline)**, when given flat eligible authors without explicit Storyteller targets or strict existing thread IDs:
- Mateo, Diego, and Rosario each broadcast an isolated monograph (3 top-level posts).
- Carmen attempted a reply, but hallucinated `threadId: "panadería"` (inventing a topic slug instead of a real thread UUID). Under Rust's strict thread-ID persistence check, that reply is silently dropped, yielding **effective thread depth = 1.0**.
- The content leaned toward generic praise (*"¡Qué alegría! Skelly ya despejó los matorrales."*).

### Finding 2 — Stance-Seeded Storyteller Beats Produce Genuine Depth-3 Banter Without Sycophancy
In **Experiment B (Day 1 → Skelly Reply → Day 2)**, feeding explicit Storyteller beats (`cross_town_rivalry`, `reputation_echo`, `friendly_disagreement`, `local_comparison`, `rumor_twist`, `border_curiosity`) and explicit `threadId` anchors produced:
- **Thread 1 (`t-day1-1`, depth 3 — Oaxaca ↔ Puebla rivalry with Skelly in the middle):**
  - *Mateo (Oaxaca):* *"Ahora que el camino a Puebla está libre, ya pueden venir por verdadero pan de yema. Mi chocolate molido a mano opaca cualquier dulce poblano. Prueben el mole negro y olviden sus imitaciones."*
  - *Skelly (player voice reply):* *"Mateo, todavía no pruebo el mole de Puebla, pero tu pan de yema con chocolate me dejó sin palabras."*
  - *Diego (Puebla → Skelly, `friendly_disagreement`):* *"Ten cuidado con lo que dices, Skelly. Mateo te endulzó el juicio con chocolate, pero no has probado mole poblano servido en auténtica Talavera de Puebla. ¡Eso sí es un banquete digno de reyes!"*
  - *Mateo (Oaxaca → Diego, `local_comparison`):* *"Diego, amigo, tus platos de Talavera son bonitos, pero el barro negro de Oaxaca guarda mejor el calor del mole negro. Skelly sabe que nuestra cocina tiene más alma que cualquier pintura de Puebla."*
- **Thread 2 (`t-day1-2`, depth 2 — 1-hop rumor propagation):**
  - *Rosario (San Cristóbal):* *"Dicen los arrieros que un esqueleto parlante despejó los matorrales en Oaxaca. ¿Es cierto o es puro chisme de mercado? Si viene para Chiapas, aquí le tengo un café fuerte para que despierte."*
  - *Carmen (Oaxaca → Rosario, `rumor_twist`):* *"No es chisme, Rosario. Ese esqueleto anduvo por aquí admirando mi grana cochinilla y buscando pan de yema. Tiene gustos caros para no tener estómago, pero sus elogios al rojo son muy reales."*
- **Thread 3 (Babel Border pull):**
  - *Itzel (Mérida, `border_curiosity`):* *"Desde Mérida veo una luz extraña en la frontera con Belice. Llegan letreros borrosos en inglés sobre un puerto lejano. ¿Qué estarán diciendo esos marineros entre sus barcos y redes mientras nosotros comemos panuchos?"*

### Finding 3 — Skelly Mediation Unlocks Authentic Cross-Language First Contact
In **Experiment C**, Skelly submitted a plain English summary of Mateo's post (`C1`, verified `quality: "full"` in 405 ms at `$0.000025`). That unlocked two cross-border replies in `t-day1-1`:
- *Marcus (Belize City):* *"Welcome to the network, Mateo. Your egg-yolk bread sounds fine, but here at Haulover Creek, nothing beats fry jacks and fresh snapper from the barrier reef. Does your mole match our Caribbean habanero heat?"*
- *Siobhán (Dingle, Ireland):* *"Greetings from Dingle! That mole sounds lovely for a warm night, but after an Atlantic gale, you really need a thick slice of Irish soda bread to survive. Your Mexican sun cannot bake like Kerry."*

### Finding 4 — Hop-Scoped Memory Creates Real Social Geography in Live Talk
In **Experiment D**, injecting board context strictly according to network hop distance produced three distinct, believable social states:
- **0 hops (Mateo, Oaxaca):** *"Ese Diego siempre tan presumido con su talavera, pero el barro negro de aquí le da mejor sazón al mole. No le hagas caso, Skelly, mejor ven por otro pan de yema recién horneado."*
- **1 hop (Rosario, San Cristóbal — never met Skelly):** *"Con razón Carmen me avisó que venías buscando colores y sabores. Qué sorpresa que un esqueleto aprecie tanto el buen café, pasa a la sombra para que me cuentes de ese viaje."*
- **∞ hops (Niamh, Galway — disconnected frontier):** *"Lord, you gave me a fright coming off the road like a ghost! I’ve not seen your face in the shop before, but you’re welcome to a bit of shelter from the wind."*

---

## 4. Proposed Design Decisions Awaiting Executive Sign-Off

The interactive pitch deck (`chiral-board-network-pitch.html`) presents working visual prototypes for each of the open creative decisions:

1. **Globe Visual Direction (Act V Artboards — decoded from real `land.png`):**
   - **Option 1 — Living Globe & Golden Roads (Native Fit):** SkellySpeak's real sunlit turquoise-to-cobalt oceans and biome relief, twilight-violet Babel Brambles outside cleared reach, curved golden lantern roads, and crisp antialiased territory rims.
   - **Option 2 — Antique Atlas & Parchment (Daylight Map):** Warm cream vellum sea with compass rose rhumb lines, sepia-inked terracotta continents, tinted cartographic territories, crimson sawtooth Babel frontiers, diamond surveyor stamps, and italic serif labels.
   - **Option 3 — Tactical Metro Transit (Clean Graph):** Minimalist matte-charcoal land/sea silhouette with zero terrain clutter, thick color-coded language transit corridors (orange ES, teal EN, violet AR), white interchange rings, and neon-magenta border gates.
2. **Board Threading (Agreed Direction — Act III):**
   - Replace indentation-only rails with **explicit continuous vertical tree trunks, 90° elbows, and solid directional arrowheads (`├─▶` / `└─▶`)** color-coded by branch depth, with per-branch `[−]` collapse toggles and explicit `↳ to <author>` chips.
3. **Board Visibility Rule (Act III Toggle):**
   - **Soft Locality (Recommended):** Show the current cluster's feed by default, plus allow peeking at distant clusters with a subtle distance/language header so learners can discover Babel Borders organically.
   - **Hard Locality:** Strict cluster isolation; distant villages are invisible until connected by road adjacency or a player-mediated bridge.
4. **Slice 3A Scope Authorization:**
   - Implement `native/src/world/board/network.rs` (deterministic spherical Delaunay adjacency + Babel Border detection + connected components + hop distances) with zero new database migration required for computed geometry, wire the Globe Network overlay in `ui/src/features/world/overland/`, and add **explicit tree-arrow threading** + direct **Skelly voice/type replies inside board threads** (reusing `BoardComposer`).
   - Hold Slice 3B (RimWorld Storyteller director + Board → Talk hop-scoped gossip injection) and Slice 3C (Plaza Tier 1→2→3 upgrades + bilingual Courier recruitment + ocean bridge arcs) for sequential execution after Slice 3A lands and is tested in-app.

---

## 5. Unresolved / Pending Non-Phase-2 Question

- **Git Commit / Release Boundary for Tracks 1–3:** The working tree on `main` (`a8ccc0b7`) currently contains both Tracks 1–3 (`babel-brambles-28`, migrations `v87`–`v89`, Notes 31–39) and another agent's parallel Save Slots changes (`native/src/storage/saves.rs`, `SaveSlots.tsx`, etc.). No commit, push, or release tag has been created pending confirmation on whether to commit everything together or isolate Tracks 1–3, and whether to push `main` only or cut a release tag.
