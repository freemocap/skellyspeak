# UI — React and TypeScript

The interface shown inside the native application's webview. Application code
lives in `src/`; tests shared across features, development tools, and static files
have separate homes.

## Shared language behavior

Follow the repository's [language-independent behavior rule](../AGENTS.md#language-independent-behavior).
Implement one general policy using Unicode properties and shared capabilities;
do not add language-specific code paths or character lists to solve a general
problem. Declarative language-config overrides are a documented last resort,
only after the shared approach has been shown insufficient. Preserve original
text; normalization belongs only to the operation that requires it.

## Folder map

| Folder | Responsibility |
| --- | --- |
| [src/app/](src/app/) | Startup, windows, shell, and application composition |
| [src/features/](src/features/) | Product features and their local components and tests |
| [src/components/](src/components/) | Reusable interface elements and hooks |
| [src/state/](src/state/) | State shared across features |
| [src/domain/](src/domain/) | Product logic independent of React and Tauri |
| [src/platform/](src/platform/) | Native bridge, browser/device integration, and diagnostics |
| [src/styles/](src/styles/) | Shared styles and design tokens |
| [src/generated/](src/generated/) | Rust-generated contracts and construct catalog |
| [tests/](tests/) | Cross-cutting architecture checks, shared setup, and mocks |
| [public/](public/) | Files served directly, including fonts and icons |
| [assets/](assets/) | Authored artwork and source assets |
| [tools/](tools/) | UI style tools and development previews |

Feature-specific tests stay beside their implementation. `tests/setup.ts`
registers shared mocks explicitly. Application modules must not import test
infrastructure.

## Responsibility groups

| Area | Subfolders and ownership |
| --- | --- |
| `app/` | `shell/`, `windows/`, `navigation/`, `shortcuts/`; startup and composition remain at the root |
| `features/conversation/` | `session/`, `messages/`, `composer/`, `reading/`, `coaching/`, `partners/`, `progress/`, `speech/`; composed by `ConversationPage.tsx` |
| `features/world/` | The home screen: `beginning/`, `overland/` (the globe and the map), `town/`, `gym/` (lines from talks, lifted again), `cafe/` (guests who order, and whoever serves them), `garden/` (words that grow, and beetles that want them), `square/` (a crowd, and somebody in it who is looked for), `lines/` (how a line of the learned language stands in any of these games), `pace/` (how hard talks are: the sign and the page about it) and the pixel-art `art/` they are drawn with; `WorldPage.tsx` moves between them and `VisitStrip.tsx` sits over a villager's chat |
| `features/drill/` | Manual phrase/attempt composition, session/visit lifecycle and recording storage controls; uses shared reading components and `platform/audio/` |
| `features/skills/` | `overview/`, `evidence/`, `learner/`; composed by `SkillsPage.tsx` |
| `features/settings/` | `access/`, `appearance/`, `language/`, `workspace/`; composed by the settings dialog/modal |
| `features/languages/` | In-app language browser and source/model inspection |
| `features/activity/`, `features/startup/` | Small cohesive groups, kept flat |
| `components/` | `controls/`, `dialogs/`, `feedback/`, `reading/`, `learning/`, `media/`, `localization/`, `layout/`, `persistence/` |
| `state/` | `navigation/`, `session/`, `settings/`, `learning/`, `world/`; shared initialization at the root |
| `domain/` | `access/`, `audio/`, `input/`, `conversation/`, `reading/`, `language/`, `localization/`, `learning/`, `rewards/`, `update/`, `world/` |
| `domain/learning/` | `catalog/`, `evidence/`, `statistics/`, `rewards/` |
| `platform/` | `ipc/`, `audio/`, `diagnostics/`, `appearance/`, `updates/` |
| `styles/` | `foundations/`, `shell/`, `components/`, `features/conversation/`, `features/settings/`, `features/skills/`, `features/world/`; ordered by `index.css` |

Conversation's partners, coaching and rewards still share its orchestration
and context; they are submodules of that feature. Place a component with its feature
unless it is shared across surfaces. Shared components may understand a domain but
must not import feature code or shared application state. Features remain independent
of one another; the app composes them. The architecture tests enforce these boundaries.

Keep pure conversation state and reading transformations separate from language
identity and interface localization. Translation dictionaries are in
`domain/localization/locales/`. Learning evidence and credit calculations belong
in `domain/learning/`; reward animation geometry belongs in `domain/rewards/`.
Browser recording and playback lifecycle belong in `platform/audio/`, and native
command adapters belong in `platform/ipc/`.

A talk arrives as changes (`domain/conversation/talk-update.ts`), and everything that has not changed stays the same
object. The texts on the screen go by that: context values around messages have to stay the same as well, or all old
messages are drawn again with every step of an answer. `useMessageSpeech` starts a voice when the core tells of the
answer, before the talk has it.

Keep the exact CSS cascade order in `styles/index.css`. Both style tools recurse
through the subfolders; validation rejects omitted, missing, or duplicate manifest
imports. Do not add ad hoc stylesheet imports to feature components.

This pass grouped existing modules without decomposing their implementations.
`src/types.ts` still mixes types from several areas; splitting it and the large
components is separate work. `src/vite-env.d.ts` provides frontend type declarations.

## Globe and village

`domain/world/` decides where things stand, outside and in people's rooms, where
brambles grow, how people walk, where the coast, the sun and the planets are, and what a price is. `features/world/art/` paints sprites into plain
arrays from a region's authored look; it touches no canvas, so it is tested
directly. `beginning/cosmos.ts`, `overland/engine.ts` and `town/engine.ts` own their
canvas and animation frame and stop while the page is hidden. On the map nothing pops up and nothing jumps:
`overland/presence.ts` says which places are on the screen and how much of each, and `overland/motion.ts` how
things come and how the zoom glides. React owns everything that is text or a
button. Rust decides what is paid and charged; `state/world/world.ts` holds its
latest snapshot and drops an answer that a later one has overtaken.

Entering a village makes its language the practised one
(`state/settings/practised-language.ts`). Choosing a language while the world is
on screen goes to where it is spoken (`features/world/useLanguageChoice.ts`).
Returning from Chat changes neither, so an open conversation stays open.

Brambles are in nobody's way who is a skeleton: `Overgrown.roam` is the village as the
learner walks it and `Overgrown.map` as everybody else does, and on the map one walks and
rows anywhere. They stay where they are, and both scenes cut an X-ray hole into them
around the learner. A press on the map sends Skelly there and never moves the camera instead:
`overland/journey.ts` is the whole of his way, with the land and the water that are drawn
there, and `overland/traveller.ts` draws him on it, on foot and in his boat. `overland/FlatMap.tsx`
lays the whole world flat over the globe (`domain/world/flat.ts`), with the share of the land of every
language that is clear of brambles, thirty days back and thirty ahead (`domain/world/coverage.ts`). The languages of
the map (`domain/world/languages.json`) are written by `node ui/tools/survey-languages.ts`.

Between the globe and a village's square there is one movement, and nobody sees anything load. The land is painted at three
sizes, each four times as fine as the last: pages (`overland/page.ts`), leaves (`overland/leaf.ts`, asked for ahead of where
somebody is heading by `leaves.ts`), and a village with all the country around it in one still picture (`town/portrait.ts`,
kept by `overland/portraits.ts`). `useSights.ts` has those drawn for wherever somebody may go next. `overland/dive.ts` is the
way down and up: it never stops, and goes slower while a picture is still being made. A village begins with exactly what the
map showed last, under a copy of it (`Curtain.tsx`). What lies around a village comes from `domain/world/outskirts.ts`: open
country where it is free, brambles only behind a place that is still closed.

`overland/network-painter.ts` draws SkellyNet over the map: whose ground is whose (`network-territory.ts`), the lines
(`network-ways.ts`), the towns (`network-marks.ts`), and what happens at which moment when one joins (`network-join.ts`).
What the next rank of a town brings and which town it just does not reach comes from the core (`native/src/world/board/gains.rs`).

What lies over the globe has one switch each (`Layers.tsx`, kept by `state/world/sky.ts`), which is lit exactly while that is to be
seen. No layer asks about the switch of another. From close by, a switch is there as long as its layer is, and brambles that are
switched off are off in the villages too. The light of a place grows with its people (`acrossOf` in `overland/state.ts`), and a press
counts as far as its light goes (`hit()` in `overland/engine.ts`).

The gym (`gym/`) is a screen of its own over the village, with a room for each thing in it: `BarRoom.tsx`, `BagRoom.tsx` and
`SpeedRoom.tsx`, all in the frame of `GymFrame.tsx` and entered from `GymHall.tsx`, where things are added and everything is chosen
(`choices.ts`). How each game goes is a file of its own that knows of no microphone, voice or screen (`round.ts`, `bout.ts`,
`speed.ts`); `useBar.ts` and the rooms bring those along, and `useTakes.ts` is one take of one card. `load.ts` says how much of a line
is covered, and `ear.ts` when somebody has said something, by nothing but how loud it is. The core judges what was said and decides
what it pays.

What was said stands under the voice it was held against (`Match.tsx`), in the pictures of Practice: `RecordingTrack`, bent by
`useAnimatedAlignment` until the same words stand under each other, with the clip that flies there (`useClipArrival`). Words are
matched by their letters alone here (`alike` in `domain/audio/word-alignment.ts`), as the score is. `useSounds.ts` gets voices and takes
with everything that was measured of them, `useDuet.ts` plays them one after the other, never both at once, and `pictures.ts` puts
several voices together for a combination.

`stage.ts` draws the room with the great Skelly of the opening under the bar (`lifter.ts`), and `ring.ts` has him box
(`boxer.ts`: his guard and six punches; `art/boxing.ts`: gloves and bags as solid things in the same picture). `frame.ts` says how
large he stands in a picture of any height, and `art/tools.ts` has the shorts, legs and boots that he wears here and in the garden. `createRing` with
`byHand` goes on picture by picture, for tests and for looking at a punch.

The café (`cafe/`) is another one, in the same frame. `counter.ts` is how a shift goes: who comes, whose turn it is to speak, and who
has what they wanted. It knows of no voice and no core; `useCafe.ts` brings those along, with a time that stands still while
somebody reads the card of a word (`game-clock.ts`). `useLines.ts` has everything that is there to read be lines that open, `stage.ts` draws the room
and the guests, `art/cafe-wall.ts` what hangs on the wall where that is high, and
`waiter.ts` is the great Skelly with a tray. What all games need that go on by themselves and can be left at any time is in
`going.ts`: above all whether somebody is there (`usePresence`), which everything asks for that speaks, records or lets time run. How a game goes, in three pictures for its door, is in `HowTo.tsx`.

The garden (`garden/`) is the third. `night.ts` has the rules of a night: which beetles come, which word is wanted, what a hit, a miss and
a bite do, and how fast it goes. It knows of no screen, no voice and no microphone, and a test can play a hundred nights with it in a
second. `useNight.ts` brings those along for the slingshot and the megaphone (one voice at a time, and none into an open microphone), and
`useWater.ts` waters one plant after the other, or whichever somebody presses. `stage.ts` draws all of it and decides nothing: beds, beetles,
signs, tools, butterflies, light and specks have a file each (`stage-*.ts`). The signs that beetles carry are elements of the page, so that
anybody can read them, and are moved along with them (`stage-signs.ts`). A small scene without a word comes after every third night
(`cartoon*.ts`, `mornings.ts`).

The square (`square/`) is the fourth. `calls.ts` is how a round goes: who speaks, when somebody can be pressed, and when something is said
once more. It knows of no screen, no voice and no core; `useSquare.ts` brings those along, and `useAhead.ts` has the next round written
while somebody still looks at the door or at what the last one came to. The core throws the crowd and checks every line before it is heard, so
nothing here knows why somebody is the right one. `scene.ts` is all that picture and screen know of one another: where everybody stands comes
from the picture (`onSpots`), and `Crowd.tsx` lays a key over each of them. `stage.ts` draws (`stage-*.ts` has a file each for the crowd, how
somebody moves, where everybody stands, houses and stones, pigeons and specks), and `art/passers-by.ts` with `art/holding*.ts` has the
people and what they hold. Before a round strangers stroll there, as they do on the square of the village itself (`town/passers.ts`).

Whatever is drawn here is light. A scene gives its memory back the moment it goes (`letGo()` in `art/canvas.ts`), because
the browser keeps a canvas for as long as it likes, and every cache has a bound. Sprites stay in ordinary memory
(`drawing()`): only the canvas of the scene lies on the graphics chip, so a village is there again by itself when the chip
starts anew. No canvas has more pixels than its art needs (`sharpness()` on the map, `grainOf()` in a village), and pages of
the map are numbers into a palette. Everything large says its name and its bytes with `countsFor()`
(`platform/diagnostics/resources.ts`), which go into the log. `npm run memory:check` walks from the globe into a village and
back and holds all of it to a budget. `content/world/tongues.yaml` is turned into `domain/world/tongues.json` by
`node ui/tools/survey-tongues.ts`; the interface brings no YAML library.

Colors for pixel art live in `art/palette.ts`, because a canvas cannot read
stylesheet tokens per pixel. Panels and controls around the scenes use tokens as
everywhere else. See the
[status note](../docs/notes/town-game-transition/04-what-is-built.md).

## Reply help and reading ownership

`features/conversation/composer/ways/` holds the four ways to answer. `AnswerComposer.tsx` shows the one in use, and
`AnswerSwitch.tsx` changes it; the page puts that where there is room. Which ways there are here is decided in
`domain/conversation/answer-ways.ts`; what somebody has chosen is kept on the device by
`state/settings/answer-ways.ts`. Lines to pick and words to build with come with the partner's message. They are
asked for once, while somebody answers in one of these ways or has the ideas open (`useAnswerLines.ts`). `BuildLine.tsx` is the line being built,
with the forms of its chosen word (`WordForms.tsx`) and all the words under it (`WordTray.tsx`); what becomes of them is
decided in `domain/conversation/building.ts`, which knows no language. A line to pick is a `TargetMessage` in its smallest
form, with the tools of any message (`components/reading/MessageToSay.tsx`), and so is the line to read aloud above the
recorder. The ideas are many short lines side by side, each in one row (`components/reading/LineToSay.tsx`).

For whoever talks or writes, the ideas begin with whole answers to what was just said: the lines to pick from, without those
that answer something else (`AnswerIdeas.tsx`). They are there in any chat and at any level. In a village the lines of the place
follow under them (`features/world/talk/TalkLines.tsx`), and nothing is written after a goodbye. Whoever says one of them after,
taken or not, has used words that were given to them: `domain/conversation/repeated.ts` knows the line again, however it was heard.

`features/conversation/composer/TurnReplyHelp.tsx` binds the automatic brief and
explicit grammar/suggestion requests to their accepted partner message. The
partner bubble's Analysis button opens `reading/PartnerMessageAnalysis.tsx`,
which uses the shared reading inspector for that reply's text and captured
language scope. It does not display learner assessment or consume a turn-help
result; the native reading executor retains its explanations. The learner
bubble's Coach button continues to open message feedback.
`domain/conversation/reply-help.ts` projects
native result and operation state; command acceptance is not generation completion.
Retries target one help kind, and opening saved help does not request new work.

Replies retain whole-passage translation and sound fields through `ReadingPassage`.
Words use shared `TargetText`/`ReadingHelp`, saved annotations and the existing
speech path. `MessageReadingScope` restores the message's captured language,
variety and explanation context. Native reading execution shares equivalent text
requests and retains bounded results in the workspace. Each surface owns only its
current display and cancellation; `app/ReadingTools.tsx` resets those surfaces with
the workspace session identity. No generated-result cache or pending-request map
lives in the reading provider.

Accepted and retained generated word meanings are queried locally on demand through
`platform/ipc/saved-reading.ts`, independently of mounted conversation providers.
The native query returns source-bound annotations in their captured scope; the
existing pure `domain/reading/saved-gloss-index.ts` projects exact words and
alternative saved meanings. A word covered by a partial saved passage needs no
new inference; a whole-passage request requires complete coverage. Unknown words
use the native executor, which may return a retained partial result. Explicit
retry bypasses saved lookup and requests fresh execution, preserving accepted
gloss spans. Lookup failures remain visible and never silently trigger inference.

Mounted accepted annotations still provide synchronous display. Generated results
are read asynchronously on an explicit action, including on another surface or
after reopening; they do not populate unrelated mounted cards automatically.
Translation and explanation reuse is also native-owned. The analysis view passes
the accepted translation when a quote exactly matches its owning message.

## Partner creation

The New partner dialog automatically creates the partner and opens its conversation
when generation succeeds. Its top Create action saves manually entered details.
If creation fails, generated details remain editable and Retry save retries only
persistence, without generating again. Closing during generation cancels ownership
and prevents a late result from creating a partner; closing is blocked while the
creation request is saving. Existing partner edits retain their autosave behavior.

## Requests, memory and time

The core answers one request after the other, so a request that nobody needs holds up the ones that somebody waits for.

- What has been read stays true until something is written (`platform/ipc/changes.ts`). `getSettings()` and
  `currentWorkspace()` read again only then, or when a conversation reports a newer revision. `readWorkspace()` always
  reads; use it right before a command that is checked against the whole workspace.
- What is checked against one conversation goes through `executeFor`: at once by what is known, and again on a fresh read
  when the core refuses it.
- A talk moves on some forty times over one message. `whenQuiet` waits for the end of it, and nothing is read while an
  answer is on its way. `keepSame` gives back what has not changed, so that a message is drawn again only for a reason of
  its own.
- What is pressed shows at once (`useSettingsStore.update`), before anything is saved.
- `app/shell/dialogs.tsx` holds what the first picture does not need. The app reads one interface language.

No request has a record of its own unless it fails. Once a minute, if anything has happened, one record
`interface_resources` says for each command how often, how long and about how much, and the memory, long tasks and pictures
per second of the interface. Whatever holds memory, a cache or a canvas, says so with
`countsFor(name, () => bytes)` from `platform/diagnostics/resources.ts`, and takes it back with what that returns.

## Commands

From the repository root, `npm ci` installs the UI workspace and development tools.
Run `npm test` or `npm run build` there. `npm run dev` starts frontend assets only;
use `npm run macos:dev` on macOS or `npm run tauri -- dev` on other desktop platforms
for the native app. Tests can be selected with `npm test -- tests/architecture`.

`npm run styles:check`, `npm run styles:dead`, and `npm run styles:prune` invoke
this folder's style tools. The repository-wide import graph and move tool remain
under root `tools/` because they resolve references across layers.

Run `npm run previews:check` from the repository root to type-check all design
previews against current production components. The conversation preview is at
`/tools/conversation-preview.html`; its sample controls do not perform native
operations or AI requests. `/tools/world-preview.html` shows the map and
villages on bundled content, and `/tools/app-preview.html` runs the whole app on an
in-memory workspace; the first lines of each `.tsx` list their query options.

Native commands and persistence belong to [native](../native/); the hosted API
belongs to [server](../server/). `src/generated/contracts.ts` and
`src/generated/skill-catalogs/catalog.json` are generated from Rust with
`npm run contracts`; check them with `npm run contracts:check`. Do not edit
these generated files by hand.

Working notes and verification reports belong in [docs/notes/](../docs/notes/).

## Interface localization

Interface dictionaries live in `src/domain/localization/locales/`; interface
language is independent of the language being practised. English messages are
keys. Use `useI18n()` for rendered labels and accessibility text, `tr.number()`
and `tr.date()` for display formatting, and `messageKey()` for message keys
stored in metadata. Pass numeric interpolation values as numbers, not `String(n)`.
Keep native identities, provider field names, source quotations and persisted
assessment text unchanged. Proper names use `translatedName()` where applicable.

Skill catalog labels, descriptions and criteria are translated at display time.
The Rust-generated catalog remains the domain source; never edit it to localize
the UI. Its authored text must have entries in every interface dictionary.

`npm run build` checks catalog parity, placeholders, plural forms, duplicate
keys, rendered literal text (including expression/template accessibility text),
and generated skill-catalog coverage. `npm run localization:test` type-checks
and tests the checker. These checks cannot prove linguistic quality or discover
all dynamically supplied prose.

`npm run localization:audit` distinguishes direct translator calls from other
source/data references and reports unreferenced removal candidates. TypeScript
and JSON references match whole string values, not identifier or prose substrings. Add `-- --json`
for file references or `-- --check` to fail on candidates. The audit includes
active native/content sources and UI previews, excluding dictionaries, tests and
archived code. Other textual references are conservative evidence, not proof of
runtime reachability. Review dynamic callers before removing a candidate from
all seven dictionaries; the tool never deletes automatically. CI runs this audit.

For visual review, open `/tools/localization-preview.html` through the development
server. It renders production skill lists, descriptions, rewards and coach-term
controls with disposable sample data. Switch all seven locales and inspect narrow
layouts, especially German text wrapping and Arabic direction. It does not save
preferences or call native/AI services.

## Design system

[docs/design-system/](../docs/design-system/) is the published design system: the
brand book (`README.md`), tokens with usage notes (`tokens.json`), one folder per
shared component (guidelines and a preview) and the icon set. It is generated
from this package and must follow it, never lead it:

- Token **values**, `components/bundle.css` (this cascade), component previews and
  `assets/Icons/` are generated by `npm run design-system`
  ([ui/tools/design-system/build.ts](tools/design-system/build.ts)); previews are
  real components rendered statically by
  [previews.tsx](tools/design-system/previews.tsx).
- Token names and usage notes, `meta.sourceVars` (token → CSS variable), the
  brand book, component READMEs and the cover are written by hand.
- `npm run design-system:check` fails when a generated file is stale. A new shared
  component gets an entry in `previews.tsx` and a `components/<Name>/README.md`.

## Space

A screen belongs to what somebody came for. In a talk that is what the two of them say, and everything around it is as
thin as it can be. Before something is added to a screen, ask in this order: can it stay out; does a sign with a name do;
is there room in a row that is there already; can it wait behind one press?

| Need | Use |
| --- | --- |
| A header, or a bar of controls | One thin row: `.one-row` ([rows.css](src/styles/components/rows.css)), as high as `--row` (36px, 44px for a finger). It never wraps, at any width and in any language. |
| Too little room in it | The name gives way with an ellipsis (a heading, or `.row-name`), a list scrolls sideways (`.row-scroll`), and the owner leaves something out with a container query. |
| A key in such a row | `.row-key`: a sign with its name in `aria-label` and `title`, at most one word beside it. |
| Something that is on or off | `.lit-switch`: a pill that lights up, with its own name on it. |
| Something between two ends | `Slider` ([Slider.tsx](src/components/controls/Slider.tsx)). A browser moves its own slider as soon as a finger touches it, also one that only scrolls the page. |
| Explanations and lists of facts | `.folds`: closed, one open at a time. Nothing that somebody can do without stands open. |
| A setting | The name and the control beside each other, one row for each subject, and no sentence under it. |
| A panel to work in, whichever it is | It can be resized. `Resizable` ([Resizable.tsx](src/components/layout/Resizable.tsx)) is dragged higher and lower at its top edge and keeps the height under an `id` of its own, so every way to answer has its own, and the ideas above it as well. All of it goes to what somebody works with there: the picture, the field, the words, the lines. Until it is dragged it has a height that is comfortable to work in, not the least one. |
| Speaking | The picture of what is said, the waveform over the spectrogram, has the whole face of the recorder (`VoicePanel.tsx`): 112px, or 96px on a phone, at rest as well as while it records, and never under 88px by itself. Nothing is ever put in its place. It goes as soon as the message is on its way, and only the arrow to the microphone is there again. |
| A box to write in that can be spoken into | `VoiceField` ([VoiceField.tsx](src/components/media/VoiceField.tsx)) around the box and its send key, with a `useMicRecorder` whose owner says who is spoken to, and so in which language it is heard. The microphone stands beside the box, and the picture of what is said has the place of the box, as high as in the recorder, until the words are there. |
| Writing, building or picking an answer | The answer in the recorder's place and with its measures, and one row of `controls` under it (`AnswerPanel.tsx`), so that nothing jumps from one way to the other. The messages have the rest, and never less than the last thing that was said. |
| Many things of several kinds | Every kind has rows of its own behind its name, with a line between them (`WordTray.tsx`). Where there is less than 540px, the names are tabs. A name never stands among the things. |
| A list that scrolls in such a panel | `.whole-rows` with `useWholeRows`: a row is there as a whole or not at all, it scrolls from row to row, and a sign under it says when there are more. |
| Suggestions, and any help that not everybody wants | Closed, behind a key with a name in the row of controls (`IdeasKey.tsx`). Opened, they lie above the answer, over the room of the messages: whole answers first, then the way out for whoever has not followed. What has no room can be scrolled to, and a sign says that there is more. |
| What came of a round of a game | The three lines that went worst, or seven single words where the list stands beside the picture, and the rest behind one press (`useFew`, [useFew.ts](src/features/world/lines/useFew.ts)). A take is a key as full as it came across (`TakeKey`), and its number is there once it is open. |
| Help with a line in a game that does not wait | On the lines that are called, until they have come across well once. The card of a word has it at any time. |
| Something that failed | `ErrorDetails` with what could not be done as its `label` ("Couldn't load the words"), and with what was recorded as its `cause`, so that it can say why. Retry stands beside it. |
| A phone | The same rows. The names go under the signs or away; no row is split in two. On a desktop they stay beside the signs: hiding them there wins little room and makes them hard to find. |

`npm run rows:check` holds every `<header>` and everything named `-head`, `-heading` or `-toolbar` to one row, and finds
styles that would take a row apart. It is part of `check:fast`. `npm run space:check` opens the real app on a phone and
on a desktop, in English, German and Arabic, walks through every screen that has a budget, and measures rows that are too
narrow, buttons that are covered, words that are broken in two, text that goes over the edge of its box, words and lines in
an answer that are cut through or lie over one another, lines of different sizes, the words on each screen and how much of a
talk its messages have ([budgets.ts](tools/space/budgets.ts)). Where there are too many words it says which ones, and what
takes the most of them first. It needs an installed Chrome, Edge or Chromium. Run it after a change to anything that can be
seen; `-- --pictures DIR` keeps the pictures. A budget may get smaller. It grows only when somebody has agreed to it.

The walk is in [walk.ts](tools/space/walk.ts), and each part of it begins by itself. The games are played in it, and a round
takes as long as somebody speaks in it, so all of it takes some minutes. `-- --only garden,bag` walks these parts alone. A new
game gets a part of its own there, with what is seen before a round, during it, after a take and at the end.

## Words

People take in about a fifth of the words on a page, and half the words made a site 58 % more usable
([the note](../docs/notes/town-game-transition/20-less-on-the-screen.md)). So the best text is the one that is not there:

1. Leave out what the screen shows already, what somebody did a moment ago, and how good the app is.
2. Name the thing: "Loading its forms…", "No free credits left today", "All runs of the app".
3. One fact in a line. Two facts are two lines, or one too many.
4. Say what somebody can do. Then stop.

| Where a text stands | Words at most |
| --- | --- |
| A label: a button, a heading, a tab, a choice | 6 |
| A tip | 9 |
| A note under something, or running text | 12 |
| Only read aloud | 14 |

Some ways of writing give away that nobody read the text again. These are not used, in no language: "not X but Y"; dashes
and semicolons between sentences; a place hung on at the end, as in "These numbers, on GitHub"; a tail with "making" or
"helping"; things that "let you" or "help you"; "somebody" where it is known who; "Here's"; "Oops", "please" and "sorry";
praise and exclamation marks; "journey", "unlock", "discover", "seamless"; "really", "simply", "just". The list with the
reason for each is `TELLTALES` in [plain-words.ts](tools/localization/plain-words.ts).

`npm run words:check` counts and looks for them, and is part of `check:fast`. A text that has to be longer goes into
`ALLOWED` there with its reason, and has to leave again when it is not needed. Skelly's story is the only text that talks as
it likes.

## Shared style vocabulary

The reviewed explorer is in `docs/notes/style-guide/`. The real-component fixture
is `tools/style-preview.html` (open through `npm run dev`); it uses local sample
state, without native calls or persistence.

| Need | Canonical basis |
| --- | --- |
| Text | `--type-meta` 11px, `--type-ui` 13px, `--type-body` 15px, `--type-title` 18px, `--type-reading` 20px, `--type-display` 24px |
| General surfaces | `--bg`, `--chrome`, `--sheet`, `--field`; text `--ink`, `--ink-2`, `--ink-3`; borders `--line`, `--line-soft` |
| Layout spacing | Ordered `--space-*` steps scale together using `--layout-scale` |
| Controls | `--control-height` 40px, `--control-height-sm` 32px; coarse pointers enforce 44px |
| Depth | `--shadow-sm/surface/floating/menu/drawer/input/recessed`, `--scrim`, `--scrim-strong` |
| Reading | Independent reading/script scale, word spacing, serif/script fonts and annotation roles |
| Interaction and status | `--interaction-ink/fill/fill-hover/tint`, `--focus-ring`; `--success-*`, `--warning-*`, `--danger-*` (each `-ink`, `-line`, `-tint`) |
| Learning domains | `--d-*` fills, `--di-*` inks, `--dm-*` muted fills, `--ink-on-domain` |

These roles describe different needs; equal current colors do not justify merging
status, learning or selected-state meanings. There are no aliases: one name per
role. Retired names (`--accent-*`, `--analysis-*`, `--card`, `--quiet`, `--correction-*`,
`--failure-ink`, `--status-*-tint`, the `--c-*` palette layer, `--text-*` sizes and
shell/paper aliases) should not return. `npm run styles:check` also rejects literal
line heights, spacing and border widths.

Shared rules live in `styles/components/{buttons,fields,panels,dialogs,popovers,
reading}.css`. Feature CSS owns composition and explicit feature variants.
`styles/shell/notices.css` owns fault/update notices; `styles/features/settings/
{forms,appearance}.css` owns Settings-specific controls. Apply depth within the
component base, rather than adding a global override sheet after all features.

Appearance settings (theme and palette) are learner preferences, validated/defaulted in Rust and
applied by `platform/appearance/useAppearance.ts`. Reading preferences retain their
own provider. The complete app restyle remains an incremental effort; the current
status and detailed language/reward exploration follow-up are recorded in
[the checkpoint](../docs/notes/style-system-refactor.md).

### Conversation styling

`styles/features/conversation/` separates workspace/mobile layout, messages,
composer/recording, reply help, header/pickers, startup, reading evidence and
inline rewards into named sheets. Each remains in the ordered manifest.
Shared activity indicators and waveform framing are under `styles/components/`.

The `.msg` base is shared by stream bubbles and partner excerpts.
`.msg.chat-message` explicitly adds stream padding, width caps, focus borders and
corners. Excerpt layout remains under `.reaction-excerpt .msg` in persona styles.
The `.field.composer-input` variant uses body-size input typography, independent
of reading size, while retaining language script scale. Picker variants distinguish the compact `.learning-line`
from labeled `.conversation-languages` rows. Preserve these real differences;
avoid identical declarations in the base and variant.

### Coaching, progress and inspection styling

- Conversation owns `coaching-dock.css`, `explanations.css`, `coach.css` and
  `start.css` for conversation choices and the prompt creator; shared compact actions live in component styles.
- `progress-report.css` and `reward-presentation.css` separate numeric reports and reward presentation.
- `features/skills/{learner-model,evidence}.css` owns learner tables and evidence.
- `features/conversation/speech-inspection.css` owns audio timeline inspection.
- Shared error details, YAML viewing and `inspection-action` controls live in
  `components/{errors,yaml-export,inspection-controls}.css`.

DetailDialog's `size="wide"` option gives YAML and learner reports the same wide
layout. The audio timeline retains its larger content-specific layout.
Inspection table-heading buttons intentionally override the common action base
with transparent backgrounds and no padding. Dock and floating reward cards
share their badge recipe, with explicit layout variants; their motion and
learning meaning remain separate from general surface depth.

### Settings and Skills composition

Settings styles separate `settings.css` (shell/navigation/scrolling/footer),
`access.css`, `audio.css`, `reset.css`, `forms.css`, `usage.css` (storage, memory, response times) and `appearance.css`.
Joined route tabs and destructive reset confirmation are intentional variants.
Mobile shell rules own footer/scroll geometry; form rules own control spacing.

Skills styles separate `skills.css` (page, toolbar and list), `inspector.css` and `review.css`.
Evidence and learner-model styles keep their existing feature owners.
Page-level font inheritance has low specificity so explicit control roles win.

### Style review tools

With `npm run dev` running, open `/tools/style-preview.html` for shared app
components. It uses production CSS and sample data and does not save workspace settings.
Experimental choices are labeled and scoped to the preview. Keep review-only
layout and controls under `ui/tools/`, and record decisions in `docs/notes/`.

Type-check these Vite-served tools separately from the application build:

```sh
npx tsc -p ui/tools/tsconfig.previews.json
```

### Conversation workspace review

The global target-language picker and header partner picker have separate scopes.
The voice composer, two-tab coach pane and responsive layout are documented in
[the UX rebuild note](../docs/notes/conversation-ux-rebuild.md).
Open `/tools/conversation-preview.html` through the existing development server
for a production-component layout fixture with sample data; it does not call AI,
record audio or save preferences.

Model selection has its own Settings section, owned by
`features/settings/models/SettingsModels.tsx`. Standard, Fast and Transcription
choices are shared across all access routes. Audio choices are global defaults;
the shared native speech resolver applies language preferences and model capabilities
and captures the actual model on each operation. `features/settings/access/` owns
route selection, credentials and endpoint configuration, with no model editor.


### Language membership and script size

The language browser's checkboxes save membership immediately; unchecking removes
the shortcut while preserving conversations and progress. The current language
cannot be removed until the learner switches languages. Clicking a language's
name inspects it without switching conversations. Details remain expanded and the
dialog scrolls; section grids adapt to the available width.

Script size is an independent per-language learner preference in this browser.
Rust validates and persists optional scriptScales overrides; missing entries use
the selected variety's content scalars.font_scale. ReadingProvider applies the
effective scale alongside the learner's overall reading size. The browser's
original-script examples preview the selected size. Default removes the override.

### Language fonts

Reading and interface roles share bundled script fallbacks for Arabic,
Devanagari, Malayalam and Simplified Chinese. Latin roles retain Newsreader and
IBM Plex; Noto Sans covers extended letters and reading aids. Font selection is
independent of script and learner size settings. See the
[font coverage and extension policy](public/fonts/README.md) before adding a new
language or changing a stack. The comparison fixture is
`/tools/fonts-preview.html`; it includes all current languages and marked Arabic.

### Language behavior boundary

Language-specific rules belong to content configuration and `domain/language/`.
Reading and feature components ask generic character capabilities; they must not
match language IDs or Unicode scripts themselves. The shared script helper uses
Unicode joining properties and grapheme segmentation to preserve connected text
across languages. Mixed-script runs and grapheme-safe language badge samples also
belong to that owner. `tests/architecture/language-handling.test.ts` guards against
script matchers escaping into runtime components. Translation dictionaries,
multilingual fixtures and bundled font asset declarations are data, not runtime
language branches.

### Shared target-language reading

`components/reading` owns word help across surfaces. Use `SavedGlossText` for
exact saved anchors, `AnnotatedText` for token arrays, and `TargetText` for known
target-language text without saved annotations. Unannotated words open compact
anchored help on a deliberate 300 ms mouse hover or a click/keyboard action.
Missing meanings are requested then and cached by source and language; rendering
and brief pointer passes never start inference. Source words remain mounted with
inherited sentence typography while helpers live outside the text flow. Use
`ReadingLanguageScope` for a source in a different language/variety. Selecting text does not open a global popup. Inspection is available through
explicit word-help actions. Use
`InspectText` beside action labels instead of nesting token buttons inside them.

Saved conversation annotations are projected by `ConversationReadingProvider`
into the shared `SavedReadingProvider` index. Known exact surface forms resolve
synchronously across reading surfaces and use `SavedGlossText`; a known word
must not enter loading state or request inference. Scope includes both languages
and varieties. Exact source annotations take precedence over saved alternatives.
Reply suggestions, frames and starters use this same renderer and reading
preferences, without a separate translation/pronunciation disclosure layout.

MessageTools owns toolbar rendering, overflow and accessibility for both speakers.
useMessageToolDefinitions owns Translate, Words, Pronunciation and Analysis in
that order for both speakers. Pronunciation uses written phonetic notation and
toggles saved reading aids; Play and Inspect recording retain distinct controls.
Learner Analysis opens its coaching feedback with the existing disclosure rules;
partner Analysis opens its explanation. Conversation messages
and their coach copies share TurnView, including the learner's edit, recording
and feedback behavior. Tour and preview message examples also use TargetMessage.

TargetMessage provides shared Analysis when reading lookup is enabled; owners
may supply a saved-message analysis handler. Reply suggestions and sentence
starters use its full toolbar. Starters declare template syntax through
ReadingTemplateContext, so underscore slots work even without surrounding spaces.
Blank help requests two or three completed sentences through the reading service,
preserving the original template and every character outside its slots. Outside
declared templates, only standalone underscore runs count as slots; ordinary
identifiers retain their word behavior. No request starts merely by rendering.

Nothing draws a language that somebody learns as flat text. In the world a line is a `LineRow` among others or a `LineBlock` by
itself (`features/world/lines/`), and one that came with the language a `PhraseLine`. A name of somebody, of a place or of a
language is an `OwnName`.

| A word that stands | is drawn with |
| --- | --- |
| alone, out of a longer text | `TargetText` with that text and `part`. It opens as the word it is there, with what is known of all of it. |
| on a key that does something else | `onKey`. A press is for the key, and a pointer that rests on the word gets its card. |
| where there is more to say about it | `more`, which stands in its card: what was heard instead, or the key that uses it. |
| in what the core has compared | `comparedWords` or `wordsInText` ([text-part.ts](src/domain/reading/text-part.ts)) first. Words are compared without their marks, so "estás" has become "estas" there, which is another word. |

`npm run target-text:check` ([check-target-text.ts](tools/check-target-text.ts), part of `check:fast`) goes through all of
`ui/src` with its types. It finds a text that is drawn by itself where an element says which language it is in, where it comes from
a field of the core that is in the language to learn, whatever it is called on its way, and in a `<bdi>`. What is no such text
says so where it stands, and the head of the check lists how. Words stay shut only with `interactive={false}` and a comment
beside them that says why.

Word helpers include token read-aloud. `app/ReadingTools.tsx` injects the native
reading service and shared audio player; shared controls must not import feature
state. The inspector and AI activity expose retained reading-request receipts.
`/tools/reading-preview.html` is an offline fixture with no live speech or AI.

Target text shares playback highlighting through the same reading renderers.
Chat replies, reading sentences and word help, and Drill reference playback use
the shared audio clock; reference scrubbing follows its pointer position.
Retained timing is preferred, with estimated pacing when timing cannot be mapped.
The highlight is a reading aid, not pronunciation or assessment evidence.
`/tools/speech-follow-preview.html` exercises this with silent local audio,
including speed, seeking, reading aids and dialogs.

## Motion preferences

Settings → Appearance → Animation offers Follow system (default), Full animation
and Reduced motion. The choice is learner-owned and saved by native preferences.
`platform/appearance/motion.ts` resolves that choice with the operating system's
reduced-motion preference; `useAppearance` applies it at each window's root.
CSS uses `:where(:root[data-motion="reduced"])`; JavaScript uses `reducedMotion()`
or the reactive `useReducedMotion()` hook. Keep OS detection in that shared owner
so explicit choices work consistently. XP effects and sound settings retain their
own controls; Full animation does not enable effects the learner switched off.
