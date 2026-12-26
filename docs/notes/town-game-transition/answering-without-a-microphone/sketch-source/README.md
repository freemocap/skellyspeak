# Sources of the sketch

- **Status:** Throwaway, 2026-12-25. Not part of the app, not checked by its tools, and not a model for its code. What it is a sketch of is built now, and
  [the note](../../14-answering-without-a-microphone.md) says how: there the key stands in the recorder's row of controls and no longer on the edge.
- **What it uses:** the game's own painters under `ui/src/features/world/art/` and its fonts, as they are. It changes nothing there.

`node build.mjs` writes [try-it.html](../try-it.html), one page that needs nothing else. It needs esbuild, which comes with `npm install`. Where
nothing is installed, `SKETCH_MODULES` can name the `package.json` of a folder where it is. With a folder, `node build.mjs <folder>` builds another sketch
the same way: [the one of the languages](../../languages-and-their-support/sketch-source/README.md) uses it, and the look and the signs from here.

| File | What is in it |
| --- | --- |
| `talks.ts` | One visit to the café in Mexican Spanish, Levantine and Mandarin. The lines were written by the model that plays the villagers and gone over by hand. No speaker has read them |
| `main.ts` | The talk, the key, the four ways, what they bring |
| `art.ts` | The few drawings that this branch does not have |
| `look.css` | The paper and the wood, for both sketches |
| `page.html` | How this one looks |

## What it only pretends

- **The microphone listens to nothing.** It takes one of the lines that fit.
- **Typed lines are read by a few words** ("café", "leche"), and so are built ones. In the app an AI does that.
- "Workshop" stands for the next place that is closed by thorns. One visit in lines of your own frees it.

To begin somewhere else, add to the address: `?language=arabic&level=first&way=build&microphone=none`. With `ways=say,type` only these two are offered, and the
key goes back and forth.
