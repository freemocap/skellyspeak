# Sound without static, and music from the first view on

- **Status:** Implemented on 27 December 2026, in the evening. Not in a release yet. All of it was judged by numbers: whoever built it cannot listen.
- **Follows:** [26](26-talks-that-go-on.md).
- **Asked for:** something in the sound effects is like static all the time, perhaps meant as wind or sea, too loud and distracting. Better footsteps. Music at
  once on the globe that the app starts with. A button "Replay intro" on that first view.

## Where the static came from

Everything that the world lets be heard was played by the real mixer into files, faster than it sounds, at the volumes of the played save (effects 38, music 40),
and measured before anything was changed.

| Heard | Cause |
| --- | --- |
| Hissing over the globe and in every village, all the time | Wind, water and sea were three endless loops of filtered white noise. Over the globe the wind was as loud as the music, beside a river the water was louder |
| Hissing also with the wind turned off | The flute. The breath in every note it holds was bright noise, and 14 of 17 tunes have it, the one of the globe too |
| Footsteps like something being torn | Each was a burst of filtered white noise, on sand and brambles most of it above 4,000 Hz, and there were six in a second |
| No music at the start | Somebody new had none on purpose until the story began. For everybody else it waited for the first click, and then began with four bars of only chords |

## Decided

- **Noise that never stops is static, whatever it is meant to be.** What is outdoors comes and goes, with quiet in between: a gust, a wave, a chirp, a bird. The
  only thing that runs on is a brook, right beside a river or a fountain, and that is made of drops.
- **Over the globe there is only music.** Nothing down there can be heard from so far away.
- **No instrument hisses while it holds a note.** A test measures it.
- **There is music as soon as there is a picture,** at its full volume and with its melody. It is the same tune on the globe, in the story and on the way back, and
  goes on from one to the other.
- **Nobody waits for a picture because of a sound.** The sound is set up one frame after the first picture, and the notes are worked out one at a time.
- **While nothing sounds, the sound sleeps.** A phone stays awake for as long as sound is being made, also when that is silence.

## Built

| Wish | What it became | Where |
| --- | --- | --- |
| No static | Gusts only around a village that sleeps, 10 to 24 seconds apart. Waves by a harbor, 5 to 11 seconds apart. Both are swells of very dark noise. Crickets chirp one at a time from three places. Birds and doves have longer pauses. A brook is 70 drops a second, each a bubble that rings as high as it is small | `ui/src/platform/audio/world/surroundings.ts` |
| | The flute's breath is as dark as its note, and most of it is where the note begins | `instruments.ts` (`reed`) |
| | The clouds between two places and the flowering of brambles no longer hiss either | `effects.ts` |
| Footsteps | Hard ground is struck and rings for a hundredth of a second: stone at 540, 1,130 and 1,870 Hz, planks lower and longer. Loose ground gives way in many small pieces, most of them faint: blades of grass, grains of sand, snow, leaves and a stem that snaps. Below each is the weight of somebody small. Six takes of every ground, never the same one twice in a row, left and right in turn, and only every second one of his quick steps | `footsteps.ts`, `grains.ts` |
| Music at once | The app's window may play without a click. The page also asks whether the window has the focus already, because nobody tells it. A tune starts with its melody now | `world-sound.ts`, `tune.ts`, `playback-lifecycle.ts` |
| Replay intro | A button beside "Back to …" on the first view, and under the places to begin at for whoever has none yet. The story begins by itself, and afterwards they are where they were. Nothing is saved for it. The one in the settings does the same and has the same name | `overland/{OverlandScene,Beginnings}.tsx`, `WorldPage.tsx`, `state/settings/onboarding.ts` |

The way footsteps and water are worked out follows two papers, `[@nordahl2011footsteps]` and `[@vandendoel2005liquid]`.

## Measured

LUFS is how loud something is while there is something to hear, dB(A) how loud it is over the whole time, and the center is the average pitch of all of it, by how
strong each is.

| | Before | Now |
| --- | --- | --- |
| Globe | -44 dB(A) of wind and as much of music, flatness 0.185 (1 is noise) | Music only, -34 LUFS, flatness 0.000 |
| Village by day, without music | -50 dB(A), never quiet | -59 dB(A), quiet for more than half of the time |
| Village by a harbor | -39 dB(A), never quiet | -59 dB(A), quiet between the waves |
| Village that sleeps | -45 dB(A), never quiet | -75 dB(A), a gust now and then |
| Beside a river | -39 dB(A), center at 2,700 Hz | -54 dB(A), center at 660 Hz |
| Steps on grass | -37 LUFS, center at 2,300 Hz | -44 LUFS, center at 580 Hz |
| Steps on sand | -34 LUFS, center at 10,900 Hz | -44 LUFS, center at 390 Hz |
| Steps in brambles | -28 LUFS, center at 12,000 Hz | -44 LUFS, center at 460 Hz |
| Steps on stone, wood and snow | -36 to -40 LUFS, center at 900 to 2,200 Hz | -43 to -45 LUFS, center at 250 to 470 Hz |
| Breath of the flute beside its note | -27 dB | -52 dB |

Every ground is as loud as the others now, and nothing of a step is above 4,000 Hz.

## What it costs

- The first bar takes 30 ms in place of 78, the whole tune of the globe 40 ms in place of 132. The notes are worked out one at a time, 2 to 6 ms each, before they
  are due.
- All notes of the globe take 9.9 MB, which counts under "sounds" in the app's report on its memory. What one whole round of a tune did not use is let go of.
- Making an `AudioContext` holds up everything else for 45 to 60 ms in the real app on Windows, in four starts, and once for 150 ms. That is why it comes after the
  first picture. The first note is heard a quarter to a third of a second after that picture.
- It sleeps 3 seconds after the last sound, and 12 seconds after something that somebody did. Beside a village that sleeps that is half of the time, by day with
  the music off more than a third. Waking takes 70 ms.

## Checked

- Every scene was played by the real mixer into files before and after: the globe, five kinds of village, six kinds of ground, two tunes, and a walk with music.
- The real app on Windows, off the screen and under a name of its own, with nobody clicking: music for somebody new, for somebody coming back, and on a copy
  of the played save. In four starts the first note came 0.23 to 0.26 seconds after the first picture, and Windows takes another 0.08 to let it be heard. The story
  can be told again from the first view and leads back to it, while the music goes on. A village that is awake has music, and one that sleeps has none, as before,
  and is all but silent now. Nothing was thrown.
- Tests hold: no instrument hisses while it holds a note, a step has less than 8 % of its power above 3,000 Hz and less than 0.4 % above 7,000 Hz, quiet between
  gusts, waves, chirps and birds, no sound set up before the first picture, one note worked out at a time, sleep and waking.
- "Replay intro" at eight sizes and in all eight languages, 320 to 1,280 pixels wide.
- Not tried: a phone, macOS, Linux. Nobody has listened to it yet.
