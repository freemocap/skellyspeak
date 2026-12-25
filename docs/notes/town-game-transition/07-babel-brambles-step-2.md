# Babel Brambles, step 2: stories, two currencies, a new beginning

- **Status:** Implemented behavior, decisions and verification, 2026-12-24.
- **Follows:** [step 1](06-babel-brambles-step-1-plan.md), which the user played that evening. The
  [design](05-babel-brambles.md) stands except where this says otherwise.
- **Changed since:** what people say, the top of their window and the number of patches are in
  [08](08-talks-that-make-sense.md). "Everybody is in the middle of something" and "One reply is one patch"
  below are the record of this step.

## What was asked for

After playing step 1:

1. Conversations are boring: everybody asks who you are and what your name is. They have to be about what is
   happening, about the map and about the village that is being built.
2. The drops feel disconnected from what is said.
3. Three drops opened the whole village. It should take some work.
4. A market that charges dewdrops makes no sense. **Understanding gives dewdrops, only for the
   brambles. Everything else adds up as money for buying things:** messages, looking into what the AI did,
   redoing words.
5. The grid of languages and the page about AI access do not fit any more, and are ugly. A better first
   start, with the feel of the place and an introduction to how it works.

## What it does now

### Everybody is in the middle of something

- Each of the seven villagers has a story in `content/world/stories.yaml`: 41 scenes in all. The shopkeeper's
  bread has rolled into the thorns; somebody's soup turned black; the guide has never met a skeleton. What
  is going on is written on their card, over the conversation, and on the line that says what is next.
- The prompt (`visit.yaml`) calls it a scene in a story, says that something has to happen in every message
  because of what the learner said, and rules out asking for names, origins and tastes.
- They know what is true: the time and the season, who is still stuck and where, how many patches have let go
  during this very talk, and what the learner has decided.
- **Six decisions stay.** Asked over a conversation, answered in the language, and then there to see: what the
  square is decorated with, the color of the awning, the cat, the café's sign, the weathervane, what
  grows in the bed.
- First lines are written by hand for the 14 scenes that a beginner can meet first, each with answers that fit.

### One reply is one patch

- A reply that is understood is a dewdrop. It flies from whoever understood into the thorns around them, and one
  patch flowers and is gone: in the village, and in the conversation's own picture of it, where a hedge
  stands with one clump for every patch.
- Every place has its own number: square 5, shop and cottage 6, café 8, workshop 10, garden 12. That
  is 47 replies for a village. Whoever is stuck there can be talked with over the thorns, and walks
  out with the last patch.
- Whoever is free clears the next closed place instead, and afterwards the camera looks at it once.
- A whole visit clears at least three patches, so that nobody is held up by an AI that could not judge.

### Coins for everything else

| You do | Coins |
| --- | --- |
| A message gets an answer | 5. From a villager now and then a tip on top |
| You correct your own message | 8 |
| You look something up | 2 |
| You look into what the AI did | 2 |
| You say something aloud in Practice | 3 |
| You decide something for somebody | 10 |
| You finish a visit | 10, and 5 more for each level above the easiest |
| A friendship gains a heart | 25 |

They buy improvements, goods and presents. The page "How the village works" lists all of it from
`behavioral-shaping.yaml`.

### A beginning instead of a setup

1. **The world as it was,** seen low over its edge, with the learner walking along it. The only question is the
   language of the app, and the device has answered that already.
2. **How the brambles came:** over the whole globe from Babel, putting out the lights of the cities, in two
   sentences.
3. **Home.** The village that speaks the learner's own language, shut in by thorns. Somebody has found the road
   gone. Here one learns to walk, to talk and to pour, that dew does nothing where everybody
   speaks the same language, and why it has to be the learner who goes.
4. **The map.** From here on nothing is new.

It can be skipped at any point, and seen again from the settings.

**There is no page about AI access.** Walking up to somebody without any, the learner reads what they are
about to say, because that line is written already. Under it is the way to answer: signing in, another way, and
what it costs. Once signed in, they really say it.

**Every language stays within reach.** A place whose village is not made yet opens a card that leads to a
chat in its language.

## Decisions taken on the way

| Decision | Why | If it is wrong |
| --- | --- | --- |
| Format 78 was rewritten, not followed by 79 | It was never released | Saves from the first test build are refused; it had an identity of its own |
| Drops are worked out from `village_dewdrops`, places from the drops | Nothing can disagree with what was understood | A table to rebuild |
| Nothing done before the change is paid for again (`practice_coins`) | Old evidence would have paid out all at once | One date per learner |
| Whoever wants something decided gets it settled by the first answer that names exactly one option | A decision has to be sayable by a beginner, and must not flip | The match is on the phrases of the phrasebook |
| Home is not stored | It is the same every time it is told | A village without a row |
| Nobody starts out practising the language they read the app in | Somebody reading Spanish would have been sent to Oaxaca to learn it | The first open language that is another one is used |

## Where it lives

| Part | Place |
| --- | --- |
| Stories, wishes | `content/world/stories.yaml`, `native/src/configuration/stories.rs` |
| What is going on now, and what is known | `native/src/world/{visits,facts}.rs` |
| Drops and thorns | `native/src/world/thorns.rs`, `ui/src/domain/world/thorns.ts` |
| Decisions | `native/src/world/wishes.rs`, `ui/src/features/world/art/wishes.ts` |
| Coins | `native/src/world/earnings.rs` |
| The beginning | `ui/src/features/world/beginning/`, `ui/src/state/settings/onboarding.ts` |
| The sign-in | `ui/src/features/conversation/session/AccessOffer.tsx` |

## To be read by speakers

Nobody who speaks them has read any of this: 50 phrases, 14 first lines and 9 names of goods in Mexican
and Castilian Spanish, Levantine and Modern Standard Arabic; about 170 new or changed texts of the
interface in seven languages; the names of 25 places.

## Verification

Everything below ran on the finished source, on Windows, on 2026-12-24.

| Check | Result |
| --- | --- |
| Native tests; format; Clippy with warnings denied | 1,095 passed, 5 ignored; passed |
| Contracts, content, readiness, schemas, benchmark fixtures | Passed |
| UI tests | 3,001 passed in 357 files |
| `check:fast`, `npm run build`, docs links and demos, end-to-end and replay types | Passed |
| Desktop app, isolated, scripted AI | From the title to a square that is free, in Oaxaca at desktop size and in the Levant as narrow as a phone: story, home, map, a first line without any AI, three patches in the first talk, coins, the last two patches with whoever is stuck, all still so after starting again |
| Frame pacing while the brambles take the globe | 60 frames a second, none slower than 34 ms |
| A copy of a real save (format 77) | Opens where it was. Its three villages are awake, with every place they had; its 152 coins are 152 coins |
| The beginning in all eight languages on a phone, and with motion reduced | Looked at |

**Not run: a live AI.** What villagers make of their scenes has been read only as a prompt. That is the
main point of this step, so it is the first thing to judge by playing. Also not run: a phone, macOS,
Linux, a screen reader. `docs:test` needs the documentation site's own packages, which the branch's folder
does not have; only its text changed.
