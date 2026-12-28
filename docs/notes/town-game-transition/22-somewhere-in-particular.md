# Somewhere in particular

- **Status:** Implemented behavior and verification results, 2026-12-26. Not in a release yet.
- **Asked for on 2026-12-26:** "Every conversation starts exactly the same, at the end they mention a random place out of nowhere, there's nothing pulls me into each
  space." "Generate them from things we actually know about the cities." "Make the outer view the main entry point." "Turn storms, lightning, constellations on and off,
  with a little info that says where that data comes from." "Every nation capital. Don't show the names by default." "Points of interest on Antarctica."

## What there is now

| Wish | What it became |
| --- | --- |
| The globe as the main view | The app starts on it, as the learner has made it, with a button back to the last place |
| Layers with sources | `Layers`: city names, clouds, lightning, stars, planets, constellations, star names. An **i** beside each names its source and links to it. Storms had pictures of their own until 2026-12-27 |
| Obvious switches from outside | Languages, their list, Brambles and Layers stand on the globe |
| Capitals, names on hover | 244 capitals, marked by a star. No name is on the map until somebody points at the place |
| Antarctica | 36 research stations and the South Pole, with the people who really work there: cooks, divers, ice drillers |
| Conversations that differ | 35 ways to arrive, 50 stories at sights, 18 new ones for people who are stuck, two real things about its part of the world for everybody in a town |
| No random tips | Whoever is freed first at a place greets a friend in the next closed place around there. That friend knows who sent the learner |
| Places that pull | 56 cities have their real building, 53 different ones: on the map, and inside, where the view rests on it for a moment on the way in |

## Rules that came out of it

- **Nothing is made up about a real place.** What a town is known for has a source, or is common knowledge about its part of the world.
- **A building is a promise.** Whatever stands on the map stands inside as well, dark as long as the brambles have the city, and lit in the evening after that.
- **A tip has to lead somewhere:** a place on the map, nearby and still closed.
- **A tie does not say how two people are related** beyond what neither language nor gender can get wrong: "they learned to swim together".

## Where it is

| What | Where |
| --- | --- |
| Arrivals, sights, ties, what goes on in a town | `content/world/local-stories.yaml`, `native/src/configuration/local_stories.rs` |
| What is typical where | `content/world/areas.yaml` |
| Which story whom | `native/src/world/scenes.rs`, `here.rs`, `overland.rs` |
| Layers | `ui/src/features/world/Layers.tsx`, `ui/src/state/world/sky.ts`, `ui/src/features/world/overland/weather-painter.ts` |
| Famous buildings | `ui/src/features/world/art/famous.ts`, `ui/src/domain/world/grand.ts` |

## Left out on purpose

- The list of Antarctic stations that COMNAP keeps may not be used for anything commercial. Ours comes from Wikidata.
- Holy places that people are at odds over have no building.
- No city has the Tower of Babel.

## Open

- Whether the stories sound right has to be heard in talks with the real AI.
- At the lowest difficulty the AI may leave the greeting to the friend out. The mark on the map is made all the same.
- The first of these talks that somebody had with the real AI made no sense. [23](23-a-calmer-map-and-talks-that-name-their-thing.md) has why, and what
  changed.
