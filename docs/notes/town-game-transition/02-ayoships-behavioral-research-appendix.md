# Ayoships Behavioral Engineering Research Appendix

- **Status:** Observation / External Research Reference (2026-12-23)
- **Source:** 12 reverse-engineering video breakdowns by Ayo Omolewa (`@ayoships`) plus 2 full public written breakdowns on `https://ayoships.com` (*Block Blast* and *Clash Royale*).
- **Purpose:** Concise reference catalog of concrete, code-level retention and behavioral-shaping mechanics observed in top mobile apps/games, to inform SkellySpeak's open-book behavioral-shaping engine in [01-vision-and-behavioral-architecture.md](01-vision-and-behavioral-architecture.md).

> **Methodological caveat:** Client-side decompilation reveals mechanisms, rulesets, and local ML models present in app binaries; server-side weights and live trigger frequencies cannot always be independently verified from client code alone. Treat these as proven *design patterns and mechanisms* rather than audited corporate telemetry.

---

## Summary Matrix of Mechanisms

| App / Game | Core Mechanism(s) Found by `@ayoships` | SkellySpeak Adaptation Target |
| :--- | :--- | :--- |
| **Duolingo** | Daily `churn` return-odds model (entry source, lessons, wrong answers, crashes); home-network/silent-mode timing; motivator-matched re-opt-in pitches | Local return-odds & friction tracking; habit-window notification timing; personalized motivation hooks |
| **Candy Crush** | Per-move `pass proximity` checked against 600k-row pacing curve; dynamic help when behind vs `harder` branch when ahead; offer tuning by proximity | Per-turn ZPD / difficulty pacing (`easy_win` → `flow` → `stretch` → `challenge`) inside NPC conversations |
| **Block Blast** | Local XGBoost/LightGBM models; `MultiClearBoostThenKillTrait` (flow then spike); `FailStreakStrategyTrait` & `MaturityDevelopmentV2Trait` scaffolding; free churn-rescue revive | Flow-state warm-up ramps; churn-aware soft re-entry; automatic scaffolding after rough sessions |
| **Clash Royale** | Disguised bots on Trophy Road (~50% overall); 75–79% bots on losing streaks (churn rescue); 74–75% bots after card upgrades (makes upgrades *feel* effective) | Immediate communicative payoff right after learning/repairing a skill or unlocking a town upgrade |
| **Monopoly GO** | Scripted first 80 rolls (guaranteed onboarding euphoria before ramping difficulty); RTP payout targeting; timed async bot attacks every 3–4 hours | Scripted first-session town arc (first shop purchase + upgrade in <3 min); timed async town events |
| **Royal Kingdom** | Dual-copy levels (`low match`); explicit loss-aversion warnings displaying streak boosters at risk before leaving | Transparent streak/town-momentum stakes and clear preview of what continuing unlocks |
| **Matchington Mansion** | `progress rate` + `adjust move` pacing players to finish 3–5 moves short of winning; rolling 56-day behavioral bucketing | Truthful near-miss progress framing (*"1 more conversation to finish the bakery upgrade"*) |
| **Subway Surfers** | Server-shipped JSON rules engine checking 158 profile attributes; 112 simultaneous live variants tuning rewards, shop pricing, and speed | Declarative, inspectable YAML rules engine (`behavioral_shaping.yaml`) for tuning town pacing & economy |
| **TikTok** | 25+ on-device state models (walking/lying down/mute/unsent drafts); skip-prediction emergency format-switch; pre-warming before predicted open | Environment-aware **Quiet Mode** fallback; instant in-session stall rescue; zero-latency preloaded town openings |
| **Hinge** | `new user boost` & `churn auto boost`; peak-moment detection (phone number exchange) to trigger meta-prompts | Triggering goal-setting / next-session commitments only at genuine emotional peaks (`construct_secured`, town upgrade) |
| **Instagram** | Persistent closeness coefficients for social graph; DM scoring; swapping content mix based on engagement signals | Deep, persistent NPC relationship memory so favorite townspeople feel genuinely connected to your journey |
| **Tinder** | Taste embeddings averaged from interactions + dwell-time tracking; on-device scoring models | Learning which town topics, NPC personalities, and scenario styles keep a specific learner talking longest |

---

## Key Source Links (`ayoships.com` & Videos)

- **Written breakdowns (public):**
  - Block Blast: https://ayoships.com/breakdowns/block-blast
  - Clash Royale: https://ayoships.com/breakdowns/clash-royale
- **Video teardowns referenced:**
  - Duolingo: https://www.tiktok.com/@ayoships/video/7697332797903572254
  - Candy Crush: https://www.tiktok.com/@ayoships/video/7700447938861862174
  - Subway Surfers: https://www.tiktok.com/@ayoships/video/7698041684940082462
  - Royal Kingdom: https://www.tiktok.com/@ayoships/video/7707096453037952286
  - Monopoly GO: https://www.youtube.com/shorts/8HzpXZqqVy0
  - Matchington Mansion: https://www.youtube.com/shorts/sRnQMQrht3Y
  - TikTok: https://www.tiktok.com/@ayoships/video/7703977615165541663
  - Instagram: https://www.youtube.com/shorts/7FblyRHyqno
  - Hinge: https://www.youtube.com/shorts/2u4j3Gl5GCM
  - Tinder: https://www.tiktok.com/@ayoships/video/7698804176985345311
  - Block Blast: https://www.youtube.com/shorts/mBZSBfsFHt4
  - Clash Royale: https://www.youtube.com/shorts/dMbBujMF-SM
