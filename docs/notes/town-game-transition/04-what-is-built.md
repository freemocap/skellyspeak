# The village game: what is built, and what is next

- **Status:** Implemented behavior and verification results, 2026-12-24.
- **Replaces:** the staged roadmap in [03](03-agent-handoff-game-infrastructure.md) as the
  account of where things stand. [01](01-vision-and-behavioral-architecture.md) remains the vision.
- **Runs in:** the desktop app. It has been walked through there in its isolated mode, which has
  no AI access: setup, map, founding, building, buying, giving, changing languages and pages.
  Conversations with villagers have only run against fixtures, never against a live AI provider.

## Decisions the user has made

| Question | Decision |
| --- | --- |
| How a village is made | Curated templates, with some AI flavor added later |
| Rendering | The implementer's choice |
| Buying without the language | Always possible by pointing, at full price. Asking in the language is cheaper |
| Old screens | Dual mode. The world is home; Chat, Practice and Progress stay reachable |
| Notifications | Asked, not answered. Nothing is built |

The first pass at the globe and village screens was rejected on looks and motion. The present
screens replace it entirely; its durable parts (content, format 77, commands) were kept and extended.

## What a learner can do

1. **Turn a globe** with the real time of day on it, pick one of 25 regions, and found a village
   there. The region sets the language; any other language can be chosen instead. Setup ends here.
2. **Walk into the village.** Three layouts (crossroads, harbor, hillside) are drawn from the
   region's own materials, plants, people and season. Its sun and its clock are the real ones.
3. **Talk to a villager.** This opens the ordinary conversation with that person as the partner.
   They speak first, about where they are and what is going on.
4. **Earn coins** for replies the villager understood and for correcting an own message. A strip over
   the chat counts them, and they fly from that villager to the purse on the way back.
5. **Spend them** in the shop, on gifts, and on six places to build and improve. Workshop and
   garden open at village levels 2 and 3.
6. **Move between languages by moving.** Walking into a village makes its language the practised
   one. Choosing a language at the top of the world goes to the learner's village there, or opens
   the plan for a place to settle.

"How the village works" shows every number in force, read from the policy file.

## Where it lives

| Part | Place |
| --- | --- |
| Regions, looks, residents, layouts, prices | `content/world/` ([guide](../../../content/world/WORLD_README.md)) |
| Coins, discounts, levels, tips | `content/policies/behavioral-shaping.yaml` |
| Durable state and rules | `native/src/world/`: `store` (villages), `villagers` (people and their chats), `earnings` (paying for practice), `economy` (spending), `snapshot` (reading) |
| Tables | Format 77, `native/src/storage/schemas/world_game.sql` |
| Layout, walking, coastline, sun, prices | `ui/src/domain/world/`: no drawing, no React |
| Pixel art | `ui/src/features/world/art/`: functions that paint into arrays |
| Scenes | `ui/src/features/world/globe/` and `town/`; `WorldPage` moves between them |
| Snapshot store | `ui/src/state/world/world.ts` |
| Browser previews | `ui/tools/world-preview.html`, `ui/tools/app-preview.html` |

### Rules worth keeping

- **One pixel grid.** Art is drawn at its own size and enlarged by whole numbers only. Nothing in a
  scene is rotated, blurred or scaled by a fraction.
- **One set of colors.** Every material is a six-tone ramp in `art/palette.ts`. A region names
  materials; it never supplies colors.
- **Nature wanders, built things join square.** Banks and verges bend off the tile grid. Piers,
  bridges, steps and the square do not, and nothing shows through where paving meets planks.
- **Night is light, not a filter.** Lamps, windows and the player are painted into a light layer
  that multiplies the finished scene once.
- **No art files and no new dependencies.** A region is data. Adding one needs no drawing.
- **Coming home changes nothing.** Switching language also switches which chat is open, so only
  what is done in the world itself does it. A chat somebody was in the middle of stays put.
- **Behind another page is not small.** Pages stay mounted and then measure zero by zero. A scene
  keeps the size it had until it is shown again.
- **Movement has a cause.** People walk routes to places, smoke rises from chimneys, coins fly from
  whoever paid them. Reduced motion keeps every outcome and drops the travel.

### How coins stay honest

- `world::earnings::settle` pays for understood turns on record, whenever the world is read. The
  ledger accepts one entry per turn and reason, so repeating it is safe.
- Opening a conversation pays nothing. Chats with partners who are not villagers pay nothing.
- The language price uses up one understood turn with that village's shopkeeper.
- A tip is computed from the turn's own identity, so it cannot be drawn again.

## Not built

| Piece | What exists | What is missing |
| --- | --- | --- |
| AI flavor for villages | `ai_flavor_prompt_seed` in each template; `flavor_json` on each village | The generation step. It is AI-graph work: read the [graph foundations](../ai-graph-foundations.md) first |
| Difficulty that follows the learner | `difficulty_pacing` in the policy; counters in `behavioral_state` | Nothing reads either. Villagers use the learner's last difficulty for the language |
| Soft return after a gap | `soft_reentry` in the policy | Nothing reads it |
| Quiet mode | `quiet_mode` in the policy; a stored flag | No control and no effect |
| Guided first visit | Arrival steps advance in native state; the welcome coins and first discount are paid | Nothing on screen follows the steps |
| Favors, town events, notifications | Nothing | Product decisions first |

`conversation_focus` and `climate_biome` are authored and validated but not read. The villager's
`scene` and the region's `look` do their work.

## Verification, 2026-12-24

Everything below ran on the finished source of this checkpoint, on Windows.

| Check | Result |
| --- | --- |
| Native tests | 1,027 passed, 5 ignored |
| Native format; Clippy with warnings denied | Passed |
| Contracts, content, content schemas, content readiness, benchmark fixtures | Passed |
| UI tests | 2,583 passed in 332 files |
| `check:fast`, `npm run build` | Passed |
| Tooling, end-to-end types, reports, docs demos, docs site | Passed |
| Desktop app, isolated, no AI access | 62 steps walked, no error logged: setup, founding, building, buying, giving, two villages, language switching, every page, phone size, dark theme, restart |
| A village founded by the first pass | Opens with its coins; residents nobody has talked with take their regional names |
| Frame pacing in that app | 60 frames a second on globe and village, 1180×800 and 2561×1440; one late frame in 1,332 |

Not run: a conversation with a live AI provider, macOS, Linux, iOS, Android, and a screen reader.

### Known limits

- Villagers show their portrait in the village and an emoji avatar in chat. The chat uses the
  avatar every partner has.
- Region names and authored labels are translated in the interface; language names follow the
  app's existing behavior and stay in English in some places.
- `npm run previews:check` reports 23 errors in nine older previews, and `npm run design-system:check`
  cannot bundle `recording-worklet.ts?worker&url`. Both fail identically at commit `a0825d25`,
  before this work.
