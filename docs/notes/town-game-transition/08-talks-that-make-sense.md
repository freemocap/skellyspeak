# Talks that make sense, and buildings to walk into

- **Status:** Implemented behavior, decisions and verification, 2026-12-24.
- **Follows:** [step 2](07-babel-brambles-step-2.md), which the user played the same evening.
- **Changed the next morning:** where a talk is held, what a goodbye and a present are, and how long the messages for a
  beginner are. [09](09-say-it-and-it-happens.md) has what is in force.

## What was asked for

1. What people say is nonsense: "they're just saying random words out of nowhere", "look, a rooster", and there is no
   rooster. The conversation has to be coherent.
2. The top of the talk window takes far too much room, and nobody knows what its numbers mean.
3. The buildings were going to be places to walk into.

## Why it was nonsense

Read from the user's own talks, and then reproduced with the old prompts through the local server:
"¿Qué pasa?" was answered with "Hay música. ¿Escuchas la música?".

| Cause | What it did |
| --- | --- |
| The prompt asked that "something has to happen in every message" | A small model made up sounds, animals and people that are not on the screen |
| The easiest level listed every phrase the learner has | The model took the list for a list of topics. "A rooster" was one of the words |
| The rule to answer questions was in the prompt that villagers do not use | Questions went unanswered |
| A scene was one paragraph | Nothing said what came next, so every message began somewhere new |
| Two options named at once counted as none | "Flowers and music" was never written down, and never mentioned again |
| Names, origins and interests of a villager were sent along | They came up in the middle of something else |
| The fast model wrote the replies | It let go of the answer, of the thread or of the length |

## What a talk is now

**The app decides what is next, and the AI finds the words.** A scene in `content/world/stories.yaml` is a list
of beats: what the villager tells and asks, one message after the other. The model is given one beat and what the
learner said, and does two things: answer, then say it.

- **Nothing is talked about that cannot be seen** or has not been told. There are 29 scenes; those about riddles, noises and
  lost things are gone.
- **What the learner says counts.** The next beat writes it down, puts it up, cooks it or plants it.
- **A beat waits** when the learner asks to hear it again, asks something back, or has not chosen yet.
- **The first thing named is the choice**, unless the learner is asking about it. It comes true with the answer.
- **Whoever is stuck is talked with until they are free.** Coming back goes on where it was left. When it is over, there
  is a word at hand to congratulate them, and they say what it is like to be free.
- **Whoever writes sentences is answered in sentences**, whatever level is set.

What helps to answer comes from the beat as well: two or three phrases that fit, with a picture where there is
something to choose, and "I don't understand".

## Who writes the replies

Villagers use the **Standard** model, and everybody in Chat still the Fast one. The captured turn says which
(`replyRole`); turns captured before that say nothing and used the Fast one.

Both were given the same stories and the same lines to answer:

| | `gemini-2.5-flash-lite` | `gemini-3-flash-preview` |
| --- | --- | --- |
| Coherent | Yes | Yes |
| Keeps to a dozen words for a beginner | No | Yes |
| Says its beat every time | Skips some | Yes |
| Cost of a reply | | About $0.0008 more |

## The talk window

The top is one band of 53 pixels; it was 275. It has a face, a name, what this is about, and the buttons. While
somebody is stuck, the thorns that are left stand behind the name. Coins, hearts, replies and progress are on their
card and on the page of rules, where they are explained.

## Rooms

Five buildings can be walked into: the welcome center, the shop, the cottage, the café and the workshop. The square
and the garden have no walls.

- A door leads in, and the mat, the button or Escape lead out.
- Everything in a room has a name in the language, to be read and heard by whoever walks up to it.
- The shop has its goods on the wall. The guest book has the first words. What was decided is there: the cat lives in the
  cottage.
- Scenes about something inside are told inside, with the box, the letter or the glass on the counter. What
  somebody needs for their house is told in front of it. On a phone, where the talk hides the room, the thing is
  shown beside the name.
- A room is a second kind of scenery for the same engine, laid out by `ui/src/domain/world/interior.ts` and drawn
  by `ui/src/features/world/art/interiors.ts`.

## Decisions taken on the way

| Decision | Why | If it is wrong |
| --- | --- | --- |
| Beats are written by hand, not planned by a model | They can be read, checked and translated, and cost nothing | More writing for every scene |
| Other visits have 5 replies, not 6 | Six beats are one too many for one matter | One number in `behavioral-shaping.yaml` |
| The square has 7 patches, shop and cottage 5, café and workshop 6, garden 7 | One talk frees one person; the square gets help from the talk with the guide. It is 36 replies for a village, and was 47 | `village-templates.yaml` |
| The last 4 patches around somebody only let go in a talk with them | Otherwise two talks with others free them before they have been met, and most of the rescues are never told | `left_for_their_own_talk` |
| A visit with somebody stuck is finished once they are free, and pays then | Before that nothing is finished | |
| Replies that nobody could judge clear three patches for every five | With the AI for it out of reach, a rescue still ends | `whole_visit_at_least` |

## Found while playing it

- **The first screen could not be used with a mouse.** The name lay over the corner where the language is chosen, and
  over Skip and the sound button of the story. The sound button on the map let every press through as well, and has
  done so since version 5.0.0. Every button on every screen of the world was then checked for being on top, at two sizes.
- **Villagers walked off** while the learner was still on the way to them with a card open.
- **A fish was offered for the soup** in the word for a live one. It is bread now.

## Where it lives

| Part | Place |
| --- | --- |
| Scenes and beats | `content/world/stories.yaml`, `native/src/configuration/stories.rs` |
| Which beat is next | `native/src/world/scenes.rs` |
| What a villager is told | `content/prompts/conversation/visit.yaml`, `native/src/conversations/conversation_prompt.rs` |
| Phrases to answer with, names of things | `content/world/phrasebook.yaml` |
| The talk window | `ui/src/features/world/talk/` |
| Rooms | `ui/src/domain/world/interior.ts`, `ui/src/features/world/art/interiors.ts`, `ui/src/features/world/town/{interior,RoomSigns}` |

## To be read by speakers

Nobody who speaks them has read any of this: 19 phrases, 13 first lines and the names of 28 things in Mexican and
Castilian Spanish, Levantine and Modern Standard Arabic; 80 texts of the interface in seven languages.

## Verification

Everything below ran on Windows on 2026-12-24.

| Check | Result |
| --- | --- |
| Native tests; format; Clippy with warnings denied | 1,113 passed, 5 ignored; passed |
| Contracts, content, readiness, schemas, benchmark fixtures | Passed |
| UI tests | 3,038 passed in 361 files |
| `check:fast`, `npm run build`, docs links and demos, end-to-end and replay types | Passed |
| Talks with a live AI, through the local server | The old prompts first, which gave the same nonsense. Then 18 of the 29 scenes as bare replies, in Spanish, three of them in Arabic as well, at the first three levels. Then the guide and the square in the real app, with everything switched on |
| Desktop app, isolated, scripted AI | Rescues, choices, talks inside, and rooms, at desktop size and as narrow as a phone |
| A copy of the save from step 2 | Opens where it was, and its talks go on |
| The new texts on the narrowest phone, in eight languages | Nothing is cut off |

**Not played with a live AI,** 11 scenes: both later ones of the square, the workshop's first two and the lost hammer, the first talks with
the café and the garden, and the guide after the first visit. The day's allowance of the local server was used up. Also not run:
a phone, macOS, Linux, a screen reader.
