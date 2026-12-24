# world

Where villages can be, who lives in them, and what can be built and bought there. The
game reads these files directly, so a new place is data: no code and no artwork.

| File | Contents |
| --- | --- |
| `world-regions.yaml` | Places on the globe: language and variety, layout, look and residents |
| `village-templates.yaml` | Places to build and their prices, shop items, the six villagers, and three layouts |

What practice earns, discounts and level sizes are in
[`../policies/behavioral-shaping.yaml`](../policies/behavioral-shaping.yaml).

## Add a region

1. Copy an entry in `world-regions.yaml`. Give it its own `id`, `label`, `coordinates` and
   `time_zone`.
2. Set `default_language`, `default_variety` and `default_template`. Learners can choose
   another language for the village; the region supplies the usual one.
3. Fill in `look` from the names the schema allows. It names materials, plants and shapes.
   Colors belong to the renderer, never to a region.
4. Name one resident per villager in `village-templates.yaml`, in the language's own
   script. Add `romanized_name` exactly when the app shows that language with one.
5. Run `npm run content:check`, then look at it in the browser:
   `/tools/world-preview.html?region=<id>` on the UI development server.

## Rules the loader enforces

- Every language the app offers needs at least one region, because villagers are named by a
  region that speaks their language.
- Six residents with different names for every region.
- `x` and `y` of a layout slot run from 0 to 1. They say where on the lot a building belongs,
  not where its pixels go.

## What each field is for

- `coordinates` decide where the sun stands, and so how dark a village is. `time_zone` is what
  its clock says. Use an IANA name that iOS 15 already knew; a test asks the browser about each.
- `architecture_seed` and `local_flavor_tags` become part of the villagers' background in
  conversation. `scene` in `village-templates.yaml` is what is going on as the learner walks up.
- `unlock_town_level` is the village level a place needs before it can be built.
- `climate_biome`, `conversation_focus` and `ai_flavor_prompt_seed` are checked but not read
  yet. The last is kept for AI-written village details, which are not built.

After changing a Rust type behind these files, run `npm run content:schemas` and
`npm run contracts`.
