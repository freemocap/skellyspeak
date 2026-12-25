# world

Where villages can be, who lives in them, and what can be built and bought there. The
game reads these files directly, so a new place is data: no code and no artwork.

| File | Contents |
| --- | --- |
| `world-regions.yaml` | Places on the globe: language and variety, layout, look and residents |
| `village-templates.yaml` | Places to build and their prices, how many patches of thorns each has, shop items, the seven villagers, and three layouts |
| `stories.yaml` | What is going on with each villager, visit by visit, and what they want the learner to decide |
| `phrasebook.yaml` | A language's first words, what villagers say first to a beginner, and what the shop's goods are called |

What earns drops and coins, and the discounts, are in
[`../policies/behavioral-shaping.yaml`](../policies/behavioral-shaping.yaml).

## Open a language

Learners can settle where a language in `open_languages` is spoken; the other places are on the
map as "Coming soon". Opening one takes its entry in `phrasebook.yaml`: every phrase, every first
line, every shop item and at least one note. Give what most varieties share under `lines`, `openers`
and `goods`, and only the differences under `varieties`. Have a speaker read it first. Every resident
of its regions also needs a `voice` that suits them, different from their neighbors'.

## Add a region

1. Copy an entry in `world-regions.yaml`. Give it its own `id`, `label`, `coordinates` and
   `time_zone`.
2. Set `default_language`, `default_variety` and `default_template`. Learners can choose
   another language for the village; the region supplies the usual one.
3. Fill in `look` from the names the schema allows. It names materials, plants and shapes.
   Colors belong to the renderer, never to a region.
4. Name one resident per villager in `village-templates.yaml`, in the language's own
   script. Add `romanized_name` exactly when the app shows that language with one, and a `voice`
   where the language is open.
5. Run `npm run content:check`, then look at it in the browser:
   `/tools/world-preview.html?region=<id>` on the UI development server.

## Write a story

Every villager has a story in `stories.yaml`: scenes that take turns, one for each visit.

- `thorns` are for as long as they are stuck, `freed` is the first visit after that, and `later` go
  round from then on. Only the guide has a `first` one, because nobody else can be met without them.
- `title` is what the learner reads about it before they walk up: interface text, so it needs a
  translation in every catalog. `{name}` is what the villager is called.
- `scene` is what the villager is told, in English. Give them something that is happening right now, that
  the learner's answer can change. "They want to get to know you" is an interview, not a scene.
- A scene that somebody can meet at the very beginning needs a first line under `openers` in
  `phrasebook.yaml`, with the same id and at least two phrases that answer it.
- A `wish` is a decision that stays: three phrases of the phrasebook, and what is true once one of them has
  been said. What it looks like is drawn in `ui/src/features/world/art/wishes.ts`.

## Rules the loader enforces

- Every language the app offers needs at least one region, because villagers are named by a
  region that speaks their language.
- Seven residents with different names for every region, the guide among them.
- Every open language has its first words and first lines, romanized exactly when the app shows it
  that way. A first line is answered by phrases of the same book.
- Everybody who can be met has a voice the speech service knows.
- `x` and `y` of a layout slot run from 0 to 1. They say where on the lot a building belongs,
  not where its pixels go.

## What each field is for

- `coordinates` decide where the sun stands, and so how dark a village is. `time_zone` is what
  its clock says. Use an IANA name that iOS 15 already knew; a test asks the browser about each.
- `architecture_seed` and `local_flavor_tags` become part of the villagers' background in
  conversation, and `personality_seed` of a villager says how they are.
- `thorns` of a place is how many understood replies it takes to open it, one patch for each. The
  square's wake the village. Only the welcome center has none.
- `upgrade_cost` is what a stage of a place costs, in coins. The first one costs nothing: it is what is
  found under the thorns.
- `climate_biome`, `conversation_focus` and `ai_flavor_prompt_seed` are checked but not read
  yet. The last is kept for AI-written village details, which are not built.

After changing a Rust type behind these files, run `npm run content:schemas` and
`npm run contracts`.
