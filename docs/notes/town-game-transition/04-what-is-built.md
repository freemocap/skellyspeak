# The village game: what is built, and what is next

- **Status:** Implemented behavior and verification results, 2026-12-25. The two currencies and the
  beginning are described in [07](07-babel-brambles-step-2.md), talks and rooms in
  [08](08-talks-that-make-sense.md), and what is done by saying it in [09](09-say-it-and-it-happens.md).
- **The way there is new since then:** the globe with its postcards has become a world to walk through, with 6,884 places by chance, camps in the wild, and brambles
  of three patches a place. That is in [14, step 1](14-step-1-built.md) and [10](10-a-world-of-villages.md); what is said about the globe and the number of patches below is older.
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

1. **Be told how it began,** and learn to walk, talk and pour in their own village, which speaks their own
   language. The way out is through the thorns, onto a **globe** with the real time of day on it. There
   they pick an open region and found a village. All land is overgrown by Babel brambles.
2. **Walk into the village.** Three layouts (crossroads, harbor, hillside) are drawn from the
   region's own materials, plants, people and season. Its sun and its clock are the real ones. It
   can be heard as well: music of its own, water, birds or crickets, and footsteps.
3. **Be received.** A new village is asleep: gray, silent and under thorns, except for its welcome
   center. Somebody new is walked straight up to the guide, who makes them welcome and
   offers the language's first words (75 phrases, with how they sound) and a few things to know
   about it. The same words open in any conversation; pressing one writes it into the message.
   People behind the thorns speak too, but only a jumble of letters comes through.
4. **Wake it up.** Every reply that somebody understands is a dewdrop, and makes one patch of the thorns
   around them flower and let go. The guide's talk clears three of the seven on the square; whoever is
   stuck there is calling, and can be talked with over the rest. With the last patch color and music
   come back, and that neighbor walks out. The last four around anybody wait for a talk with them.
5. **Visit people.** A visit is the ordinary conversation, held in a window over the village. The
   window grows out of the card it was opened from; beside it both stand in the village, and what is
   said appears over their heads. They speak first. Somebody who is stuck is talked with until they
   are free; everybody else has had their say after five replies (three with the guide). Saying goodbye
   ends the talk, whenever that is, and brings a few coins; staying longer is always possible. Everybody is in the middle of something, which goes on from visit to visit, and
   six of them leave a decision to the learner that can be seen from then on.
6. **Earn coins** for everything else that is practice: messages, correcting an own one, looking
   things up, looking into what the AI did, practicing aloud, deciding something, giving a present, taking
   leave, finished visits and new hearts. They fly from whoever paid them to the purse.
7. **Spend them** on improving all seven places, in the café, and in the shop, whose goods are presents for
   people. Buying, ordering and giving are done by saying so in a talk, with the sentence at hand; in the
   shop that costs half of what pointing at the shelf does. Thorns cannot be bought off.
8. **Always know what is next.** One line at the top of the village leads through the first steps,
   then takes turns: a talk that was begun, whoever is still stuck, and what the coins are enough for. It
   says what is going on with them, not only who they are.
9. **Move between languages by moving.** Walking into a village makes its language, in the variety
   spoken there, the practised one.
10. **Go inside.** Five of the seven buildings are rooms to walk about in. Everything in them has a
    name in the language. A talk that begins inside stays there and is about what goes on there. Guests from other
    villages sit in the café.

The first conversation in a language starts at the easiest level, whoever it is with. There the
villager's first line is written by hand (`openers` in the phrasebook), and the window offers what
answers it and every line after it. Translation, romanization and pronunciation stay off until something has been said;
each is one press away. The level the learner then chooses follows them to everybody else, and
after three finished visits that went well the village offers the next one.

"How the village works" shows every number in force, read from the policy file.

## Where it lives

| Part | Place |
| --- | --- |
| Regions, looks, residents, layouts, prices, first words | `content/world/` ([guide](../../../content/world/WORLD_README.md)) |
| What brings drops, discounts, tips, length of a visit | `content/policies/behavioral-shaping.yaml` |
| What a villager is told about the visit | `content/prompts/conversation/visit.yaml`; the scenes, message by message, are in `stories.yaml` |
| Durable state and rules | `native/src/world/`: `store` (villages), `villagers` (people and their chats), `visits` (where a visit begins and ends), `scenes` (what somebody says next), `thorns` (what a reply clears), `wishes` (what was decided), `hearing/` (what can be asked about a message, and what follows from the answers), `deeds` (what comes of it), `facts` (what everybody knows), `earnings` (coins for practice), `economy` (spending), `snapshot` (reading) |
| Tables | Format 77, `native/src/storage/schemas/world_game.sql`; format 78, `village_dewdrops.sql`, format 79, `village_deeds.sql`, and format 80, `village_heard.sql`, beside it |
| Talks that are played as tests | `tools/test-fixtures/village-talks/` ([guide](../../../tools/test-fixtures/village-talks/README.md)); `npm run talks` |
| The beginning | `ui/src/features/world/beginning/` |
| Thorns | `ui/src/domain/world/thorns.ts` says where they grow in a village and `overgrowth.ts` on the globe; `art/thorns.ts` draws them; `town/turning.ts` lets them go |
| Layout, walking, coastline, sun, prices | `ui/src/domain/world/`: no drawing, no React |
| Pixel art | `ui/src/features/world/art/`: functions that paint into arrays |
| Scenes | `ui/src/features/world/globe/` and `town/`; `WorldPage` moves between them |
| Buildings to walk into | `ui/src/domain/world/interior.ts` lays them out, `art/interiors.ts` draws them, `town/interior.ts` puts them on screen with the engine of the village, `town/RoomSigns.tsx` is what stands over them |
| The conversation's window | `ui/src/features/world/talk/` (its top and foot), `app/shell/SurfaceHost` (puts the chat into it), `useVisitWindow` (growing and folding), `styles/features/world/talk.css` |
| The rooms on the cards | `ui/src/features/world/art/rooms.ts`; `ui/tools/rooms-preview.html` shows all of them |
| Music and sounds | `ui/src/platform/audio/world/` makes them; `ui/src/features/world/sound/` says which, where |
| First lines, voices | `openers` in `phrasebook.yaml`; `voice` of each resident in `world-regions.yaml` |
| Snapshot store | `ui/src/state/world/world.ts` |
| Browser previews | `ui/tools/world-preview.html`, `ui/tools/app-preview.html` |

### Rules worth keeping

- **One pixel grid.** Art is drawn at its own size and enlarged by whole numbers only. Nothing in a
  scene is rotated or blurred. Only on its way from one closeness to another is it scaled by a
  fraction, and every picture still begins and ends on a whole pixel of the screen.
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
  is heard over the rest. There is music from the first picture on, without a touch. The speaker button in the
  village opens three volumes: music, which belongs to the device, and the app's own two for voices
  and sound effects. Footsteps and surroundings are sound effects.
- **Nothing sounds like static.** Noise that never stops is static, whatever it is meant to be. What is
  outdoors comes and goes, with quiet in between, and running water is made of drops
  ([27](27-sound-without-static.md)).
- **The conversation is the main thing.** Its window opens over two thirds of the village. It can be
  carried by its top, pulled at every side, spread out, and it opens again where it was put. From
  900 pixels on, the coach stands beside the chat as it does on the chat's own page.
- **On a phone it is the whole screen.** The card unfolds over it and the face on the card goes to its
  place at the top. A strip of the village beside the chat was tried and turned down on the phone.
  While nothing of the village can be seen, it is not drawn.
- **Nothing that is to be read lies outside.** Names and speech bubbles shift sideways at the edge
  of the view, or of a window over it, and only the tail stays with whoever is speaking
  (`town/pins.ts`). The suggestions share their row before one of them is cut off.
- **Every small sign says what it is.** Hearts, thorns and how much of a village is open explain
  themselves to whoever points at them (`features/world/Signs.tsx`), with the numbers in force.
- **A talk is for talking.** Its top is one low band: a face, a name, what this is about, and the
  thorns while there are any. Coins, hearts and progress are on the card and on the page of rules.
- **The camera goes anywhere.** The ground can be dragged, whatever the drag begins on, until any point
  of the village is in the middle of the view, and it runs on a little after a push. The wheel or two
  fingers bring it closer. The view goes back to the learner as soon as they go somewhere, and the
  learner is in the middle of it wherever they stand.
- **Around every village there are only thorns,** darker the farther away, or the open sea
  (`town/wilds.ts`).
- **What is written already is said, not asked for.** A villager's first line goes into the
  conversation as it stands. No AI is asked to repeat it: one that was, made up its own.
- **What was just said is answered first.** Everything that the learner can have done stands in a villager's
  instructions before the next line of the story, because a small model that has read its next line says it.
  And a name comes with a hello, never as the second thing ([28](28-answers-before-the-story.md)).
- **Every sound is worked out, none is recorded.** They are the same on every platform, and there
  is nothing to license.
- **One problem, one message.** What the recorder, playback or a page explains where it happened
  goes to the log (`noteFault`), not across the top of the window as well.
- **Coming home changes nothing.** Switching language also switches which chat is open, so only
  what is done in the world itself does it. A chat somebody was in the middle of stays put.
- **Behind another page is not small.** Pages stay mounted and then measure zero by zero. A scene
  keeps the size it had until it is shown again.
- **Movement has a cause.** People walk routes to places, smoke rises from chimneys, drops fly from
  whoever gave them, and thorns let go from where they were poured. Reduced motion keeps every outcome and drops the travel.

### How drops and coins stay honest

- A drop is one line for one understood reply, with the place it cleared. How far a place is open is
  counted from these lines, so nothing can disagree with what was understood.
- **Asleep and awake are not stored.** A village is awake when its square is open, so every village
  founded before there were thorns is awake.
- A whole visit clears at least three patches, also when no AI could judge the replies. Somebody
  stuck is talked with for as long as it takes, and every five replies count as a whole visit.
- The last four patches around somebody only let go in a talk with them.
- `world::earnings::settle` pays for practice on record, whenever the world is read. The ledger
  accepts one entry per source and reason, so repeating it is safe.
- Opening a conversation pays nothing. Nothing is paid for that was done before coins came from every
  kind of practice.
- A visit is a conversation, and how far it has got is counted from its replies. Nothing extra is
  stored, so it cannot disagree with the chat. One left alone for twelve hours is over. A hello
  nobody answered is no visit: after a quarter of an hour the villager greets afresh.
- Rewording a message uses up no reply of the visit.
- What the learner decides comes true with the answer to it, not before.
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

## Thorns, waking and dewdrops, 2026-12-24

**The currency of this step is gone again;** [07](07-babel-brambles-step-2.md) says what replaced it, and how it
was checked. This is the record of step 1.

Step 1 of [the design](05-babel-brambles.md), built as [planned](06-babel-brambles-step-1-plan.md) on
top of version 5.0.0.

| Check | Result |
| --- | --- |
| Native tests; format; Clippy; contracts and schemas | 1,069 passed, 5 ignored; all passed |
| UI tests | 2,961 passed in 353 files |
| `check:fast`, `npm run build` | Passed |
| Desktop app, isolated, scripted AI | From the story to a village that is awake, in Oaxaca, Andalusia, the Levant and the Maghreb, and once at phone size; started again; on to a second village |
| Frame pacing while a village wakes | About 375 frames each time, none slower than 34 ms |
| A copy of a real save | Its three villages are awake; 152 coins became 19 drops |
| All 25 regions, asleep in winter and awake in summer | Looked at; each village draws in 0.3 to 0.6 seconds |

Playing it found two faults that the tests had not: on the coast people were drawn under all thorns,
and the purse showed the change to drops as a loss of 133. Both are fixed and have a test.

Not run: a live AI, a phone, macOS, Linux, a screen reader. The new texts in seven languages are
drafts that no speaker has read.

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
- `npm run previews:check` reports 23 errors in nine older previews, and `npm run design-system:check`
  cannot bundle `recording-worklet.ts?worker&url`. Both fail identically at commit `a0825d25`,
  before this work.
