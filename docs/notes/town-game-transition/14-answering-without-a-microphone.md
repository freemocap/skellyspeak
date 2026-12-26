# Answering without a microphone

- **Status:** Steps A to C are built, 2026-12-25, on the branch `wip/microphone-free-input-modes-efced9`, on top of 5.1.0 (`ec9888b7`).
  Not committed yet. [Step D](#what-is-left) is not built.
- **How it was decided:** [try-it.html](answering-without-a-microphone/try-it.html), a sketch of one visit to the café, was "pretty good as a starting point". Its row
  of tabs above the answer was turned down, because it always takes up room, and [one key](#one-key-and-no-tabs) stands in its place. Then: "Build both", the key
  and [the support levels](16-languages-and-their-support.md).
- **Comes from:** "quiet mode" in [the vision](01-vision-and-behavioral-architecture.md), 3.5. Its flag in the save and its block in the policy are still read by nobody.
- **Goes with:** [talks](09-say-it-and-it-happens.md), and `11-difficulty-that-follows-you.md` on `wip/dark-patterns-skelly-speak-a588b1`.

## What was asked for

1. Speaking stays the main way. There have to be others for when somebody cannot talk: one of the main things people have asked for.
2. Four ways: voice, text, putting words together, and multiple choice. They bring different amounts, in this order.
3. Putting together is a small game: words to move about, and pressing one shows its other forms.
4. It opens languages that no speech recognition knows, and makes a language one does not know easier to get into.
5. Like Duolingo in how it teaches, "but it's all stuff made to push forward the conversation".
6. No tabs that are always there: "something like a toggle or something that we could control".

## In short

**One talk, four ways to make your line.** Whatever you make, your skeleton says it, and they answer. There is no quiz, no page of exercises and
no right answer to find: whoever you talk with either understands you or does not.

| Way | What you do | Coins | Thorns |
| --- | --- | --- | --- |
| **Say it** | Aloud, as before | 5 | A patch |
| **Type it** | In your own words | 4 | A patch |
| **Build it** | Put words in order, and turn them to the right form | 3 | A patch |
| **Pick it** | Find a line that answers, among four | 2, and 1 after a wrong one | Half a patch: it loosens, and the next one lets it go |

It works in the villages and in ordinary chats, on a phone and on a computer, in every language that has talks.

## One key and no tabs

The key stands at the end of the recorder's one row of controls, where "Type" was. It has no row of its own, and it stays in that place whichever way is in use.

| On the key | What it does |
| --- | --- |
| **The sign** | One press goes to the other way: from talking to the quiet way used last, and from any quiet way back to talking |
| **The arrow** | Opens a card over the talk with all four ways, what each is and what it brings. Choosing closes it |

- **"Ways to answer" in the settings of a conversation** decides what is offered. With two ways the key only goes back and forth, and with one there is no key.
- **It is remembered on the device,** in `localStorage`, for good: at a desk one talks, and on the train one picks. It is not part of the save, because an older test
  build refuses a save with settings it does not know.
- **Without a microphone,** or where nobody hears the language, saying is closed and the card says why.
- **Where the language is mostly misheard** (Irish), saying is open, but whoever has not chosen begins by typing.
- **The answer is as high as it has to be,** and the talk above keeps its newest message in sight while the answer grows.

## The four ways

**Pick it**

- Four lines. Two answer and lead to different places, so it stays your talk: coffee, or chocolate. The other two are good sentences that answer
  something else, and take up a word that was just used.
- **A wrong one is not sent.** They look puzzled, with a question mark over their head, and the line says what it means and which question it answers. Then you pick again.
- **What only you know is left open.** To "What's your name?" one line is "My name is …": pressing it goes over to typing, with that beginning. The other is something
  anybody could say.
- On the easiest level the meaning stands under each line. On the others "What they mean" shows it. Latin letters stand under every line where a language has them.
- There can be fewer than four. The check throws out a wrong line that might be an answer after all.

**Build it**

- The words of two good lines, mixed. **Any line can be sent,** also one nobody thought of. They decide whether they understood, as always.
- **A folded corner:** this word has other forms. In your line, press it to turn it: *quiero, quiere, quieren*. Which form lies on top is chance.
- "Other forms" are whatever the language has: persons in Spanish, genders in Arabic, counting words in Mandarin. Words are moved in the direction they are written.
- On the easiest level every word is in its right form, with its meaning.
- By pressing alone, by dragging, or with the arrow keys.

**Type it and say it**

- A ready line next to the microphone is there to be read aloud. Pressing it puts it in front of you, and no longer into the message. The small arrow beside it sends it
  without saying it, and then it is a picked line.
- A ready line while typing goes into the message. Sent as it was, it is a picked line. Changed, it is a typed one.

**The same in all four:** errands, the shelf of a shop, what is in the bag, goodbyes, first words and "I don't understand". The answers that are written for a beat
are not shown to somebody who picks or builds, because they have lines made for that very moment.

## What a line shows about somebody

| | Said | Typed | Built | Picked |
| --- | --- | --- | --- | --- |
| Skill XP | As before | As before | As before | None: the words were ours. It is assessed only when asked for |
| Difficulty (`11`, not built), understanding | Good | Good | Good | Good, or too hard after a wrong one |
| Difficulty, speaking | Good, or too hard | Good, or too hard | Nothing | Nothing |

Every message records how it was made (`way` in `InputEvidence`, and `missed` for a picked one), and so does the ledger of coins. Messages from before have
nothing there and are paid as before.

## Lines written by AI

The model that plays the villagers writes them as soon as the villager's words are there, and only while one of the two ways is in use. They are kept with the message, so
going back and forth asks nobody twice.

| | To pick from | To build with |
| --- | --- | --- |
| Ready after, half the time | 2.3 seconds, and less than one for the check | 3.4 seconds |
| Costs, each time | $0.0012 to $0.0017, and $0.00004 for the check | $0.0020 to $0.0026 |

- **A message costs about as much as any other:** 0.7 to 1.1 cents in the recorded talks, lines included. More than half of that is the word help. It
  stays on for picked lines, because there it is needed most.
- **The check.** Jev is asked of each line whether it answers, and is not told which ones should. Among 96 lines that a reader had judged, all that answered had 0.78 or
  more, and the clear ones that did not 0.33 at most. So a line stays what it was written to be unless Jev says otherwise (`enough` in `lines.yaml`: 0.4 and 0.85).
- **The pieces have to make up their line.** Nothing may be missing but spaces and marks. Which pieces belong together without a space is worked out from the line, so it
  holds for every script.

What was learned on the way:

| Finding | What follows |
| --- | --- |
| Asked for a line about thorns in Levantine it wrote "the troubles", and then "the problems around here are getting worse" | The instruction says what the thorns are |
| To "What's your name?" no line answered | What only the learner knows is left open. Nothing is made up about them |
| As a wrong line it offered the bread out of the bag, which can be said at any time | The bag and the wares are named, and such a line is not allowed as a wrong one |
| **Google refuses a schema that counts within something it counts,** with nothing but HTTP 400. In Arabic building never worked | Only the outer lists have limits. The app cuts the rest, and a test keeps it so |
| The fields of an answer are written in the order of the alphabet, because they are sorted on the way | Their names are chosen so that the question a wrong line answers comes before the line |

The first try, 24 moments in four languages, is in [what the AI wrote](answering-without-a-microphone/what-the-ai-wrote.md). It was weakest in Irish, where four of 24 lines
had a fault.

## Where it is

| Piece | Where |
| --- | --- |
| The key, picking, building | `ui/src/features/conversation/composer/ways/`, and their rules in `ui/src/domain/conversation/` (`answer-ways`, `building`, `answer-lines`) |
| What was chosen | `ui/src/state/settings/answer-ways.ts` |
| The same in the guide and in the tour | `ui/tools/docs-demo/ChatExample.tsx` with fixed lines, `ui/src/app/tour/demo/ChatDemo.tsx` |
| The instructions, the limits of the check | `content/prompts/conversation/lines.yaml` |
| Writing, checking, cutting | `native/src/learning/coaching/answer_lines/`: three operations with a run of their own, asked for by the action `requestAnswerLines` |
| Coins, half patches | `coins_per_message` and `picked_lines_per_patch` in `content/policies/behavioral-shaping.yaml`, read by `earnings.rs` and `thorns.rs` |

The format of the save is still 80. What is new in it is optional, and what 5.1.0 was made from (`4d7a19cb`) opens a save again that has quiet messages in it, and goes on with their talk (tried).

## What was tested

- **By tests:** some sixty new ones for this, and all the others. Two talks without a word aloud, `cafe-quiet` and `square-quiet-arabic`, five messages each, go through
  the whole native side. They were held with a live AI, in Spanish and in Arabic, and recorded.
- **In the real app,** with a workspace of its own, and with the answers of those two talks given back instead of an AI: both villages, an ordinary chat, a miss, Latin letters
  under lines and tiles, an AI that refuses, starting again, and windows down to 360 by 540. That found a fault, which is repaired: the newest message slid out of sight when
  the answer below it grew in the moment it arrived.
- **Not tested:** a real phone, a live AI in other languages than these two, and the check with Jev 1.16. The limits were measured with 1.13, and the hosted server uses the newer one
  since 5.1.0. Nobody who speaks these languages has read a line.

## What is left

| Step | What | Done when |
| --- | --- | --- |
| **D** | **Quiet lines wait to be said.** In Practice every line can be said aloud later, for the 3 coins that brings today. So a picked line that is said aloud in the end is worth as much as a spoken one: 2 + 3 = 5. And what picking says about the level | Once the plan for difficulty is built |

- The AI panel does not show the requests for lines, as it shows no other help that is asked for.
- Talks taken out of somebody's own save (`npm run talks -- take`) do not keep how a line was made.
- For languages that the AI writes less well, lines are better written beforehand and read by speakers. Four lines and their words can stand beside every beat of `stories.yaml`.
- Lines are also asked for after a goodbye, where nobody needs them.

## What could go wrong

| Risk | What is done |
| --- | --- |
| Picking is the quickest way, so people open villages by picking | Half a patch. A village is 36 patches: 36 lines of your own, or 72 picked |
| The AI speaks for the learner: "Me llamo Juan" | Not allowed, and what only they know is left open. In ordinary chats a line about one's own life will sometimes not be true. Typing is one press away |
| A line that was called wrong would have been fine | The check throws out whatever it is not sure of, and one that is left costs a coin |
| People never go back to speaking | It brings the most, and it is always first. Nobody is told off |

## Also thought about

| Way | Why not now |
| --- | --- |
| Pointing at a thing in the room | The shelf in the shop does that. It says nothing about language |
| A line with a gap | Building with one word. The sentence starts have it already |
| Whispering | May simply work with today's microphone. Not tried |

## What research says

| For | Finding | Source |
| --- | --- | --- |
| Building is easier than typing | In 1.9 million exercises on Duolingo 93 to 95% of the words were right where a line was tapped together, and 78 to 86% where it was typed | [Chen, Hauff and Houben 2018](https://aclanthology.org/W18-0543/), tables 1 and 5 [@chen_hauff_houben2018] |
| So words have to be turned | The same. Order alone is soon too easy | |
| Picking needs an answer at once | Choosing helped memory as much as writing when people were told what was right, and not at all when they were not | [McDermott and others 2014](https://doi.org/10.1037/xap0000004) [@mcdermott2014], [Greving and Richter 2022](https://doi.org/10.1080/20445911.2022.2085281) [@greving_richter2022] |
| Typing helps speaking | 81 learners, six weeks: those who typed in a chat and those who talked in one both spoke better afterward. Only the typing group had become less afraid | [Namaziandost and others 2021](https://doi.org/10.1080/15391523.2021.1906362) [@namaziandost2021] |
| Saying it later (step D) | Words that were said, written or typed are remembered better than words only read. Even mouthing them without a voice helps | [MacLeod and Bodner 2017](https://doi.org/10.1177/0963721417691356), [MacLeod and others 2010](https://doi.org/10.1037/a0018785) |

Chen was read in full, the others as abstracts. Nobody has compared these four ways in one study. An earlier version of this note had a wrong link for Chen.

## Easy to change

1. **5, 4, 3 and 2 coins, and half a patch for a picked line.** Numbers in `behavioral-shaping.yaml`.
2. **A wrong pick is not sent.** The other way, they would answer it, and the talk goes a detour.
3. **Two of four lines fit.** One would be a quiz, and four would be no question.
4. **The key goes back and forth between talking and the quiet way used last.** It could also always open the card.
5. **Irish begins with typing.** One line in `answer-ways.ts` (`misheard`), which holds for any language that is heard that badly.
