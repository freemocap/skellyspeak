# Why People Play, Why They Come Back, and Why SkellySpeak Currently Feels Repetitive

- **Status:** Research synthesis, codebase diagnosis, and design proposals (2026-12-28). Nothing proposed here is implemented.
- **Trigger:** Playtest review of the current village-clearing game (notes [04](04-what-is-built.md)–[28](28-answers-before-the-story.md)). The core loop clears space cleanly, but feels repetitive, disconnected from the real-world geography already in the repo, prone to awkward/repetitive conversations, and stuck on a one-way adaptive difficulty ratchet.
- **Related notes:**
  - [01-vision-and-behavioral-architecture.md](01-vision-and-behavioral-architecture.md) and [02-ayoships-behavioral-research-appendix.md](02-ayoships-behavioral-research-appendix.md) — prior behavioral-shaping / dark-pattern exploration.
  - [10-a-world-of-villages.md](10-a-world-of-villages.md), [21-the-real-earth.md](21-the-real-earth.md), [22-somewhere-in-particular.md](22-somewhere-in-particular.md) — real-world map, gazetteer, and world generation.
  - [19-difficulty-follows-you.md](19-difficulty-follows-you.md) — current adaptive difficulty implementation.
  - [23](23-a-calmer-map-and-talks-that-name-their-thing.md), [25](25-talks-that-make-sense-and-panels-with-room.md), [26](26-talks-that-go-on.md), [28](28-answers-before-the-story.md) — recent conversation audits and fixes.

---

## 1. Diagnosis of SkellySpeak Today (Observed Behavior)

Before looking at psychology, four concrete facts in the current repository explain the exact friction reported during playtesting.

### 1.1 The village-clearing loop is structurally invariant
Every town follows the same mechanical skeleton regardless of where it sits on Earth:
1. Arrive at a welcome center (`local-stories.yaml`: `arrive-tea`, `arrive-coffee`, `arrive-soup`, etc.).
2. Trade 3–4 understood turns to clear bramble patches (any understood message clears a patch; the *meaning* of what was learned rarely gates or alters what happens next).
3. Move to the next villager, hear a short self-contained vignette (`stories.yaml` / `wild.yaml`), then roll into a place-independent small-talk queue (`stories.yaml`: `then` and `more` — *"I have a small home. Is your home big or small?"*, *"I drink tea every evening. Do you drink tea or coffee?"*).
4. Unlock a tip pointing to another closed place, repeat.

Once a player learns this sequence in their first village, the second and tenth villages introduce **zero new game structure**.

### 1.2 Real-world data exists in the repo, but acts as wallpaper rather than gameplay
SkellySpeak already ships extraordinary real-world data:
- Natural Earth 1:10m coasts/rivers, ETOPO 2022 elevation, and MODIS 2023 land cover (`ui/public/world/land.png`, `outlines.png`; note [21](21-the-real-earth.md)).
- 6,981 real places in `content/world/place-gazetteer.yaml` with `known_for`, `who`, population, and `wikipedia_url` sourced from GeoNames, Wikidata, and Wikipedia.
- 163 cultural regions in `content/world/areas.yaml` with local foods, crafts, music, and landmarks.

Yet in actual play, that data is almost completely decoupled from both **space** and **conversation**:
- Inside a village, the layout, rooms, shop goods, and clearing rules come from generic templates rather than the real place's geography or Wikipedia facts.
- In `content/prompts/conversation/visit.yaml`, the villager is explicitly told: *"The time of day, your work and what this village is known for make your words fit the place. Use them where they belong to what you are talking about, and never as a subject of their own."*
- Result: Damascus, Oaxaca, Abancay, and Adrar run the same `arrive-tea` / `more` small-talk loop, with a one-sentence Wikipedia gloss buried as background color. This is a textbook instance of Kate Compton's **"10,000 bowls of oatmeal"** problem [@compton2016]: thousands of mathematically distinct places that feel experientially identical.

### 1.3 Conversations feel odd because small models are juggling contradictory constraints
Notes [23](23-a-calmer-map-and-talks-that-name-their-thing.md), [25](25-talks-that-make-sense-and-panels-with-room.md), [26](26-talks-that-go-on.md), and [28](28-answers-before-the-story.md) document a recurring pattern across live AI runs:
- The prompt (`visit.yaml`) simultaneously asks a fast/small model to: (a) answer whatever the learner actually asked first, (b) classify and handle deeds/goodbyes/repeats in priority order without waiting for the separate hearing classifier, (c) hit a pre-scripted next beat from `stories.yaml` / `local-stories.yaml`, (d) never invent objects, actions, or currencies, (e) obey strict word-count/first-word ceilings, and (f) never end the conversation.
- Because the **narrative rails are pre-written and stateless**, any genuine learner curiosity pushes against the rails; when the story finishes, the NPC pivots to generic small-talk questions (`more`) that have nothing to do with the place or the learner's goal.

### 1.4 Measured code finding: adaptive comprehension difficulty cannot mathematically step down for speakers or typists
Inspecting `native/src/learning/learner/pacing/evidence.rs` and `rule.rs` confirms the exact cause of the reported upward-only ratchet:

| Signal in a message | `Side::Understanding` (`evidence.rs`) | `Side::Speaking` (`evidence.rs`) | Maps to (`Shown`) |
| --- | --- | --- | --- |
| Own words, understood | `Answered` / `WholeSentence` | `Answered` / `WholeSentence` | `Good` |
| Looked up words (`looked_up > 0`) | `LookedUp` | `Answered` (if understood) | `Nothing` (for Understanding) |
| Read translation (`translated`) | `Translated` | `Answered` (if understood) | `Nothing` (for Understanding) |
| Pressed/said "I don't understand" (`lost`) | `Lost` | `None` | `Nothing` |
| Built from given words / picked right line | `Answered` | `Given` | `Good` / `Nothing` |
| Picked wrong line first (`missed`, Pick mode only) | `Missed` | `Given` | `Hard` (Understanding) |
| AI could not make out own words (`made_out == Some(false)`) | `None` | `NotMadeOut` | `Hard` (Speaking) |

In `rule.rs`, stepping **down** requires `Went::Badly` (`hard >= 2 && hard > good` in a single talk) for `enough.down` consecutive talks (2 at Normal speed). Stepping **up** requires `hard == 0 && good >= 2 && good >= nothing` (and only **1** talk with a 5-word sentence while `guess` is true).

**Consequence:**
- Because `Lost`, `LookedUp`, `Translated`, and `AlwaysTranslated` all map to `Shown::Nothing`, **a learner who speaks or types can mathematically never record `Shown::Hard` on `Side::Understanding`**. Even if they look up every word, read every translation, and press "I don't understand" repeatedly, comprehension difficulty never goes down.
- Note [19](19-difficulty-follows-you.md) rightly removed the first rule's punitive drop for looking up a few words, but removing *all* support signals from downward calibration left zero downward path outside wrong clicks in Pick mode.

---

## 2. Back to Basics: Why People Play Games at All

Behavioral-shaping mechanics (streaks, variable tips, near-miss framing, decay timers) are **amplifiers**—they can help a player cross initiation friction into an experience they already want, but empirical research shows they cannot substitute for a compelling core loop [@koivisto_hamari2019; @nicholson2015]. Four convergent bodies of research explain why games are intrinsically fun in the first place.

### 2.1 Self-Determination Theory: Need Satisfaction vs. Need Frustration
In the Player Experience of Need Satisfaction (PENS) model [@ryan_rigby_przybylski2006; @przybylski_rigby_ryan2010], sustained intrinsic motivation depends on three psychological nutrients:
1. **Autonomy** — feeling volitional, making choices that meaningfully alter what happens, pursuing self-authored goals rather than following mandatory rails.
2. **Competence** — experiencing optimal challenge where real skill produces visible mastery and effectance (not rubber-stamped progress).
3. **Relatedness** — mattering to other people or believable characters who remember you, react specifically to your choices, and evolve over time [@bopp_et_al2019].

Crucially, Ballou & Deterding's grounded theory of disengagement [@ballou_deterding2023] distinguishes **absence of need satisfaction** (boredom, flat repetition -> passive drift away) from active **need frustration** (coercive daily obligations, broken expectations, difficulty walls -> *"I just wanted to get it over and done with"* -> active quitting). When a repetitive clearing loop is wrapped in loss-framed decay or streaks, the player experiences **both**: low intrinsic satisfaction *and* rising autonomy frustration.

### 2.2 Fun Is Learning Progress (Why Repetition Dies So Fast)
Both computational curiosity research [@schmidhuber2010; @oudeyer_kaplan2007] and game design theory [@koster2013] converge on a sharp definition of fun:

$$\text{Intrinsic Fun} \propto \text{Rate of Mental-Model Compression / Learning Progress}$$

- **Zero surprise (mastered pattern):** Once a player has completely compressed the rules of a loop ("walk to welcome center -> 4 small-talk beats -> brambles clear -> coins"), prediction error is near zero and **learning progress drops to zero**. Result: immediate boredom, even if the visual skin changes.
- **Unlearnable randomness (the "Noisy-TV" problem):** Purely erratic or absurd AI outputs create high surprise with zero learnable structure. Result: confusion and disengagement, not fun.
- **The sweet spot:** Activities that continually reveal **new, learnable structure**—new local systems, mysteries whose clues connect, new ways language unlocks real agency in the world.

In a language-learning game, there are **two parallel learning-progress channels**:
1. **Linguistic progress** (decoding sounds, words, idioms, regional accents, grammar).
2. **World/game progress** (understanding a new place, uncovering a real cultural/historical thread, discovering how places connect, mastering a new mechanic).

When channel (2) flatlines after 15 minutes, the game stops carrying the learner through the slower, harder plateaus of channel (1).

### 2.3 Curiosity, Information Gaps, and Uncertainty
Loewenstein's Information-Gap Theory [@loewenstein1994] defines curiosity as a felt cognitive deprivation triggered when a person notices a **specific gap between what they know and what they want to know**—*and believes they have a way to close it*. Notice two counterintuitive findings from Loewenstein:
- **Zero knowledge produces zero curiosity.** A blank map covered in uniform brambles or an unknown town name does not spark curiosity until you have a *partial clue* (a tantalizing fragment of what is hidden there).
- **Confidence is required.** As To et al. [@to_et_al2016] show in synthesizing Loewenstein with Costikyan's taxonomy of game uncertainty [@costikyan2013], uncertainty generates curiosity only when the player expects they can resolve it; otherwise it turns into frustration.

Right now SkellySpeak has almost **no gameplay uncertainty**: before clicking a village you already know what you will do, what will happen, and that any understood sentence will clear it. There is no mystery to decode, no variable outcome, and no real information you must extract from an NPC to proceed.

### 2.4 Why Extrinsic Gamification Fails After the Novelty Window
Empirical reviews of gamification [@koivisto_hamari2019; @sailer_homner2020; @hanus_fox2015] and Deci, Koestner & Ryan's meta-analysis [@deci_koestner_ryan1999] consistently document two failure modes when extrinsic incentives (points, coins, streaks, decay penalties) carry the weight of motivation:
1. **Novelty decay:** Initial engagement spikes from novelty, then declines steeply once the reward loop becomes predictable.
2. **Overjustification / choreification:** Contingent rewards shift perceived locus of causality from *"I want to explore Oaxaca"* to *"I have to grind coins / stop my ring from decaying."* Once the activity feels like a chore, missing a day triggers guilt and avoidance rather than eagerness to return [@ballou_deterding2023; @nicholson2015].

---

## 3. The Core Question: What Brings Someone Back After Closing a Game?

In-session enjoyment explains why someone keeps playing *right now*. Returning **a day or a week later** is a distinct psychological problem: once the app is closed, it competes with every other habit and distraction in the person's life. Across cognitive psychology, HCI, and game studies, **six mechanisms** drive voluntary return without coercive guilt.

### 3.1 Player-Owned Open Loops (Zeigarnik & Ovsiankina Effects + Implementation Intentions)
Unfinished tasks stay active in memory (Zeigarnik effect) and create a spontaneous urge to resume when an opportunity arises (Ovsiankina effect) [@masicampo_baumeister2011]. However, there is a critical difference between:
- **System-imposed chores** (*"3 of 7 brambles left to clear"*): feels like an unchosen obligation; easily ignored or resented.
- **Player-chosen open questions & plans** (*"The baker in Antigua told me his sister in Santiago Atitlán knows why the ferry stopped running—I pinned the lake for tomorrow"*): stays alive as **curiosity**, not obligation.

Combining an open curiosity loop with a lightweight, concrete **implementation intention** [@gollwitzer1999] (e.g., pinning a next destination or marking a question to investigate next time) dramatically raises the odds of resumption when the player next has 5 spare minutes.

### 3.2 Offline Elaboration ("The Game That Plays in Your Head")
Think of why players voluntarily reopen *Stardew Valley*, *Civilization*, *Outer Wilds*, *Hades*, *Chants of Sennaar*, or *80 Days* after a day or a week: **the game gives them mental material they keep chewing on away from the screen.**
- In *Outer Wilds* / *Chants of Sennaar* / *Heaven's Vault*: *"Wait—that symbol on the harbor wall looked like the root word for 'salt' I saw in the mountains! I need to go check."*
- In *Stardew Valley*: *"Tomorrow is the 15th, my melons harvest, and I can finally unlock the greenhouse."*
- In *80 Days*: *"I'm low on funds in Istanbul; should I take the train to Vienna or gamble on the steamer?"*

Offline elaboration requires **cross-connected state**: pieces in one place that illuminate or unlock something in another place, or real-world curiosity that bridges into the player's actual life (*"Wait, Adrar really has underground foggara irrigation channels in the Sahara?"*). Isolated, self-contained villages generate almost zero offline thought.

### 3.3 The Peak-End Rule of Session Memory
Gutwin et al. [@gutwin_et_al2016] demonstrated in CHI experiments that players evaluate a completed game session—and their desire to replay—disproportionately by its **emotional peak** and its **final moments**, rather than the session average:
- Ending because you hit a **difficulty wall**, a **weird/broken AI response**, or **gradual boredom** leaves a flat or aversive final trace that suppresses reopening.
- Ending right after a **genuine communicative breakthrough ("Aha! I actually understood her clue and solved the errand")** paired with a **fresh hook for next time** creates both a positive retrospective memory and forward curiosity.

### 3.4 Goal-Gradient Proximity to Qualitatively New Milestones
The Goal-Gradient Hypothesis [@kivetz_urminsky_zheng2006] shows motivation accelerates as a person approaches a concrete milestone—**provided the milestone feels genuinely distinct and desirable**. "1 more turn to clear bramble #47 of 10,000" produces weak gradient pull; *"1 more local conversation to complete your Chiapas Coffee Route dossier and unlock the ferry to the Yucatán"* produces strong pull.

### 3.5 Relational Continuity With Memorable Characters
Bopp et al. [@bopp_et_al2019] empirically cataloged seven distinct forms of emotional attachment players form with game characters (including **companionship, concern for well-being, admiration, shared agency, and amusement**). Notice how *Hades* gets players to look forward to returning to the hub even after failure: every character remembers your specific history, comments on what you just did, and advances a personal arc in tiny 2–3 line exchanges. In contrast, an NPC who forgets your shared thread or drops into generic `more` questions cannot sustain relatedness.

### 3.6 Low-Friction Context Habits Without Shame on Return
Wood & Rünger's review of habit psychology [@wood_runger2016] emphasizes that durable return rests on **stable cue-context pairing, near-zero initiation friction, and consistent reward**. Conversely, **loss-punishment for absence** (such as brambles retaking cleared places after a week away) creates an **avoidance barrier**: after missing 5–7 days, players often *avoid opening the app at all* to avoid seeing decay and feeling guilty. A game that welcomes a returning player with **positive async change** (*"While you were away, a traveler from Seville stopped at the café with a postcard for you"*) makes reopening after a week feel exciting rather than shameful.

---

## 4. Lessons From Language & Exploration Games That Succeed Intrinsically

Several acclaimed games solve the exact intersection SkellySpeak is aiming for—**exploration + language + intrinsic return**:

| Game | Core Intrinsic Pull | Why Players Come Back | Direct Lesson for SkellySpeak |
| --- | --- | --- | --- |
| **Chants of Sennaar** & **Heaven's Vault** | **Language as the key to a real puzzle.** Decoding meaning unlocks architecture, history, and social relationships. The **journal** of decoded knowledge is the primary trophy. | Cognitive "Aha!" breakthroughs + unfinished translation mysteries in the journal. | Make **understanding what an NPC actually says** matter mechanically—not just "did the AI judge my message understandable." Give the learner a **Traveler's Atlas / Field Journal** that records real discoveries they uncovered by talking. |
| **80 Days** (inkle) | **Real-world geography + constrained travel + local stories.** Every city has distinct routes, trade goods, local gossip, and secrets learned only by conversing with locals. | Cross-city planning & curiosity (*"What route opens out of Cairo if I talk to the engineer?"*). | Couple SkellySpeak's real-world map (`outlines.png`, `place-gazetteer.yaml`) to **real travel routes, local goods, and cross-town rumors**. |
| **Breath of the Wild** | **Spatial curiosity & sightlines** ("triangle architecture"): landmarks on the horizon pull you without checklist nagging; self-placed pins turn visual curiosity into autonomous goals. | *"I spotted something weird over that ridge and pinned it."* | Let real geographic features (volcanoes, fjords, oases, rivers, famous buildings) act as **visible curiosities with distinct encounters**, not identical village skins. |
| **Hades** & **Stardew Valley** | **Reactive characters & evolving personal space.** Characters remember what you did and react with personality; your home/town visibly reflects your choices and grows new capabilities. | Relational pull (*"What will they say now?"*) + anticipation of upcoming local events/seasons. | Let villagers react to **where you just came from**, **what you brought**, and **real-world regional festivals/seasons**—and reward returning after a gap with *new arrivals/events*, not decay. |

This aligns directly with Sykes & Reinhardt's framework for game-based language learning [@sykes_reinhardt2013] and Dörnyei's L2 Motivational Self System [@dornyei_macintyre_wtc]: language sticks and motivates when it is an **authentic communicative tool** used to accomplish a meaningful goal in a vivid world, rather than a password used to remove generic brambles.

---

## 5. Concrete Design Proposals for SkellySpeak

> **Status:** All items below are **design proposals / hypotheses** for discussion and prioritization, not implemented features.

### Proposal A: Ground Spaces and Conversations in Real-World "Place Dossiers" (Replacing Generic Oatmeal)
SkellySpeak already has Wikipedia/Wikidata/GeoNames pipelines (`tools/world-gazetteer/`) and real terrain (`land.png`, `outlines.png`). Rather than squeezing one `known_for` string into a generic `arrive-tea` script:

1. **Build-time Structured Place Dossiers (from Wikipedia, Wikidata, GeoNames, OSM):**
   Extract a compact, verifiable schema for real places/subregions during offline authoring:
   - **Geographic anchor:** physical setting already on the real map (river confluence, volcanic highland, desert oasis, fishing fjord, border pass, island ferry).
   - **2–3 concrete, verifiable local facets:** a real landmark/craft, a real local food/crop, a real historical or geographic quirk (with source link, matching SkellySpeak's existing citation standard in note [24](24-the-recorder-keeps-its-room.md)).
   - **Real regional connections:** 2–3 neighboring real places connected by actual geography (e.g., upstream/downstream along the same river, coastal ferry, mountain pass, historic trade corridor).
2. **Indexical Spatial Generation [@fernandez_vara2011; @jenkins2004]:**
   Couple the village/sight generator to those facets so the place *looks and plays* differently:
   - An oasis town (e.g., Adrar) generates irrigation channels and a date market; a coastal harbor generates a pier, ferry schedule, and fishing boats; a highland town generates terraces/volcano view and a weavers' stall.
   - Props in the scene are **functional conversation triggers**, not just decoration—walking up to the foggara water channel, the kiln, or the harbor noticeboard gives the learner a visible, concrete *reason* to ask a local about it.
3. **Shift Conversations From "Rigid 4-Beat Script + Generic `more`" to Storylets + Information-Gap Tasks [@kreminski_wardrip_fruin2018; @to_et_al2016; @sykes_reinhardt2013]:**
   Instead of forcing every NPC through 4 identical scripted beats and falling back to `"Do you like to read?"`:
   - Give each encounter a **real communicative purpose** (an information gap that *actually requires understanding or asking*):
     - **Local Mystery / Inquiry:** An NPC mentions a real local phenomenon, landmark, or dish; asking follow-up questions fills out a concrete card in your **Field Atlas** (e.g., *"Why are the pots in San Bartolo Coyotepec black?"* — real burnished clay technique!).
     - **Practical Errand / Navigation:** Find out which neighbor has the tool/ingredient/ticket, or which nearby real town produces the trade good they need—using **real geographic direction and local facts**, so listening actually matters.
     - **Perspective / Choice With Visible Consequence:** Instead of cosmetic color picks, let decisions shape *what your region becomes known for* or *which route/event opens next*.
   - **Fix the small-model constraint conflict:** Give the LLM a smaller, cleaner **situation card** (who I am, the 2 real facts I know, the 1 thing I actually want right now, what the learner just said) instead of fighting a rigid line-by-line script that produces non-sequiturs whenever the learner goes off-rail.

### Proposal B: Create Genuine Between-Session Pull (The Traveler's Atlas & Cross-Place Threads)
To answer *"what makes someone open SkellySpeak tomorrow or next week?"*:

1. **The Living Traveler's Atlas (Intrinsic Collection + Reflection [@nicholson2015]):**
   - Every real place you converse in unlocks a richly illustrated, player-earned entry in your **Atlas**: real geographic location, verified local facts you *actually uncovered in conversation* (not auto-dumped from Wikipedia!), local phrases/regional idioms you heard there, people you met, and sketches/stamps of landmarks.
   - This turns the whole Earth into an intrinsically motivating **knowledge & language discovery map**—giving players something genuinely cool to look back on and brag about, just like the glyph journal in *Chants of Sennaar*.
2. **Cross-Town Story Threads & Real Travel Routes (Zeigarnik Open Loops + Offline Elaboration):**
   - Connect real nearby places with multi-stop threads (e.g., *Follow the coffee harvest from the highlands to the port*, *Trace the old ceramic/spice/music trail across 4 real towns*, *Deliver a letter from a grandmother in Oaxaca to her nephew in Puebla*).
   - Always keep **1–2 concrete, player-chosen open leads** pinned on the map—so when the player closes the app, their brain carries a real question (*"Next time I'll sail across to check out that lighthouse / ask the weaver in Mitla"*).
3. **Session Closing Ritual (Peak-End + Implementation Intention [@gutwin_et_al2016; @gollwitzer1999]):**
   - When the player finishes a meaningful discovery or says goodbye cleanly, show a crisp, non-preachy 1-line **Next Lead** on the map (*"Pinned: Monte Albán — Elena said the stone carvings show an old calendar"*), letting the session end on a **high note + curiosity hook** rather than trailing off into generic small talk.
4. **Replace Punitive Absence Decay With Positive Async Anticipation (or Make Decay Strictly Opt-In):**
   - Keep Babel Brambles as the **forward exploration frontier** (clearing the world by communicating is intrinsically satisfying!), while making **re-overgrowth / decay off by default** (opt-in "challenge mode" only).
   - Instead, when a player returns after 1 day or 1 week, trigger **welcoming async life**: a visiting traveler from another real city arrived at their café with a story/gift, a seasonal real-world festival is active, or a previously met villager has a short follow-up about the choice the player made. Returning after a week should feel like a reward, never a punishment [@ballou_deterding2023; @wood_runger2016].

### Proposal C: Fix Bidirectional Adaptive Difficulty Without Punishing Help—And Give Players Control
Grounded in the exact bug found in `native/src/learning/learner/pacing/evidence.rs` & `rule.rs` and empirical DDA research [@denisova_cairns2015; @frommel_et_al2018; @vanzeeland_schmitt2013]:

1. **Decouple *Scaffolding* From *Failure*, While Still Using *Support Load* to Calibrate Downward:**
   - Looking up 1–2 words in a talk is healthy vocabulary acquisition (~90–95% known coverage is optimal [@vanzeeland_schmitt2013]) and should **never** lower difficulty or feel like a penalty.
   - However, **sustained high comprehension load** across a whole talk (e.g., pressing "I don't understand", revealing full translations on ≥50% of turns, or looking up a high share of content words repeatedly across 2 consecutive talks) is a clear, non-judgmental signal that the current level is above the learner's comfort zone.
   - Never call a downward adjustment a "demotion" or "step back"—frame it neutrally as **comfort calibration** (*"Simpler phrasing"* vs. *"Richer phrasing"*).
2. **Add Collaborative, One-Tap Player Control (Emotion/Self-Report DDA [@frommel_et_al2018]):**
   - **In-talk quick control:** A subtle one-tap control inside the conversation (analogous to telling a real person *"Could you speak a bit simpler?"* or *"You can speak more naturally"*) that immediately adjusts the next reply without interrupting flow or opening settings.
   - **Gentle post-talk calibration offer (instead of silent surprise drops):** When a talk shows high support load (lots of lookups/translations/"lost"), offer a lightweight non-blocking prompt after the talk: *"Lots of new words in that talk — keep this level, or ease down one step for next time?"* This solves the exact tension between **not punishing help** and **preventing an upward-only ratchet**—while maximizing **Autonomy** [@ryan_rigby_przybylski2006].
3. **Add Diegetic / Spatial Difficulty Variety (Choice of Depth):**
   - Just as open-world games let players choose cozy areas vs. deep dungeons, let different encounters in a town naturally signal their linguistic depth (e.g., **market stall / welcome bench** = short, concrete exchanges; **café storyteller / historian at a landmark** = richer, longer conversation). That way a tired learner on a Wednesday night can pick a cozy easy chat without changing global settings.

---

## 6. Open Decisions for Review

Before designing schemas or touching code, these product questions merit explicit alignment:

1. **What should the primary "pull" artifact be?**
   - A **Traveler's Atlas / Field Journal** filled with real-world cultural/geographic discoveries unlocked only through genuine conversation?
   - Multi-town **travel/story chains** connecting neighboring real places?
   - Both working together?
2. **How far should real-world Wikipedia/Wikidata grounding go?**
   - Deeper build-time Place Dossiers for curated focus regions first (depth-first, matching the earlier decision in [04](04-what-is-built.md)), vs. a lighter automated extraction pipeline across all 6,981 places in `place-gazetteer.yaml`?
3. **What role should Babel Brambles decay play going forward?**
   - Keep brambles as the **exploration frontier** (clearing new territory) while replacing **time-based decay** with positive async events/visitors on return, or keep decay as an opt-in challenge toggle?
4. **Adaptive difficulty downward trigger:**
   - Prefer **collaborative offer** (*"Lots of new words — ease up one step?"* when support load is high) + **one-tap in-talk simpler/harder control**, or automatic silent step-down on sustained high translation/"lost" load?
