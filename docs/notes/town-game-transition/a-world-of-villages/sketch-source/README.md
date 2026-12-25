# Sources of the sketch

- **Status:** Throwaway, 2026-12-25. Not part of the app, not checked by its tools, and not a model for its code: it is written
  densely, to be thrown away. What it is a sketch of is in [the design](../../10-a-world-of-villages.md).
- **What it uses:** the game's own painters under `ui/src/features/world/` and rules under `ui/src/domain/world/`, as they are. It
  changes nothing there.

## Run it

`node build.mjs` writes [ring-sketch.html](../ring-sketch.html), one page that needs nothing else. It needs esbuild, which comes with
`npm install`. Where nothing is installed, `SKETCH_MODULES` can name the `package.json` of a folder where it is.

For looking closely, add to the address: `?fresh` forgets what was kept, `&fast` skips the wait at the beginning, `&bare` hides the panels.

## What is where

| File | What it does |
| --- | --- |
| `world/earth.ts` | The land: shores, height, climate, rivers. Any point of the globe can be asked. `world/bake.ts` works it out once, into `globe.bin` |
| `world/settle.ts` | A place about every 140 km, by chance |
| `world/page.ts` | Paints one page of the map |
| `world/zone.ts` | Makes a piece of wilderness, or a village, from what the map says about a spot |
| `world/model.ts` | The rules: reach, rings, flags, who told what, days going by. No drawing |
| `world/scene.ts` | Draws land with a ring on it, for map and wilderness alike |
| `world/globe-view.ts` | Draws the globe at any size |
| `world/snared.ts` | Winds brambles around a picture |
| `world/work.ts` | Pages and land are made in a worker, a few milliseconds at a time |
| `world/main.ts`, `ground.ts`, `page-scene.ts`, `kit.ts`, `page.html` | The camera, walking, talking, cards |
| `world/folk.ts`, `beats.ts`, `props.ts` | Whom one meets, what goes on with them, and drawings of what they talk about |
| `central-america.ts`, `tales.ts`, `world/elsewhere.ts`, `world/tales.ts`, `world/names.ts` | Places, what people say about them, first names |

`node run.mjs world/export.ts` writes the texts out as [people.yaml](../people.yaml) and [landing-places.yaml](../landing-places.yaml).

## Checks

| Command | What it asks |
| --- | --- |
| `node run.mjs checks/rules.ts` | Played at random: does anything ever take land away, split a ring, or get lost when saved? |
| `node run.mjs checks/pages.ts` | Twelve pages from all over: is every place on land, and how long does it take? |
| `node run.mjs checks/lands.ts` | Draws twelve pieces of land to `out/` |
| `node run.mjs checks/ensnarled.ts` | Draws places free, caught and letting go |
| `node checks/browser.mjs checks/soak.mjs` | Plays the page itself, wildly, for 20 seconds, in a browser without a window. `SEED=7` plays another game |
| `node checks/browser.mjs checks/touch.mjs` and `checks/edge.mjs` | Fingers: pinch and long press. Leaving by walking off the edge |
