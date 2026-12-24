# world

Where villages can be, who lives in them, and what can be built and bought there. The
game reads these files directly, so a new place is data: no code and no artwork.

| File | Contents |
| --- | --- |
| `world-regions.yaml` | Places on the globe: language and variety, layout, look and residents |
| `village-templates.yaml` | Places to build and their prices, shop items, the seven villagers, and three layouts |
| `phrasebook.yaml` | A language's first words, what villagers say first to a beginner, and what the shop's goods are called |

What practice earns, discounts and level sizes are in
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
  conversation. `scene` in `village-templates.yaml` is what is going on as the learner walks up
  for the first time; `later_scenes` take turns on the visits after that.
- `unlock_town_level` is the village level a place needs before it can be built.
- `climate_biome`, `conversation_focus` and `ai_flavor_prompt_seed` are checked but not read
  yet. The last is kept for AI-written village details, which are not built.

After changing a Rust type behind these files, run `npm run content:schemas` and
`npm run contracts`.
