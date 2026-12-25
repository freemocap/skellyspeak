# Babel Brambles, step 1: Implementation Plan

> **Carried out on 2026-12-24, and changed since.** The user played the result the same evening. Coins came
> back beside the drops, a drop now clears one patch, and nothing is bought with it any more:
> [07](07-babel-brambles-step-2.md) has what is in force.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended here) or
> superpowers:subagent-driven-development to carry this plan out task by task. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** A new village sleeps under thorns, one first talk wakes it, and dewdrops replace coins.

**Architecture:** The rules decide what is open and what it costs, in Rust and YAML as today. A new
drawing-free module works out where thorns grow from what is still closed, and the village engine
turns one drawing of a village into the next in a wave. Nothing new is stored: a village is awake
when its square is open.

**Tech Stack:** Rust with SQLite (workspace format 78), React 19 and TypeScript, one canvas, Vitest.

**Spec:** [05-babel-brambles.md](05-babel-brambles.md), step 1 of its order.

**Status:** Carried out on 2026-12-24, on top of version 5.0.0. [04](04-what-is-built.md) says what it does and
how it was checked. The patches this plan refers to are gone; their content is in the code.

![The map, a village asleep, the wave, and awake](babel-brambles/step-1.png)

## Changed while building

- **Whoever pours can be seen.** The edge of a closed place is now chosen where no bramble hides the
  learner, the drops fall on the first thorns beyond it, and brambles in front of them fade.
- **People are drawn by depth.** Creepers lie under everything, but one of them far to the south had
  put everybody else under the thorns as well.
- **The purse says what coins came to** (19) and not that 133 were taken away.

The rest of this note is the plan as it was agreed.

## What you will see

1. **The map is overgrown.** A card says in three lines what this world is about.
2. **A new village is gray and quiet.** Only the welcome center is open. The others stand behind the
   thorns, and only a jumble of letters comes through when they speak.
3. **You talk with the guide.** Every reply that is understood is a drop.
4. **You pour three drops.** The thorns flower and let go in a wave. Color, people and music come
   back, and whoever was stuck walks up to you.
5. **Every other closed place** is under thorns as well and says how many drops it takes.

To see a village wake up, settle somewhere new, for instance Andalusia Coast or Caravan Oasis.
Villages from before stay awake.

## Decided along the way

| Decision | Why |
| --- | --- |
| One whole talk with the guide always wakes a village | A finished visit brings 3 drops, which is what waking takes. So it also works when the coach is turned off or out of reach |
| Drops from another village do not wake a new one by themselves | You say hello there first. Talking is what moves thorns |
| Village levels are gone, and so are three bonuses: first building, meeting somebody, daily streak | The first two did not explain themselves. Percentages of one drop are nothing |
| Eight coins become one drop, rounded up | Every old line of the account stays. One line is added |
| Older villages stay awake | Nobody loses a place they already had |

**Prices in drops**

| Place | Opening | Second stage | Third stage |
| --- | --- | --- | --- |
| Welcome center | open | 14 | 19 |
| Square (wakes the village, with shop and cottage) | 3 | 14 | 20 |
| Shop | with the square | 16 | 22 |
| Cottage | with the square | 15 | 21 |
| Café | 12 | 16 | 23 |
| Workshop | 14 | 18 | 26 |
| Garden | 16 | 17 | 24 |

Goods cost 2 to 11, and half when asked for in the language. You get 1 for an understood reply, 1 for
correcting your own message, 3 for a finished visit (1 more for each level above the easiest) and 3
for a new heart. A visit to a neighbor has six replies, so it brings about nine.

**Not in this step:** thorns growing back, rooms, the gym, English villages, the home village, villages
in bloom, and music that gains an instrument with every place.

## What was tried, and what was not

All of it was built in a copy outside the repository and now stands on commit `61a9a39f`. The code is
in eight patches under `.local/babel-brambles-step-1/`, a folder git ignores.

| Checked | Result |
| --- | --- |
| Interface tests, all of them | 2,955 passed |
| Rust tests | All 1,067 passed on `5a4c52e8`, a few commits earlier, and the 133 about the game again on `61a9a39f` |
| Lint, contracts, page build, the fast check | Clean. One part of the fast check needs a file the copy did not have |
| This plan's own commands, word for word on a clean copy | Every step failed and passed where it says so |
| The first five minutes, played in the real app with stand-in partners | Works from the map to the first neighbor |
| Smoothness while a village wakes | About 215 frames, none slower than 34 ms |
| All 25 regions, asleep in winter and awake in summer | Thorns read well in all of them. A village draws in 0.3 to 0.6 s |
| Arabic interface, dark theme, phone size, night | Looked at; fine |

Not tried yet: a real phone or tablet, macOS and Linux, a real partner, and your own saved villages.
The new texts in seven languages are drafts that no speaker has read.

## Global Constraints

- The save changes to **workspace format 78**. An older build cannot open it afterwards; the app
  keeps its usual recovery copy. Format 77 is not touched. Before starting, check that `main` has not
  taken 78 in the meantime.
- Inside, the currency stays `coins` (Rust, contracts, policy keys, database). Dewdrops are what it
  is called on screen.
- Every new text exists in all eight interface languages, with all six plural forms.
- No words inside pictures. No clipping or rotation in the art; one pixel grid.
- The camera, 60 frames a second and "reduced motion" work as before.
- Nothing is committed unless the user says so. Each such instruction covers one commit. Short
  subject line, nothing else.
- Another session works in the same checkout. Look at `git status` first and leave its files alone.
  Where it has changed a file since, a patch may no longer fit; `git apply --3way` then merges it,
  but also stages it, so make sure nobody is about to commit.

## Review Focus

What is most likely to go wrong for somebody who uses this, and the test that holds it:

1. **The coach is off or unreachable**, so no reply counts as understood. One whole talk still wakes
   the village. `waking.rs: a_whole_talk_wakes_it_even_when_nobody_judged_the_replies` (Task 4)
2. **A second village, with a full purse.** The thorns ask for a hello first.
   `waking.rs: drops_from_elsewhere_do_not_replace_saying_hello` and `TownScene.test.tsx: has one way
   in, and shows who is behind the thorns` (Task 4)
3. **A save from before**, with coins, open places and a half finished arrival.
   `world_game_tests.rs: eight_coins_become_one_dewdrop_and_no_line_is_rewritten` (Task 3) and
   `waking.rs: a_village_from_before_the_thorns_is_awake` (Task 4)
4. **Reduced motion.** Thorns are simply gone, and drops still count.
   `engine.test.ts: are simply gone when motion is reduced` (Task 2)
5. **Thorns in the way.** Whatever is open can be reached, and so can the edge of whatever is closed,
   in every layout. `thorns.test.ts: leave a way to every open place, and one up to every closed one`,
   40 seeds for each layout (Task 1)

## How to work through it

Every task has its tests first, then the code, and ends in a state where everything passes. The
counts are those of `61a9a39f`; other work on the branch changes them a little. From the repository
root in Git Bash:

```bash
P=.local/babel-brambles-step-1
```

---

### Task 1: Where thorns grow

**Files:**
- Create: `ui/src/domain/world/thorns.ts`
- Modify: `ui/src/domain/world/town.ts` (`Slot`)
- Test: `ui/src/domain/world/thorns.test.ts`
- Code: `1-where-thorns-grow.patch`

**Interfaces:**
- Consumes: `layTown(plan): TownMap`, `findRoute`, `canStand`, `groundAt`.
- Produces:

```ts
interface Slot { /* as before, and */ overgrown?: boolean }
interface Thicket { kind: 'creeper' | 'low' | 'high'; x: number; y: number; variant: number; flowering: boolean }
interface Overgrown { map: TownMap; thickets: Thicket[]; tiles: Uint8Array; entry: Tile }
function overgrow(map: TownMap, seed: number, sight?: readonly Tile[]): Overgrown
```

How it decides:
- Thorns have the land nearest to each closed place, with a ragged edge toward open ones.
- The ways to open places stay clear. A closed place is visited from the edge of its thorns.
- Houses, the well and whoever is waiting (`sight`) stay visible.
- Opening a place only ever takes brambles away.
- Nothing flowers in a village that is asleep. Otherwise what stands beside open ground does.

- [ ] **Step 1: Put the tests in**

```bash
git apply --include='*.test.ts' $P/1-where-thorns-grow.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world/thorns.test.ts
```

Expected: FAIL, `./thorns` does not exist.

- [ ] **Step 2: Put the code in**

```bash
git apply --exclude='*.test.ts' $P/1-where-thorns-grow.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world/thorns.test.ts
```

Expected: 24 passed.

- [ ] **Step 3: Commit, once told to.** Message: `Work out where thorns grow`

### Task 2: Thorns drawn, and the wave

**Files:**
- Create: `ui/src/features/world/art/thorns.ts`, `ui/src/features/world/town/turning.ts`
- Modify in `ui/src/features/world/`: `art/palette.ts`, `art/stage.ts`, `residents.ts`,
  `town/{scenery,studio,view,engine,folk}.ts`, `town/{TownScene,PlotPicture}.tsx`
- Test: `art/thorns.test.ts`, `town/engine.test.ts`, `town/folk.test.ts`
- Code: `2-thorns-drawn.patch`

**Interfaces:**
- Consumes: `overgrow(map, seed, sight)`, `Slot.overgrown`.
- Produces:

```ts
// art/thorns.ts
thicket(kind: 'low' | 'high', variant: number, petals?: Ramp | null): Prop   // petals: the hedge it turns into
creeper(variant: number): Prop
climbers(house: Sprite, seed: number): Sprite
muddle(seed: number): Sprite                                                  // three letters nobody can read
hush(tone: Color, amount: number): Color                                      // color going out of things
// town/scenery.ts: Scenery also has
overgrown: Uint8Array; entry: Tile; stuck: ReadonlyMap<string, Tile>
// town/turning.ts
turnFrom(was: Scenery, is: Scenery, from: Point): Turn
carryOn(turn: Turn, seconds: number): Turning[]
// town/engine.ts
setStuck(stuck: readonly Cast[]): void
pour(slotId: string, count: number, poured: () => void): void
open(scenery: Scenery, slotId: string): void
```

The wave starts where the drops fell and runs outward at 165 pixels a second. Each bramble is in
flower for 0.6 s and sinks away in 0.4 s. The ground changes in squares of 8 pixels underneath.

- [ ] **Step 1: Put the tests in**

```bash
git apply --include='*.test.ts' $P/2-thorns-drawn.patch
npm run test --workspace @skellyspeak/ui -- src/features/world/art/thorns.test.ts src/features/world/town/engine.test.ts src/features/world/town/folk.test.ts
```

Expected: FAIL in all three files.

- [ ] **Step 2: Put the code in**

```bash
git apply --exclude='*.test.ts' $P/2-thorns-drawn.patch
npm run test --workspace @skellyspeak/ui -- src/features/world/art src/features/world/town src/domain/world
```

Expected: 635 passed.

- [ ] **Step 3: Commit, once told to.** Message: `Draw thorns and let them go`

### Task 3: Dewdrops in, levels out

**Files:**
- Create: `native/src/storage/store/migrations/v78_dewdrops.{rs,sql}`
- Delete: `ui/src/features/world/town/Locked.tsx`
- Modify: `content/policies/behavioral-shaping.yaml`, `content/world/{village-templates,phrasebook}.yaml`,
  `native/src/configuration/{behavioral_shaping,world}.rs`,
  `native/src/world/{earnings,economy,snapshot,mod}.rs`, `native/src/learning/streaks/mod.rs`,
  `native/src/storage/store/{schema.rs,migrations/mod.rs}`, the signs and panels in
  `ui/src/features/world/`, all eight files in `ui/src/domain/localization/locales/`
- Generated: `content/rust-schemas/*`, `ui/src/generated/contracts.ts`
- Test: `native/src/world/tests/*`, `native/src/configuration/world_tests.rs`,
  `native/src/storage/store/migrations/world_game_tests.rs`, and the tests beside each changed panel
- Code: `3-rules-without-levels.patch`, `4-dewdrops-format-78.patch`, `5-dewdrops-on-screen.patch`.
  They belong together: rules, content and screen show the same numbers.

**Interfaces:**
- Consumes: `RAMPS.dew`, the colors of a drop (Task 2).
- Produces:

```ts
nextUpgrade(building, archetype): { tier: BuildingTier; cost: number } | null
nextGoal(village, catalog, coins): Goal | null
openPlaces(village): { open: number; all: number }
<Drops amount />            // in place of <Coins>
<VillageOpen village catalog sign />   // in place of the level
```

The change to the save, in full:

```sql
INSERT INTO currency_ledger(id,learner_id,currency_kind,delta,reason,source_kind,source_id,policy_id,metadata_json)
SELECT 'coins-became-dewdrops-'||learner_id,learner_id,'coins',(SUM(delta)+7)/8-SUM(delta),'adjustment','transaction','coins-became-dewdrops','open-book-town-v5',
       json_object('kind','coinsBecameDewdrops','coins',SUM(delta),'drops',(SUM(delta)+7)/8)
FROM currency_ledger WHERE currency_kind='coins' GROUP BY learner_id HAVING SUM(delta)>1;
UPDATE behavioral_state SET onboarding_step='completed',onboarding_completed=1 WHERE onboarding_step='complete_first_upgrade';
```

The columns for a village's level stay in the database, unused. Removing them would only add risk.

- [ ] **Step 1: Put the tests in**

```bash
git apply --include='*test*' $P/3-rules-without-levels.patch $P/4-dewdrops-format-78.patch $P/5-dewdrops-on-screen.patch
npm run test --workspace @skellyspeak/ui -- src/features/world src/state/world src/domain/world
```

Expected: FAIL. The panels still count coins.

- [ ] **Step 2: Put the code in**

```bash
git apply --exclude='*test*' $P/3-rules-without-levels.patch $P/4-dewdrops-format-78.patch $P/5-dewdrops-on-screen.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world src/domain/localization src/features/world src/state/world src/app/App.world.test.tsx
cargo test --manifest-path native/Cargo.toml --lib -- world:: configuration:: world_game
```

Expected: 793 passed, then 127 passed.

- [ ] **Step 3: Check that the generated files are what Rust writes**

```bash
npm run content:schemas && npm run contracts && git diff --stat content/rust-schemas ui/src/generated
```

Expected: only what the patch already changed.

- [ ] **Step 4: Commit, once told to.** Message: `Trade coins for dewdrops`

### Task 4: A village sleeps, and wakes

**Files:**
- Create: `native/src/world/tests/waking.rs`, `ui/src/features/world/sound/useWorldSound.test.tsx`
- Modify: `content/world/village-templates.yaml` (the square costs 3),
  `native/src/world/{villagers,economy,snapshot,mod}.rs`, `ui/src/domain/world/economy.ts`,
  `ui/src/features/world/{residents.ts,Signs.tsx,globe/PostcardStrip.tsx,sound/useWorldSound.ts}`,
  `ui/src/features/world/town/{TownScene,BuildPlan,PlacePanel,WelcomePanel,GoalChip}.tsx`,
  `ui/src/features/world/town/{engine,scenery,folk}.ts`, `ui/src/platform/audio/world/effects.ts`,
  `ui/src/styles/{foundations/motion.css,foundations/tokens.css,features/world/town.css}`, all locales
- Test: beside each of them, and `ui/tests/fixtures/world.ts`
- Code: `6-a-village-sleeps.patch`, `7-waking-it-up.patch`

**Interfaces:**
- Consumes: `engine.pour`, `engine.open`, `engine.setStuck`, `muddle`, `nextGoal`, `Drops`.
- Produces:

```rust
pub struct VillageView { /* as before, and */ pub awake: bool }
pub(super) fn awake(db: &Connection, config: &Registry, village: &str) -> Result<bool>    // its square is open
pub(super) fn answered(db: &Connection, village: &str) -> Result<bool>                    // somebody there has replied
pub(crate) fn wake(db: &Connection, config: &Registry, village: &str) -> Result<()>       // opens what stood there
```

```ts
interface Goal { /* as before, and */ closed: boolean }
openingWith(catalog, village, slotId): VillageBuildingView[]     // what opens together with a place
pour(slotId: string, count: number, landed: (left: number) => void): void   // each drop now reports itself
type Effect = /* as before, or */ { kind: 'drip' | 'bloom' }
```

How it behaves:
- While a village sleeps, `upgrade_building` accepts the square and the welcome center only. Other
  places answer "Wake the village first."
- Opening the square opens the shop and the cottage and moves in their people, all in one
  transaction.
- On screen there is one place to pour, where the thorns come nearest to the well. Pressing anybody
  behind the thorns leads there.
- There is no music and no bird until the village wakes, only wind and water.

- [ ] **Step 1: Put the tests in**

```bash
git apply --include='*test*' $P/6-a-village-sleeps.patch $P/7-waking-it-up.patch
npm run test --workspace @skellyspeak/ui -- src/features/world/town/TownScene.test.tsx src/domain/world/next-step.test.ts
```

Expected: FAIL in both files.

- [ ] **Step 2: Put the code in**

```bash
git apply --exclude='*test*' $P/6-a-village-sleeps.patch $P/7-waking-it-up.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world src/domain/localization src/features/world src/state/world src/app/App.world.test.tsx
cargo test --manifest-path native/Cargo.toml --lib -- world:: configuration:: village_openings
```

Expected: 800 passed, then 133 passed.

- [ ] **Step 3: Commit, once told to.** Message: `Let new villages sleep until somebody talks`

### Task 5: The globe, and three lines of story

**Files:**
- Create: `ui/src/domain/world/overgrowth.ts`, `ui/src/features/world/Story.tsx`,
  `ui/src/features/world/art/story.ts`, `ui/src/features/world/globe/BabelBrambles.tsx`
- Modify: `ui/src/features/world/globe/{planet,ornaments,engine}.ts`,
  `ui/src/features/world/globe/GlobeScene.tsx`, `ui/src/features/world/WorldRules.tsx`,
  `ui/src/styles/features/world/{globe,page}.css`, all locales
- Test: `ui/src/domain/world/overgrowth.test.ts`, `ui/src/features/world/globe/engine.test.ts`,
  `ui/src/features/world/{WorldPage,WorldRules}.test.tsx`, `ui/src/features/world/art/thorns.test.ts`
- Code: `8-globe-and-story.patch`

**Interfaces:**
- Consumes: `VillageView.awake`, `openPlaces`, `thicket`, `hushed`, `muddle`.
- Produces:

```ts
interface Clearing { lat: number; lon: number; reach: number }                    // reach in degrees
overgrowth(atlas, clearings: readonly Clearing[]): Uint8Array                     // what is on each cell of the map
Planet.overgrow(clearings): (lat: number, lon: number) => boolean                 // whether thorns have a place
Place.clearing: number                                                            // 3 asleep, 5 and one more for each open place
```

The card is shown until it is closed, to somebody without a village. Its three lines are also the
first thing on the page "How the village works".

1. Babel brambles grow wherever people stop understanding each other.
2. They let go wherever somebody is understood in a language that is not their own.
3. Everybody here is stuck behind them. You are a skeleton: thorns find nothing to hold on to.

- [ ] **Step 1: Put the tests in**

```bash
git apply --include='*.test.*' $P/8-globe-and-story.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world/overgrowth.test.ts src/features/world/globe src/features/world/WorldPage.test.tsx
```

Expected: FAIL, among others because `./overgrowth` does not exist.

- [ ] **Step 2: Put the code in**

```bash
git apply --exclude='*.test.*' $P/8-globe-and-story.patch
npm run test --workspace @skellyspeak/ui -- src/domain/world src/domain/localization src/features/world src/state/world src/app/App.world.test.tsx
```

Expected: 806 passed.

- [ ] **Step 3: Commit, once told to.** Message: `Overgrow the globe and tell the story`

### Task 6: Look at it, write it down, hand it over

- [ ] **Step 1: Every check**

```bash
npm run check:fast
npm run build
npm run contracts:check
cargo clippy --manifest-path native/Cargo.toml --lib --tests -- -D warnings
```

The two long test runs, each in parts that run at the same time:

```bash
for part in 1 2 3; do npm run test --workspace @skellyspeak/ui -- --shard=$part/3 --maxWorkers=7 & done; wait
cargo test --manifest-path native/Cargo.toml --lib -- migrations & cargo test --manifest-path native/Cargo.toml --lib -- --skip migrations & wait
```

Expected: about 2,955 and 1,070 passed. With everything at once, a few tests hit their time limit;
alone they pass.

- [ ] **Step 2: Play it in the real desktop app**, never on the user's own save:
  - a new workspace, from the first card to a village awake, in Spanish and in Arabic
  - a copy of the user's workspace: both villages awake, coins turned into drops, no errors
  - phone size, dark theme, Arabic interface, night

- [ ] **Step 3: Bring the notes up to date**
  - [04-what-is-built.md](04-what-is-built.md): a village's day, "How coins stay honest", the list of
    files, and what happens to a village founded earlier
  - [05-babel-brambles.md](05-babel-brambles.md): step 1 is built; first meetings no longer pay
  - [WORLD_README.md](../../../content/world/WORLD_README.md): `upgrade_cost` of the square,
    `initial_tier`, no `unlock_town_level`
  - [workspace-migrations.md](../workspace-migrations.md), this section:

```markdown
## Format 78: coins become dewdrops

Implementation: the consecutive 77-to-78 step adds at most one line for each learner to the coin
ledger. It brings the balance to the new measure, one dewdrop for eight coins, rounded up, and keeps
both amounts in its details. No existing line, table, evidence or award changes. An arrival that was
waiting for its first building counts as completed, because that step no longer exists.

The currency keeps its internal name `coins`. The columns for a village's level stay and are unused.

Verification: `world_game_tests.rs` covers balances of 0, 1, 8, 9 and 67 coins, unchanged earlier
lines, and rollback after a failed validation.
```

- [ ] **Step 4: Delete the patches** (`rm -r .local/babel-brambles-step-1`), then build, and give the
  user the command that starts it, first thing in the message.

- [ ] **Step 5: Commit, once told to.** Message: `Update village notes`

## Afterwards

- Next in the design is **growing back**, with its setting.
- `town/engine.ts` grows from 525 to 596 lines, and the repository asks for a look at anything over
  500. It stays one piece here because everything in it shares one clock. When rooms are built,
  walking and watching should become two files.
