# Switches that do one thing each, and cities one can see and press

- **Status:** Built on 29 December 2026, on top of 5.6.0, together with the flat map and the coverage page ([31](31-coverage-flat-map-and-data-page.md)). It
  goes out with 5.7.0. The user has not said yet what they think of it.
- **Asked for on 29 December:** The switches of the map "don't make sense", "some things are broken", "some of those are redundant", and it takes "a flim-flammy
  shell game to try to get it to match". The dots of the cities are "impossible to see, especially when you're wandering around": scale them by population, and
  make the really big ones easy to press.
- **Not asked for in this form:** how it was solved. Everything under "What it is now" is a decision of Claude's.

## What was wrong in 5.6.0

| Seen | Cause |
| --- | --- |
| **Languages** on, and the lights of the cities and their names, SkellyNet, the glow of cleared land, the lightning and the clouds over land were gone, while their switches stayed lit | Each of them asked first whether the languages were off |
| **Languages** off, and the learner's own were still in color on cleared land | That glow had no switch |
| The languages were in color while their switch was dark | Opening the list showed them, and did not press the switch |
| Two switches for SkellyNet | One stood in the middle of the bar and one in its corner. Pointing at the second one showed the lines although they were switched off |
| **Brambles** off, and they were back a little closer | The switch was for the globe alone. The map one walks on and the towns had them still |
| From the map one walks on, all the switches were gone | They were hidden there, although brambles and SkellyNet can be seen there |
| SkellyNet from far off was a few thin lines | The golden plates of its towns only came much closer to the ground |
| A language had another color as soon as another one was practiced | The colors were given out from the practiced one on |
| Two keys had the same picture | Layers and the atlas |
| City lights hard to see | Those that nobody is there for yet, which is nearly all of them, were drawn at half strength. There were six sizes, from 1 pixel to 7. The sights between the towns were as bright as the towns |
| Large cities hard to press | A press counted 13 pixels around the middle, for a village and for Tokyo alike |
| A linked town whose plate lay beside its houses | The map moves towns apart that are close together. The plates did not know that |

## What it is now

**Switches.** Each does one thing, wherever it can be seen, and is lit exactly while that is there.

- **Languages** lays the colors over the land. Lights, names, brambles, clouds and SkellyNet stay as their own switches say. Opening the list presses it. Closer
  than the map from above there are no colors, so it is gone from the bar there.
- **Mine, Supported, All** stand at the top of the list and in the head of the flat map. They are one choice.
- **Brambles** off means none anywhere: globe, map, the pictures of the towns, and the towns themselves. Nothing is cleared by that, and nobody lets go sooner.
- **SkellyNet** is there once, with the list of its towns beside it, as soon as there is a town on it. Its plates can be seen from the whole globe.
- **Layers** has what is left: names, clouds, lightning, the sky and the clock.
- A language keeps its color, whichever one is practiced.

**Lights.** A city with four times the people has a light about twice as wide (`acrossOf` in `overland/state.ts`), from 3 of its pixels for a village to 14
for Tokyo.

- Whoever walks about sees each three pixels wider, on a dark ring, so that it stands out from grass, sand and brambles alike.
- A town that nobody is there for has 88 % of the strength of the others, and not half of it. Sights have 60 %, and are small diamonds, so that the towns come first.
- Small lights lie on top of large ones, and the learner's own on top of all.
- A press counts 13 pixels around the middle, or 6 beside the edge of a large light. For a finger it is 26 and 14. Between two that lie close together, the larger one is meant.
- Plates of SkellyNet that touch grow into one golden shape. Before, their rings cut through each other.

## What was checked

All of it on Windows, on 29 December.

- **Tests and gates:** 1,418 native tests, 4,397 interface tests in 471 files, 659 server tests, formatting, Clippy, contracts, the fast check, the build, the
  design system, links, and room and words on every screen in English, German and Arabic. Each new behavior was broken once, to see that its test notices.
- **The real app with a copy of a played save,** as large as a phone and as a desktop window: all eight ways the three switches can stand, brambles off on the way
  down into a town and out again, both lists, the flat map and the way from it to a place, another language practiced, and lights pressed beside their middle.

## What was not tried

- **A real phone.** The size of a finger is an assumption.
- **Whether that many colors at once are too many.** Under **Supported** there are 39. No two neighbors have the same one, but two languages far apart can have.

## What carries over from before

Up to 5.6.0 the switches meant something else, so at the first start after it everybody sees what they saw before: their own languages in color, or all of them
for whoever had that switch on. Brambles are on again once, because off was for the globe alone. From then on every switch stays as it was left
(`kept()` in `ui/src/state/world/sky.ts`).
