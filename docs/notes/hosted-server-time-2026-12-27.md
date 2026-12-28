# Where the hosted server spends its time

- **Status:** Measured on 27 December 2026. The correction is built and tested on one computer. It is **not online yet**, and nothing on Cloud Run has been changed.
- **Question:** A villager's answer came about 3.1 seconds after a message, and the AI needs about one of them. Where are the other two?

## Measured

The server has always logged when each step of a request began and ended, without any content. These are the 477 AI requests of 27 December, all from one
person who was playing. Medians in milliseconds:

| Step | Trips to the database | Alone | While others are under way |
| --- | ---: | ---: | ---: |
| Count the request, look up the account | 7 | 99 | 152 |
| Count it again, give it its turn | 9 | 117 | 391 |
| Set the money aside | 6 | 75 | 194 |
| *The AI* | | | |
| Settle what it has cost | 7 | 82 | 89 |
| End its turn | 4 | 53 | 51 |
| **The server itself, in all** | **33** | **443** | **1,082** (one in ten: 1,836) |

An earlier note said that the server needs 2.3 seconds for each request. That was wrong: it was measured in the app and had the app's own time in it.

## Causes

1. **33 trips, one after the other.** A trip to Firestore takes about 13 ms. Every rule had a transaction of its own, and every transaction read its documents one by one.
2. **One queue for everybody.** Transactions of the same instance wait for each other, which keeps them from colliding. One message sets off six requests at the
   same moment, so each of them waited for the trips of the other five.
3. **The answer waited for the books.** It went out only after it had been paid for and its turn had been ended.
4. **The app needs 0.3 to 0.4 seconds** from a message until its first request arrives. That is not the server's, and it is still there.
5. **After some time without requests the server is switched off.** The next one waits 5.4 to 7.4 seconds. That happened four times that day, always
   while the app was starting.

The way there and back takes 50 ms and has no part in it.

## Built

| Change | Where |
| --- | --- |
| Everything before the AI is one transaction for the whole request: 3 trips in place of 22 | `enter` in `server/app/admission/entry.py` |
| Everything after it is one, too: 3 in place of 11, and only once the answer has gone out | `leave`, `_perform` in `server/app/inference/grouped.py` |
| The documents of a transaction are read together and written together | `Records` in `server/app/transactions.py` |
| Whoever has to try again because another instance was quicker does so without keeping everybody else waiting | `run` there |
| Speech and transcription: 6 trips in place of 20, 3 of them before the AI. A refusal is an answer of its own now; for speech it used to arrive as a broken stream | `book` in `server/app/admission/entry.py`, `Spoken` in `server/app/inference/speech_streaming.py` |
| Account pages: 3 trips in place of 9 | the same functions |
| The app takes an answer when it is complete, and lets the server finish in the background | `native/src/ai/transport/grouped.rs` |
| Each transaction logs how long it took and how long it had to wait. The app keeps the times with each answer (AI panel, "Response evidence") | `ledger_finished`, `Server-Timing`, `native/src/ai/transport/request_timing.rs` |

**As strict as before:** the rules are the same functions, whether they share a transaction or not. A test puts one request through both ways and compares the
ledgers. A request and each of its items still count one by one, also if they make no sense or the session is closed. Nothing is asked before its money is set aside,
and all of it stays charged until the books are closed, also if that fails. Failures and interrupted requests are settled as they were.

## Compared

The same server code with a pretended AI and a database that takes 13 ms for each trip, on this computer. As it was, it takes as long as the real one does, which is
why the comparison can be trusted:

| Median, in milliseconds | As it was | Now |
| --- | ---: | ---: |
| The server itself until the answer is there, one request | 460 | 57 |
| The same with six at once | 1,815 | 172 |
| **In the real app: from the message to the whole answer** (the pretended AI takes 0.95 s) | **2,965** | **1,611** |

## Checked

- Server: 659 tests passed. The new ones cover both transactions, their number of trips through the real Firestore library, refusals in the middle of a group,
  answers before books, books that cannot be closed, and somebody who is gone before the first line.
- App: 1,317 core tests passed, 0 failed, and Clippy for both builds. Four are new: an answer is taken while the server is still busy with its books, the connection
  stays open for that, and the times are kept. The real app on Windows had two talks of seven messages each, one for each column above.
- **Not checked:** the Firestore emulator, which is not on this computer. Its ten tests, two of them new, run on the build service before every deployment. And
  Cloud Run itself.

## Settings that could help, not changed

- `--min-instances=1` in place of 0 would do away with the 5 to 7 seconds at the beginning. One CPU and 512 MiB that stand by all month cost about 9.70 dollars: 6.48
  for the CPU and 3.24 for the memory, by [Google's prices](https://cloud.google.com/run/pricing) of 27 December 2026.

## Open

- The app's own 0.3 to 0.4 seconds. They grow with the length of a talk.
- With the server this quick, a villager's answer could wait again until the app knows what the message does. See
  [talks that go on](town-game-transition/26-talks-that-go-on.md).
