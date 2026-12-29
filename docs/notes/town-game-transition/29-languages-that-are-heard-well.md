# Languages that are heard well

- **Status:** Implemented on 27 December 2026, late in the evening. 39 languages have villages, 27 of them since that evening.
- **Follows:** [16](16-languages-and-their-support.md), whose step E this is.
- **Asked for:** "Add a bunch of new languages", the main European ones, "particularly hitting all the ones that are well supported by our tech stack".

## Decided

- **A language gets villages when at most 5 of 100 words come out wrong,** by the figures that the makers of the speech recognition publish
  (`content/speech/speech-routing.yaml`), and when it is spoken, read and written as well. Thai (8.4) and Cantonese (10) came along, because they had
  everything else already. Irish stays closed: every second word may be wrong.
- **Whoever hears a language best is asked.** Whisper was asked first wherever it lists a language, also for Bengali, where half of the words come out wrong. Now
  Scribe is asked wherever it is published to be wrong at most half as often: Bengali, Greek, Malayalam, Danish, Hungarian, Czech, Bulgarian, Macedonian,
  Belarusian, Estonian, Galician, and Bosnian, Croatian, Serbian. The same rule holds for every language, and a figure that nobody publishes counts as bad
  (`hears_far_better` in `native/src/configuration/speech.rs`). Since 2026-12-28 a test that had both services goes before the makers' figures, and ten words in a hundred less are
  enough: Arabic, Hindi and Catalan are asked of Scribe as well. See "Who measured it" in [16](16-languages-and-their-support.md).
- **Bosnian, Croatian and Serbian are one language with three varieties** in the app, as on the map. Which one people speak goes by the nearest region.

## Built

| What | Languages |
| --- | --- |
| In the app before, now with villages | Italian, Turkish, Greek, Ukrainian, Vietnamese, Japanese, Korean, Thai, Malayalam, Cantonese |
| New | Polish, Czech, Slovak, Bosnian/Croatian/Serbian, Dutch, Swedish, Norwegian, Danish, Romanian, Catalan, Galician, Hungarian, Finnish, Estonian, Bulgarian, Macedonian, Belarusian |
| Chosen and not written yet | Icelandic, Malay, Latvian, Kannada |

- Every new one has what the others have: its file with writing, a partner and phrases to practice, eight assessments, eight guides in English and Cantonese, the
  175 lines of the phrasebook, a region with seven people, what they tell about home, music of its own, and its sources in `references.bib`.
- **What a thing is called where somebody asks for it** can differ from its usual name: "Poproszę konewkę", but "Konewka dla ciebie". `asked` in the phrasebook has
  those forms, for Polish, Czech, Slovak, Ukrainian, Russian and Bosnian/Croatian/Serbian. Russian had it wrong before.
- **The opening shows twelve languages,** the ones that most people speak. The others come with "More languages", in a list that scrolls.
- **Several threads read the content at the start,** because there is almost twice as much of it now (`native/src/configuration/{loading.rs,authoring/validation.rs}`).

## Checked

- Everything was written by an AI, each language by one author, who read their sentences a second time. **No speaker has read any of it,** and every file says so
  (`needs_review`). No second author has read it either.
- Which language is spoken in 23 capitals and other cities is a test (`people_in_a_city_speak_what_is_spoken_there`).
- Not tried: a talk with the real AI in any of the new languages, and speech recognition with a recording.

## Open

- What the authors were unsure of: the words for the brambles in the Slavic languages, `daszek` for an awning in Polish, "Do you drink coffee?" in Czech and Slovak in place
  of "Do you like coffee?", which depends on who is asked, and whether Serbian speech comes back in Cyrillic.
- The labels of what to talk about have no varieties, so they are Croatian for all three.
