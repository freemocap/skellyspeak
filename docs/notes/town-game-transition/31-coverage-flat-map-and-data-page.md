# Coverage: which languages, a flat map, and a page with the numbers

28 December 2026. It follows the user's message of 08:27. Built: who stands in, what is heard in capitals and big cities, the flat map, and the page with the numbers. The languages to add are a proposal.

It was built beside 5.4.0, and brought onto 5.6.0 on 29 December, for 5.7.0. Changed on the way: the story of the cleared land knows that a town of a higher rank on SkellyNet holds more land, and the three keys have moved from the globe into the list of languages ([44](44-switches-and-city-lights.md)).

## What the user asked for

- Persian and Punjabi are missing while Estonian is there. "We need to have better coverage."
- Where a language is not covered, its places speak "something which is geographically or linguistically similar to it", never the language that is being learned. Iran spoke Spanish.
- All supported languages at once on the map, and all chosen ones at once.
- A switch from the globe to a flat map.
- A page with data: for each language, how much of the part of the world that speaks it has been cleared of brambles, and how that falls in a straight line over time as they grow back.

## What is there today

- The first twelve languages were the most spoken. The next 27 were chosen by the makers' figures alone: at most 5 of 100 words heard wrong. How many people speak a language played no part, and Urdu and Bengali, open since the first round, are heard worse than that.
- Where no open language was heard at a place, the map took the first one that the learner practises. That is why Iran spoke Spanish. It has been changed; see below.

## Languages to add

Sorted by first-language speakers in `languages-and-their-support/languages.json` (Wikidata), with a voice, listed by Google for writing, and at most 20 of 100 words heard wrong by the makers' figures: Punjabi, Marathi, Telugu, Tamil, Javanese, Gujarati, Persian, Hausa, Odia, Burmese, Uzbek, Filipino, Azerbaijani. In real phone calls it is more for India's languages (Voice of India): Marathi 12.9, Punjabi 15.6, Tamil 20.4, Odia 20.7, Gujarati 21.2, Telugu 23. Swahili belongs to them for its many second-language speakers. The four left over from the round before: Icelandic, Malay, Latvian, Kannada.

Heard too badly to speak with (50 of 100): Pashto, Amharic, Yoruba, Somali, Khmer, Sindhi. They could begin by typing, as Irish does.

## Who stands in

Built. `talkedWith` in `ui/src/domain/world/spoken-there.ts` decides for the labels, the pages and the core alike:

1. What is heard at a place and open: one of the learner's own first, else the strongest.
2. Else what stands in for the strongest language there (`standInFor`): the open one with the smallest distance between where the two are spoken, a third less for each ancestor that they share after the oldest one (Glottolog, `families.json`). What the learner practises has no say in it.
3. At the South Pole, where people of all countries work, whatever the learner speaks.

So every town of a language has the same one: Persian and Pashto have Urdu; Azerbaijani and Turkmen Turkish; Uzbek, Kazakh, Armenian and Georgian Russian; Kurdish, Hebrew, Amharic and Somali Arabic; Marathi, Gujarati and Nepali Hindi; Tamil Malayalam; Burmese and Lao Thai; Khmer Vietnamese; Icelandic Danish; Slovene Bosnian, Croatian, Serbian; Swahili, Hausa and Tagalog English; Malagasy French. All 315 were read through. One ancestor less in common counts for little on purpose: two languages that are only both Indo-European do not understand each other, and with a full third for that one too, Kurdish towns spoke Russian and Samoa Indonesian.

A village that has been made already keeps its language once the learner has said something to anybody there. Until then its people start over in what is talked there today (`talk_anew` in `native/src/world/overland.rs`), so Tehran turns from Spanish to Urdu, and to Persian as soon as that is open. The seed, the houses and the mark on the map stay; whoever had only greeted the learner is put away with that greeting.

## What is heard in capitals and big cities

The rule is only as good as the map, so all 244 capitals and the 319 other cities with more than a million people were read through. Corrected in `content/world/tongues.yaml`: English in Nairobi, Lagos, Manila, Suva and on the islands of the Pacific, the Caribbean and the Atlantic where it is official; French in Lomé, Douala and Mayotte; Arabic in Tunis, Nouakchott, Mosul and Tangier; Lingala in Kinshasa, Sango in Bangui, Amharic in Addis Ababa, Dzongkha in Thimphu; Kannada in Bengaluru, Tamil in Chennai, Hindi in Mumbai; Mandarin in Taipei. German no longer reaches Ljubljana, nor Greek Izmir, Turkish Aleppo or Tibetan Rangpur. How strongly each is heard is drawn by hand and is not a measured share.

## Flat map and all languages at once

Built on 28 December.

- **Mine, Supported, All.** Three keys, of which one is on, at the top of the list of languages and in the head of the flat map. The choice is one for both and is kept (`among` in `ui/src/state/world/sky.ts`). Languages that are not wanted have neither a color nor a name; the land they are spoken on looks like land that nobody has cleared.
- **The flat map** (`ui/src/features/world/overland/FlatMap.tsx`) opens with the folded map beside the zoom keys and lies over the globe, which stands still under it. It is the Equal Earth projection (`ui/src/domain/world/flat.ts`), so a share of the sheet is a share of the world. Its middle is at 11° E: the edge runs through the Bering Strait. `flat-painter.ts` paints it with the tones of the globe (`globe-tones.ts`), once covered and once clear, so that another day is put together in three milliseconds.
- One press on the map or in the table shows one language alone. A double press goes there on the globe.

## The page

Built on 28 December, on the same page as the flat map.

- **A row for the world and one for each language** that is wanted: how much of its land is clear today, and how much in 30 days if nobody is talked with. The land of a language is every cell of the globe where it is the one heard most, or a second one that is heard at least 0.38 times as much (`secondIn` in `tongues.ts`), exactly what the map paints. What lies in several circles counts once (`ui/src/domain/world/coverage.ts`).
- **The line** goes from 30 days ago to 30 days from now, solid and then dashed. Whoever points at a day sees the map of that day.
- **Where it comes from:** `held_land` in `native/src/world/held.rs` replays every mark and every dewdrop since the beginning, and goes on with the rule by which places fall. Nothing new is stored, so there is no new format.
- **No straight line.** The proposal said that every circle fades in a straight line. It does not: a place is clear as a whole until it falls, one after the other, each some days after the one before. The line goes down in steps, which are even, because the days between them are.
- **What the numbers rest on:** the language areas are drawn by hand in `content/world/tongues.yaml`. The page says so and links there.
- On this PC the numbers take 0.1 s when the page is opened for the first time, and the map 0.04 s for each change of the languages. Its canvas and what it is made from are counted as "flat map" in the log: 5.7 MB at 832 dots across.

