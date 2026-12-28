# Talks that go on, and answer what you said

- **Status:** Decisions and implemented behavior, 2026-12-27, afternoon. Not in a release yet.
- **Follows:** [25](25-talks-that-make-sense-and-panels-with-room.md). The user had it played with the real AI for 50 cents, and played it at the same time.
- **Asked for:** hear the new talks and correct what is wrong. Villagers no longer say goodbye after a few messages. A click on the map moves Skelly, and nothing
  else; a double click zooms; he walks, and takes a boat across water. The languages layer has names that anybody can read, and marks the supported ones. The
  lines to pick from are the same blocks of text as the messages.

## What 97 talks showed

Every one was read, in twelve languages. Most of it made sense. What did not had few causes, and most of them were no fault of a scene:

| Heard | Cause |
| --- | --- |
| The same question twice in a row, whenever the learner had asked something | Since 25 December a villager answers while a second AI still finds out what the message does. The answer always went on to the next line. The app counted that only after an answer, and not after a question, so the next message asked for the same thing again, and the phrases offered belonged to the line before |
| "Goodbye!" after three or five messages | They were told to. A visit had a fixed length, and its last line was a goodbye |
| Prices in pesos and francs, a goodbye answered with a question | For the same reason nobody told whoever answers what the message does. All of that was still put together, tested, and not used |
| "I do not go to work. Do you help me?" | "Cannot" got lost in the fewest words, and with it the reason for the whole talk |
| "¿Usted lo ve? … ¿Me ayudas?" | Nobody had said how people in a village address each other |
| "I want red!" after the learner had said blue | An example in square brackets was taken at its word |
| "I wait for rain" as a habit, in Hindi and Urdu | The English lines were in the plain present. Languages that tell the two apart were given the wrong one |
| "是" and "不是" for yes and no | They answer only questions with "是" in them |

## Decided

- **Only the learner says that a talk is over.** A story that has been told ends with how the thing came out. In the same message the villager asks a guest's
  question, "How long are you staying here?", and then goes on with one thing after the other.
- **The answer does not wait.** To hear a message first takes about two and a half seconds more, of which the AI needs an eighth of a second. So whoever
  answers is told everything that the message can be at that moment, and does what fits.
- **What counts is what the villager has said.** Where the second AI heard "I did not understand" and the villager has gone on all the same, the app goes on as well.
- **In every language there is one word for "you"** in the villages. The phrasebook says which, and its lines use the same.
- **The lines are written in the English that people speak.** "I am waiting for the bus", "Should I bring flowers?"
- **A single click on the map is always about Skelly.**

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| No goodbyes | No line of a villager says goodbye, "Have a nice day" or "Come and see me" any more: 96 last lines are new. Whoever welcomes somebody ends with a question instead, whether the learner can go and help. `then` and `more` in the stories: 7 questions for a guest and 19 other things to ask, each time in another order and never one that the story has asked | `content/world/stories.yaml`, `native/src/world/scenes.rs` |
| Nothing twice | The story counts as gone on after every message that was answered with its next line | `Turn::goes_on` in `native/src/world/hearing`, `native/src/world/repeats.rs` |
| Answers that fit | The phrases offered belong to what was really asked last, also after the story has been told | `onward` of `TalkView` |
| What a message can be | A goodbye, not understanding, a wish from the shelf, a present, an order: one line for each, and only what is possible just then. It stood behind the next line of the story, and small models did not get that far. Since [28](28-answers-before-the-story.md) it comes first | `Next::answering` in `native/src/conversations/visit_prompt.rs`, `choose` and `first` in `content/prompts/conversation/visit.yaml` |
| One "you" | `address` for ten languages. Two Spanish phrases and a Russian one follow it now | `content/world/phrasebook.yaml` |
| Natural lines | 242 of 816 rewritten and 26 new. A first line has to be the same in the phrasebook, in twelve languages | `content/world/{stories,local-stories,wild,guests}.yaml` |
| Taking leave | The words for it are among the ideas once the story is told, and no longer in front of everything else | `ui/src/features/world/talk/TalkLines.tsx` |
| Languages | Each has its name in the reader's language first and what its speakers call it under it, on the globe, in the list and on the card of a place. A star marks the ones with villages | `ui/src/features/world/overland/tongue-names.ts` |
| A press on the map | Land or water, near or far: he goes to exactly that spot, and the camera stays. It turns along only when he is about to leave the picture, and close to the ground it goes with him. Dragging turns the globe while he goes on. Two presses are one step closer to that spot, also where a name has come under the finger meanwhile | `ui/src/features/world/overland/engine.ts` (`tap`, `direct`, `keepInPicture`) |
| On foot and by boat | The paper plane is gone. He walks to the coast, hops, the boat comes out of his backpack, he rows with foam behind him, and on the other side it goes back in. The land and the water on a way are found before he sets off. What is smaller than 24 pixels is left out, and there are six changes at most. A short way takes him a second and half the globe five, and out of sight he is faster. Reduced motion puts him there at once | `overland/{journey,coasts,trail,traveller}.ts`, `art/boat.ts` |
| Ways in | The name of a place, its card, the right button, a finger that stays down, and one more step closer where there is none left. Two presses no longer go in | `overland/engine.ts` |
| Pick | Every line is a message like any in the chat, in its smallest form: `TargetMessage`, with its words, "Listen", translation, meanings and pronunciation in one thin row, and an arrow at the end that says it. A press on a word opens the word and never sends. A line that does not fit is not sent, turns dashed, and says what it means and which question it would have answered | `ui/src/components/reading/MessageToSay.tsx`, `composer/ways/PickLines.tsx` |
| The line to read aloud | The same block above the recorder, whose picture keeps its room. The ideas stay one thin row each: as blocks only two of four were in sight on a phone | `composer/ComposerInput.tsx`, `reading/LineToSay.tsx` |

## Checked

- 97 talks with the real AI over the whole round, $0.9916 in all, the last ones with the corrected lines. The 52 lines that were put better after that have been read, and not heard.
- Core: 1,313 passed, 0 failed, 12 left out. Clippy for both builds, the content checks, schemas and contracts.
- Interface: 3,484 passed. Build, fast check, links, and `space:check`. There the screen of the languages may have more words than before, because each has two names now.
- The map with a mouse and with a finger, at 1280 by 860 and 390 by 800, from space and from close by: one press, two presses, dragging, another course on the way, over many coasts. 60 pictures a second at the larger size.
- The real app under a name of its own, on Windows: somebody new, the same person again, Paris, and a copy of the played save. Nothing was thrown, no other save was touched, and everything was removed.
- Not tried: a real phone, macOS, Linux, Safari.

## Open

- The instructions that depend on what was heard are still put together for every message, and nobody reads them any more. Taking them out needs a new version of the
  graph and care with conversations that are saved already.
- The hosted server needs more than a second of its own while a message is answered. That is [found and corrected](../hosted-server-time-2026-12-27.md), but not
  online yet. Once it is, the answer could wait for the hearing again.
- The name of a friend's town was left out in one of eight talks.
- Nobody who speaks these languages has read the lines and phrases.
- Two presses no longer land somebody in open country. Holding a finger there or the right button does.
