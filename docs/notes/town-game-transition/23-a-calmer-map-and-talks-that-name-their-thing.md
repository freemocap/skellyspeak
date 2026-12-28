# A calmer map, and talks that name their thing

- **Status:** Implemented behavior and verification results, 2026-12-26. Not in a release yet. The first talks with the real AI that used the new lines were held on
  2026-12-27; see [24](24-the-recorder-keeps-its-room.md).
- **Follows:** [22](22-somewhere-in-particular.md), which the user played the same evening.
- **Asked for:** "The lightning is a little distracting. It just needs to be illumination under the clouds." "Zoom out farther from the globe." "The zoom in to the
  different levels of zoom is a bit abrupt." "It's a little bit too much going on right now." "The little sprites pop into existence too jarringly." "It's not a sensible
  question to start a conversation with."

## Why the talk made no sense

The guide of Riyadh began with "Do you want red, blue or green?". He was painting the sign of the town, and never said so.

| Cause | What it did |
| --- | --- |
| At absolute zero a message was "one very short line, the one question this message is for, and nothing around it. Leave out every reason" | A small model that has to get a beat into six words keeps the question and drops what it is about |
| The opening was to begin "without stiff introductions" | No hello either |
| Every villager was told to work what the place is known for into the talk | It came up as a subject of its own |
| 20 scenes for people who are stuck, and all 24 travelers, were small talk that jumped from one thing to the next | "Crowded or quiet places?", "Coffee, tea or bread?", "Will you come back tomorrow?" |

## What a beat has now

`say` is what a message is for. **`short` is the same in the fewest words that still make sense**, and is written by hand:

> Hello! A new sign for our town! Red, blue or green?

- At **absolute zero** the model gets only that line, and says it in the language of the place. It adds a word that shows it has heard the answer.
- At **every other level** it gets both, and has to name whatever the line names.
- All 1,065 lines are read one after the other as a talk. The 44 weak ones among the scenes are written anew, each about one thing from the hello to the goodbye.
- **A line about nothing does not load.** The core refuses a first line that names nothing but what there is to choose from, a choice whose options are not named, answers to
  something that was not asked, and more than 14 words (eleven since [25](25-talks-that-make-sense-and-panels-with-room.md)).
- Where the first line is written in every language, it comes at once at absolute zero, everywhere. Before that it did so only in the first village.

## The map

| Wish | What it became |
| --- | --- |
| Subtle lightning | Clouds that light up from inside, softly, more by night than by day. No bolts and no marks. The light has the ragged shape of a cloud. In the picture of 26 December there are 226 thunderclouds; they take turns, so that only a few are lit at a time. The last pictures of weather, those for storms, went a day later: a storm is in the clouds that the satellite has seen |
| Farther out | The globe gets as small as a marble, about a quarter of what it was at least, with more of the sky around it. The button with the globe leads back to the whole of it from anywhere. The buttons beside the map stay where they are while one zooms |
| No abrupt zoom | A notch of the wheel is half as large as before. The zoom sets off softly and comes to rest. It no longer jumps to whole steps by itself |
| Nothing pops up | Lights grow out of nothing, pictures fade in over half a second, brambles grow out of the ground, and the pattern on the globe fades from one size to the next |
| One movement | A city's picture grows into the one it has on the map, and stays where it is while the ground comes in under it. Going into a village goes on in the same direction |
| Less at once | Pictures keep their distance. Where places are close together the one that matters most has one, and the others are lights until there is room. In the Alps that is about 16 instead of about 40 |

## Where it is

| What | Where |
| --- | --- |
| The lines | `short` in `content/world/{stories,local-stories,wild}.yaml` |
| What the model is told | `content/prompts/conversation/visit.yaml` (`in_short`, `opening`, `talk`), `native/src/conversations/visit_prompt.rs` |
| What does not load | `native/src/configuration/stories.rs` |
| What is on the map, and how much of it | `ui/src/features/world/overland/presence.ts` |
| How things come, and how the zoom glides | `ui/src/features/world/overland/motion.ts` |
| Light in the clouds | `ui/src/features/world/overland/weather-painter.ts` |
| From one place to the next | `ui/src/features/world/Passage.tsx` |

## Open

- A talk could show a picture of what it is about.
