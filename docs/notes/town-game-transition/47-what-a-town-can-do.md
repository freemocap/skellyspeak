# What a town can do: signs on the map, a range that grows, and neighbors who talk about it

- **Status:** Built on 30 December 2026, on top of 5.9.0. The user has not seen it yet.
- **Asked for on 30 December, 08:52:** "something that shows from the outside whether a given city has a gym and a cafe", so that one can tell "which cities have
  gyms and cafes for me to go into"; "the transmission power of a city has a multiplier based off of how much it's cleared, what kind of amenities and what has
  been built in it"; and "connect things like the cafe and the gym to the Skelly net so people will talk about it as I go".
- **Not asked for in this form:** the numbers, the look of the signs, and what people say. Those were decided while it was built.

## From outside

- A town of the learner's has a small cup, a barbell or a watering can under it for a café, a gym or a garden that one can go into. One that brambles still have
  is not shown.
- They are there at every distance, from the whole globe down to the ground, also under a town that there is no room for a picture of. Close to the ground they
  stand on a plate. With the names of cities switched on they come after the name, and where a name has no room they stay without it.
- They never lie on each other, on a name or on Skelly. No name takes their room (`overland/place-names.ts`).
- Whoever points at a town, or presses it, reads its name and what each sign stands for. The words are in the reader's language, and there are none in the pictures.
- Under **Layers** there is a switch that shows the signs themselves. It switches them, and does nothing else. It is on at first.
- The same signs stand on the card of a town, beside the names in the list of hubs, and beside the towns on the page of a language, where they come first.

## Range

The land a town frees, its ground on SkellyNet and its links are what they were, times its range. That starts at 1, and each of these adds to it:

| What | Adds |
| --- | --- |
| All brambles cleared, besides those on the square. A part of them adds a part | 20 % |
| A café, a gym, a garden, as soon as one can go in | 10 % each |
| A workshop, a cottage | 3 % each |
| Each improvement of a building, and each bag in the gym | 2 % |

The numbers are in `content/policies/behavioral-shaping.yaml` (`town_range`), the rule is in `native/src/world/range.rs`. It is worked out from what stands in the
town, so there is no new table and no new save format.

- **It only ever adds.** Nothing that is cleared, built or bought can cost anybody land or a link. One test takes 98 random steps in seven towns and compares
  everything before and after each.
- **No town depends on another.** Who feeds whom on SkellyNet goes by people and rank alone, as before. Otherwise a gym in a village would take a feeder from the
  city beside it.
- **There is a ceiling for the net.** Links end at 3,240 km and the ground of a town at 1,023 km. The largest cities could have that already, with the highest rank
  and five feeders. A built-up town gets there sooner. Beyond that there are cables. Where a rank would not make links any longer, it does not say so.
- **It shows at once.** What comes into sight is marked in the same step, as after a rank was bought. Back on the map, the ring grows, and a line says how much land
  it was and how many new places.
- **It can be read where one decides.** The card and SkellyNet's panel have one line, "Range ×1.38". It opens into what is there, what is still missing and what
  that costs. An empty lot, the next improvement and a bag that is not there yet say what they would add. The rules list all of it.
- The map of the past and the future (note 31) knows the day of every patch and every building, so its land grows on the right days.

**Played through.** Land in km around the town, by its rank on SkellyNet. It is the same for a village and for a metropolis.

| Town | Range | Rank 1 | Rank 2 | Rank 3 | Rank 4 |
| --- | --- | --- | --- | --- | --- |
| Hardly cleared | ×1 | 180 | 243 | 315 | 396 |
| Half cleared, with a café | ×1.2 | 216 | 292 | 378 | 475 |
| Cleared, with all three games | ×1.5 | 270 | 365 | 472 | 594 |
| Everything built and improved | ×1.81 | 326 | 440 | 570 | 717 |

The longest links in km:

| Town | Hardly cleared, rank 1 to 4 | Everything built, rank 1 to 4 |
| --- | --- | --- |
| 3,000 people | 163 to 490 | 296 to 887 |
| 40,000 people | 254 to 763 | 460 to 1,381 |
| 900,000 people | 514 to 1,541 | 930 to 2,790 |
| 22 million people | 720 to 2,160 | 1,303 to 3,240 |

717 km is about the way from Paris to Marseille. The land inside is a sixth of Europe. It takes the highest rank, every building, every improvement and both bags, which
is about 2,600 coins.

A town that was laid out by hand has a house on every plot, so nobody can build a gym there. The most that it can have is ×1.74. Its card only lists what it can have.

## People talk about it

- A round at the bar or at a bag, a shift in the café and, once it calls it, a round in the garden end with `board::games::tell`. A new café, gym or garden and a
  bag that was hung are news as well.
- There is one piece of news at most for each town, game and day. The best round of the day stays, unless somebody has written about it already.
- It is true. Whoever writes gets what happened, when, and what they had to do with it themselves: "You asked for “dos tés”, got something else at first, and had to
  say it again." Everything else is left out, records and speed too.
- **On SkellyNet** one post at most in a wave is about it, and the next three are about something else. Whoever was there writes, or else somebody of that town, or
  else somebody from a town that a road leads to. What they add of their own changes: what they did there, a question to the others, what they do next time.
- **Words that were hard come back.** What a guest wanted is said again as an order. A word from the bag or the garden stands in a sentence about somebody's own day.
  A whole line from the bar is only quoted as what it is, a line that somebody had said once.
- **In a talk** everybody in that town knows of it for three days. One of them at a time begins with it.

**Heard with the real model** (Gemini 3 Flash through the local server) in Spanish, Arabic, Japanese, French and German, 164 requests in all, about 22 cents:

- "Skelly atendió a seis personas hoy. Yo pedí dos tés y un trozo de tarta y tuve que repetir."
- "Gestern hat Skelly am Sandsack geboxt und bei jedem Schlag gesprochen. Wer trainiert dort noch vor der Arbeit?"
- In a talk: "Me contaron que construiste un gimnasio en el lote vacío. Pienso ir para hacer algo de ejercicio, ¿qué máquinas pusiste?"

The first wording gave praise, invented records, macaws and a skeleton without a name. What helped was to say what happened in plain sentences without figures that
sound like a record, to name one thing that the writer adds, and to give a hard word a place in the writer's own day. Models translate "guests" as people who were
invited, so the café has customers there.

## What was checked

All of it on Windows, on 30 December.

- With tests: the rule, step by step, and what it does to the map, to SkellyNet and to the promises for the next rank; the history of the land; one piece of news a
  day; who writes about it, and that three other posts come in between; the signs on the map, on the card, in the panel and in the lists.
- By eye, in the previews: all of these on a desk and on a phone 412 px wide, in English, German and Arabic.
- Room and words on every screen in English, German and Arabic. The switch has no words, because the list of layers had no room for three more.

## What was not tried

- The app itself with a real save, a real phone, and anything but Windows.
- Whether ×1.81 at the highest rank is too much. If so, `cleared` and the three games are the numbers to lower.
- A save from before gets its larger land the first time it is opened, all at once.
- Six posts in a row from the same café. The three turns and nine questions may show after some weeks.
