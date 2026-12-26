# Talks with villagers, to play again

What learners say, and what a real AI answered to it. The native tests push all of it
through the app without asking anybody anything, so they cost nothing and run anywhere.

| Here | What it is | Played by |
|---|---|---|
| `sentences.yaml` | 215 things learners say to villagers, with what each of them does | `world::hearing` |
| `sentences.answers.json` | what both versions of the decision model answered about them | |
| `talks/*.yaml` | whole talks: the village before, every line, and what is different afterwards | `application::village_talks` |
| `talks/*.recorded.json` | everything the AI answered while they were had: hearing, reply, translations, assessment | |
| `talks/*.wav` | lines that are said aloud, by synthetic voices from the app’s own speech service | |

A talk goes the way it goes in the app: a new workspace, the real scheduler, real requests over
a real connection, a real sound file for what is said aloud. Only the far end of that connection is a
recording. `another_day: true` on a line closes the app before it and opens it again.

**Everything here is made up.** What a person has said never gets in here; see “Your own talks”.

## Playing

```sh
npm run talks
```

That is a part of the native tests (`cargo test`), so the build servers play them as well.

## A new talk, or an old one again

1. Write `talks/<name>.yaml`. The lines are enough: `- say: …`, or `- voice: <file>.wav` with
   `understood: …`. Look at the others for what the village can be like before.
   `- by: picked` or `- by: built` answers without writing a line: the app has the AI write lines to pick from, or
   words to build with, for that very moment, and the first line that will do is sent. Recording writes down which one it was, and what it paid.
2. Run `npm run server:local` in another terminal. It asks the AI and has a limit of half a dollar a
   day. A talk is about five cents. When the limit is reached, go on the next day.
3. Run `npm run talks -- record <name> --trust`. It writes the recording, and into the talk what came of it.
4. **Read the talk.** Whatever should not have happened is corrected by hand, and then in the app.
5. Run `npm run talks`.

Only what is not in a recording is asked. Delete the recording to begin anew.

When a talk no longer plays, the test says what the app has asked for and nobody has recorded.
A request is recognized by what it is for, not by how it is put, so a different prompt still
gets the recorded answer. Whether a new prompt gets *better* answers is seen only by recording it again.

## The sentences

- Add sentences to `sentences.yaml`; it explains its own form. A sentence that people could read in two ways
  is marked `hard: true` and nothing depends on it.
- After any change to a question in `content/prompts/conversation/hearing.yaml`, or to a moment, run
  `npm run talks -- record sentences` (about three cents). The test refuses answers to other questions.
- The test allows the newest version 4 wrong ones and the older one 12. When they were last recorded it
  was 3 and 9 of 209.

## Your own talks

The app keeps every request, every answer and everything said into the microphone in its save. So
whatever you have played can be played again:

```sh
npm run talks -- take
npm run talks -- record .local/village-talks/talks/<name>.yaml --trust
npm run talks -- own
```

`take` copies the app’s save, reads the copy and deletes it; close the app first. Another save can be
named after it: a test build keeps its own, next to that of the app (`com.freemocap.skellyspeak.<build>/skellyspeak.sqlite3`).
The talks land in `.local/village-talks/`, which Git ignores. **They stay there: they
hold your voice and your words.** What turns out to be wrong in them is worth a made-up sentence or
talk here that is wrong in the same way.

A save from before the hearing (workspace format 79 and older) has no answers for it, so `record` asks
for those. Nothing is asked for a newer one.
