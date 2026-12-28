# Talks that make sense, and panels with room

- **Status:** Decisions and implemented behavior, 2026-12-27. Not in a release yet.
- **Follows:** [24](24-the-recorder-keeps-its-room.md), which the user played that morning.
- **Asked for:** talks that a sane person would have, begun and led by the villager. Building a line has to work, and with room for it. Asking for word meanings again has to do
  something. A press on a place takes Skelly there, and a press on its name goes in. The recorder is empty once a message is sent. Everything can be made larger and smaller. The
  guests in the café can be talked with.

## Why the talks made no sense

The scenes of [22](22-somewhere-in-particular.md) and [23](23-a-calmer-map-and-talks-that-name-their-thing.md) were written to be funny: a red carpet for the thousandth guest, a man who
is lost in the town he lives in, somebody whose knee tells the weather. With a real translator, at the lowest level, what was left of them was "You are important now! Say something, please!" The
learner, who came to learn how to say something, was asked to come up with it.

[24](24-the-recorder-keeps-its-room.md) says that 62 talks "read naturally". That was the judgment of whoever had written them. **Whoever writes a scene is the last to notice that it is odd.**

## Decided

- **The test for a scene:** a sane grown-up says this to a guest in their town, today, for a reason that anybody understands at once. If somebody has to explain why it is charming, it is out.
- **The villager carries the talk.** Every message gives something of their own and then asks one thing that people really ask. Nobody is told to say something.
- **The lowest level is made of about 400 first words,** which stand in one file. A scene may have three more of its own. The app loads nothing else.
- **Somebody who does not know the game reads every talk** before it stays, once with nothing but the short lines, and answers each of them with "no".
- **No answer of the AI is thrown away over a detail** that can be made up for. What cannot be used says what it is and why, in the words any app would use.
- **A press on a place means "take me there", and a press on its name means "let me in".** There is no button to begin the way.
- **Every panel can be resized,** and remembers its size on this device. The ones to answer in are comfortable before anybody touches them.
- **What was recorded belongs to the message it became.** Once that is sent, the recorder is empty.

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| Talks | All scenes written anew: 56 for the villagers of a town, 23 first visits, 19 people at something to see, 24 travelers and 10 guests. Eleven words at most for a line at the lowest level, three sentences, one question at the end | `content/world/{stories,local-stories,wild,guests}.yaml` |
| Read by others | Two readers who had not seen the game went through all of it and changed about 230 of 745 lines: villagers asked to have things carried, offered what never came, said good night in the morning, or went on as if the answer had been "yes". After that every line was read with each of the answers offered to it | |
| First words | The words there are at the lowest level. The loader names the first word that is not among them | `content/world/first-words.yaml`, `native/src/configuration/first_words.rs` |
| Who does what for whom | Villagers wrote with as much freedom as the partners in a chat, and "Will you help me?" came back as "Do I help you?". At the lowest level they only put a line that is there into their language now | `reply_temperature` in `native/src/ai/connections/model_routing.rs` |
| "Can you help me?" | 61 lines ask that. In Mandarin it still came out as "Shall I help you?", twice, because the villager was shown what the learner could answer, "I'll help you" among it. Now villagers are told only the words for what their own message names. The sentence is a phrase in all twelve languages | `Phrasebook::named` in `native/src/configuration/phrasebook.rs`, `named` in `content/prompts/conversation/visit.yaml` |
| Hearing what was said | Whoever says "no" or "I don't know" hears "No problem." and not their own words again, and a question is answered first | `content/prompts/conversation/visit.yaml` |
| A word for the brambles | In every language, in the phrasebook. Without it "in the brambles" had become "in the vegetables" | `things` in `content/world/phrasebook.yaml` |
| Phrases | 46 more, about eating, the way, when, with whom and how one feels, in twelve languages, read by somebody else than their author | `content/world/phrasebook.yaml` |
| Build | Two of seven lists of words were thrown away because the AI had put something odd where the full stop of the language should be. Marks are taken from the lines that are there now, and no word is lost over one | `native/src/learning/coaching/answer_lines/words/marks.rs` |
| Word meanings | Two of 35 answers had the words themselves in place of their meanings. That is asked once more by itself now, and a refusal says why. A number or an emoji has no meaning to miss | `ui/src/features/conversation/reading/GlossAssistance.tsx` |
| The card of a word | Where a message has no meanings, its card asks for them, which takes one to two seconds. Moving the pointer on closed the card and gave the request up: five of six never came to an end. They go on now, and the answer is there for whoever comes back | `ui/src/components/reading/{ReadingHelp,WordHoverHelp}.tsx` |
| What failed | "Couldn't load the words", "The AI's answer wasn't usable", "Retry". The cause is looked for in what every step of the work has recorded | `ui/src/platform/diagnostics/friendly-error.ts` |
| What is talked about is there | People at a sight have it beside them: the easel, the ticket counter, the goat, the mailbox. Thirteen new drawings | `prop` in `content/world/local-stories.yaml`, `ui/src/features/world/art/things.ts` |
| Nobody is somebody else | Villagers were told that they are known as "a piano tuner who can hear if somebody is lying". They are who their scene says. The map names only people who are really met | `native/src/world/facts.rs`, `overland/PlaceCard.tsx` |
| The way on the map | A press on a place: he sets off, on foot nearby and through the air from far away, and its card opens. A press on its name: in, at once or when he arrives. The name of the place he stands at is a button, "Enter Damascus". Since [26](26-talks-that-go-on.md) he walks and rows, and nobody flies | `ui/src/features/world/overland/{engine,flight,place-names}.ts` |
| Panels | One grip at the upper edge for each way to answer and for the ideas, and grips for the cards and lists over the map and in a village. Each remembers its size | `ui/src/components/layout/Resizable.tsx`, `ui/src/features/world/map-pane.tsx` |
| Build | Words lie by kind, each kind with its name and its rows, or as tabs where it is narrow. No row is cut through | `composer/ways/{WordTray,useWholeRows}` |
| Pick | Letters of one size, one line below the other or in two columns | `composer/ways/PickLines.tsx` |
| The recorder | One arrow, drawn as one line from the edge to the microphone, at the height of its key. 112 px for the picture, 96 px on a phone. Empty once the message is on its way | `ui/src/components/media/{PadArrow,VoicePanel}.tsx` |
| Guests | They have names, homes from other villages of the world and a table for the day. One can talk with each, and they talk about where they are from. Nothing of it is needed to go on | `content/world/guests.yaml`, `native/src/world/guests.rs` |

## What guards it

- The loader refuses a line with a word that is no first word, with more than one question, without one where the talk goes on, and with one where it ends.
- "Write a story" in [the content's guide](../../../content/world/WORLD_README.md) has the test for a scene.
- Every picture that a talk names has to exist (`things.test.ts`).
- `npm run space:check` measures the panels to answer in: words that are cut through, lines of several sizes, and buttons under something else are faults.
- "Space" in [ui/README.md](../../../ui/README.md): a panel to work in can be resized, and a failure says what could not be done and why.

## Checked

- The core: 1,307 tests passed, none failed. Clippy, the content checks and the contracts are clean.
- The interface: 3,413 tests passed in three parts, none failed. `npm run check:fast`, the build and `npm run space:check` (24 screens, three languages) pass.
- The desktop app on Windows, with a workspace of its own and with a copy of a played save: entering a village, a talk, Build, Pick, the recorder before, while and after speaking, the map with a press on a place
  and on a name, a guest in the café.
- "Retry word meanings" was found in a copy of the played save: five of its six lookups had been given up when the pointer left the word.
- Six of the new talks were played with the real AI: Bogotá, Damascus, Mexico City, and three in Mandarin. They led to the word for the brambles, to the rule about what is said back, and to "Can you help me?".
  The last one, with everything in place, makes sense from the hello to the goodbye.

## Open

- Nobody who speaks these languages has read the new phrases, first lines and talks.
- Six of 132 talks were heard with the real AI, in Spanish, Arabic and Mandarin. The others were read.
- Tried on Windows only. The phone's width was looked at in the preview, not on a phone.
- A talk for a later visit can come minutes after somebody has been freed.
- The picture above a talk shows the inside of a house when both stand in front of it.
