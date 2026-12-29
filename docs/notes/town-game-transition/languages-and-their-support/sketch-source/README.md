# Sources of the sketch, and of its data

- **Status:** Throwaway, 2026-12-25. Not part of the app, not checked by its tools, and not a model for its code. What it is a sketch of is in
  [the design](../../16-languages-and-their-support.md).
- **What is meant to stay** is [languages.json](../languages.json), with the facts about each language. Since 2026-12-28 it no longer says how far a language is supported, and the results of our own test
  are gone from it: nothing that we have measured counts. The table and the section below tell how it was.

`node ../../answering-without-a-microphone/sketch-source/build.mjs .` writes [try-it.html](../try-it.html), one page that needs nothing else but a connection for the
paragraphs from Wikipedia. It takes esbuild like [the other sketch](../../answering-without-a-microphone/sketch-source/README.md), and its look and signs.

| File | What is in it |
| --- | --- |
| `data.ts` | What a language is made of, the four levels, the order |
| `words.ts` | The sentences that the facts are turned into |
| `map.ts` | The land, how far a language reaches, and the colors: by language, or by support |
| `main.ts` | The list, the map of all, a language's page, Wikipedia |
| `page.html` | How it looks |

To begin somewhere else, add to the address: `?language=yo`, `?level=partial`, `?sort=people`, `?find=mayan`, `?colors=support`, `?wikipedia=es`.

## Where the data is from

Read on 2026-12-25.

| In `languages.json` | From | License |
| --- | --- | --- |
| `hears` | [Scribe's classes](https://elevenlabs.io/docs/overview/capabilities/speech-to-text), and the figures in [Whisper's own chart](https://github.com/openai/whisper#available-models-and-languages) for large-v3 (FLEURS; Common Voice for Basque, Albanian and Cantonese). `error` is the upper end of a class, or the figure | Lists of facts |
| `speaks` | [Eleven v4 and v3](https://elevenlabs.io/docs/overview/models) | Lists of facts |
| `writes`: `listed` | [Google's list for its general-use Gemini models](https://firebase.google.com/docs/ai-logic/models) | Lists of facts |
| `writes`: `understood`, `writes`, `n` | Our own test, below. `close` marks who was within four points of a line or had fewer than eight sentences | Ours |
| `facts` | [World Atlas of Language Structures](https://wals.info), by number of the feature. Those without a number, and those with `_from`, are from Wikidata. For 50 languages Wikidata names no entry there or an almost empty one, so the best described variety was chosen by hand; `as` says which | CC BY 4.0, Wikidata CC0 |
| `family`, `kin`, `grammar` | [Glottolog](https://glottolog.org). `kin` are those on the map with which it shares the smallest group, if that has no more than 15 | CC BY 4.0 |
| `speakers`, `script`, `names`, `wikipedia` | [Wikidata](https://www.wikidata.org). First language, the newest year | CC0 |
| `homes`, `map` | `content/world/tongues.yaml` and `land.ts` on the branch `procedural-world` | Ours |
| `app` | `content/languages/` | Ours |

Every language has an article in English at least, so `wikipedia.en` is always there. All 354 were asked for on Wikipedia and exist.

Twenty names stand for a whole group of dialects, like Mixtec, Senufo or "Bosnian, Croatian, Serbian". They have the article and the speakers of the group, and the grammar of
the dialect that is described best.

Six languages have a code in `tongues.yaml` that belongs to another one. Their facts were looked up by hand, and `code_should_be` has the right code.

## The test

`google/gemini-3-flash-preview` through the project's local server, temperature 0, eight to ten sentences at a time.

- **Reading:** "You translate from {language} into English. Say plainly what each sentence says. If you do not know a word, translate what you do understand; never explain."
- **Writing:** "You translate from English into {language}, written in the {script} script. Write it the way people who speak it write it; never explain."
- **Meaning,** asked of `typesafe/jev-1.13` for each sentence: "Does the translation say what the original says?" Same counts one, partly a half.
- **Closeness:** chrF, pieces of one to six letters, recall counted twice, as sacreBLEU does it.
- **Sentences:** [FLORES-200](https://huggingface.co/datasets/mteb/flores) (professional translators, the same 8 to 32 for each language), [SMOL](https://huggingface.co/datasets/google/smol)
  (the same 8 to 16), [Tatoeba](https://tatoeba.org) (5 to 20 by people who speak the language). None of them is kept here.
- **Not whole:** some of the languages near the line were asked fewer sentences than others.
