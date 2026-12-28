# Languages and their support

- **Status:** [Step A](#in-which-steps), the levels, is in `main` since 2026-12-25 (`87e51d7f`), after 5.1.0.
  Everything else is a proposal, and the browser waits: "support levels. The language browser waits". The lists were read and the test was made on that day.
- **Try it:** [try-it.html](languages-and-their-support/try-it.html), a sketch of a browser for all 354 languages of the planned map, with real data. A throwaway;
  its [sources](languages-and-their-support/sketch-source/README.md) are beside it.
- **The data:** [languages.json](languages-and-their-support/languages.json), one line for each language: its level, why, and what is known about it.
- **Builds on:** the languages of the planned map (`content/world/tongues.yaml`, branch `procedural-world`), the speech lists
  (`content/speech/speech-routing.yaml`), and the dialog "Languages" (`ui/src/features/languages/`). Goes with
  [answering without a microphone](14-answering-without-a-microphone.md).

## What was asked for

1. All languages sorted by how far they are supported, "official about the support level".
2. They all stay on the map.
3. A browser for what is known about a language: a link to Wikipedia and something from it, "textbook-y sort of stuff about the language and its grammar",
   and what the app already has.
4. Always the link to the language's Wikipedia page, "just as part of the standard information".
5. After looking at the browser: a map that shows languages, with a toggle for support. "How it is put together" made no sense. What Wikipedia says belongs higher up. Hindi's map was
   too close to see anything. All of this is in the sketch now.

## In short

**Four levels. They are worked out from the services' own lists and a test, and nobody types one in by hand.**

| Level | Hears you | Speaks | Reads and writes | What it means | Languages |
| --- | --- | --- | --- | --- | --- |
| **Full** | Yes | Yes | Yes | People talk, and you answer in all four ways | 73 |
| **Partial** | One of the two | | Yes | Today always the same half: people talk, you type, build or pick | 31 |
| **Text only** | No | No | Yes | You write to each other | 66 |
| **Unsupported** | – | – | No | On the map, with its page. People greet you in it and go on in another language | 184 |

- **On 79% of the land** at least one language with full support is spoken, on 11% none that is supported.
- **The ways without a microphone are what the middle needs.** All 31 of "partial" have a voice and no ear. With the 66 of "text only" that makes 97
  languages that can be played because one can type, build and pick.
- **Of the 21 the app teaches 20 are "full".** Irish is "partial": it is heard too poorly.
- **53 languages have full support and nothing written for them:** Bengali, Punjabi, Marathi, Telugu, Malay, Tamil, Urdu, Javanese, Gujarati and so on. That is
  the queue.

## How a level is worked out

| Question | Who says so | It counts when |
| --- | --- | --- |
| Does it hear? | ElevenLabs for Scribe, OpenAI for Whisper, both with figures for each language | At most 25 of 100 words come out wrong |
| Does it speak? | ElevenLabs, for Eleven v4 and v3 | It is on the list |
| Does it read and write? | Google, for its Gemini models. One of them plays the villagers | It is on the list, or it passes our own test |

**Reading and writing comes first.** A voice is no use where the AI does not know the language. That holds back 11 languages that have a voice, Tigrinya, Ewe,
Wolof and Kashmiri among them.

**Why not everything on a list?** Because 20 languages are listed as heard although more than one word in four comes out wrong. If they counted, 14 would
rise to "full" (Irish, Yoruba, Amharic, Zulu, Khmer …) and five to "partial". It is one number in a file. For another 17 no figure is published, and they
do not count either.

### Our own test

Google lists 104 of the 354. For the others nobody says anything, so the model that plays the villagers was tried on sentences that people had translated.

- **Reading:** it puts them into English without seeing the English. A second model, Jev, compares the meaning.
- **Writing:** it puts the English into the language. What it writes is compared, letter by letter, with what the human translator wrote (chrF, 0 to 100).
- **To compare with:** 103 languages that Google does list got the same sentences.
- **The line:** 70 of 100 sentences understood, and 35 for the writing. That is where the weakest listed languages are. Of the 103 only Yoruba and Krio were
  understood worse, and only Krio, Meitei, Mandarin and Korean written worse, the last two by one point.

| | Languages |
| --- | --- |
| Passed | 65: Turkmen, Tatar, Faroese, Kinyarwanda, Luganda, Guaraní, Navajo, Tongan … |
| Did not | 58: Oromo, Quechua, Akan, Wolof, Bambara, Kashmiri … |
| No sentences to test with, or fewer than five | 126. All but one of Central America's own languages are here or in the row above |

The sentences come from FLORES-200, from Google's SMOL and from Tatoeba, 3,865 in all, between 5 and 50 for each language. All of it cost 94 cents.

**What the test does not show:** how well the AI hears a learner's mistakes, and what a speaker would say to its sentences. Nobody who speaks one of them has read
any. The model may have met the sentences before, the listed languages just as well. Twenty-five were close to the line, and are marked in the data (`close`).

## What is in the app

- **Every language of the app has a level,** worked out when the app starts and written down nowhere: `native/src/configuration/support.rs`, from
  `content/speech/speech-routing.yaml` (the makers' lists and figures, and the day they were read) and `content/policies/language-support.yaml` (who
  reads and writes what, and the three limits).
- **"Languages" shows it** in a line for each language: "Full support · The app hears you well: about 3 of 100 words come out wrong. It reads aloud."
- **It decides which ways to answer are open** ([14](14-answering-without-a-microphone.md)). Where nobody hears a language, saying is closed.
- **Irish is open and not the default.** It is heard, but more than one word in four comes out wrong. So it is "partial", saying it stays possible, and whoever has not
  chosen begins by typing.
- **The lists of voices are the official ones** (finding 1 below). Irish is read aloud by Eleven v4 Turbo now, which lists it, and no longer by v3.

- **The page of a language shows only what the makers publish,** since 2026-12-27, with an **i** right beside each figure that leads to the maker's page. Where nobody publishes
  anything it says "Not listed". Before that it showed the share of our own test wherever no maker lists a language, for up to 124 of them and out of 5 to 42 sentences: for Aymara 31 %
  out of 8, with a link to our own repository. That is no source. The test still helps to decide what is open in the app, and nothing more.

## What this shows about the app today

| | Finding | What to do |
| --- | --- | --- |
| 1 | **The list of voices was out of date.** The app knew 93 languages, ElevenLabs lists 129 | Done. 37 are new for v4, Irish among them |
| 2 | **It may ask the wrong ear.** Whisper is asked first wherever it lists a language. For 9 of our 21 the makers' figures say that Scribe is better. The clearest is Malayalam: at most 5 of 100 wrong for Scribe, and no figure at all for Whisper | Done on 2026-12-27: the other ear is asked where it is wrong at most half as often. Scribe costs $0.22 an hour and Whisper $0.11. Not tried with a recording yet |
| 3 | **There is a newer ear,** Scribe v3: 27% fewer wrong words over 102 languages, and better in every one | Look up its price, and try it on the recorded talks |
| 4 | **Six codes on the map belong to another language:** `yol`, `emb`, `yab`, `fur`, `dog`, `den` | Yolŋu `djr`, Emberá `emp`, Yanomami `guu`, Fur `fvr`, Dogon `dts`, Dene `chp` |
| 5 | **Ten languages have a voice and are not on the map:** Asturian, Betawi, Bhili, Dogri, Jamaican Creole, Kamba, Luhya, Makasar, Sasak, Zaza | Add them |

Makers measure with people who read aloud in their first language. A learner is heard worse.

## In which order

1. By level.
2. Within a level, what the app has written for it: villages, guides, nothing.
3. Then by how many people speak it.

The same order says what is written next. It is only about services and texts, not about what a language is worth: on the page it says "unsupported" of
the app and never of the language.

## The browser

Not built. "Languages" in the app stays where it is and grows from 21 to all of them. It opens from the menu, from a language on the map's card, and from the welcome center.

**The first page is a map with a toggle.** Colored by languages, each with its name in its own writing, it shows who speaks what. Colored by support it shows where the app
works. The four levels stand below it, and pressing one leaves only its languages lit.

**A language's page** begins with its name, its level, a map of where it is spoken, wide enough to recognize the part of the world, and what Wikipedia says beside it. Then come
"At a glance", "What works in the app", "What is different from English", and the first phrases.

| On a language's page | From | Known for |
| --- | --- | --- |
| Level, and why | Worked out | 354 |
| Where it is spoken, without borders | The map's own list | 354 |
| Written in | Its own name, Wikidata | 354 |
| **Link to its Wikipedia article,** in the learner's language or else in English | Wikidata | 354 |
| Family, and its closest relatives on the map | [Glottolog](https://glottolog.org) | 352 and 295 |
| Speakers | [Wikidata](https://www.wikidata.org) | 316 |
| The longest book about it | Glottolog | 297 |
| **What is different from English:** at most eight plain sentences about whatever is not the same, with an example each: "The verb comes last", "There is no 'the' and no 'a'" | [World Atlas of Language Structures](https://wals.info), Wikidata | 296 |
| What the app has written: greeting, guides, one example from each | `content/languages/` | 21 |
| First paragraph and headings of the article | Wikipedia, live | 354 |

- **The first four are always there,** and the link to Wikipedia is one of them: "just as part of the standard information". It stands under "At a glance", is part of the data and
  so works without waiting for anything, and belongs on the map's card as well. A language without it is not finished, and the check below says so.
- **Only what is different, and in whole sentences.** A table of features ("Order of subject, object and verb: SOV"), or tiles laid out in that order, say nothing to somebody who has not
  studied languages. In the app it is compared with the language somebody reads explanations in, not always with English.
- **Facts are data, and words are written once.** "The verb comes last" serves every language where that is so. Some forty short sentences are translated into
  the eight languages of the interface, not 354 texts.
- **Wikipedia in the learner's language.** English has an article on all 354, French on 344, Portuguese 327, Spanish 324, German 320, Mandarin 279, Arabic 242 and Cantonese 181. Any language's
  name finds it: "Alemán" and "愛爾蘭" work.
- **Its text is read when the page is opened and not shipped:** it is CC BY-SA, and it changes. Wikipedia then sees from which network somebody asks, and for
  what, so it could also wait for a press. The paragraph comes from
  `/api/rest_v1/page/summary/`, which is made for that. The headings come from `/w/api.php`, which turns away whoever asks often, so a page asks once, remembers the answer
  and can do without them. In the app the request goes through the native side, because the page itself may not call other sites.
- What the dialog has today, script size, romanization, varieties, stays for the 21 and moves below.

## How it fits what exists

| Piece | Where |
| --- | --- |
| The makers' lists and figures, and the day they were read | Built: `content/speech/speech-routing.yaml`, `published_errors` |
| Who reads and writes what: listed, or tested with what result | Built: `content/policies/language-support.yaml` |
| Facts for the page | New: `content/world/language-facts.yaml`, made by a tool from the sources above, with their licenses beside it |
| The level | Built: `native/src/configuration/support.rs`. Worked out when the files are read, never stored in a save, handed to the UI in the contracts (`Language.support`) |
| Which ear is asked | `Catalog::resolve` in `native/src/configuration/speech.rs`: the best figure first, and the learner's own choice before that |
| Which ways are open | Built: `composer/ways/` and `answer-ways.ts`. No ear closes "Say it", and says why |
| The link to Wikipedia | `openExternalLink` in `ui/src/platform/ipc/external-link.ts` opens it in the learner's own browser. `native/capabilities/main.json` lists which addresses may be opened, and Wikipedia's have to be added there. So does the one behind "free software" in the setup: by the code that link does nothing today (not tried) |
| Keeping it right | A new check (`languages:check` is the name of another one already) reads the makers' pages and says what is different, and whether every link still leads to an article. By hand, before a release |

Nothing here is a rule for one language. Everything is a list, a figure or a number.

## In which steps

| Step | What | Done when |
| --- | --- | --- |
| **A** | **Built.** The lists, the figures, the level. No new screens | The levels are those of `languages.json` (compared: all 354 are the same), and no file has a level written in it |
| **B** | The better ear. First a few recordings in Malayalam, Hindi, Greek and Cantonese through both, then Scribe v3 on the recorded talks | Each of the 21 is heard by the one that does it best |
| **C** | The browser in the app | The sketch and the app cannot be told apart, on a phone as well, and each of the 354 has its link |
| **D** | What a level opens: who speaks what on the map, greetings. The closed ways are built | One village in a language with a voice and no ear. "Type", "build" and "pick" from note 14 are there for it |
| **E** | New languages, in the order of the queue. Begun on 2026-12-27 with 17, by how well they are heard: [29](29-languages-that-are-heard-well.md) | Each has what the 21 have |

## What could go wrong

| Risk | What to do |
| --- | --- |
| A maker drops a language. Lingala and Chewa have a voice in v3 and none in v4 | The check before a release. The page says when the level was worked out |
| "Full" sounds like a promise about teaching | It is about hearing, speaking and writing. "In the app" and "not in the app yet" stand beside it |
| The wrong greeting in a language nobody of us knows | Greetings come from people or books, never from the AI |
| Facts are wrong or old | Each has its source on the page |

## Proposed, and easy to change

1. **Hearing counts from 75 of 100 words right** (`hears_with_at_most_wrong` in `language-support.yaml`). With everything that is on a list, "full" has 93 languages instead of 73.
2. **The line for reading and writing** is where Google's weakest are.
3. **Unsupported languages cannot be chosen for learning.** They are for reading about.
4. **Wikipedia is asked when a page is opened.**
