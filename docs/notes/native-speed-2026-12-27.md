# Where the core lost its time, and what was changed (27 December 2026)

Measured with the real desktop app on a copy of a played save (191 MB, 84 turns), with an AI that is made up and answers after a fixed
time. A phone takes three to five times as long.

## What it was

- Every commit rewrote the file with a rollback journal and three waits for the disk. A message with all its help makes about a hundred.
- The scheduler looked through every run of every talk anew for each step it claimed, and claimed everything before it started anything.
- A step wrote the whole checkpoint out six times (up to 256 KB) and read it back once.
- Each piece of a spoken answer was a commit of its own, after which the sizes of all 11,600 kept pieces were added up.
- Everything that only reads waited for whoever wrote, and many commands did so on the thread that draws the window.
- Each transcription made an HTTP client of its own, so it never found an open connection.
- At the start the history of every engine was replayed one after the other, 191 MB were looked through, and all content was parsed twice,
  checked and hashed.

## What it is

See "Who waits for whom" in [native/README.md](../../native/README.md). The same copy of the save, the same computer, minutes apart:

| | before | after |
| --- | --- | --- |
| Message to the first request | 700, 1,169, 989 ms | 117, 70 ms |
| End of the answer to the request for its speech | 1,252, 1,275, 1,571 ms | 19, 71 ms |
| `get_snapshot` | 70 to 107 ms | 3 ms |
| `get_skill_evidence` | 205 to 248 ms | 41 to 51 ms |
| Start to the window | 3.5 s | 1.6 s |
| The save, once it has been idle for about seven minutes | 182 MB | 68 MB |

The first start with format 85 took 2.2 s longer, once, for the copy that is made before it. In that run the first
request left after 104 to 241 ms, and speech was asked for after 115 and 135 ms, and once after 561 ms, in a message in which everything was slow. All 1,828 recordings, spoken answers and texts of the save were the same after packing, and
it opened twice more with every engine replayed. Not measured: a phone, the time from a finished transcription to the interface, and
HTTP/2 against the real server.

## Left for later

- `watch_conversation` sends the whole talk (about 150 KB) after each change, some ten times for a message. A command that sends what has
  changed since a revision would be the next large step; the interface has to take part.
- One turn still leaves about 100 KB behind, most of it steps and records of the graphs, for ever. Whether steps of finished talks may go
  after a time is a decision about history, not about speed.
- Copies made before an update of the format stay until a factory reset; see `updateCopiesBytes` in the storage report.
- ~~An engine takes 4,096 runs and then refuses.~~ Corrected on the same day: a new engine follows one that is full (`graph_store::is_full`).
