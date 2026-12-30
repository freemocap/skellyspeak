# Sources of the sketch

- **Status:** Throwaway, 2026-12-29. Not part of the app, not checked by its tools, and not a model for its code. What it is a sketch of
  is in [the note](../../43-mini-games.md).
- **What it uses:** the game's own painters under `ui/src/features/world/art/`, the big Skelly of the opening, its fonts, and the paper and wood of
  [an earlier sketch](../../answering-without-a-microphone/sketch-source/README.md), as they are. It changes nothing there.

`node build.mjs` writes [try-them.html](../try-them.html), one page that needs nothing else. It needs esbuild, which comes with `npm install`.

`node build.mjs own.json somewhere/try-them.html` does the same with lines and voices of one's own. Such a page belongs in `.local`, which
is not part of the repository, because it holds what was said in somebody's talks. `own.json` has `lines`, `short` and `words`, each with `text`,
`meaning`, `who`, `town`, `look`, `seconds` and `sound` (an MP3 in base64).

| File | What is in it |
| --- | --- |
| `kit.ts` | Elements, a stage of whole pixels, sounds, voices, the recorder, the purse |
| `art.ts` | The few drawings that the game does not have: the gym, the beetles, plants in five stages |
| `lifter.ts` | The big Skelly with a bar in his hands, or in front of a bag. He is posed by his joints, so a recording of somebody can pose him as well |
| `gym.ts`, `garden.ts`, `cafe.ts`, `who.ts` | One game each |
| `lines.ts` | Made-up lines and words in Spanish. No speaker has read them |
| `main.ts` | The street, and going in and out |

## What it only pretends

- **Nothing is recognized.** The microphone key speaks for whoever presses it. With "Use my microphone" it hears that somebody speaks and for how
  long: whoever stops halfway has said half of the line. Now and then a word is missed by chance.
- **Hearing takes 0.5 to 1.1 seconds,** which is about what the app needed in a played save (median 0.8 seconds).
- **The words in the garden** were picked by hand. Which words somebody has looked up is not kept yet.
- **In the café and on the square** the lines are put together from a few words, and are written down while they are said.
- Nothing is kept, and the purse always begins with the same coins.

To begin in one of them, add `#gym-bar`, `#gym-bag`, `#garden-match`, `#garden-say`, `#garden-calm`, `#cafe-calm`, `#cafe-rush` or `#square` to the address.
