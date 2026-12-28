# Plan: Central America, and then the globe

> Since 2026-12-26 the land comes from real measurements; see [21-the-real-earth.md](21-the-real-earth.md). What is said here about `survey-globe.ts` and the
> shape of the land is superseded.

- **Status:** Plan, 2026-12-25, for approval. Nothing of it is built.
- **Design:** [A world of villages](10-a-world-of-villages.md). Play it in
  [ring-sketch.html](a-world-of-villages/ring-sketch.html).
- **Start here to build it:** [the handoff](13-handoff-build-the-world.md).
- **Where:** branch `procedural-world`, in a folder of its own, on top of `babel-brambles`.

## What there is at the end

One zoom from the globe to a person. Any land can be entered, and every flag stays. Central America is written out: 26 villages, 16 sights,
120 people out in the wild, 12 languages, voices from the area, with Spanish everywhere and English along the Caribbean side. Rings
glow, fade and come back, and villages grow. All other land is there too, with its languages, its wilderness and places without a name.

## Before anything

1. **The `babel-brambles` branch is finished first,** as far as talks, rooms and deeds go. This work changes the same files, so
   it starts from there.
2. **Thorns that grow back are not built there.** The ring replaces them.
3. Three parts of the design are assumed and not decided: one world for everybody, real names, and flags anywhere. The first two are
   needed for step 3, the last for step 2.

## Step 1: one zoom

*Then one can:* go from the globe to the map and into a village without a menu, see tangled places, free them, watch the ring spread, and
come down anywhere on the globe. Villages still look and talk as they do today.

| Part | What it does | Where |
| --- | --- | --- |
| The land | Shores, height, climate and rivers of the globe in one file of 300 KB, worked out by a tool and checked in | `ui/tools/survey-globe.ts`, `ui/src/domain/world/land.ts` |
| Languages | Reads where languages are spoken, and answers who speaks what at a point | `content/world/tongues.yaml`, `native/src/configuration/tongues.rs` |
| Places | Written ones, and those found by chance. What somebody has seen, been told, freed and lost | `content/world/places/`, `native/src/world/places.rs`, format 81 |
| The ring | Reach, what is seen, which places hang together. Numbers in, numbers out | `native/src/world/ring.rs` |
| A page of the map | Painted away from the screen, while one walks | `ui/src/features/world/overland/page.ts`, in a worker |
| The view | One camera with one number for how close it is. Globe, map and the way between them | `ui/src/features/world/overland/`, `globe/` |
| Caught places | The picture of each place with brambles wound around it, in flower and letting go | `ui/src/features/world/art/snared.ts` |
| Question marks | Who told about it, where, when and in which words, and how far the light has to come | `overland/PlaceCard.tsx` |

**Rust decides, TypeScript draws.** What is seen follows from distances alone, so both agree. The ragged edge is only drawn, and never cuts
off a place that is seen.

**What is saved (format 81).** A line for each place somebody has seen, been told about, freed or lost, with when, and who told. When
somebody last talked in a ring is in the dewdrops already. Villages people have today become the hearts of their first rings, free
if their square is.

**Done when**

- Freeing, talking and planting never take land from any point, tested at random as in the sketch.
- Every place stands on land and has a language the app can speak. A test asks each one.
- The map can be pushed around the whole globe, across the date line, and up to 80 degrees north and south.
- A save from today opens with its villages where they were.
- 60 frames a second on a computer and 30 on a phone at every zoom and while a ring spreads. No page change takes longer than 100 ms.
- The edge can be told at a glance by day, at night, in snow and in rain, and with motion reduced.
- Everything the mouse can do works with fingers and with keys: double tap or long press, pinch, arrows, Enter, Escape.
- Played on a computer and on the Android phone, once through.

## Step 2: the wilderness

*Then one can:* go in anywhere, meet somebody, plant a flag, and push the ring toward whatever looks interesting.

| Part | What it does | Where |
| --- | --- | --- |
| A piece of land | From what the map says: climate, height, which side the sea is on, river | `ui/src/domain/world/wild.ts`, beside `town.ts`; same painters, same engine |
| Flags | Where, whose name it carries, who was understood. 75, 105 and 135 km | `native/src/world/places.rs`, format 81 |
| Who is out there | Two or three people for the land, least met first, kept from then on | `content/world/wild.yaml`, `native/src/world/casting.rs` |
| Their things | Whatever somebody talks about can be seen: 64 small drawings are made already | `ui/src/features/world/art/things.ts` |
| Talking | The beats and the actor card villagers have. A talk out there takes three to five messages | As today |
| Pushing | From a question mark straight to the edge of the light nearest to it | `overland/` |

**How much:** 120 scenes for the wilderness, about 17 for each kind of land. The 24 of the [sketch](a-world-of-villages/people.yaml) are
the first drafts.

**Done when**

- Land of every kind, 100 of each: everybody can be reached, nobody stands in the water, and there is a way out.
- Whoever goes back to a flag finds the same land, the same people and what became of their answer.
- Nobody is met twice before everybody who fits has been met once.
- Going in takes less than a second and a half on a phone.

## Step 3: the bricks, and voices from the area

*Then one can:* visit 42 places that differ, and talk with people about what goes on there and around them, in the way people talk there.

| Part | What it does |
| --- | --- |
| Writing | The [briefs](a-world-of-villages/briefs.md), run in order: trades, sights, wilderness, people, what people say about each other, words, first lines, the reader |
| How much | What each of the 26 villages is known for, with 3 scenes; 8 everyday trades with 6; 16 sights with 3. That is about 170 scenes. 70 names for Spanish and 70 for the Caribbean side, and about 200 new words |
| Two ways of speaking | Central American Spanish, with *vos*, and Caribbean English. Each gets its own guidance with sources, like the ten there are |
| Small villages | One to four lots by the village's number, and in the middle the thing it is known for: 26 drawings |
| Sights | One screen each, on the same engine, and the five things they can be good for |
| Several languages | A villager has one partner on record for each language they speak, because a partner has exactly one. Same name, same face, same friendship |
| The card | What they speak, what can be seen, what they know, what is around, added to what they are told today |

**Voices**

1. From ElevenLabs' library, six voices for each accent that is heard here: Latin American, Mexican and Caribbean Spanish, and Jamaican
   English. That is 24. The [draft](a-world-of-villages/voices-by-accent.yaml) says which is heard where, and names four women from the
   area to begin with.
2. **Yours to do:** the voices are added to your account, which needs a paid plan. I bring a list with samples to listen to.
3. `server/app/inference/voices.py` maps seven names to stock voices today. It gets the table of accents, and answers with the
   closest voice when one is gone. `native/` sends the accent along with the language.
4. Deploying the server needs your word, as always. Until then everybody keeps one of today's seven.
5. The same table then serves the ten guided ways of speaking the app has: Spanish, Arabic, English, French and Chinese have accents enough.

**Done when**

- The loader refuses a scene that names an unknown phrase, has a blank nobody can fill or too few beats.
- The reader finds nothing left to correct.
- One scene of every trade and sight has been held with the model that plays the villagers, through the local server.
- Villagers use the Standard model today, because the Fast one skipped lines. With a fuller card both are tried again on the same twenty
  scenes. If the Fast one keeps up, it takes over.
- Ten villages in a row, drawn side by side: nobody takes one for another.
- Every villager in Central America has a voice with an accent from there or next to there, and keeps it.

## Step 4: the ring lives

*Then one can:* leave it alone and see what happens, and bring it back.

- Light and hedge follow the days since somebody last talked in there. A day is 24 hours, not midnight.
- Places and flags fall one at a time, the outermost whose loss keeps the ring whole.
- The pace is a setting. A guide explains it when the first ring grows weak, with the setting right there.
- From the globe one sees which ring is weak. Coming back shows what was lost, and what one talk brings back.

**Done when** the table in the design is a test, line by line; nothing somebody owns is ever lost; and a save left alone for a year opens
with every ring's first place free.

## Step 5: building brings people

*Then one can:* make a favorite village large.

- Empty lots, a choice of buildings that suit the land, coins, and somebody who arrives.
- What one trade needs from another, as talk and as presents.
- A larger village map, because more than five places do not fit on today's.
- Twelve more trades.

## Step 6: the rest of the globe

*Then one can:* find something written wherever one comes down.

- The land, the wilderness and the languages are there from step 2 on. What is missing is names, tales and scenes, region by region, in the
  order in which languages open.
- Order: the other Spanish regions, the Arabic ones with the Levant first, English, French, Chinese.
- 76 [places to come down at](a-world-of-villages/landing-places.yaml) come first, so that no part of the globe is only wilderness.
- Languages the app cannot teach yet: a greeting, and on in one that both know.

## How it is written

- The large model that builds this also writes the text, from the briefs, one page or list at a time. The result is checked in like any
  other content. How it came about is not kept.
- Any large model can take a brief. They have no ties to one.
- Content that is on the map already is corrected, not written again, so nothing changes under somebody's feet.

## What the sketch leaves behind

It is a throwaway, and none of its code goes into the app as it is. Five things in it worked and are built again, with tests: rivers that
grow inland, pages painted away from the screen, one camera for globe and map, wilderness from the map, and brambles wound around a
picture. The rules of the ring are written in Rust, from the same random test. The [sources](a-world-of-villages/sketch-source/README.md)
say what is where.

## Checks at the end of every step

`npm run check:fast`, native tests with Clippy, content checks, UI tests in three parts, `npm run build`, and the step played in the
isolated app with a live AI. What was not run is said.

## Open

| Question | Until then |
| --- | --- |
| Who reads the Spanish and English lines before release? | Marked as not reviewed, like all others |
| Sound of the map | The music of the village nearest, quieter |
