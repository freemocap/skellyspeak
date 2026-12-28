# Less on the screen

- **Status:** Implemented behavior and verification results, 2026-12-26. Not in a release yet. One part of it was wrong and has been taken back: the recorder had become too low
  to show what somebody says. See [24](24-the-recorder-keeps-its-room.md).
- **Asked for on 2026-12-26:** a strong pass on density, space and language; think of small screens; research on cognitive load and HCI first; and rules, style
  sheets, guidance and tests, "so that you don't do it again".
- **The rules themselves** are in [ui/README.md](../../../ui/README.md), under "Space" and "Words". This note says where they come from and what they changed.

## What the research says

| Finding | What follows here |
| --- | --- |
| People have time for at most 28 % of the words of a page, more likely 20 % [@nielsen2008reading]. | Text is the last resort. A budget for each place where text can stand. |
| Half the words: 58 % more usable. Easy to scan: 47 %. No advertising: 27 %. All three: 124 % [@nielsen1997concise]. One travel site, 51 people, 1997. | Cut first. Then one fact in a line. |
| What counts is the share of the screen that the content has. On a small screen hiding controls wins a lot, on a large one little, and it makes them harder to find [@budiu2014ratio]. | The messages have at least 73 % of a spoken talk on a phone. On a desktop the names stay beside the signs. |
| Show the few most important things and the rest on request; more than two levels tend to be hard to use [@nielsen2006progressive]. | Folds and one press, never a fold in a fold of a dialog. |
| Clutter can be measured, and more of it means slower search [@rosenholtz2007clutter]. | Fewer frames, fewer kinds of buttons in one place. |
| About four things fit in the mind at once [@cowan2001]. | Four ways to answer, four destinations, four lines to pick from. |

The signs of machine writing come from the list that the editors of Wikipedia keep [@wikipedia2026aiwriting] and from the open rule sets that are made from it.

## What changed

Measured on the running app with an in-memory workspace, in English.

| | Before | After |
| --- | --- | --- |
| A phone (390 × 844): messages in a spoken talk | 59 % of 790 px | 81 % of 844 px |
| … typing, building, picking | 75, 41, 27 % at worst | 75, 65, 54 % |
| A desktop (1280 × 860): voice, building, picking | 60, 49, 47 % | 82, 64, 67 % |
| Everything over the messages on a phone | 146 px | 50 px |
| The recorder on a phone | 232 px | 109 px |
| Words on somebody's card, in the bag, in the rules of the village | 83, 92, 299 | 23, 21, 72 |
| Words in all texts of the interface | 10,260 | about 8,500 |
| Texts with nine words or more, without the tour that is switched off | 183 | under 60 |

These are the numbers of 26 December. The 109 px of the recorder were bought with the picture of what is said, and so was a part of the 81 %. Since 27 December that picture has at
least 88 px of its own, and the messages of a spoken talk have 76 % on the same phone.

- The difficulty, the languages and every other page have a head of one row. What stood over a talk is in one row as well.
- Every way to answer has one row of controls under what is being made. What could be said waits behind a key in it.
- The way back is gone, because the four destinations are always there.
- Settings show the name beside the control. The sentences under them are gone.

## What the checks found at once

The checks were written after the pass, and still found what the eye had missed:

- On every phone the first button of the opening screen lay outside of the window, in English too.
- In German on a small phone the microphone covered the key of the coach, and the greeting was cut off.
- The own topic in Chat stuck out of its card.
- Four descriptions of effort had between 15 and 29 words.
- The page of a skill said "in a Arabic conversation".

The first walk through the real app then showed two more, which the check did not look for yet: "Intermediate" was broken
in two under its step, and in Practice the bar for seeking had 48 px, with the time in three lines. The check now finds
words that are broken and text over the edge of its box, and it walks through more screens. That found "Next" under "Add
practice cards…" on every phone. Previous, Next and Random are gone while there is no card, the direction of time is only
offered for languages that are written from right to left, and where the names of the steps have no room side by side only
the step one stands on shows its own.

## Open

- The tour is switched off and keeps its long texts. It gets short ones before it is switched on again.
- What is known about a place, and who lives there, is written in English only. Where the app speaks another language it is left out, until it is translated.
- `npm run space:check` sees 24 screens in four views. Dialogs of the conversation page and the report of a practice session are not among them.
