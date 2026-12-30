# What a recognizer is told before it listens

30 December 2026. Found while the punching bag was played in the real app with made voices: whoever had said three lines in one go got nothing for the first of them, in two to four of eight combinations. The recording was complete. The recognizer had left the line out, because it had been told of it.

## What was wrong

With every recording goes a short text (`prompt`). For a card of Practice that was its line, for a game all of its lines, and in a talk the first 224 bytes of what was said before. A model like Whisper takes that text for something that it has *already written down*:

- Of several lines in one go it leaves out one that it was told of.
- Of a long line whose beginning it was told it writes down only the rest: "चाय भी पी" of a Hindi sentence with 21 words, "вернулись домой" of a Russian one with 22. Whoever had said all of it was given 16 to 22 of 100.

## Measured

The project's own local server with `whisper-large-v3`, two to four made voices, half a second between two lines. "Came through" means that at least 85 of 100 letters were there (93 for long lines). The voices are clear, and some read in an English accent. No learner's recording was used.

| What was said | As it was | Told nothing | Told the single words |
|---|---|---|---|
| Three lines in one go, seven languages (112 takes) | 92 | **112** | 110 |
| The same with an accent (112) | 91 | **111** | 111, a quarter of them with a comma after each word |
| Three lines, the same one twice in a row allowed (98) | 66 | 86 | 89 |
| One word out of ten that could come, seven languages (140) | **136** | 121 | 130 |
| Several single words in one go, seven languages (314 words) | **295** | 274 | 293 |
| One sentence of 8 to 14 words that is told whole (62) | 61 | 61 | not tried |
| One long sentence that is told in part, five languages (28) | 24 | **27** | not tried |
| The same, cut where a word ends | 12 | | |
| An answer in a talk after a long message (60) | 59 | 60 | not tried |
| The same, told the last sentences of the message | **60** | | |

Languages: Spanish, Arabic, Chinese, Hindi, French, Japanese, German; Russian for the long ones.

## What is done now

`native/src/speech/recording/beforehand.rs`, the same for every language:

1. A line that is repeated is told **whole or not at all**. Up to 200 bytes it is told, over that nothing.
2. At the punching bag, where several lines are said in one go, it is told their **words one by one**, with commas between them and the language after them: those of the last three combinations, because one is still being understood while the next one is called out. For whole sentences that is as good as telling it nothing, and for single words far better. The language stands after them only: before and after them, Hindi came through in 8 of 16 takes and Chinese in 12 of 16.
3. One word at a time out of several, as at the speed bag and through the megaphone, is told what there is. There it helps most.
4. In a talk it is told the **last whole sentences** of what was said before, up to 200 bytes: that is what somebody answers.

Besides that no combination at the bag has the same punch twice in a row any more. Whatever is said twice in a row a recognizer writes down once, however it is asked.

## Not known

How much of this holds for learners who speak haltingly, and for other models than this one. The routes to other services are not touched by it: one of them takes no text at all.
