# Answers before the story, and no name out of nowhere

- **Status:** Implemented on 27 December 2026, in the evening. Not in a release yet. Heard with the real AI in Spanish only, for 15 cents.
- **Follows:** [27](27-sound-without-static.md). It puts right what [26](26-talks-that-go-on.md) says about what a message can be.
- **Asked for:** find out why Macarena in Prague gave her name when she was asked for her work, and once more after that had been explained to her, and why Manuel
  gave his as his second message. Repair it.

## Where it came from

The exact instructions of both talks are in the played save. The AI was asked the same again, and said the same again.

| Heard | Cause |
| --- | --- |
| "No, I am Macarena", asked whether she had a certain job | Three things together. She was told that her job was "A clockkeeper who dusts the skeleton on the clock (runs the village's welcome center)": somebody whom Prague is known for, in front of her own job. The app shows only the second. At absolute zero she had the words of a first day and "two to four words" for an answer. After "No" there was only her name left |
| The same once more, after an explanation | Whoever says that they have not been understood was heard as not having understood. The app then looks whether the villager has said the same again. Her answer had enough letters in common with the message before, so it counted as that, although she had gone on, and she asked the same question twice |
| "I am Manuel" as the second message | It was written there. All 42 scenes that begin with somebody stuck had "Tell them your name" as the first thing of their second message, whatever they had been told |
| "I don't understand" was answered with the next thing of the story, four times out of four in the save | The next line stood in the instructions first, and what else the message could be came after it. A small model that has read its next line says it |

## Decided

- **The answer comes before the story,** in the message and in the instructions.
- **An answer is a sentence that says what is so.** At absolute zero too it may use the words that the learner has just used and those for the villager's own work.
- **A name comes with a hello, or with asking for the learner's.** Whoever wants to know it asks, and is told.
- **A villager has one job,** the one that the learner is shown.
- **What is to be said again is quoted,** and the name is left out of the quote.
- **Somebody has said the same again if their question has come back.** That two messages are about the same things is not enough.

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| Answers first | One numbered list of all that the message can be at that moment, in the order in which the app decides between them: a goodbye, a wish from the shelf, something shown, not understanding, no choice yet, anything else. Then how to answer. Then the next line, with "After your answer" right before it. Whoever speaks first gets none of that | `choose`, `anything_else`, `answer`, `now` and `in_short` in `content/prompts/conversation/visit.yaml`, `Next::answering` in `native/src/conversations/visit_prompt.rs` |
| The same again | The last message is quoted, without the sentences that have the villager's name in them | `again` in `visit.yaml`, `last_words` in `native/src/world/visits.rs`, `without_name` in `said.rs` |
| One job | Whom a city is known for stays on its card, and is no longer part of the guide. Whoever is in a save with both jobs loses the wrong one as soon as they are met again. What the learner has written about somebody stays | `details` and `one_job` in `native/src/world/villagers.rs` |
| No name out of nowhere | It is gone from 18 stories and 24 scenes on the way. Ten lines in the fewest words are new, and each says what is wrong: "The bus cannot come. Can you help me?" The app refuses a scene that has a name anywhere else (`name_out_of_nowhere`) | `content/world/{stories,wild}.yaml`, `native/src/configuration/first_words.rs` |
| Said again, or gone on | Most of the message or of its question has to come back, or a good part of both | `native/src/world/repeats.rs` |

## What the wordings taught

Eight rounds with the AI. What went wrong on the way is worth keeping:

- "After your answer" has to stand **right before the line**. Told only further up, the AI left the answer out.
- With "I am Macarena" in the quote of what she had said, the name came back, also as the answer to her work.
- A bad example ("never say 'No, I am Ana'") kept the AI from giving its name when it **was** asked for it. A good one ("No, I make bread") does no harm.
- With only the question quoted and not the whole message, the AI went on with the story in place of asking again.
- "Two to four words" for an answer is not short, it is empty.

## Measured

| | Before | Now |
| --- | --- | --- |
| Seven recorded situations in Spanish, asked again: answers that fit | 1 of 21 | Above absolute zero 8 of 8, with the wording that is in the app |
| Asked for her work at absolute zero | 0 of 3 | 2 of 2 |
| Manuel's second message, without his name | 0 of 3 | 6 of 6, with his new line and three wordings of the rest |
| 64 answers from this test that had gone on: taken for the same again | 36 | 6 |
| 759 messages from the recorded talks, where nobody had asked for anything again: taken for the same again | 112 | 52 |
| 22 answers from this test that did say it again: found | 22 | 22 |

The last three were worked out from messages that were there already, and cost nothing.

## Checked

- Six tests are new, for the order of the instructions, the job, the names, the quote, and what counts as said again. The four that could be run before the change
  were seen to fail.
- What the app puts together was compared with what the AI had been asked, letter by letter.
- On a copy of the played save: 12 guides had two jobs, all 12 have their own after it, and nobody else was changed.
- The real app on Windows, under a name of its own, on a copy of the played save and with a made-up AI: both villagers were met again and answered. Her job was right
  in the save after that. What the app asked for had the list first, the last message without his name in it, how to answer, and then the next line.
- Core: 1,342 passed, 0 failed, 13 left out. Interface: 3,508 passed. Clippy, content, schemas, contracts, build and the fast check pass.
- Not tried: a phone, macOS, Linux.

## Open

- **At absolute zero the last wording has not been heard as it is.** It is put together from two that have: how to answer from one, and how to say it again from the
  other.
- **Only Spanish was heard.** The instructions are the same for every language, and the names were taken out for all of them.
- No whole talk was played with the real AI since then. Single answers were, and the app was tried with a made-up one.
- The highest step of what a message asks for, `ask.reason`, turns "How can you help me?" into odd questions now and then, such as why somebody is tired.
