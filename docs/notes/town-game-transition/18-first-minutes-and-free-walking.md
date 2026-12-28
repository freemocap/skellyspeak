# The first minutes, and walking freely

- **Status:** Implemented behavior and verification results, 2026-12-26. Built after 5.2.0 was played for the first time; not in a release yet.
- **Replaces:** the beginning in [07-babel-brambles-step-2.md](07-babel-brambles-step-2.md) (the home village and its neighbor), the edge of the
  brambles in [05-babel-brambles.md](05-babel-brambles.md) and [06-babel-brambles-step-1-plan.md](06-babel-brambles-step-1-plan.md) (nobody gets farther in than
  it), and the first look at the globe in [14-step-1-built.md](14-step-1-built.md).
- **Not tried yet:** real phones; macOS and Linux; the new Bengali and Urdu with the live AI. No speaker has read what was written in them.

## What was wrong with 5.2.0

1. The globe was a purple ball with nothing on it to press. Of 7,002 places, 76 showed, as tiny dark marks.
2. Nothing said what to do, or where which language is spoken.
3. The beginning took place in a village, which made no sense, and the brambles spread from one spot.
4. The brambles were in the learner's way, although the story says that they cannot hold a skeleton. And one had to work outward from one place.
5. The brambles looked like spaghetti. The letters in them, which are what makes them Babel brambles, could not be seen.
6. The coins on the microphone and the other ways to answer looked like a price.

## Decided

- **Brambles never move out of the way, and they are never in it.** The learner walks right through, sees what is behind them through a small X-ray cut, and
  can talk with anybody, anywhere, in any order. Only conversations clear them.
- **They are a jumble.** Many letters of many scripts, strewn about any way up, none in the middle and none picked out. No Hebrew.
- **They are called Babel brambles,** in every language by the word for that plant, and never thorns. The Tower of Babel is never shown.
- **The beginning is in space.** The great Skelly, who is larger than the world, sends down a tiny piece of itself. Then one chooses languages.
- **Every large city is on the globe,** and it can be pressed from space.
- **A coin on a button is a price.** What an answer earns is said once by the guide and in the rules, and never on the button.

## Built

| What | Where |
| --- | --- |
| The great Skelly: a skull, a jaw and hands modeled as solid shapes, lit, and put into flat colors; the coat of stars and the scarf | `ui/src/features/world/art/giant.ts` |
| The scene in space, the spark that becomes the little one, the outbreak in 340 places at once, the flight down | `beginning/cosmos.ts` |
| Five lines, then the choice: the four languages with villages first, 17 more for whoever asks | `beginning/Opening.tsx`, `Choice.tsx` |
| 654 cities: all of more than a million people, and more where there would be none. Each with what it is known for and who one meets | `content/world/cities.yaml`, written by `tools/world-gazetteer/build_cities.py` |
| Lights from space, houses and skylines halfway down, and a map to walk on; whatever is too close together stays a light | `overland/engine.ts`, `art/ornaments.ts`, `art/snared.ts` |
| Chosen languages glow in a color of their own wherever they are spoken; the lights of other places are dim | `overland/globe-painter.ts`, `inks.ts` |
| "Where do you want to start?": one person for each chosen language | `overland/Beginnings.tsx` |
| The language browser on the map: search, hearts, and a page for each of the 354 languages with its cities, what is different from one's own, its relatives and its Wikipedia article | `overland/Atlas.tsx`, `domain/world/languages.json` (written by `ui/tools/survey-languages.ts`) |
| The letters: 24 from 14 scripts, in brambles, on the ground and on the globe | `art/letters.ts`, `art/thorns.ts` |
| The village as a skeleton walks it (`Overgrown.roam`) and as everybody else does (`map`); the X-ray cut in both scenes | `domain/world/thorns.ts`, `town/engine.ts`, `town/view.ts`, `overland/ring-painter.ts` |
| Everybody has a name, a bar of brambles and a jumble for words from the start. A village counts as awake once any place in it is open | `town/TownScene.tsx`, `native/src/world/thorns.rs` |
| Villagers and whoever writes the learner's lines know that the two stand side by side | `content/prompts/conversation/{visit,lines}.yaml` |

The old globe and everything that only it used are gone, and so is the home village.

## Checked

- Core: 1,227 tests passed, 11 ignored. Interface: 3,075 passed. Fast check, lints, build, schemas and contracts. The real desktop app as somebody new, from the first
  screen to a talk with somebody in the brambles, and on copies of two older saves (formats 80 and 82).
- Looked at in screenshots: the beginning at four window sizes, on a phone, in Arabic and with reduced motion; every step from space to the ground; a language's page; a village
  asleep, by day and in the dark theme.

## What came of playing it

Played on 26 December. The verdict: "this is generally getting pretty good", and a list. What stands here is built; what is still to come is at the end.

| Said | Built | Where |
| --- | --- | --- |
| The great Skelly looks horrifying. He is friendly, and never looks straight at you | A posable skeleton after the project's own logo, turned to the side, without separate teeth, with a star over his near eye. He gestures: hello, look there, oh no, bye. It is drawn from joints with the names of a FreeMoCap recording, so that one can move him later | `art/skeleton.ts`, `art/solid.ts`, `beginning/acting.ts` |
| The little one on the spinning globe was better | It is the first screen every time. The globe turns by hand and shows the Earth, the languages or the brambles. **Begin**, **Language map**, **Hear the story again** (since 27 December [**Replay intro**](27-sound-without-static.md)) | `beginning/Opening.tsx`, `cosmos.ts`, `GlobeView.tsx` |
| It should be real | 5,080 stars where they stand, the sun and the moon of that moment, the clouds that a satellite of NASA saw, a slider for the time of day and one for the day of the year | `art/sky.ts`, `domain/world/{stars,sun}.ts`, `native/src/world/clouds.rs` |
| Every place on the map looks the same | Six sizes by how many people live there, each from its own height on; houses and one large building in the manner of that part of the world; sights with a sign and a color of their own | `art/cityscape.ts`, `overland/{state,apart,local,engine}.ts` |
| The page of a language is a flat blob of text | First whether the app supports it, in figures of the companies that make the AI; then real examples in the language of what is different | `overland/{LanguagePage,Differences}.tsx`, `ui/tools/language-examples.yaml` |
| The twelve languages that most people speak | Open: English, Mandarin, Hindi, Spanish, Arabic, French, Bengali, Portuguese, Russian, Indonesian, Urdu, German. Bengali and Urdu are new to the app | `content/world/world-regions.yaml`, `content/languages/{bengali,urdu}` |
| In some places people just speak English | A note in the lower left corner names what people there speak, and that the app does not support it yet | `town/OwnLanguage.tsx` |
| Words to build with cannot be pressed, and they take the whole screen | See [answering without a microphone](14-answering-without-a-microphone.md) | `composer/ways/` |
| Speech at one and a half should be for English only | Each language has a speed of its own. Save format 83, a marker only | `domain/language/voice-speed.ts` |
| Absolute zero is "absolutely not" zero in a village | There, the easiest level allowed three sentences and fifteen words, and whoever wrote a whole sentence was moved up a level without a word. Now it is one line of three to six words, and the level that is set is the level one gets. Not tried with the live AI yet | `content/prompts/conversation/visit.yaml`, `conversations/visit_prompt.rs` |
| Links to the code, and whose gift this is | On the first screen, in the rule book, in the settings, and wherever something is claimed | `components/controls/{Gift,SourceLink}.tsx`, `domain/links.ts` |

Every open region has music of its own now (`sound/tunes-abroad.ts`), and everywhere else plays what was written for the nearest one. The real app could open
no link but the one to the releases. It opens the project's addresses now, and a test holds the list of them against `native/capabilities/main.json`.

**Still to come,** from the same list: difficulty that follows the learner, with a screen that shows how, arrivals and first talks that differ, and places that look like what is known about them.

## Left open

- `where.thorns` in `content/prompts/conversation/hearing.yaml` still says that there are thorns between the two of them. Only the small decision model reads it. Changing it
  means recording its answers again, which costs a few cents of live AI; see [the recorded talks](../../../tools/test-fixtures/village-talks/README.md).
- In code and in the save, the brambles are still called `thorns`. Renaming that is a migration and changes nothing that anybody sees.
