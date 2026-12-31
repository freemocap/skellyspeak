# world

Where villages can be, who lives in them, and what can be built and bought there. The
game reads these files directly, so a new place is data: no code and no artwork.

| File | Contents |
| --- | --- |
| `world-regions.yaml` | Places on the globe: language and variety, layout, look and residents |
| `village-templates.yaml` | Places to build and their prices, how many patches of brambles each has (`thorns`), shop items, what the café serves, the seven villagers, and three layouts |
| `stories.yaml` | What each villager says, visit by visit and message by message, and what they want the learner to decide |
| `first-words.yaml` | The words that a talk at absolute zero is made of |
| `local-stories.yaml` | How the first visit to a town begins, what the people at a sight tell, who knows somebody elsewhere, and what goes on in a town that a neighbor would mention |
| `areas.yaml` | What people grow, cook, make and play in about 150 parts of the world. Everybody in a town knows two of them, and nobody the same two as their neighbor |
| `wild.yaml` | Who is out in the wild, and what they need |
| `guests.yaml` | Who sits at the tables of a café, how many of them there are, and what they talk about |
| `cafe.yaml` | What guests order at the counter for whoever serves them, one, two and three of each, and how people say it |
| `square.yaml` | What can be seen of people on a town square, whom somebody can be looking for, and how one model is asked to say it and another one to read it. It holds for every language |
| `phrasebook.yaml` | A language's first words, what villagers say first to a beginner, and what the shop's goods and the things in people's rooms are called. The gym takes words and phrases to box with from here, and its numbers from one to six. The garden begins with the names of things and goods |
| `cities.yaml` | Every city of more than a million people, every capital of a nation, the largest city of every part of the world, and the research stations of Antarctica: the name, what people there call it, what it is known for and who the learner meets. The largest come first |
| `places.yaml` | Hand-authored real-world villages and sights with local stories and landing flags |
| `places-by-chance.yaml` | Where the villages and sights between the cities are. They were spread over the land by chance once; since then their IDs stay, because saves name them |
| `place-gazetteer.yaml` | Which real town, or real sight, each of them is, with its own coordinates and what it is known for |

What earns drops and coins, and the discounts, are in
[`../policies/behavioral-shaping.yaml`](../policies/behavioral-shaping.yaml).

## Open a language

Learners can settle where a language in `open_languages` is spoken; the other places are on the
map as "Coming soon". Opening one takes its entry in `phrasebook.yaml`: every phrase, every first
line, every shop item, everything in the rooms and at least one note. It takes an entry in `cafe.yaml` as well. Give what most varieties share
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

**The test for a scene:** a sane grown-up says this to a guest in their town, today, for a reason that anybody understands
at once. Arriving, eating and drinking, a room for the night, the way, the weather, the market, work in the garden, a letter, a
repair. If somebody has to explain why it is charming, it is out: no riddles, jokes or confused people, nobody who talks to
things, no guessing games. What makes one scene different from the next is the place, the hour, the food and what the person
does for a living.

- The villager carries the talk. Every message tells or shows something of their own and then asks one thing that people
  really ask. Never "say something", "tell me about yourself" or "what shall we talk about?".
- Each message makes sense after any answer to the one before, also after "no" and "I don't know".
- One small thing gets done by the end: the tea is on the table, the sign has its color, the guest knows where to go.
- Whoever is stuck wants to get out, says so, and says what they will do first when they are free. That is drama enough.
- People say their name with their hello, or when they ask for the learner's. As the second thing anybody says it answers nothing,
  so the loader refuses it there. Whoever wants to know asks, and is told.
- Have it read by somebody who does not know the game. Whoever wrote it is the last to notice that it is odd.

- `thorns` is for as long as the brambles have them, `freed` is told until the learner has decided what it asks
  for, and `later` take turns from then on. Only the guide has a `first` one: the welcome center stands
  open from the start, and everybody else is met among the brambles. The learner may talk with anybody first,
  in any order, and stands right beside them: brambles cannot hold a skeleton.
- `title` is what the learner reads about it before they walk up: interface text, so it needs a
  translation in every catalog. `{name}` is what the villager is called.
- `scene` is what the villager is told about it, in English: what has happened, and what can be seen of
  it. Leave out whatever the learner cannot see.
- `beats` are what they say, one message after the other. Each tells one thing and asks one thing, and
  follows from what was said before. Write what to say, not the words: "Say that the pot is empty, and ask
  what goes in first", never a line of dialog. A scene has one beat more than the replies that make a visit a
  whole one. Somebody who is stuck is talked with until they are free, so theirs has as many as you like.
- **Nobody says goodbye.** The learner says when a talk is over. The last beat may ask nothing: then the villager asks a guest's
  question from `then` in the same message, and goes on with `more` after that. So it says how the thing came out, and never
  that somebody has to go. If the last beat does ask something, `more` follows at once.
- `short` of a beat is the same for whoever knows almost nothing of the language, and all that they hear: "Hello! I am
  [your name]. Do you like coffee?" Eleven words at most, in three whole sentences at most, with one question, at the end;
  only the last line of a story may ask nothing. It is written the way people say it: "I am waiting for the bus", "Should I bring
  flowers?", "a lot of rain", because the AI turns it into other languages as it stands. It is made of the words in `first-words.yaml`. A scene that needs others lists
  up to three of them under `words`. It has to survive being translated word for word, so there are no idioms in it, and it is always
  clear who does what for whom: "Can you help me?", never "Can you help?". Say what it is about before you ask, and name whatever there is to choose from. What stands
  in `[ ]` is filled in by the AI and counts as one word: `[your name]` is the villager's, `[their name]` the learner's,
  `[neighbor]` and `[place]` are somebody who is stuck and where, `[known]` is what the town is known for. The loader refuses anything else.
- `answers` of a beat are phrases of the phrasebook that fit, the likeliest first. They become buttons. The next line has to
  make sense after each of them, so nobody asks "Is it your key?" and goes on as if the answer had been "no".
- Whatever a `short` line has in common with the phrasebook, the AI is given in the words of the phrasebook: the things to choose
  from, and whole sentences such as "Can you help me?".
- `inside` has it told in their room, and `shows` puts a box, a letter or a glass on the counter there. Whoever
  the learner talks with inside is asked about something that goes on inside, so everybody with a room needs
  one such scene among `later`. Whoever has no other scene left at the door asks the learner in.
- `wares` of a beat asks what the learner would like to have. As long as that is the question, naming something
  is asking for it.
- A scene that somebody can meet at the very beginning needs a first line under `openers` in
  `phrasebook.yaml`, with the same id. Its `meaning` is the `short` of the first beat.
- A `wish` is a decision that stays: the phrases that answer the first beat of a `freed` scene, and what is
  true once one of them has been said. What it looks like is drawn in
  `ui/src/features/world/art/wishes.ts`.

### Somewhere in particular

What happens in `stories.yaml` can happen in every village. `local-stories.yaml` is for what depends on the place. Its first lines
say what `at` can name: `coast`, `night`, `snow`, or the picture that a sight has on the map. The app takes what the learner has
heard least often, and tells nothing twice at one place. When somebody at a place has been freed, they greet a friend who lives
in the next closed place around there (`ties`), and that friend knows who has sent the learner. So what somebody says on leaving always
leads to a place that is on the map, close by and still to be freed.

Then read it aloud as a conversation, once with only the `short` lines, and answer each of them with everything that is offered, and with "no". If a line would
surprise somebody who only knows what is on the screen, it does not belong there.

## What is done by saying it

Saying goodbye, handing something over, buying, ordering and deciding: while a message is answered, a small AI model is
asked what it does. The questions are in [`../prompts/conversation/hearing.yaml`](../prompts/conversation/hearing.yaml); the app puts them
together for the moment, from what is in the bag, on the menu or on the shelf, and from the wish that is to be decided. So there are no phrases to
write for it, in any language. What helps it:

- `menu` of a place is what it serves, by the phrase that orders it. Each needs a picture in `ui/src/features/world/art/dishes.ts`.
- `about` of a `wish` says what is decided, in English: “what color the new awning of the shop has”. The options are named by their phrases.
- A thing, a dish or an option goes by its name in the learner's language and in English, so the names in `phrasebook.yaml` have
  to be what people call it.

Whoever answers does not wait for that. They are told everything the message can be at that moment, as one list in the words of `deeds` in
[`../prompts/conversation/visit.yaml`](../prompts/conversation/visit.yaml), and do the first that fits. That list and how to answer stand before the
next line of the story: a small model that has read its next line says it, whatever it was told before. After changing a question, record its answers again; see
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
  found under the brambles.
- `climate_biome`, `conversation_focus` and `ai_flavor_prompt_seed` are checked but not read
  yet. The last is kept for AI-written village details, which are not built.

After changing a Rust type behind these files, run `npm run content:schemas` and
`npm run contracts`.

## Add or change a city

Cities are written in `tools/world-gazetteer/cities-1.txt` to `cities-5.txt`: a name, what it is known for and
who the learner meets there. Where they lie, how large they are and whether they are a capital comes from GeoNames. The stations of
Antarctica are in `stations.txt`, with coordinates from Wikidata. Write the file anew with `tools/world-gazetteer/build_cities.py`; its
first lines say how.

Whether a small place has its real name is checked by `node ui/tools/survey-places.ts`, which also finds one for a place that has none.

A city that the whole world knows by one building has it on the map and inside: `ui/src/features/world/art/famous.ts` names the city by its ID and
draws the building from shares of its height. It has to be recognized when it is 16 pixels tall.

## Gazetteer data provenance and licenses

`cities.yaml` takes its coordinates, sizes and local names from **GeoNames** (`cities15000`, CC BY 4.0). What the cities
are known for and who lives there was written for the game. `people` is how many thousand live there. It decides how large
a place is drawn and from how far away it can be seen; `tools/world-gazetteer/add_people.py` writes it into
`place-gazetteer.yaml` as well.

`place-gazetteer.yaml` is generated offline by `tools/world-gazetteer/fetch_places.py` and
`tools/world-gazetteer/validate_and_export.py` from open geographic and encyclopedic sources:

- **GeoNames** (`cities5000`, `admin1CodesASCII`, `countryInfo`): https://www.geonames.org/ —
  licensed under Creative Commons Attribution 4.0 International (CC BY 4.0).
- **Wikidata** (geographic coordinates and point-of-interest classes): https://www.wikidata.org/ —
  licensed under Creative Commons CC0 1.0 Public Domain Dedication.
- **Wikipedia** (introductory summaries distilled into short `known_for` lines, linked per place
  via `wikipedia_url`): https://en.wikipedia.org/ — licensed under Creative Commons
  Attribution-ShareAlike 4.0 International (CC BY-SA 4.0).

## The sky

- **Stars**: 5,080 of them, down to magnitude 6, from the **Yale Bright Star Catalogue** (5th revised edition, Hoffleit and
  Warren 1991, public domain). `tools/world-gazetteer/build_stars.py` packs them into `ui/src/domain/world/stars.json`.
- **Constellations**: the 88 of the International Astronomical Union. Their lines come from **d3-celestial** (Olaf Frohn, BSD 3-Clause;
  the notice is in `ui/src/domain/world/CONSTELLATIONS-LICENSE.txt`), and their names in eight languages from `tools/world-gazetteer/constellations.txt`.
  `build_constellations.py` puts both into `ui/src/domain/world/constellations.json`; every end of a line is a star of the catalogue.
- **Clouds**: the picture of each day from **NASA GIBS** (Global Imagery Browse Services, corrected reflectance of VIIRS on
  NOAA-20), which `native/src/world/clouds.rs` asks for. We acknowledge the use of imagery provided by services from NASA's
  Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).
- **Lightning**: the density of strikes of the last minutes, from the Lightning Detection Network of **NOAA nowCOAST**. `native/src/world/weather.rs` asks for it. Storms are not drawn: they are in the clouds.
- **Sun and moon**: worked out from the date in `ui/src/domain/world/sun.ts`.
- **Planets**: worked out in `ui/src/domain/world/planets.ts` from the approximate positions that **NASA's Jet Propulsion Laboratory** gives for 1800 to 2050
  (E. M. Standish). On three dates they agree with JPL Horizons within a quarter of a degree.

Each has its switch and its source under **Layers** on the globe (`ui/src/features/world/Layers.tsx`). What is switched off is not asked for.
