# world

Where villages can be, who lives in them, and what can be built and bought there. The
game reads these files directly, so a new place is data: no code and no artwork.

| File | Contents |
| --- | --- |
| `world-regions.yaml` | Places on the globe: language and variety, layout, look and residents |
| `village-templates.yaml` | Places to build and their prices, how many patches of thorns each has, shop items, what the café serves, the seven villagers, and three layouts |
| `stories.yaml` | What each villager says, visit by visit and message by message, and what they want the learner to decide |
| `phrasebook.yaml` | A language's first words, what villagers say first to a beginner, and what the shop's goods and the things in people's rooms are called |

What earns drops and coins, and the discounts, are in
[`../policies/behavioral-shaping.yaml`](../policies/behavioral-shaping.yaml).

## Open a language

Learners can settle where a language in `open_languages` is spoken; the other places are on the
map as "Coming soon". Opening one takes its entry in `phrasebook.yaml`: every phrase, every first
line, every shop item, everything in the rooms and at least one note. Give what most varieties share
under `lines`, `openers`, `goods` and `things`, and only the differences under `varieties`. Have a speaker read it first. Every resident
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

Every villager has a story in `stories.yaml`: scenes, one for each visit.

- `thorns` is for as long as they are stuck, `freed` is told until the learner has decided what it asks
  for, and `later` take turns from then on. Only the guide has a `first` one, and more than one for the
  thorns, because nobody else can be met without them.
- `title` is what the learner reads about it before they walk up: interface text, so it needs a
  translation in every catalog. `{name}` is what the villager is called.
- `scene` is what the villager is told about it, in English: what has happened, and what can be seen of
  it. Leave out whatever the learner cannot see.
- `beats` are what they say, one message after the other. Each tells one thing and asks one thing, and
  follows from what was said before. Write what to say, not the words: "Say that the pot is empty, and ask
  what goes in first", never a line of dialog. The first begins the visit and the last ends it, so a
  scene has one beat more than its visit has replies. Somebody who is stuck is talked with until they are
  free, so theirs has as many as you like.
- `answers` of a beat are phrases of the phrasebook that fit, the likeliest first. They become buttons.
- `inside` has it told in their room, and `shows` puts a box, a letter or a glass on the counter there. Whoever
  the learner talks with inside is asked about something that goes on inside, so everybody with a room needs
  one such scene among `later`. Whoever has no other scene left at the door asks the learner in.
- `wares` of a beat asks what the learner would like to have. As long as that is the question, naming something
  is asking for it.
- A scene that somebody can meet at the very beginning needs a first line under `openers` in
  `phrasebook.yaml`, with the same id.
- A `wish` is a decision that stays: the phrases that answer the first beat of a `freed` scene, and what is
  true once one of them has been said. What it looks like is drawn in
  `ui/src/features/world/art/wishes.ts`.

Then read it aloud as a conversation. If a line would surprise somebody who only knows what is on
the screen, it does not belong there.

## What is done by saying it

Saying goodbye, handing something over, buying, ordering and deciding: before anybody answers a message, a small AI model is
asked what it does. The questions are in [`../prompts/conversation/hearing.yaml`](../prompts/conversation/hearing.yaml); the app puts them
together for the moment, from what is in the bag, on the menu or on the shelf, and from the wish that is to be decided. So there are no phrases to
write for it, in any language. What helps it:

- `menu` of a place is what it serves, by the phrase that orders it. Each needs a picture in `ui/src/features/world/art/dishes.ts`.
- `about` of a `wish` says what is decided, in English: “what color the new awning of the shop has”. The options are named by their phrases.
- A thing, a dish or an option goes by its name in the learner's language and in English, so the names in `phrasebook.yaml` have
  to be what people call it.

What a villager is told when something was done is in `deeds` of
[`../prompts/conversation/visit.yaml`](../prompts/conversation/visit.yaml). After changing a question, record its answers again; see
[the recorded talks](../../tools/test-fixtures/village-talks/README.md).

`suggestions` in `phrasebook.yaml` are the phrases that are offered as buttons for taking leave, buying and giving.

## Rules the loader enforces

- Every language the app offers needs at least one region, because villagers are named by a
  region that speaks their language.
- Seven residents with different names for every region, the guide among them.
- Every open language has its first words, first lines and names of things, romanized exactly when the
  app shows it that way.
- A scene has a beat for every reply of its visit, and every beat is answered by phrases of the book.
- Everybody who can be met has a voice the speech service knows.
- `x` and `y` of a layout slot run from 0 to 1. They say where on the lot a building belongs,
  not where its pixels go.

## What each field is for

- `coordinates` decide where the sun stands, and so how dark a village is. `time_zone` is what
  its clock says. Use an IANA name that iOS 15 already knew; a test asks the browser about each.
- `architecture_seed` and `local_flavor_tags` become part of the villagers' background in
  conversation, and `personality_seed` of a villager says how they are.
- `thorns` of a place is how many understood replies it takes to open it, one patch for each. The
  square's wake the village. Only the welcome center has none. The last few only let go in a talk with
  whoever is stuck there; see `left_for_their_own_talk` in the policy.
- `upgrade_cost` is what a stage of a place costs, in coins. The first one costs nothing: it is what is
  found under the thorns.
- `climate_biome`, `conversation_focus` and `ai_flavor_prompt_seed` are checked but not read
  yet. The last is kept for AI-written village details, which are not built.

After changing a Rust type behind these files, run `npm run content:schemas` and
`npm run contracts`.
