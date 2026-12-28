# Audit for speed and stability, 27 December 2026

- **Status:** Corrected in the working folder and tested on Windows; see "Checked". Not committed, not online, not released. Nothing was measured on a phone afterwards.
- **Asked for:** go through everything that has grown since the chat became a game: anti-patterns, leftovers, unnecessary work, memory, round trips, serialization,
  missed parallel work. Quick answers come first. And there must never be a question mark about where room, memory or time went.

## A spoken answer

From the last word of the learner to the first sound of the villager. "Before" are medians of 40 to 59 real ones of that day, from the server's own logs. "Now" is
measured piece by piece with an AI that is made up, on a copy of the played save; the pieces of the AI itself stay as they were.

| Step | Before | Now | What it was |
| --- | ---: | ---: | --- |
| What was said is written down | 614 ms | not measured | a third of the bytes goes out, 6 trips to the server's database in place of 20 |
| From there to the first request for an answer | 863 ms | about 100 ms | the app read everything anew before it sent, and wrote with three waits for the disk each time |
| The answer | 2,500 ms | about 1,200 ms | the server asked its database 33 times, one after the other |
| From there until its speech is asked for | 571 ms | about 50 ms | the same waits, and every step looked through every talk |
| The speech | 1,224 ms | not measured | half of the trips before the AI |

**From the message to the whole answer**, in the real app with a made up AI that takes 0.95 seconds, seven messages in one talk:

| Median, in milliseconds | As it was | With the server's change | With everything |
| --- | ---: | ---: | ---: |
| Until the first request leaves | 388 | 313 | 33 |
| Until the whole answer is there | 2,965 | 1,611 | **1,065** |

It used to take longer with every message of a talk, from 191 to 572 ms for the first request. Now it stays between 24 and 59.

## The app

| | Before | Now |
| --- | ---: | ---: |
| Requests to the core at the start, real app on the played save | 138, 3.7 MB | 69, 2.9 MB |
| For one message, real app | 42, 2.75 MB | 23, 1.6 MB |
| Start to the window, played save | 3.5 s | 1.6 s |
| The save after some minutes at rest | 182 MB | 68 MB |
| First script that is read | 2,547 KB | 1,445 KB and 120 KB for the language |
| Canvases in a village, phone size | 67 MB | 25 MB |
| Arrays in a village | 112 MB | 13 MB |
| Graphics process after a walk through the world | 387 MB | 238 MB |
| Preparing the map, processor slowed four times | 1.5 s | 0.5 s |

## What would have stopped working

- **Speaking, after some weeks.** Everything that was ever recorded ran through one engine, which writes down all it knows with every step. The four hundredth
  recording took three times as long as the first, from about the six hundredth on each step would have put 256 KB away, and after 4,096 nobody could have said anything
  any more. A new engine follows one that is full now, for recordings, words and talks (`graph_store::is_full`). A test says 240 things and starts anew.
- **The app on the phone, at the start:** an encryption key that was there already ended it. Corrected in `native/src/ai/connections/credentials.rs`, not tried on a device.
- **The app on the phone, after 14 minutes:** a null pointer in the web view's graphics thread. The cause is not known. What took the most memory there is gone, everything is
  freed when a scene is left, and a village comes back after the graphics process has died, where it used to stay black.
- **Copies of the save from before each update** stayed for ever, 259 MB beside a save of 232. Settings shows and deletes them.

## Nothing hidden any more

- **Settings, Your data:** what the save is made of, to the last byte, with the limit for sounds and AI records; what is in memory; and how long the last messages waited for
  what.
- **The logs:** `resources` (room, memory, who asked the core for what and how long it took), `turn_timing` for each message, `interface_resources` once a minute,
  `ledger_finished` and `Server-Timing` on the server, `audio.sent_bytes` with each transcription.
- **The rule** is in `AGENTS.md`. A new table without a category fails a test. `npm run memory:check` holds budgets for the drawn world, and a module that nothing leads
  to fails `dead-code.test.ts`.

## Taken out

- Interface: 15 modules, 22 declarations, 5 store members, 28 texts in 8 languages, 176 style rules, `@xyflow/react` with 19 packages, 4 previews that could not be
  opened, 2 fonts and a logo that nothing showed.
- Core: the instructions that were put together after every hearing and read by nobody (37 KB for each message), 10 commands that nobody called, the content that was parsed
  twice at each start and kept four times.

## Left

1. `watch_conversation` sends the whole talk, about 150 KB, some 13 times for one message. A command that sends only what has changed would be the next large step.
2. The answer of a transcription waits until the server has closed its books (about 50 ms). ElevenLabs takes raw sound at 16,000 samples a second with less delay
   ([its reference](https://elevenlabs.io/docs/api-reference/speech-to-text/convert)), which has to be tried with real requests.
3. Flying over the map costs as much as before; painting the globe is most of it.
4. The steps of finished talks stay for ever, about 100 KB for each message once they are packed. Whether they may go after a time is a question about history.
5. `get_profile` and `hosted_diagnostics` have no caller. Kept, because AGENTS.md describes the reports of the first, and the second shows what the server knows.
6. The server sleeps when nobody asks: 5 to 7 seconds for whoever comes first. One that stays awake costs about 9.70 dollars a month.

## More

[Where the hosted server spends its time](hosted-server-time-2026-12-27.md), [where the core lost its time](native-speed-2026-12-27.md),
"Requests, memory and time" in [ui/README.md](../../ui/README.md), "Who waits for whom" in [native/README.md](../../native/README.md).

## Checked

- Core: 1,336 tests passed, 0 failed, 13 ignored; Clippy for both builds. Interface: 3,508 passed; types, the fast check, words and room on 24 screens in three
  languages, `memory:check`. Server: 659 passed, 10 skipped, which need the Firestore emulator and run on the build service.
- The real app on Windows opened a copy of the played save twice: format 84 became 86, the database was whole, and messages, coins, awards, villages, visits, words and
  recordings were the same before and after. In a second copy a talk of seven messages went through a server with an AI that is made up.
- **Not checked:** a phone after all of this, real AI answers (nothing was spent), the server on Cloud Run, macOS, Linux and iPhone.
