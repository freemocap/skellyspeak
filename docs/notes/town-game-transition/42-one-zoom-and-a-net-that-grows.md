# One zoom from the globe to the square, and a net that grows

- **Status:** Implemented on 29 December 2026 and released with 5.6.0 the same day. What stands under "After 5.6.0" is newer, and goes out
  with 5.7.0. What was checked, and what was not, stands at the end.
- **Asked for:** a zoom that goes on from the map into a town instead of popping into it, no walls of brambles around a town that is cleared, better drawn places,
  towns that differ, talks that are worth having, and a SkellyNet that makes somebody want the next town.
- **Agreed on:** the pictures that are missing between the map and a town are made. Whatever is below somebody is drawn before they get there, so that the zoom is all
  that they see of the loading.

## What was wrong

| Seen | Cause |
| --- | --- |
| One pops into a town | The map ended at one tile for 15 km, and a town began at 320 pixels for one tile. Nothing had been drawn between the two, so a fade had to hide it |
| A square of brambles around a cleared town | Brambles filled the edge of every village, whatever stood on the map around it |
| 18 of 27 towns of a played save lay around a harbor or a crossroads | A town that nobody had written about could only be a harbor, a slope or a crossroads, and was a crossroads unless the sea or high mountains were right there |
| Joining SkellyNet went by unseen | The line was there the next time one looked at the map. The next rank named kilometers and a price, and not what they were good for |
| Villagers asked and asked | From Beginner on the model writes all of its lines, and nothing kept it from ending each with a question |
| Back closed the app on Android | Nobody answered it |
| Nine seconds until the voice, on the phone | Every message moved about 4.4 MB between the core and the page, which drew the whole talk again for it, and the recording was only sent once somebody had finished speaking. The test builds 36 to 40 on that phone were also builds for developers, whose core takes about four times as long |
| The map went dark and came back after every upgrade | The map was thrown away and made anew whenever anything about its places changed, and said each time that it was ready for the first time |
| "Show on map" jumped | It opened a new map over the old one, with Skelly back at home |
| A sentence that was thrown away while the page was busy | A recording gave up once two seconds of it were waiting for the core. The phone had said so in September already: "Microphone audio delivery fell behind" |

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| One zoom | The land is painted at three sizes, each four times as fine as the last. The finest is the town itself in one still picture, with all the country around it. The way down is one movement that never stops, and goes slower while that picture is still being made. The town begins with exactly what the map showed last. The way up is the same backwards | `ui/src/features/world/overland/{leaf,leaves,portraits,dive}.ts`, `town/portrait.ts`, `useSights.ts`, `Curtain.tsx` |
| No walls | The land around a town is the land of the map: its road, its river and its shore go on into it. Where a town is free the country is open. Brambles stand behind whatever is still closed, and get thinner with every step | `ui/src/domain/world/outskirts.ts`, `wild.ts` |
| Better drawn places | Mountains are heights that light falls on, and not pictures, so neighbors grow together into a range. The things to see (waterfall, volcano, lake, ruins, caves, holy places and more) stand on the ground that is there. Ruins, temples, shrines and mosques look as they do in that part of the world, by the nearest known example and not by a border | `ui/src/features/world/art/{relief,flora,ground}.ts`, `art/sights/` |
| Towns that differ | The map decides: an island, a great river, the shore, a pass, a slope, an oasis, a large square. Slopes and rivers go around the houses. A town that somebody has been to stays as it is | `native/src/world/overland/setting.rs`, `ui/src/domain/world/lay-of-land.ts` |
| Joining is seen | Leaving a town that has just come online, one flies out over it. A wave of light frees the land around, one line after the other runs to its neighbors, and a dotted one shows the town that is just too far | `overland/network-join.ts`, `network-painter.ts`, `board/NetJoined.tsx` |
| A rank that says what it brings | "Links reach 279 km: Flores", "Frees 63 km more land, 4 new places". Worked out with the rules that apply once it is paid for. Only towns whose language gets across are named | `native/src/world/board/{gains,towns}.rs`, `overland/holds.rs`, `ui/src/features/world/board/Offer.tsx` |
| Ranks push the brambles back | A town of a higher rank holds more land free, on the map as well. How long a place holds stays the same | `native/src/world/ring.rs`, `overland/holds.rs` |
| Talks | A villager who has just asked tells something next. Neighbors open with different things and have details of their own. From Beginner on ready answers are offered only where the game waits for something | `native/src/world/{last_said,details,scenes,snapshot}.rs`, `content/prompts/conversation/{visit,hearing}.yaml` |
| Back | It leads one step out: a panel, a talk, the town, the map. All the way out it leaves the app as it is | `ui/src/domain/input/back.ts`, `MainActivity.kt` |
| A shorter wait for the voice | A recording goes to the core while it is spoken. The core tells the page of an answer in half a kilobyte and hands the voice over as soon as there is any, and a talk is sent as what has changed in it. How long each step took stands in the settings under "Response times" and in the log | `native/src/speech/{stream_delivery.rs,recording/browser_capture.rs}`, `native/src/application/{conversation_reads,turn_timing}`, `ui/src/domain/conversation/talk-update.ts`, `ui/src/platform/audio/` |
| No lost words | A single recording waits for the core as long as it may last. Its picture failing, or a page that was busy itself, no longer ends it | `ui/src/platform/audio/{pcm-delivery,browser-recording,useMicRecorder}.ts` |
| One map that stays | The map takes over what has changed. It is only made anew when there are other places. "Show on map" leads there the way one would go: out of the town, over the land | `overland/{engine,state,presence}.ts`, `OverlandScene.tsx`, `WorldPage.tsx` |
| The message board | Whole faces, one row of filters, "1 town away" and not "1 hops". Neighbors call the brambles what people there call them | `ui/src/features/world/{Portrait.tsx,board/}`, `native/src/world/board/{ai,cadence}.rs` |
| Fast test builds | A build for a phone is always made the way a release is | `tools/phone-build.ts` |

## After 5.6.0: a town lies in the land of the map

5.6.0 still had squares. They were seen on the way into a town, at the size at which a town and the map around it are on the screen together.

| Seen in 5.6.0 | Cause |
| --- | --- |
| A slab of brambles with straight edges around a town that is still closed, in the middle of free land | They filled everything within so many tiles of the village, and the village is a rectangle |
| A town as a patch of another color, or of snow, on the map | Its grass was the one it was built with, out to the edge of its picture. That differed clearly from the map around 393 of the 803 cities |
| A dark blue rectangle of sea on land, or a rectangle of land in the sea | The shore of a village went straight on to the edge of its picture, whatever coast the map has there |
| Rivers cut off, those of the town at the edge of its picture and those of the map in front of it | Neither knew of the other |

What it is now:

- **Brambles** have one ragged patch without corners behind whatever is closed, the road leads in through it, and beyond it the land is open. Where the map itself
  is closed, they have what the map says.
- **The ground, the trees and the snow** of a town turn into those of the map on the way out, tile by tile, also where two kinds of land meet.
- **The shore** of a town meets the one on the map: a harbor on land gets a bay, a town on a small island gets its island, and the sea takes on the colors of the map.
- **Rivers** of the map run up to the town. One that only the town has is lost in the country around it.
- What people walk about in is what it was, tile by tile. Nothing of this is in a save.

The town asks the map through the same functions that the map is painted with (`overland/around.ts`, `leaf.ts`), and a test holds the two together: what a town
is told of its land has to be what the leaves of the map show there. Looking it up takes about 30 ms on this computer, in steps of less than 3 ms.

## Decided on the way

- **A rank changes nothing about how long a place holds.** A town that holds more land is not harder to keep, or paying would be a punishment.
- **A near miss is only a town that would be linked.** Without a translator nothing gets across between two languages, however near they are, so it is not promised.
- **Whoever is in a save already keeps their town as it is.** Only the country around it is new.
- **The save has the same format** as before, 91. The setting of a town goes into the free part of its record.
- **A stronger heartbeat gives translators more to do, as it was meant to.** From its third level on each translates one more post a day, for the usual price
  per post. Until now only neighbors wrote more. The offer says so to whoever has hired one.

## How long things take

All of it on the computer that this was built on.

| | Before | Now |
| --- | --- | --- |
| End of speaking to voice, page slowed down four times and an answer that takes 2.75 s, middle of nine messages | 5.2 s | 4.1 s |
| The last three of those nine | 8.9, 6.7, 6.5 s | 4.2, 4.5, 5.5 s |
| Data for one message | 4.4 MB | 0.36 MB |
| Typed message to voice in the real app with the real AI, ten messages | not measured | 1.5 to 2.8 s, of which 0.2 to 0.5 s is the app |
| Longest pause while zooming from the title page into a town that was not visited yet | a cut | 0.08 s |
| Longest pause after an upgrade on the open map | 0.15 s, in the dark | 0.05 s |

On the slowed-down page the wait still grows by about a tenth of a second with every message: the browser lays out the whole talk again whenever something is
added to it. In the real app on Windows nothing of that was to be seen in ten messages.

## Why `overland/engine.ts` is still so long

It had 1,852 lines and has about 2,250. All of it is one closure over the camera, the pointer and the picture that is being drawn, and what is new in there
is only the calls. What could stand alone does: `leaf`, `leaves`, `portraits`, `dive`, `growth`, `kept-land`, and the six files of the network. Taking the
closure itself apart is a change of its own, without a change in behavior at the same time.

## What was checked

All of it on 29 December and on Windows. The tests and gates ran on exactly what builds 41 were made from, the rest on that or on a state of the same day.

- **Tests and gates:** 1,412 native tests, 4,266 interface tests in 464 files, formatting, Clippy, contracts, content, the fast check, the build, the thin rows on a
  phone in German and in Arabic, links and pictures of the documentation, and the checks of the tools for releases, logs, end-to-end runs and iPhone.
- **The real app with a copy of a played save,** in a window of the size of a phone and in a big one: from the title page into a town, out of it and over the land
  into another one, an upgrade and what it frees, a town coming online, "Show on map", the message board, the settings.
- **Ten typed messages to one villager** with the project's own server and the real AI. Nothing said twice, no question after question, a voice for every line.
- **Nine spoken messages** with a stand-in for the AI, on a page that was slowed down eight times. All nine arrived whole and were answered with a voice.

## What was not tried

- **Nothing of this has been on a phone.** Above all the button Back, and a sentence through a real microphone, which goes to the core in a new way.
- **macOS, Linux and iPhone** have only what the tests cover.
- **Weeks of play.** Whether a rank is worth its price now is a question for whoever plays it.

## Left as it was

- Houses, rooms and people in a town are drawn as before. What is new is the map, the country around a town and what stands in it.
- The order in which scenes come round again was put right in 5.5.1 already, and only got more to choose from here.
- The browser lays out a whole talk again for every new line. Leaving out what is not in view would end that, and cut off whatever hangs over the edge of a message,
  so it needs a look of its own.
