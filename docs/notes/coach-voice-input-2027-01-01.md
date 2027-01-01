# Speaking to the coach

1 January 2027. Asked for: a microphone in "Ask the coach" and in the box under a message's feedback where context can be added. Both could only be typed into.

Status: built, with tests. Tried in the real app on Windows with made voices, through the project's own local server: a question asked aloud and answered, a note said and the message checked again. The words are there 0.4 to 0.8 s after the microphone is stopped. Not yet tried on a phone, nor by somebody's own voice.

## Why it was not only a button

The transcription service knew two kinds of recordings: a message to a partner and a card of Practice. Both are heard in the language that is practised. The coach is asked in the language that it explains in, with words of the other one here and there. Recorded as a message, such a question comes back translated:

| Said | Written down |
|---|---|
| Why is it tengo hambre and not estoy hambre? | ¿Por qué es que tengo hambre y no estoy hambre? |
| How do I say that I am tired and want to go home? | ¿Cómo puedo decir que estoy cansada y quiero irme a casa? |

## Measured

The project's own local server, 67 questions asked in English, Spanish, German, French, Portuguese, Arabic, Chinese and Hindi about each other and about Japanese, Korean and Russian, made voices, one take each. No learner's recording was used. "Whole" means that at least 80 to 85 of 100 letters of the question came through, "quoted words" that those of the other language were written as they are.

| What the recognizer was told | Whole questions | Quoted words |
|---|---|---|
| `whisper-large-v3`, the language that is practised (21 questions) | 9 of 21 | 28 of 29 |
| `whisper-large-v3`, the language of the coach | 55 of 67 | 57 of 82 |
| The same, and the words of the last message beforehand | 55 of 67 | 62 of 82 |
| `scribe_v2`, the language of the coach | 55 of 67 | 55 of 82 |

Most of what is missing are single words of another script in Latin letters, such as "Shukran" or "Mujhe", which the coach can read. Telling the words beforehand puts five more of them right, and twice it turned a German question into Spanish or English, with the words that were asked about. So the coach's recordings are told the language and nothing else. Which model hears them is decided as everywhere, by that language.

## How it is built

- `RecordingOwner::Coach(conversation)` in `native/src/speech/recording/owner.rs`. It answers the same questions as the other two: where the receipt belongs (the conversation), whether it is still there, and in which language it is heard. Recording, retry, receipts and the phone's microphone are the same code for all of them. No change to saves or to the server.
- The sound of a message stays in memory until something else is said, so that it can be looked at. A question to the coach is not looked at and does not take its place.
- `ui/src/components/media/VoiceField.tsx` is a box to write in with a microphone beside it. It knows nothing of the coach. The next box that is to be spoken into needs this and an owner.
- There is one microphone. While one recorder has it, the others wait, and nobody reads anything aloud. The shortcut of the microphone goes to the box that is written in or spoken into.
- A question goes off at once where Auto-send is on, as a message does. What a message was meant to say stays in its box until "Reassess with context" is pressed.
- The microphone is let go of when the coach is folded away, closed or turned to Progress.

## Found on the way

- "Reassess with context" was always refused on a server of one's own that needs no key, whether the note was typed or said: the step was given no key, and that was taken for a missing one. Retrying word meanings had the same fault. Both are corrected (`given()` in `graph_runtime/help.rs`), and a refusal now says in its details at which step it happened.
- A microphone that failed inside the feedback of a failed message would have offered to retry that message. `MicrophoneFailure` offers Retry for its own recording only.

## Open

- People who mix languages within a word, or speak haltingly: not measured.
- The message board still borrows a conversation with a villager to be spoken into (`BoardComposer.tsx`), so it has no microphone in a language without one. An owner of its own would end that; it needs a change to the table of receipts.
