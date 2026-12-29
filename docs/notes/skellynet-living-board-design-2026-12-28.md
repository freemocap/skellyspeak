# SkellyNet Living Board — Design & Game-Theory Specification

- **Date:** 2026-12-28
- **Status:** Approved direction; implementing as database format `v91`.

## Research Foundations

1. **Lurking as First-Class Participation & Reader-to-Leader Ramp**
   - *Nonnecke & Preece (CHI/CSCW 2000–2004)*: 90%+ of community members lurk because browsing satisfies informational and emotional belonging.
   - *Preece & Shneiderman (2009), Reader-to-Leader Framework* & *Kraut & Resnick, Building Successful Online Communities*: Design low-friction micro-contributions (upvotes, peeking at profiles/maps) as bridges between passive reading and active posting/bridging.
   - *Ambient Intimacy (Reichelt)*: Recurring pixel-art faces, locations, and running rivalries let players recognize neighbors across towns without requiring heavy reading on every visit.
2. **Transparent Feed Physics & High-Density Scannability**
   - *Hacker News / Old Reddit UX*: Bold scannable headlines, compact metadata, interactive upvote rail (`▲ score`), relative timestamps (`12m ago`, `Today`, `Yesterday`), `NEW` badges, and transparent sorting (`Hot` via gravity decay, `Latest` via last reply activity, `Top`, `Needs Bridge`) plus spatial scope (`Here`, `Connected`, `All`).
3. **Diegetic Feeds with Systemic World Consequences**
   - *Death Stranding ("Chiral Likes")*: Upvoting is asynchronous social affirmation with real systemic feedback — upvoted threads gain **Storyteller priority** for NPC replies in the next wave, build local neighbor warmth, and award one-time curation credit.
   - *Stardew Valley Bulletin Board & Hypnospace Outlaw*: Threads carry **provenance chips** (`Road: A ↔ B`, `After your chat`, `Local debate`, `Babel border`) and **actionable Board Leads** (trapped neighbors, cross-town rivalries) that fly the map to the target village and pay out automatically when resolved in person.

## Key Mechanics Implemented in v91

- **Durable schema (`v91_board_living`):** `board_thread_meta` (headline title, provenance kind/label, NPC & learner votes, actionable world lead fields, `last_activity_at`), `board_reply_votes`, and `board_seen_state` (`last_seen_at` for `NEW` badges & unread count).
- **Author Profiles & Hover/Click Mini-Map:** `BoardSnapshot.authorProfiles` supplies each posting villager's deterministic `PersonLook`, occupation, hearts, bramble status, hop distance, coordinates, and karma. Every thread and reply renders the villager's blinking pixel-art `<Portrait close />`; hovering or clicking opens a dossier card with a live pixel-art regional mini-map from `globe` showing their village relative to Skelly and a 1-click `Go to <Town>` button.
- **Anti-Monotony Storyteller + Upvote Steering:** Caps `"Skelly visited"` root posts to at most 1 per wave; generates punchy headlines, cross-town rivalries, rescue leads for actual trapped villagers, border curiosities, and immediate banter replies; prioritizes learner-upvoted threads for follow-up replies and live village talk callbacks.
