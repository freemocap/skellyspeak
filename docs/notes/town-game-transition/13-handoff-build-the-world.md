# Handoff: build the world of villages

> Since 2026-12-26 the land comes from real measurements; see [21-the-real-earth.md](21-the-real-earth.md). What is said here about `survey-globe.ts` and the
> shape of the land is superseded.

- **Status:** Handoff, 2026-12-25, 13:50. The sketch works. Nothing of it is in the app yet.
- **For:** whoever builds it, without having seen the talks before it.
- **What is wanted:** what the sketch does, in the real app, with real talking. The user played it: "it's honestly pretty cool as it is".

## Start here

1. Open [ring-sketch.html](a-world-of-villages/ring-sketch.html) in a browser and play it for five minutes. **It is the reference for how
   everything looks and feels.**
2. Read [the design](10-a-world-of-villages.md): "Decided by the user" is binding.
3. Read [the plan](12-plan-central-america.md): six steps, each with its "done when".
4. Read [AGENTS.md](../../../AGENTS.md) at the root.
5. Begin with [step 1, part A](#part-a-new-files-only-start-now) below.

## Where everything is

| Folder beside this one | Branch | What is in it |
| --- | --- | --- |
| `skellyspeak-procedural-world` | `procedural-world`, from `346732d8` | This work. Only notes and the sketch are new, and nothing is committed. No packages installed |
| `skellyspeak-brambles` | `babel-brambles`, also at `346732d8` | **231 uncommitted files of another session that is still working:** talks in beats, things done by saying them, rooms. Read it, never write in it |
| `skellyspeak` | `main`, `f7b1f62c`, not pushed | Less work for the computer while nothing happens. 15 of its 29 files are also changed in `skellyspeak-brambles` |

**Part B below needs both of them in this branch.** That takes a commit of `babel-brambles` and a merge with `main`, and both need the user's
word. Until then, only part A.

**Replaced by this work:** "5. Growing back" in [the older design](05-babel-brambles.md). It is listed there as next. Do not build it.

Another session has planned difficulty that follows the learner (`11-difficulty-that-follows-you.md`) on the branch
`wip/dark-patterns-skelly-speak-a588b1`. It touches talks, not maps.

## What is decided, and what is only assumed

Decided: the 14 points in the design. Assumed, and passed over by the user, so do not ask again: everybody has the same world, places have their
real names, and a flag can be planted anywhere.

## How this user wants the work done

- **Looks and motion come first.** Crafted pixel art on one grid, whole-number zoom, movement that has a cause. No fades and slides.
- **Say it and it happens.** Giving, buying, ordering, deciding and leaving are done by saying them, never with a button.
- **People have something going on** that can be seen on the screen, and what they say follows from it. No small talk, nothing made up.
- **Playable without English.** No words in pictures, and every text of the interface in all eight languages.
- **Windows, macOS, Linux, Android and iPhone.** Say which of them something was not tried on.
- **No borders, no flags of nations, no gaps,** in any map or list.
- **Something to play, early and often.** Hand it over with the command to run as the first line, with full paths.
- Texts are written by the large model that builds this, from [the briefs](a-world-of-villages/briefs.md). Their amount is no problem.
- Live AI goes through the project's own local server, `npm run server:local`, without `--enforce-usage-limits`.
- Commit only when told to, one commit each time, one short line, and no mention of any assistant. Push a branch, never `main`.

## How it fits into the code

These are recommendations from reading both folders, not decisions of the user.

| Question | Answer | Why |
| --- | --- | --- |
| What is a place in the save? | A row in `villages` as soon as somebody goes in, with the place's id as `region_id` | Talks, thorns, coins, visits and deeds all hang on a village, and go on working |
| What is a flag? | The same, with `kind = 'flag'` and a layout without houses: one knot of brambles for each person | One kind of thing instead of two |
| Who decides what is seen? | Rust, from distances alone. The ragged edge is only drawn | One rule, one test |
| Who reads the land? | Only TypeScript. Rust is told the kind of land by name when a flag is planted | One reader instead of two |
| Where do names, looks and voices of made-up people come from? | Lists and the place's number, settled when somebody first goes in, and saved with the villager | Today they come from `world-regions.yaml`, by role |
| How is wilderness shown? | As another `Scenery` for `town/engine.ts`, the way rooms are | Walking, thorns, talking and light are there already |
| How is the map shown? | A view of its own, `overland/`. The globe becomes its far end | One camera, as in the sketch |
| How fresh is a ring? | From the newest `created_at` in `village_dewdrops` of its places | It is on record already |
| How do answers work? | The two buttons of the sketch become a scene of 3 to 5 beats and one `wish`, in the form of `stories.yaml` | That is how talks work now |

Three things in the code assume a large village and have to give way: `world_validation.rs` wants a welcome center, a shop and a square in every
layout; `thorns.rs` lets nobody be reached before the square is open (`within_reach`); and six files of the UI look a village up with
`regionOf`. Give `VillageView` its own `look` and `timeZone` instead.

## Step 1: one zoom

### Part A: new files only, start now

Port the sketch, do not reinvent it: same numbers, same pictures, but split into readable modules with tests. All sketch files are in
[sketch-source/world/](a-world-of-villages/sketch-source/README.md).

**A1. The land.** From `earth.ts`.

- `ui/src/domain/world/land.ts`: `landAt(lat, lon)`, `lieOf(lat, lon)`, `ragAt(lat, lon)`, `kmTo(a, b)`, `turned(lon)`.
- `ui/src/domain/world/globe-grid.ts`: `surveyGlobe`, `packGlobe`, `unpackGlobe`, `cellAt`, `bendOf`; 2,400 by 1,200 cells.
- `ui/tools/survey-globe.ts` writes the grid as a picture, `ui/public/world/land.png`: its three planes are the red, green and blue of each cell.
- Tests: every written place is on land; every river reaches the sea and none runs in a circle; packing and unpacking changes nothing; the
  picture in the repository is what the tool makes.

**A2. Places.** From `settle.ts`, `central-america.yaml` and `landing-places.yaml`.

- `content/world/places.yaml`: `id, name, kind (village | sight), lat, lon, known_for, icon`. First the 42 of Central America, then the 76.
- `content/world/places-by-chance.yaml`: the 4,711 others, `id, lat, lon, kind of land, icon`, written by the same tool.
- `native/src/configuration/places.rs`, loaded in `loading.rs`, with a schema. Refuse double ids and places closer than 88 km.

**A3. Languages.** From `tongues.ts` and [the draft](a-world-of-villages/where-languages-are-spoken.txt).

- `content/world/tongues.yaml`, `native/src/configuration/tongues.rs`: `heard_at(lat, lon) -> Vec<&Tongue>`, strongest first, at most four.
- `ui/src/domain/world/tongues.ts`: the same, for the globe. One file with 200 points is read by the tests of both, so they cannot differ.

**A4. The ring.** From `model.ts`, into `native/src/world/ring.rs`. Numbers in, numbers out, no database.

```rust
pub struct Hold { pub lat: f64, pub lon: f64, pub reach_km: f64, pub order: u32, pub heart: bool }
pub fn km(a: (f64, f64), b: (f64, f64)) -> f64;                       // on a globe of 6,371 km
pub fn sees(holds: &[Hold], at: (f64, f64)) -> bool;                  // km < reach - 13.5
pub fn rings(holds: &[Hold]) -> Vec<Vec<usize>>;                      // touching: km < (a + b) * 0.96
pub fn next_to_fall(holds: &[Hold], ring: &[usize]) -> Option<usize>; // the farthest from the heart that splits nothing
```

- Reaches: village 180 km, sight 135, first place somebody comes down at 75, flag 75, 105 or 135 with one, two or three people understood.
- Test: port `checks/rules.ts`. At random, no step takes a point away that was free, no loss splits a ring, and a heart never falls.

**A5. Pages of the map.** From `page.ts` and `work.ts`, into `ui/src/features/world/overland/page.ts` and `page-worker.ts`.

- A page is 168 by 128 tiles of 16 pixels, 15 km each. It is painted as a generator, so that it also runs in slices without a worker.
- Tests: any point looks the same on two pages that overlap; no place stands in water; one page across the date line.

**A6. Caught places.** From `snared.ts`, into `ui/src/features/world/art/snared.ts`: `snare(picture, seed, { bloom, grown })`. Test like the other art.

**A7. The view, in a preview.** From `main.ts`, `scene.ts` and `globe-view.ts`, into `ui/src/features/world/overland/`: `camera.ts` (one place and one
number for how close), `flight.ts`, `globe-painter.ts`, `ring-painter.ts`, `engine.ts`, `OverlandScene.tsx`, `PlaceCard.tsx`.

- `ui/tools/overland-preview.html` shows it with a made-up save, like `world-preview.html` does for villages.
- **Hand this to the user.** It is the first thing to play that is made of the app's own code.

Done when the preview and the sketch, side by side at the same spot, cannot be told apart, and a map nobody touches costs next to nothing.

### Part B: into the app, once both branches are in

**B1. The save, format 81** (`babel-brambles` ends at 80; look again before you start). Follow `v80_heard.rs`.

- `villages`: `kind` (`village`, `sight`, `flag`; default `village`) and `seed`.
- `village_npcs`: `look_json`, `voice`, `romanized_name`. Empty means: as the content says.
- `place_marks`, only ever added to: `place_id`, `kind` (`seen`, `told`, `planted`, `freed`, `lost`), who told it, in which turn, and when.
- Villages from before are seen, and free if their square is open. The oldest one is the heart of its ring.

**B2. The world in Rust.** `native/src/world/overland.rs` writes the marks as `store::open_world` settles everything else, and adds to `WorldSnapshot`:
places that are seen, told, free or lost, with their rings and their languages. The command `enter_place { placeId }` makes the row, with
today's layouts by kind of land: harbor at the sea, hillside in the mountains, crossroads elsewhere. A place is free once its square is.

**B3. Question marks.** At the end of a talk the app picks the nearest place nobody has seen or told of, and gives whoever speaks one line about it to
say. What the card shows is their own message, by its turn.

**B4. The page.** `WorldPage.tsx` gets `overland` in place of `globe`. In by double-click, long press, Enter or zooming on; out by the road, Escape or
zooming out, through a closing circle. The strip of postcards goes. The first start and choosing a language still have to lead somewhere.

**B5. Play it** in the real app with live AI, on a computer and on the Android phone. Then write down what is in force, in the style of
`04-what-is-built.md`, and hand it over.

## Step 2: the wilderness, in short

| What | How |
| --- | --- |
| Land | `zone.ts` becomes `ui/src/domain/world/wild.ts` beside `town.ts`. Same painters |
| Planting | `plant_flag { lat, lon, land, sea, river }`. The flag stands once somebody there was understood |
| People | `content/world/wild.yaml`: the 24 [drafts](a-world-of-villages/people.yaml) rewritten as beats with one `wish`, then up to 120. Least met first |
| Their things | `props.ts` becomes `art/things.ts` |
| Pushing | From a question mark to the nearest edge of the light: `World.short` and `toward` in `model.ts` |

Steps 3 to 6 are in the plan: bricks and voices, the ring that fades, building, the rest of the globe.

## Traps found on the way

- **`fetch` of a file of our own is blocked in the built app,** and works in development: `connect-src` in `tauri.conf.json` names only the app's own
  bridge. That is why the land is a picture: `img-src` allows it.
- **A worker made from text is blocked as well.** Use `new Worker(new URL('./page-worker.ts', import.meta.url), { type: 'module' })`.
- **Nobody has tried a worker in this app** on macOS, Linux, iPhone or Android. Try an empty one first. If one fails, run the same generator in
  slices on the page, with `paced` from `domain/world/work.ts`.
- **iPhones with iOS 15 cannot unpack files** (`DecompressionStream` came later). The sketch uses it; the app must not.
- `main` now draws at most 60 times a second and stops when nothing moves. The new view has to do the same.
- Many places need a language the app has open. Today those are Spanish and Arabic. English has no villages yet, so along the Caribbean side people
  speak Spanish until it does.
- The sketch builds against `babel-brambles` as it was at 13:45, so the painters it needs are still there.

## Checks

```sh
npm ci
npm run check:fast
npm run build && npm run previews:check
npm run contracts:check && npm run content:check
cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings
cargo test --manifest-path native/Cargo.toml --lib
```

UI tests: `npx vitest run --shard=1/3 --maxWorkers=7` in `ui/`, then 2/3 and 3/3. Do not run Rust tests at the same time; they make some of them
too slow. For the sketch: `node run.mjs checks/rules.ts` and the others in [its README](a-world-of-villages/sketch-source/README.md).

**Never start the plain development app on this computer without asking.** It opens the user's own save. A copy of its own:

1. `npm run build`, then `cargo build --locked --manifest-path native/Cargo.toml --features workflow-capture,tauri/custom-protocol --bin skellyspeak`
   with `CARGO_TARGET_DIR` set to a folder of your own.
2. Make a folder with `restored-workspace/`, `logs/` and a `native-provider.json` of `{"format":1,"records":[]}`.
3. Start `skellyspeak.exe` with `SKELLYSPEAK_WORKFLOW_DIR` (that folder), `SKELLYSPEAK_WORKFLOW_MODE=capture`, `SKELLYSPEAK_WORKFLOW_ISOLATION`
   (a new UUID), `WEBVIEW2_USER_DATA_FOLDER` (another folder) and `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=` and a free port.
   It can be driven through that port. Keep its window off the user's screen, and stop only what you started.
4. For live AI connect it to `npm run server:local`, on a port of its own if 8765 is taken. Never sign in with the user's account.

## Not known

- Nothing here was tried in the app, on a phone, or with somebody to talk to.
- No speaker has read any of the texts, and nobody from those places has seen what is said about them.
- How `babel-brambles` and `main` fit together: 15 files are changed in both, among them `town/engine.ts`, `TownScene.tsx`, `snapshot.rs` and
  `villagers.rs`.
