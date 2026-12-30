# Answering without a microphone

- **Status:** Steps A to C are in `main` since 2026-12-25 (`87e51d7f`), after 5.1.0. **Building and the way to change between the four were made anew** later that
  day, on the branch `more-to-build-with`, which is in `main` as well. **How the words look and are handled was made anew once more** on 26 December, after that was
  played. All of that is in releases since 5.3.0. On 29 December [answers to repeat](#answers-to-repeat) came to the ideas of whoever talks or writes; not in a release
  yet. [Step D](#what-is-left) is not built.
- **How it was decided:** [try-it.html](answering-without-a-microphone/try-it.html), a sketch of one visit to the café, was "pretty good as a starting point". A row
  of tabs of its own above the answer was turned down, because it takes up room. The key that stood in its place was played for an evening and was "dumb and ugly and not
  obvious". Building was "only giving me exactly the words necessary to construct a single response", with nothing to turn. So now there are
  [a switch](#a-switch-that-shows-all-four) and [a table full of words](#the-four-ways). About those words: "right now you're just showing flat text of the word plus the
  translation", they should be the app's own words, which open when they are pressed, with "a drag point" to pull them by, and all of it "takes up too much of the screen".
- **Comes from:** "quiet mode" in [the vision](01-vision-and-behavioral-architecture.md), 3.5. Its flag in the save and its block in the policy are still read by nobody.
- **Goes with:** [talks](09-say-it-and-it-happens.md), and `11-difficulty-that-follows-you.md` on `wip/dark-patterns-skelly-speak-a588b1`.

## What was asked for

1. Speaking stays the main way. There have to be others for when somebody cannot talk: one of the main things people have asked for.
2. Four ways: voice, text, putting words together, and multiple choice. They bring different amounts, in this order.
3. Putting together is a small game: words to move about, and pressing one shows its other forms.
4. It opens languages that no speech recognition knows, and makes a language one does not know easier to get into.
5. Like Duolingo in how it teaches, "but it's all stuff made to push forward the conversation".
6. No tabs that are always there: "something like a toggle or something that we could control".
7. After playing it: several things to say and more words than one answer needs, "so that I can have something to choose from", the form and the conjugation of every word
   within reach, and a way to change between the four that anybody sees.

## In short

**One talk, four ways to make your line.** Whatever you make, your skeleton says it, and they answer. There is no quiz, no page of exercises and
no right answer to find: whoever you talk with either understands you or does not.

| Way | What you do | Coins | Thorns |
| --- | --- | --- | --- |
| **Say it** | Aloud, as before | 5 | A patch |
| **Type it** | In your own words | 4 | A patch |
| **Build it** | Choose among two dozen words, turn them to the form you need, and put them in order | 3 | A patch |
| **Pick it** | Find a line that answers, among four | 2, and 1 after a wrong one | Half a patch: it loosens, and the next one lets it go |

It works in the villages and in ordinary chats, on a phone and on a computer, in every language that has talks.

## A switch that shows all four

All four ways lie side by side, the one in use is lit, and one press goes to any other. **It has no row of its own:**

| Where | How it looks |
| --- | --- |
| **On a computer** | In the row where the AI shows what it is doing, which was empty but for that. Sign, name, and the coins it brings |
| **On a phone** | First among the few controls under the answer, with the name under the sign. It stays in that place whichever way is in use. What it brings stands on the big button |

- **"Ways to answer" in the settings of a conversation** decides what is offered. With one way there is no switch.
- **It is remembered on the device,** in `localStorage`, for good: at a desk one talks, and on the train one picks. It is not part of the save, because an older test
  build refuses a save with settings it does not know.
- **Without a microphone,** or where nobody hears the language, saying is closed. Whoever presses it is told why.
- **Where the language is mostly misheard** (Irish), saying is open, but whoever has not chosen begins by typing.
- **The answer is as high as it has to be,** and the talk above keeps its newest message in sight while the answer grows.

## The four ways

**Pick it**

- Four lines. Two answer and lead to different places, so it stays your talk: coffee, or chocolate. The other two are good sentences that answer
  something else, and take up a word that was just used.
- **A wrong one is not sent.** They look puzzled, with a question mark over their head, and the line says what it means and which question it answers. Then you pick again.
- **What only you know is left open.** To "What's your name?" one line is "My name is …": pressing it goes over to typing, with that beginning. The other is something
  anybody could say.
- The words of a line open like the words of any message. The arrow beside it says the line.
- On the easiest level the meaning stands under each line. On the others "What they mean" shows it. Latin letters stand under every line where a language has them.
- There can be fewer than four. The check throws out a wrong line that might be an answer after all.

**Build it**

- **About 25 words for this very moment,** many more than any one answer needs: short answers, doing, things, how and when, little words. They stay there
  however often they are used. On a phone the color of their edge keeps them together, and there are no names beside them.
- **Each of them is a word like any other in the app** (`SavedGlossText`). Pressed, it opens and shows what it means, how it sounds, all of its forms and the way into the
  line. A mouse that rests on it gets the meaning alone, and nothing is in its way.
- **Beside each word is a grip of six dots.** Pressed, the word goes into the line, or out of it again. Pulled, it goes where one wants it, also with a finger.
- **It is small.** Three rows of words are in sight, and the rest is a short way down. On a phone of 390 by 844 the whole answer takes 281 pixels; it took about 500.
  What takes room is a switch beside the words, and the device remembers it: **Meanings** under every word, **Letters** for how it is read, **Ideas**, and **More** words at once.
- **Every form of every word.** They are in the card of the word, with what each of them means: *quiero* I want,
  *quieres* you want, *quiere* he, she wants. One press turns it. Verbs also have **Before** and **Later**. "Forms" are whatever the language has: persons in
  Spanish, genders and joined articles in Arabic, all the articles in German, 了 and 会 in Mandarin. A word that never changes says so.
- **Which form a verb lies there in goes by the level.** Somebody who has just begun gets "I want" and can say something right away. Everybody else gets "to want" and has to turn it.
- **Ideas,** in one's own language, for whoever does not know what to say: "With milk, please". They take the place of the words while one looks for one. Pressing one keeps it above the line as something to find the words for, and it
  gets a tick when it is said. Only ideas that these words are enough for are shown. What only you know is left open in them: "My name is …".
- **A blank paper, "Your own word",** for what does not lie there: a name, a place. It goes into the line like any other, and is written on right there.
- **Any line can be sent,** also one nobody thought of. They decide whether they understood, as always.
- **The marks come by themselves.** The last paper of a line turns between saying and asking, *.* and *¿?*. What is said by itself is set off with a pause, which can be taken
  away: "No, quiero pan" and "No quiero pan" are the same words and opposite answers.
- By pressing alone, by dragging, or with the arrow keys. Words are moved in the direction they are written.

**Type it and say it**

- A ready line next to the microphone is there to be read aloud. Pressing it puts it in front of you, and no longer into the message. The small arrow beside it sends it
  without saying it, and then it is a picked line.
- A ready line while typing goes into the message. Sent as it was, it is a picked line. Changed, it is a typed one.

**The same in all four:** errands, the shelf of a shop, what is in the bag, goodbyes, first words and "I don't understand". The answers that are written for a beat
are not shown to somebody who picks or builds, because they have lines made for that very moment.

## Answers to repeat

Asked for on 29 December 2026: a way "to basically just mimic what's happening" in a language one does not speak. Play an answer, then "copy it into the
microphone". **Ideas** said "yes, no, a little bit, and I don't understand", at any moment of any talk. The lines that answer in **Pick it** should be among the ideas of
whoever talks.

- **Ideas begins with whole answers** to what was just said: the lines of **Pick it** without those that answer something else, mostly two. Each has its speaker, its words open
  like any others, and what it means and how it is read stand under it. A press on the speaker and one on the recorder is all it takes: the lines stay in sight while one speaks.
- **They are the same lines.** Whoever goes over to **Pick it** finds them there, and nobody is asked twice.
- **In every chat and at every level.** Until then the key was only there in villages, and above Beginner only for an errand, the bag or a goodbye.
- **They are written while Ideas is open,** after each message, for the same price as in **Pick it**. With Ideas closed nothing is asked for.
- **What was there before is still there,** under them: first "I don't understand", then what the place has, then the short answers. On a phone the last of these have to be scrolled to.
- **Repeating is help.** Whoever says one of these lines, whether or not they put it in front of them first, has used words that were given to them. That counts for nothing in the
  [difficulty](19-difficulty-follows-you.md). Otherwise two repeated sentences would have made the next talks harder in a language somebody does not know at all. The line is
  known again when 70 % of its letters are there, whatever the writing.

**Checked on 29 December:** 4,409 tests of the interface, and each new behavior broken once to see that a test notices. The real app on Windows with a copy of a played save, a
stand-in for the AI and a recording for its microphone: ideas opened in a Norwegian talk, one of them heard and said after without being taken, kept as given and counted for
nothing, and after that a message in own words, which counted.

**Not tried:** a real AI since the change, although the lines are the ones that **Pick it** has had written for four days; a phone.

**Open:** `npm run space:check` finds a talk with open ideas too full. It counts 76 words on a phone where 60 are allowed, and 117 on a desktop where 105 are. There are 48 and 83:
it takes the vowel marks in Arabic for the end of a word. On a desktop the messages have 58 % of the talk, and 60 are theirs, because the answers have a row of their own. The limits
are as they were.

## What a line shows about somebody

A line that was repeated or taken from the ideas counts as with help on both sides of the difficulty.

| | Said | Typed | Built | Picked |
| --- | --- | --- | --- | --- |
| Skill XP | As before | As before | As before | None: the words were ours. It is assessed only when asked for |
| [Difficulty](19-difficulty-follows-you.md), comprehension | Good | Good | Good | Good, or wrong after a line that does not answer |
| Difficulty, speaking | Good, or wrong where nobody can make it out | The same | With help, which counts for nothing | The same |

Every message records how it was made (`way` in `InputEvidence`, and `missed` for a picked one), and so does the ledger of coins. Messages from before have
nothing there and are paid as before.

## Lines written by AI

The model that plays the villagers writes them as soon as the villager's words are there, and only while one of the two ways is in use or Ideas is open. They are kept with the message, so
going back and forth asks nobody twice.

| | To pick from | To build with |
| --- | --- | --- |
| Ready after, half the time | 2.3 seconds, and less than one for the check | The words after 2 to 6 seconds, and their forms 2.5 to 6 seconds later |
| Requests | One, and one to the small decision model | One, and then three at the same time |
| Costs, each time | $0.0012 to $0.0017, and $0.00004 for the check | $0.006 to $0.009 in Spanish, $0.009 to $0.014 in Arabic, with five verbs. There can be six now |

- **Words can be used before their forms are there.** If some of them are lost, "Try again" has only those written, and whatever lies in the line stays.
- **A picked message costs about as much as any other:** 0.7 to 1.1 cents in the recorded talks, lines included. More than half of that is the word help. It
  stays on for picked lines, because there it is needed most. A built one costs nearly twice that.
- **The check.** Jev is asked of each line whether it answers, and is not told which ones should. Among 96 lines that a reader had judged, all that answered had 0.78 or
  more, and the clear ones that did not 0.33 at most. So a line stays what it was written to be unless Jev says otherwise (`enough` in `lines.yaml`: 0.4 and 0.85).
- **What comes back is looked through.** An entry that cannot be read is left out, and so is a form that could not stand where the word stands: "el pan" for *pan*, because the
  article lies there as a word of its own, or an Arabic form with a Latin letter in the middle. With fewer than ten words, or without two verbs, all of it is written anew.

What was learned on the way:

| Finding | What follows |
| --- | --- |
| Asked for a line about thorns in Levantine it wrote "the troubles", and then "the problems around here are getting worse" | The instruction says what the thorns are |
| To "What's your name?" no line answered | What only the learner knows is left open. Nothing is made up about them |
| As a wrong line it offered the bread out of the bag, which can be said at any time | The bag and the wares are named, and such a line is not allowed as a wrong one |
| **Google refuses a schema that counts within something it counts,** with nothing but HTTP 400. In Arabic building never worked | Only the outer lists have limits. The app cuts the rest, and a test keeps it so |
| The fields of an answer are written in the order of the alphabet, because they are sorted on the way | Their names are chosen so that the question a wrong line answers comes before the line |
| Two lines cut into their words left nothing to choose: "Es mañana." and "Es hoy." gave *es, mañana, hoy* | It is asked for words by kind, "and as much again that no answer needs" |
| All forms of five Arabic verbs in one request took up to 20 seconds | First the words, then their forms, in several requests at the same time |
| With a field for every part of a word the answer was twice as long | One text for each: word, reading, meaning, with a stroke between them. None of some 2,500 was badly put |
| "Better singular", "much masculine" | A hint the way one would tell a friend: "tired (a man)", or the article it goes with: "red (la)" |
| *Gustar* came as "I like" for *gusto* | What a language says with more than one word is one entry: *me gusta, te gusta* |
| A verb was named by its dictionary form and lost its forms | It is also found by the forms it has |
| With five verbs at most, up to three of the four ideas could not be put together, and were not shown | There is room for six verbs and seven little words, and the words of the ideas come first. Then all four could, in five moments out of five |
| The second thing a villager said was "What's your name?", and no name lay there to build with | The blank paper, and an idea that leaves the name open |

The first try, 24 moments in four languages, is in [what the AI wrote](answering-without-a-microphone/what-the-ai-wrote.md). It was weakest in Irish, where four of 24 lines
had a fault. Four whole boxes of words, as they came, are in [words to build with](answering-without-a-microphone/words-to-build-with.md).

## Where it is

| Piece | Where |
| --- | --- |
| The switch, picking, building, answers to repeat (`AnswerIdeas`) | `ui/src/features/conversation/composer/ways/`, and their rules in `ui/src/domain/conversation/` (`answer-ways`, `building`, `answer-lines`, `repeated`) |
| What was chosen, and how the words lie there | `ui/src/state/settings/{answer-ways,build-view}.ts` |
| The same in the guide and in the tour | `ui/tools/docs-demo/ChatExample.tsx` with fixed lines, `ui/src/app/tour/demo/ChatDemo.tsx` |
| The instructions, the limits of the check | `content/prompts/conversation/lines.yaml` |
| Writing and checking | `native/src/learning/coaching/answer_lines/`: `picks/`, `words/` and `graph/`, four operations in two graphs with a run of their own, asked for by the action `requestAnswerLines` |
| Coins, half patches | `coins_per_message` and `picked_lines_per_patch` in `content/policies/behavioral-shaping.yaml`, read by `earnings.rs` and `thorns.rs` |

The format of the save is still 80. What is new in it is optional (`linesToPick`, `wordsToBuild`; the `linesToBuild` of the first version is no longer read), and what 5.1.0 was made from (`4d7a19cb`) opens a save again that has quiet messages in it, and goes on with their talk (tried).
A save with messages that were built in the first version opens as before (tried on a copy).

## What was tested

- **By tests:** some sixty new ones for this, and all the others. Two talks without a word aloud, `cafe-quiet` and `square-quiet-arabic`, five messages each, go through
  the whole native side. They were held with a live AI, in Spanish and in Arabic, and recorded.
- **In the real app,** with a workspace of its own, and with the answers of those two talks given back instead of an AI: both villages, an ordinary chat, a miss, Latin letters
  under lines and tiles, an AI that refuses, starting again, and windows down to 360 by 540. That found a fault, which is repaired: the newest message slid out of sight when
  the answer below it grew in the moment it arrived.
- **Building was made anew** after that. Words and forms were tried on the real AI in Spanish, Levantine, German and Mandarin, 35 boxes at two levels, and two recorded talks now build their
  lines out of them. In the real app with the real AI four messages were built, three in Spanish and one in Levantine, one of them with a name on the blank paper: "Hola, Ana." The screens were looked at from 360 by 640 to 1480 by 900, light and dark, from left to right and from right to left.
- **Not tested:** a live AI in other languages than these, and the check with Jev 1.16. The limits were measured with 1.13, and the hosted server uses the newer one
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
4. **How many words there are.** Four to seven of a kind (`VERBS`, `WORDS` and the others in `words/mod.rs`).
5. **Irish begins with typing.** One line in `answer-ways.ts` (`misheard`), which holds for any language that is heard that badly.
