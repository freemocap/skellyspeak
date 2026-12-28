# The recorder keeps its room

- **Status:** Decisions and implemented behavior, 2026-12-27. Not in a release yet. What stays in the recorder once a message is sent is decided anew in
  [25](25-talks-that-make-sense-and-panels-with-room.md): nothing.
- **Follows:** [23](23-a-calmer-map-and-talks-that-name-their-thing.md), which the user played that morning.
- **Asked for:** the picture of what one says as large as it was, and suggestions only for whoever asks for them. No punishment for looking something up, and a way to set how fast
  the difficulty reacts. A source right beside every figure, and real examples of what is different in a language. The globe at twice the resolution. No pictures for weather. Plain
  names: "City names", "Adaptive".

## Why the picture had gone

Whoever speaks looks at the recorder: the line shows that they are heard, and the spectrogram under it how it sounds. In the release that picture is 72 px high in a village and
88 px in Chat. The pass on density ([20](20-less-on-the-screen.md)) made it a strip of 36 px, which was only there during a recording, and put suggestions in the room above it.

Every check passed. They counted words, rows and how much of a talk its messages have, and nothing said what the recorder is for. So the part that mattered most gave way first.

**A pass that takes things away has to know first what each screen is for, and guard that before anything else.**

## Decided

- **The picture of what is said has the whole face of the recorder,** at rest and during a recording, and nothing is ever put in its place. It is never made lower to win room.
- **Suggestions are closed until somebody opens them.**
- **Asking for help never costs anything.** The difficulty changes rarely, between talks and never in one, and nothing about it stands in the chat.
- **A figure has its source right beside it,** and the source is whoever measured it. Our own repository is no source for a figure about the world.
- **What is different about a language is shown in the language.** Where there is no example there is no remark, and nobody is asked to add one.
- **Weather has no pictures.** There are clouds as a satellite has seen them, and light in them.
- **Things have the name that everybody uses for them.**

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| The recorder | The waveform over the spectrogram in 88 px at least, on a phone as well, and 77 to 86 % of the width. Its upper edge can be dragged to 640 px. At rest it shows the last recording. The controls are one row under it, and nothing moves when a recording begins | `ui/src/components/media/VoicePanel.tsx`, `LiveRecording.tsx` |
| Suggestions | A key "Ideas" in that row. Opened, they lie above the answer, over the room of the messages, and the switches for meanings and letters stand beside the key. The device remembers it. Only the sentence for an errand is there without asking | `ui/src/features/world/talk/TalkLines.tsx` |
| Difficulty | Whole talks count, two in a row make a step, and "Speed" makes that three or one. See [19](19-difficulty-follows-you.md) | `native/src/learning/learner/pacing/` |
| Figures about a language | Only what OpenAI, ElevenLabs and Google publish, with an **i** beside each that leads to their page. Otherwise "Not listed" | `ui/src/features/world/overland/LanguagePage.tsx`, `ui/src/domain/links.ts` |
| What is different | A remark needs an example. 981 of them in 217 of the 354 languages, checked twice by others than their author; whatever could not be confirmed was taken out, and the page of the others leaves the part out | `ui/tools/language-examples.yaml`, `overland/Differences.tsx` |
| The globe | Half as large pixels on the same screen, up to half a million of them | `ui/src/features/world/overland/globe-painter.ts` |
| Weather | The pictures of storms are gone, with the request to NASA's EONET. Lightning stays light in the clouds. Where the clock is turned it goes out, and its switch sets the clock back to now | `overland/weather-painter.ts`, `native/src/world/weather.rs`, `ui/src/state/world/sky.ts` |

**Half a million pixels in time.** Four times as many pixels would have taken four times as long. Three things make up for it:

1. While nothing moves, only what moves by itself is painted again: the golden line, the light in the clouds and the stars.
2. While the globe turns or comes closer, each picture has one half of the pixels anew, like the squares of one color on a chessboard, and the next one the other half.
3. Everything about a cell of the land lies in a single number, because fetching it piece by piece from memory took longer than all of the painting.

With pixels that small, other things showed, and were made finer as well: clouds pass into each other, and end softly at the ice and in the polar night, the shallow sea around an island
is round and no longer an octagon (`offshoreOf()`, `land.png` written anew), letters and curls of the brambles have twice the detail, and a place has the same picture on the globe as
on the map.

## What guards it

- `npm run space:check` measures the picture in three screens: at rest, with suggestions open and during a recording. Lower than 88 px, or with less than 72 % of the width, is a
  fault. For that the preview has a microphone that hears a real recording (`ui/tests/fixtures/microphone.ts`).
- "Space" in [ui/README.md](../../../ui/README.md) says so for whoever changes a screen.
- A test holds that every maker's page is an address outside of this project, and another that no page of a language shows a remark without an example.
- The core has a test that nobody is put back for asking for help, and one that nothing moves in the middle of a talk.

## Checked

- On 2026-12-27 `space:check` on a phone (390 × 844): the picture 88 px high at rest, with suggestions and during a recording, the messages with 76 % of the talk. On a small one
  (360 × 780, German and Arabic) 74 %, on a desktop 75 %.
- On the final state: 1,282 tests of the core and 3,334 of the interface passed, Clippy, the fast check, the build and `space:check` are clean.
- The globe, 800 by 500 pixels, on a busy desktop: 8 to 25 ms for a picture while it turns, by how close one is, and under 1 ms while it stands still. Before, with a quarter of the
  pixels, it was 6 to 13 ms for every picture, moving or not. Asleep after 5 seconds on the ground, 8 pictures a second on the globe while there is lightning.
- 110 talks with the real AI, in all twelve languages, for 47 cents. The first 48 showed three kinds of faults, all of them in what the villagers are given to say: short lines for
  absolute zero that mean nothing without their long version ("Are you yes?"), lines that only work in English and were put over word by word ("Are you hot?"), and things that were
  taken for places ("Is that a pizza over there?"). 53 lines were written anew, and the prompt asks for complete sentences on one line, never word by word. The 62 talks after that read
  naturally to whoever had written them, and made no sense to the user: see [25](25-talks-that-make-sense-and-panels-with-room.md). `npm run talks -- listen FILE --spend DOLLARS` holds such talks again.

## Open

- No speaker has read the 981 examples. Two readers held them against grammars and dictionaries on 27 December: 39 were corrected and 41 taken out, eleven languages altogether. Most of what is left stands on what the readers know, and only the doubtful ones were looked up.
- Nobody who speaks these languages has read the talks either. The lines for people who come back were written anew and not heard with the real AI.
- Phones, macOS and Linux have not been tried.
