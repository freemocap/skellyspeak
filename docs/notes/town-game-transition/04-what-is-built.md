# The village game: what is built, and what is next

- **Status:** Implemented behavior and verification results, 2026-12-24.
- **Replaces:** the staged roadmap in [03](03-agent-handoff-game-infrastructure.md) as the
  account of where things stand. [01](01-vision-and-behavioral-architecture.md) remains the vision.
- **Open so far:** the Spanish and Arabic villages (Oaxaca, Andalusia, the Levant, the Maghreb).
  Every other place on the map says "Coming soon". Depth comes first; see "Opening a language".
- **Runs in:** the desktop app. It has been played there in its isolated mode: setup, map, whole
  visits, shopping, giving, building, changing languages and pages. The AI's side of those visits
  came from a script on the same computer; whole visits in Oaxaca, the Levant and the Maghreb have
  also been held with a live AI, through a local server.
- **Try it against a local server** rather than the hosted one: `npm run server:local`, then in the
  app Settings → AI access → Custom URL → Connect to local server (desktop development builds).
- **Judge speed in an optimized build.** With an AI that answers at once, a reply shows after about
  a second there. In the development profile it takes two seconds at first and nearly six by the
  fourth message, because each new message reads the learner's whole evidence again.

## Decisions the user has made

| Question | Decision |
| --- | --- |
| How a village is made | Curated templates, with some AI flavor added later |
| Rendering | The implementer's choice |
| Buying without the language | Always possible by pointing, at full price. Asking in the language is cheaper |
| Old screens | Dual mode. The world is home; Chat, Practice and Progress stay reachable |
| What the game is about | Conversations. They are bounded, and they stay the main thing |
| Newcomers | Every town has a welcome center that gives somebody with no background a start |
| How wide to go | Depth first: Spanish and Arabic villages until they are a finished, playable product |
| Notifications | Asked, not answered. Nothing is built |

The first pass at the globe and village screens was rejected on looks and motion. The present
screens replace it entirely; its durable parts (content, format 77, commands) were kept and extended.

## What a learner can do

1. **Turn a globe** with the real time of day on it, pick an open region, and found a village
   there. Setup ends here.
2. **Walk into the village.** Three layouts (crossroads, harbor, hillside) are drawn from the
   region's own materials, plants, people and season. Its sun and its clock are the real ones. It
   can be heard as well: music of its own, wind, water, birds or crickets, and every footstep.
3. **Be received.** Somebody new is walked straight up to the guide, who makes them welcome and
   offers the language's first words (26 phrases, with how they sound) and a few things to know
   about it. The same words open in any conversation; pressing one writes it into the message.
4. **Visit people.** A visit is the ordinary conversation, held in a window over the village. The
   window grows out of the card it was opened from. At its top is the room the villager is in, with
   whatever was asked for on the counter; beside it both stand in the village, and what is said
   appears over their heads. They speak first and say goodbye after six replies (three with the
   guide). Staying longer is always possible. Next time they start from something else.
5. **Earn coins** for replies the villager understood, for correcting an own message, for meeting
   somebody, for a finished visit and for a new heart. The window counts them, and they fly from
   that villager to the purse.
6. **Spend them** in the shop, whose goods are presents for people, and on seven places to build and
   improve. Asking for goods in the language costs less, and the shop offers the sentence. Workshop and garden open at
   village levels 2 and 3. People say thank you for presents in their own language.
7. **Always know what is next.** One line at the top of the village leads through the first steps,
   then takes turns: what the coins are enough for, then whoever has just moved in, and otherwise
   whoever knows the learner least. One visit pays for about one step of building.
8. **Move between languages by moving.** Walking into a village makes its language, in the variety
   spoken there, the practised one.

The first conversation in a language starts at the easiest level, whoever it is with. There the
villager's first line is written by hand (`openers` in the phrasebook), and the window offers what
answers it. Translation, romanization and pronunciation stay off until something has been said;
each is one press away. The level the learner then chooses follows them to everybody else, and
after three finished visits that went well the village offers the next one.

"How the village works" shows every number in force, read from the policy file.

## Where it lives

| Part | Place |
| --- | --- |
| Regions, looks, residents, layouts, prices, first words | `content/world/` ([guide](../../../content/world/WORLD_README.md)) |
| Coins, discounts, levels, tips, length of a visit | `content/policies/behavioral-shaping.yaml` |
| What a villager is told about the visit | `content/prompts/conversation/visit.yaml`; the scene of each visit is in `village-templates.yaml` |
| Durable state and rules | `native/src/world/`: `store` (villages), `villagers` (people and their chats), `visits` (where a visit begins and ends), `earnings` (paying for practice), `economy` (spending), `snapshot` (reading) |
| Tables | Format 77, `native/src/storage/schemas/world_game.sql` |
| Layout, walking, coastline, sun, prices | `ui/src/domain/world/`: no drawing, no React |
| Pixel art | `ui/src/features/world/art/`: functions that paint into arrays |
| Scenes | `ui/src/features/world/globe/` and `town/`; `WorldPage` moves between them |
| The conversation's window | `ui/src/features/world/talk/` (its top and foot), `app/shell/SurfaceHost` (puts the chat into it), `useVisitWindow` (growing and folding), `styles/features/world/talk.css` |
| The rooms people are met in | `ui/src/features/world/art/rooms.ts`; `ui/tools/rooms-preview.html` shows all of them |
| Music and sounds | `ui/src/platform/audio/world/` makes them; `ui/src/features/world/sound/` says which, where |
| First lines, voices | `openers` in `phrasebook.yaml`; `voice` of each resident in `world-regions.yaml` |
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
- **The village stays in view.** Whatever is opened there opens over it, and the camera keeps its
  subject in what is left free. The whole app wears paper and wood for as long as it is on screen.
- **Voices come first.** The music dies away as a conversation begins and only a breath of the
  outdoors is left, so there is nothing to break off when the microphone opens. Somebody speaking
  is heard over the rest, and nothing sounds before the first touch. The speaker button in the
  village opens three volumes: music, which belongs to the device, and the app's own two for voices
  and sound effects. Footsteps and surroundings are sound effects.
- **The conversation is the main thing.** Its window opens over two thirds of the village. It can be
  carried by its top, pulled at every side, spread out, and it opens again where it was put. From
  900 pixels on, the coach stands beside the chat as it does on the chat's own page.
- **On a phone it is the whole screen.** The card unfolds over it and the face on the card goes to its
  place at the top. A strip of the village beside the chat was tried and turned down on the phone.
  While nothing of the village can be seen, it is not drawn.
- **Nothing that is to be read lies outside.** Names and speech bubbles shift sideways at the edge
  of the view, or of a window over it, and only the tail stays with whoever is speaking
  (`town/pins.ts`). The suggestions share their row before one of them is cut off.
- **Every small sign says what it is.** Hearts, marks, coins and the village level explain
  themselves to whoever points at them (`features/world/Signs.tsx`), with the numbers in force.
- **The ground can be dragged,** whatever the drag begins on, and the wheel brings it closer. The
  view goes back to the learner as soon as they go somewhere.
- **What is written already is said, not asked for.** A villager's first line goes into the
  conversation as it stands. No AI is asked to repeat it: one that was, made up its own.
- **Every sound is worked out, none is recorded.** They are the same on every platform, and there
  is nothing to license.
- **One problem, one message.** What the recorder, playback or a page explains where it happened
  goes to the log (`noteFault`), not across the top of the window as well.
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
- A visit is a conversation, and how far it has got is counted from its replies. Nothing extra is
  stored, so it cannot disagree with the chat. One left alone for twelve hours is over. A hello
  nobody answered is no visit: after a quarter of an hour the villager greets afresh.
- Rewording a message uses up no reply of the visit.
- The language price uses up one understood turn with that village's shopkeeper.
- A tip is computed from the turn's own identity, so it cannot be drawn again.

## Opening a language

Add it to `open_languages` in `world-regions.yaml`. The loader then wants its first words in
`phrasebook.yaml`: every phrase, every first line, the shop's goods, and what a newcomer should
know about the language. It also wants a `voice` for every resident of its regions. Regions,
looks and residents for the other languages are already there, and drafts of their phrases are in
[phrase-drafts.yaml](phrase-drafts.yaml).

**Every line in the phrasebook, Spanish and Arabic included, was drafted without a speaker, and the
music was written without a musician from the place. Have both looked at before anybody relies on them.**

## Not built

| Piece | What exists | What is missing |
| --- | --- | --- |
| A voice for every villager, on the hosted service | The app names the voice in every speech request, and `server/app/inference/voices.py` knows who reads for it. Heard through a local server on 2026-12-24 | Deploying the server. The one that is live ignores the name and reads everybody in one man's voice |
| The other languages | Regions, residents, looks, drafted phrases | A speaker's review, and opening them one at a time |
| AI flavor for villages | `ai_flavor_prompt_seed` in each template; `flavor_json` on each village | The generation step. It is AI-graph work: read the [graph foundations](../ai-graph-foundations.md) first |
| Difficulty that follows the learner | The next level is offered after three visits that went well | Going back down, and pacing within a level: nothing reads `difficulty_pacing` |
| Soft return after a gap | `soft_reentry` in the policy | Nothing reads it |
| Quiet mode | `quiet_mode` in the policy; a stored flag | No control and no effect |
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

**Later the same day** (being received, rooms, sound, the movable window, first lines without an AI,
voices, signs that explain themselves, dragging):

| Check | Result |
| --- | --- |
| Native tests; format; Clippy; contracts, content and schemas | 1,059 passed, 5 ignored; all passed |
| UI tests | 2,904 passed in 348 files. The pictures of rooms and empty hearts changed after that; the 834 tests around them passed again |
| `check:fast`, `npm run build` | Passed |
| Server tests | 616 passed, 8 skipped |
| Desktop app, isolated, scripted AI | Both languages from being received to buying bread; no error logged |
| The same with a live AI, through a local server | Itzel, Laylá and Nadia: three replies each, every request answered, replies after 0.9 to 2.9 seconds |
| A cleaned copy of a real workspace | All 13 villagers in its three villages speak at once, also those whose first line had failed |
| The real window at seven sizes, 360×520 to 1904×981 | Nothing lies outside it: globe, village, card and conversation |

In the session before this, all 11 failures on record were first lines that an AI had been asked to
repeat and had reworded.

Not run: macOS, Linux, iOS, Android, and a screen reader. How loud everything is was measured;
nobody has judged the music by ear.

### Known limits

- Villagers show their portrait in the village and an emoji avatar in chat. The chat uses the
  avatar every partner has.
- Region names and authored labels are translated in the interface; language names follow the
  app's existing behavior and stay in English in some places.
- `npm run previews:check` reports 23 errors in nine older previews, and `npm run design-system:check`
  cannot bundle `recording-worklet.ts?worker&url`. Both fail identically at commit `a0825d25`,
  before this work.
