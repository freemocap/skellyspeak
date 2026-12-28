# Difficulty that follows the learner

- **Status:** Implemented behavior, 2026-12-27. Not in a release yet. It is the second rule. What the first one did, and why it had to go, is
  [at the end](#the-first-rule).
- **Asked for on 2026-12-26:** adaptive difficulty, switched on; the algorithm obvious; a screen of its own; and the learner holding the reins.
- **Asked for on 2026-12-27, after playing with it:** calmer. It had put somebody from Beginner to Absolute zero for looking up three words. "We don't punish people for
  asking for help." How fast it reacts is theirs to set, nothing about it interrupts a talk, and it is called by its plain name.
- **Taken from:** the plan on the branch `dark-patterns-skelly-speak-a588b1` (`difficulty-that-follows-you/`). What differs is listed under
  [Different from the plan](#different-from-the-plan).
- **Not tried yet:** the whole of it with a live AI over many talks; real phones.

## The rule

Two sides move separately, in each variety of each language:

| Side | Steps |
| --- | --- |
| Comprehension: how they talk to the learner | Absolute zero, Beginner, Intermediate, Advanced, Fluent |
| Speaking: what they ask for | A word, a sentence, a reason |

**Whole talks count, and never a single message.** A talk is held at one step from its beginning to its end.

| A talk went | When |
| --- | --- |
| Well | Nothing in it went wrong, at least two messages were good, and at least as many were good as needed help |
| Badly | At least two messages went wrong, and more of them than were good |
| Neither | Everything else. It counts for nothing and does not break a row either |

So many talks in a row make one step, and never more than one at a time:

| Speed | A step up | A step down |
| --- | --- | --- |
| Slow | 3 good talks | 3 hard ones |
| **Normal** | 2 | 2 |
| Fast | 1 | 1 |

**Help never costs anything.** It says that a message was not done without, and nothing else:

| What a message shows | Comprehension | Speaking |
| --- | --- | --- |
| Understood, in the learner's own words | good | good |
| Words were looked up, or the translation was read | with help | good, if it was understood |
| Translations are always shown | with help | good, if it was understood |
| "I do not understand", said or pressed | with help | nothing |
| Built from given words, or the right line picked | good | with help |
| One of the sentences that are always there | with help | with help |
| A line was picked first that does not answer | went wrong | with help |
| Nobody could make it out | nothing | went wrong |
| A goodbye, a message said differently | nothing | nothing |

- **As long as the place is a guess,** one good talk with a whole sentence of their own (five words, twelve letters, in any writing system) is worth a step. Whoever
  knows the language gets to their level in a few talks.
- **After 14 days** without a word in a variety the first talk is one step easier. It counts for nothing, so they are back where they were after it.
- **A variety that is new to somebody** begins two steps below the one they are best at.
- **Whoever chooses a level stays at it** until they switch back. Whoever puts themselves on a step is there at once, in a talk that is going on as well.
- Chats outside of the villages begin at the learner's level and move nothing.

Counting several in a row is how a hearing test finds the point somebody is just able to do [@levitt1971]. That test goes down after a single miss; here nobody is
being tested, so one message is never enough.

The numbers are in `content/policies/behavioral-shaping.yaml` under `difficulty:`.

## Where it is

| What | Where |
| --- | --- |
| The rule, what counts, and the record | `native/src/learning/learner/pacing/` |
| Who is followed and when: as a talk begins, as a message is heard, as it is judged | `native/src/world/pace.rs` |
| The speeds | `native/src/configuration/pacing.rs`, `behavioral-shaping.yaml` |
| What the AI is told at each step | `content/prompts/conversation/visit.yaml`: `talk` ×5, `ask` ×3 |
| The page and the sign | `ui/src/features/world/pace/`, drawn by `features/world/art/stairs.ts` |
| What was looked up in the last message | `ui/src/components/reading/looking-up.ts`, `features/conversation/reading/useLookedUp.ts` |

Every message that somebody can judge leaves a line in `pacing_moves` with its reason and the step its talk was held at. Where a side stands is worked out from the last
line that begins a talk or says what somebody chose, and from the talks since. The page shows the same lines.

No format changed for it. Lines of the first rule stay as they are and are read kindly: whoever has some stands at the highest step since they last chose one, because
that rule took steps away for asking for help.

## What the learner sees

- **The sign** at the top of a talk and on the card of whoever they talk with: five bars, his head on the one that is in force, and gold for good talks toward the next.
  It does not move during a talk.
- **Nothing in the talk itself.** No note under a message and no sound.
- **The page** behind the sign, also in Settings and Progress:
  - stairs with him on them, whose steps can be pressed;
  - "Adaptive" or "Fixed";
  - the rule in three lines, with "Speed: Slow, Normal, Fast";
  - the history: every talk with how it went, and every step with its reason;
  - the exact text that the AI gets, and the sources, also of what games use the same thing for [@xue_et_al2017].

## Different from the plan

1. **Whole talks instead of single messages.** The plan went down a step at the first message that was too hard. That was built, and it was wrong.
2. **No new question to the AI.** The plan had one more for each message. What the app hears anyway ("did not understand") and the assessment of the message are enough, and
   recorded talks still play.
3. **Pressed answers count for following.** Whoever picks or builds shows that they have understood. Only the sentences that are always there show nothing.
4. **Every message leaves a line,** although no single one moves anything.

## The first rule

It was built on 2026-12-26 and played for one evening.

| What it did | Why it was wrong |
| --- | --- |
| One message that was too hard was a step down at once. Two words looked up, a translation or "I do not understand" made it one | Asking for help is what the app wants people to do. Whoever did it was set back for it |
| A talk began one step easier than where somebody stood | A level that they had chosen themselves did not hold |
| Three good answers in a row were a step up, in the middle of a talk | The person they were talking with changed how they spoke from one line to the next |
| A note under the message said what had changed | It stood in the way of what was being said |
| Three numbers to set, and "Adapts to you" as a name | Nobody knows what "3 in a row" does to them. The usual word is "adaptive" |

One looked-up word in a message had been fine even then: most people follow a spoken story when they know nine in ten of its words [@vanzeeland_schmitt2013].

## Checked

- The core: `native/src/learning/learner/pacing/tests.rs` for the arithmetic and `native/src/world/tests/pacing.rs` for whole talks in a workspace, among them that nobody is
  put back for asking for help and that nothing moves in the middle of a talk.
- The interface: `ui/src/features/world/pace/pace.test.tsx`.
- Builds and complete runs are in [24](24-the-recorder-keeps-its-room.md).
