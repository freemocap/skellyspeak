# The square: whom do they mean?

- **Status:** Built on 30 December 2026 on top of 5.10.1. The user agreed to the design that evening ("Build it"). Nobody but scripts and helpers has played it.
- **Asked for on 29 December:** "it might be fun if it was like it's a bunch of faces and then the person describes the person and you have to click on the one that they're describing. And if you get it right, you get points. And if
  you don't, it just nixes the person". Asking questions, as in the old sketch, fell away: it is a game for the ear.
- **How it goes** stands in [43](43-mini-games.md#the-square-as-it-is-built), beside the other three games. This note is about the hard part: where the descriptions come from.

## Where the descriptions come from

They have to be true of the face, right in each of the app's languages, sane, and at the learner's level, without lists of words and without rules for single languages. So three parts share the work:

1. **The app chooses.** It throws the crowd, so it knows everything about every face it draws (`native/src/world/square/crowd.rs`, `seen.rs`). It chooses who is meant and one to three things that together are true of nobody else there.
2. **One model writes.** The model that plays the villagers is given those things in plain English and puts them into the language of the town, the way that person would say it (`content/world/square.yaml`, `writing`).
3. **Another one reads.** The small decision model (Jev) is given the line and nothing else. It answers eleven questions: which color of hair was said, what they hold, whether glasses were mentioned at all, and at last whether there is a
   mistake in it. The app works out whom in the crowd that fits. The line is heard only if everything that was to be said was found in it, if it fits the one who is meant and nobody else, and if it is good language. Otherwise nobody ever
   hears it, and that person is not in the crowd.

What is never said: skin, weight, age, beauty. The writer is not given them, and the reader is not asked.

Some things are true and still no good for telling people apart. A cap is a hat in many languages, brown hair is black hair to many people, a hen is a bird. `seen.rs` keeps such pairs apart: whoever has the one is never the only difference to
somebody with the other. These pairs are about things and hold for all languages.

## How good the lines are

Measured on 30 December 2026 with the app's own models, 3,510 lines in 39 languages (Arabic in both kinds that have towns). A helper that is a model has read all of them. **No native speaker has read any.**

| | |
| --- | --- |
| Lines that fit the one who is meant, last run | 738 of 765 |
| Lines that can be heard, without those that may have a mistake in them | 702 of 765 |
| Lines that were heard and point at somebody else | none |
| The picture made wrong on purpose, 41,593 times | 3 lines were still taken; with the rule that everything has to be found, 1 |
| What is turned away because it does not fit | is right most of the time. The reader takes a Danish cup ("kop") for a cap, for example |
| Fewest that can be heard | Malayalam 14 of 20, Macedonian 11 of 15, Arabic of the Levant 15 of 20 |
| A round is whole | Twelve lines are written for eight. Where 14 of 20 can be heard, one round in four is a line or two shorter (worked out, not measured), and with fewer than six it is written once more |
| Slips in the language | about 5 of 100 lines, such as "môjho" for "svojho" in Slovak or a misspelled parrot in Swedish. The question for mistakes finds two of three of those that are known, and 82 of 107 lines in which one letter had been taken out or doubled. Of 100 good lines it turned one away |
| Six words at most at the easiest | 167 of 175, the others seven |

The four ways to begin came in after that run. With them 80 lines were written in eight languages, and 77 of those fit the one who is meant.

What it taught, each found by trying (the drafts are not kept):

- **Ordinary names.** Asked for riddles or for "something to work out", the model writes nonsense.
- **No examples.** They come back in the lines, in every language.
- **Four ways to begin,** told apart one by one: I am looking for, have you seen, where is, and first what can be seen and then the question. Asked only for "some" and "others", the model took turns between two. Lines that name the person last came out odd ("An
  umbrella, black hair and a black shirt, that is my brother").
- **No number of words to reach.** Otherwise lines are filled up with "right here on the square".
- **They have lost sight of somebody.** Without that the model makes up where the person is standing, and that is not true.
- **What is meant for the writer only stands in brackets:** `my cousin (a woman)`. Without them it writes "she is a woman wearing earrings".
- **Colors of hair go by the words for hair.** Otherwise hair is as brown as a table in Russian, Romanian and Bulgarian. But "red hair (ginger)" turned red into blond in the Arabic of the Levant, and plain "red hair" is right in all that were tried.
- **Little freedom (temperature 0.2).** As many lines can be heard as at 0.7, with a third of the slips.
- **The reader gets the line without the marks that only help with reading aloud.** With the short vowels of Arabic over the letters it understood 29 of 60 lines, without them 52. The rule is about what kind of mark it is and not about a language, and
  the line that is shown and spoken keeps them.
- **All lines of one request in one go.** Reading five at once is as good as reading each by itself and four times as fast. Eleven questions for each of four lines are 44 in a request, and 64 may be in one.
- **"It is spoken language, so a sentence may be short."** Without that the question for mistakes turned away three times as many lines that only correct themselves halfway.

## Time and money

| | |
| --- | --- |
| A few lines written | about 3 seconds, 95 of 100 within 6 |
| And read | 0.15 seconds |
| A round of twelve lines | three requests at the same time, 2.0 to 4.8 seconds in the real app, eleven times |
| What a round costs | about 0.3 cents for the two models, and the voices |

It is written while somebody still looks at the door, or at what the round before came to. Up to four rounds are kept ready for as long as the app is open. What each took is in the log (`square_round_prepared`: how long, how many lines were asked for, written and
heard).

## Where it is

| What | Where |
| --- | --- |
| What can be seen of somebody, who is there and what is said | `native/src/world/square/seen.rs`, `crowd.rs` |
| What the models are asked | `content/world/square.yaml`, `native/src/world/square/lines.rs`, `graph.rs` |
| Who is meant by a line | `native/src/world/square/reading.rs` |
| Rounds that are ready | `native/src/world/square/waiting.rs` |
| Rounds that are played, and what they pay | `native/src/world/square/rounds.rs`, save format 97 |
| How many people, how much is said, what it pays | `content/policies/behavioral-shaping.yaml`, `square` |
| The rules of a round, without a screen | `ui/src/features/world/square/calls.ts` |
| The picture | `ui/src/features/world/square/stage*.ts`, `ui/src/features/world/art/{square,passers-by,holding,waving,pigeons}.ts` |

## Not known

- Whether a native speaker would find the lines natural. The worst that would still be heard: somebody who sits with an ice cream though nobody said so (Danish), the English "curly" in Arabic letters, "is eating the ice cream" for holding it (Malayalam), the
  brown of furniture for hair (Belarusian), and slips of grammar in Slovak, Urdu and Bengali. Turned away by now are a scarf around the neck for a headscarf (Vietnamese), "she is gray" (Greek), a parrot that is worn (Macedonian) and "grips a loaf"
  (Hungarian).
- Bread is "roti" in Hindi and Urdu, which is flat, and the picture shows a loaf. A cup is a glass now and then in Thai, Slovak and Arabic.
- The 33 languages that are not in this version yet have not been tried.
