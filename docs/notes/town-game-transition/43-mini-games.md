# Mini games: one for every building

- **Status:** Research and design, 29 December 2026, on top of 5.6.0. The user played the sketch and [decided the order](#what-was-decided) the same day. [Gym](#the-gym-as-it-is-built) and
  [café](#the-café-as-it-is-built) were built then and are in 5.8.0. The user played both, and [asked for more](#what-the-user-said-on-30-december) on 30 December: changing combinations, sliders, a purse, and
  [the garden](#the-garden-as-it-is-built). All of that is built on top of 5.9.0. [The square](#the-square-as-it-is-built) came last, on top of 5.10.1. Nobody but scripts and helpers has played any of it. Everything after the square is still a proposal.
- **To play:** [try-them.html](mini-games/try-them.html), a sketch of four of them with the game's own drawings. What it only pretends is in
  [its README](mini-games/sketch-source/README.md).
- **Goes on from:** the gym in [05](05-babel-brambles.md#gym), and Pillar 6 of [31](31-systems-on-systems-design-blueprint.md), which had put the gym and the garden off until the
  tracks before them were done. They are.

## What was asked for

1. Mini games that bring the older practice tools into the village game, "the little like arm progress".
2. A **gym** one can build in a town. It throws lines at you that you met on your travels, you repeat them, and it pays by how well that went: "as a money-making thing".
3. Another kind, a **garden**: planting seeds, and fighting off brambles, bugs and beetles that come down, by saying words or matching them with what they mean.
4. The way of picking and building an answer could be used as well.
5. A survey of kinds of mini games, some against the clock and some calm, and of ways to teach a language that fit in here.
6. First the research, then a design to choose from, and only then the building.

## What was decided

By the user, after playing the sketch, on 29 December 2026 at 16:47:

1. **The gym first, the café second.** The gym because everything for it is there, and because one cannot tell from a sketch whether it is any good.
2. **Garden and square later,** once their details are right.
   - **Garden:** the idea is good, the game is not. Voices talk over one another, and it is not polished.
   - **Square:** the other way round. A bunch of faces, and *somebody describes a person*. One clicks the one who is meant. Right brings points, and a wrong one is out. So it becomes a
     game for the ear, and asking questions, as in the sketch, falls away.
3. **The café is fun** and becomes a real game.

## What the user said of the gym

On 29 December 2026, after one round in build 44 (19:15 and 19:27):

1. "Good start", but confusing and not well explained.
2. More controls: how long it waits, how hard it is.
3. **Everything that Practice can do belongs in here.** The spectrogram of the target and one's own, lined up word by word, and a real score. "You're just showing three lights" and
   "just replaying the thing again".
4. **Boxing,** in two kinds. The bag: six words, phrases or sentences that one picks, on the numbers of jab, cross, hook, hook, uppercut, uppercut. Combinations are called out, and one says what
   belongs to the numbers, in that order. The speed bag: words or phrases that come one after the other, said as quick as they come.
5. Things one adds to the gym oneself, such as a bench or a bag. How to improve it now is "not even actually clear".

What the round itself shows (counts only): 23 of 23 words came across with the whole line there to read, 7 of 23 with every other word covered, and 9 of 23 from what it means. Five of the eight takes from
memory were cut off after one to three words: they ended at a pause of 1.1 or 1.5 seconds, while the user was still thinking. Four more had to be said again for the same reason. So the pause was wrong,
and the second set was far harder than the first. Nothing failed in the round, and the picture ran at 60 frames a second.

## What the user said on 30 December

At 8:09, 8:52 and 8:55, after some days with gym and café:

1. **All of the garden,** fun and really playtested. In the sketch voices played on top of each other. And look up what makes learning games fun, from Number Munchers and Math Blaster on ([46](46-what-makes-learning-games-fun.md)).
2. **Boxing comes by itself.** "The fact that I have to click it is stupid. They should just come at me." The speed bag has to show the spectrograms.
3. **Not the same six lines for a whole bout.** Draw six out of everything there is, a couple of combinations, then six others. The same six only for whoever wants that.
4. **Sliders for how hard it is,** on all of these games, and adaptive if one likes. "I shouldn't be getting things like gracias."
5. **From outside** one sees which towns have a gym, a café, a garden ([47](47-what-a-town-can-do.md)).
6. **The reach of a town** grows with what is cleared and built there (47).
7. **SkellyNet hears of the games,** and people talk about them (47).
8. **The app's own words, always.** Every word and line of the learned language in every game is the app's word component or message block. `npm run check:fast` looks for that now ("Words that open").
9. **A purse at the bar:** "Right now it's a memory game and that's not what we're going for. We're trying to do a language game." One pays coins to uncover words, and still gets something if one uncovers all of them.

## In short

**Every building gets one game, and every game trains one thing that talks are bad at.** What goes into them comes out of one's own talks. A round takes a minute or two, nobody
has to play one, and nothing is lost in any of them.

| Building | Game | Trains | Clock | In the sketch |
| --- | --- | --- | --- | --- |
| **Gym**, new | Lift the lines people have said to you | Saying whole sentences | Calm. The bag: 45 seconds | Yes |
| **Garden** | Words you looked up are plants, and beetles want them | Finding words | Calm, or beetles | Yes |
| **Café** | Understand what the guests order | Understanding by ear | Calm, or 90 seconds | Yes |
| **Square** | Who is it? | Understanding who is described | Calm | Yes, with the learner asking instead |
| Workshop | Put a broken sentence back together | Order and forms of words | Calm | |
| Shop | Prices by ear, and the right change | Numbers | Calm, or a queue | |
| Home | Hear something, and tell it next door | Retelling | Calm | |
| Water's edge | Fish that whisper: pull at the right sound | Sounds that are easy to mix up | At one's own pace | |
| Message board | The switchboard of SkellyNet: who wants to talk with whom? | Names and places by ear | Rush | |
| Camp | A song by the fire, line by line to a beat | Rhythm and stress | To the beat | |

**The gym comes first, and of it the bar.** It uses the most of what exists: the lines, the voices, the hearing and the scoring are all there.

![The four games of the sketch](mini-games/street.png)

## What there is already

Found in the code of 5.6.0, and in a played save that was read and not changed. Of the save only counts stand here.

| Finding | What follows |
| --- | --- |
| Practice has been used for four takes in the whole save, all of them in October, before there were villages. Since then: none, beside 259 messages to villagers | The tool is good, and nobody comes by it. It has to stand where one is |
| Of 29 towns where more than the welcome center is open, 22 have two places open and only four more than three. 94 lots are empty, no garden has ever been open, and nothing was ever built on a lot | One frees the square and moves on. There is no reason to build, because a building brings nothing but its picture |
| 537 different sentences in Spanish have been said to the learner, 403 of them with two to nine words. 500 were heard once and never again | Enough for months in the gym after a few days of play |
| 307 messages of villagers are still there with their voice, and with the time of every letter in it | A line can be cut out of the talk and heard in the voice of whoever said it. It costs nothing, and nothing has to be asked for |
| What was said is compared with the line word by word already, whether it can be relied on is judged, and takes can be cut at pauses without pressing anything (`native/src/drill/`, `speech/recording/continuous.rs`) | The gym needs no new way of hearing |
| The app needed 0.83 seconds to hear a message, half the time. One in ten took more than 2.6 seconds, the longest 9 (250 messages) | No game may let the clock run while it listens |
| A talk paid 48 coins for just under two minutes, all in all 26 coins a minute (53 talks) | That is what games are measured against |
| **Practice pays 3 coins for every take, also for the same line a hundred times** (`coins_per_practice`, one award for each recording) | Harmless as long as nobody practices. A gym needs a limit for each line and day |
| Which word was looked up is not kept, only how many | The garden has to begin keeping it |

## What holds for all of them

1. **Everything comes out of one's own talks.** Lines carry the face, the name and the town of whoever said them. Until there are enough, the first words of the village fill up.
2. **A round takes one to two minutes,** and one can leave in the middle. What was done by then counts.
3. **Calm first.** The clock is a second way to play in the same place, only comes with what one knows already, and pays no more by the minute.
4. **Nothing is lost.** No lives, no energy, no paying for another try, nothing that wilts. Whoever is slow gets fewer coins, and that is all.
5. **Help is free.** Hearing it again, opening a covered word, reading what it means. As everywhere in the game ([19](19-difficulty-follows-you.md)).
6. **What the app did not hear is not a mistake.** It asks again, and does not count it.
7. **Nobody waits for the hearing.** Three ways, one for each kind of game: it is a turn, and the wait belongs to it (bar, square); the next thing is there at once, and what became
   of the last one comes later (bag); or the world holds still while one speaks (beetles).
8. **Also without a microphone,** by building or picking, for less.
9. **A word is the app's own word, and a line its message** ([14](14-answering-without-a-microphone.md)). The recorder keeps its picture ([24](24-the-recorder-keeps-its-room.md)).
10. **It never says how somebody pronounces.** It knows which words came across, and says only that.

## The gym

![At the bar](mini-games/gym-bar.png)

**The bar.** Four lines, three times around, about a minute and three quarters. Skelly stands under the bar, with one gray plate on each side for every word of the line.

| | You get | Then |
| --- | --- | --- |
| Warm-up | Everybody says their line once. A press on the microphone skips the rest | |
| Set 1 | The line and what it means | You say it, and hear it after that |
| Set 2 | The same with every other word covered | You say it, and hear it after that |
| Set 3 | Only what it means and who said it | You say it, and hear it after that |

**First you try, and then you hear it.** That is the one thing in here that goes against what one would expect of a gym for repeating. Repeating what one has just heard goes better at first and stays for a
shorter time than looking for it in one's own head and hearing it afterwards ([below](#what-research-says)). "Hear it" is there before every try, and costs nothing.

What came across is gone through word by word. Each of them gets its color, rings, and pushes the bar up a little. If all of them did, his arms are straight and three lamps are lit, as at a real contest. A word that did
not come across stays gray, and the bar stops short of the top.

- **Which lines:** two that are rested, and two new ones, which count as rested. Two to nine words, the newest talks first, in the language of the town.
- **Lines rest like muscles do,** for 1, 2, 4, 8 and 16 days, as long as most lamps were lit, and otherwise until tomorrow. One can lift a line that is not rested as well.
- **What it pays:** a coin for each lift, two if the line is rested, and 3, 6 or 10 for bronze, silver or gold. At most 34 for a round. Since there is [a purse](#the-purse) it is 2, 4 or 6, and 42. A talk of the same length brings about 46. No line pays more than
  three times a day, in Practice either. New lines only come from talks, so the gym cannot take their place.
- **What one can show:** the medals on the wall, and how many lines one has lifted from memory.

![At the bag](mini-games/gym-bag.png)

**The bag.** Short lines, as many as one can say in 45 seconds. With every one Skelly hits, and the next is there at once. The number beside the clock follows a moment later. Only lines that one has lifted from
memory come up here, because a clock helps with what one knows and not with what is new. It pays a coin for two, up to ten a day, and keeps one's best.

**The mirror** is today's page of Practice as it is: hear it, say it, see both pictures side by side, as often as one likes.

**Where it stands.** On an empty lot, for about 90 coins. One is enough for a language, since the lines of all towns come together in it, and "Practice" in the top bar leads there from
anywhere. A second stage lets lines of up to twelve words in, a third whole exchanges. That would be the first upgrade of a building that changes what one can do.

**Nobody runs it.** The voices in there are those of the people one has met. This answers the open question at the end of [05](05-babel-brambles.md).

**FreeMoCap.** The big Skelly is posed by where his joints are. In the sketch they are worked out. A recording of somebody who really lifts could move him just as well, and the gym would be
the first place in the game where that shows.

## The garden

![Beetles on their way down](mini-games/garden.png)

**Every word that is looked up in a talk drops a seed.** So looking something up is worth more than before, and never less. Words that did not come across in the gym come here as well.

- **A plant grows by a step** whenever its word was known on its day: seed, sprout, leaves, bud, flower. The days are those of the gym. Nothing wilts, it only waits.
- **The words of one round come from one talk,** and are not all of one kind. Six fruits at once get in each other's way, and what belongs to one scene helps.
- **Young plants ask for the meaning:** a beetle carries the word and says it, and one finds what it means among four. **From the third step on it is the other way round:** the beetle carries the
  meaning, and one says the word.
- **Babel beetles** come down out of the brambles with letters on their backs that nobody understood. Whoever knows the word throws a drop of dew. The letters fall off, and what flies away is a butterfly.
  It is gardening and not a war, as [05](05-babel-brambles.md) wants it.
- **They stand still while one speaks,** and while the app listens. One that gets through nibbles at a leaf, and that plant does not grow today.
- **Calm:** the beetles sit on the leaves and wait.
- **A flower can be picked:** five coins, or a present for somebody in the village, who is given it by saying the word.
- **Where it stands:** where the garden is today, or on a lot for 75 coins. More beds with every stage.

## The café

![Three guests at once](mini-games/cafe.png)

Skelly stands in for whoever works there. Guests say what they would like: "Dos cafés y un pan, por favor." One puts it on the tray and hands it over. A press on what they said lets them say it again,
and "Show the words" writes it down. Wrong ones are not taken, and the guest says it once more. In the rush there are three at the counter, for 90 seconds.

- Orders would be written beforehand, some sixty for each language, from two words to whole wishes, and spoken by the voices of the guests.
- Whoever says the order back before handing it over gets a tip. That is what waiters do, and it is the speaking in this game.

## The square: whose bag is it?

![Twelve faces and one question](mini-games/square.png)

Somebody has forgotten a bag, and somebody else saw who it was. There are twelve faces on the board. One asks: "Does he wear glasses?" The answer turns over all those it cannot be. The fewer questions, the
more coins.

- In talks the villagers ask nearly all the questions. Here nothing happens until the learner asks one.
- Any question will do, in any words: said, typed, or put together from tiles as in the sketch. The small decision model that hears what a message does ([09](09-say-it-and-it-happens.md)) can say whether it is
  true of a face, since the game knows everything about every face it has drawn.

## The others, in a line each

| Game | How it goes | What it needs that is not there |
| --- | --- | --- |
| **Workshop:** the broken sign | A sentence from one's talks has fallen apart. Its words hang on hooks, some in the wrong form, and one puts it back together with the tiles of "Build it" | Little. The tiles are there |
| **Shop:** the right change | A price is said once, and one lays down coins. Then a queue | Numbers written out in every language |
| **Home:** tell it next door | Somebody tells you three things for a neighbor. One walks over and tells them in one's own words. Each thing that comes across counts | Errands between two talks, and three questions to the decision model |
| **Water's edge:** fish that whisper | One word is wanted. Fish swim by and say words that sound nearly like it, in many voices. One pulls when it is the right one | Pairs of such words for every language, checked by speakers, and their voices |
| **Message board:** the switchboard | Calls come in: "The bakery in Campeche, please." One plugs the cable into the right place | A screen of its own. It would give SkellyNet something to do by hand |
| **Camp:** a song by the fire | Somebody sings a line, one sings it back on the beat | Songs in every language, and music that waits for nobody |

## The gym as it is built

Built on 29 December 2026 on top of 5.7.0, and made anew the same evening [after the user had played it](#what-the-user-said-of-the-gym). Where it differs from the design above, this is what holds.

| Part | How it is |
| --- | --- |
| Where | On an empty lot, for 90 coins, first in the list of what can be built there. Nobody moves in with it. While a language has none, the hint in town leads to one |
| The hall | One enters it first. Barbell, punching bag and speed bag stand side by side, each with one's best, for which a round counts once four fifths of it had their turn. What is not there yet has its price on it (60 and 40 coins) and is added from there. Three pictures say how each of them goes, by themselves for the first three times and behind a question mark after that |
| What can be chosen | Difficulty, thinking time (1, 2, 3 or 5 seconds of quiet, or a press), 2 to 8 lines, how long they are, whether all are heard first, whether it goes on by itself, and how fast voices speak. At the bags words, phrases or sentences, how many, the time for each, and lines or numbers only |

### At the bar

| Part | How it is |
| --- | --- |
| Which lines | Those that are about [as hard as they should be](#how-hard-it-is). Among them rested ones and new ones in turns, the newest talks first, each line from another message, town and person if possible, and no two that are nearly the same. Whole sentences without names, of the length one has chosen. The first of four or more is easier, and if there is one, that is a line that comes back after its rest. The phrases that come with every language are among them |
| Target and take | The voice of the talk stands there as a spectrogram with its words. What one says grows in the recorder, flies up under it once it is over, and bends until the same words stand under each other, each in the color of how it went. All of this is Practice's own: the pictures, the times of the words, the clip that flies |
| Hearing them | Either of them whole, by dragging through it, or one word out of both with one press. Nothing is played that nobody asked for. The voice that used to say the line after every take is gone |
| Score | In percent, the same number that Practice has for that take, and 100 only if every word came. It counts up with the plates. A press on it shows all that was measured: the words wanted over the words heard, length, speaking time, pace and pauses |
| Harder and easier | Nothing is covered at first. With 80 percent a quarter more of the words is covered the next time, with less than 50 a quarter less. "Easy" stops at a quarter, "Hard" begins with half and goes on to all of them. A line that was held well before begins one step below that |
| How long it waits | As long as one has chosen when words are covered, and half of that when all of them can be read. It used to be 0.9 to 1.5 seconds, which cut the user off |
| Saying it again | As often as one likes. The better take counts, and pays once |
| Help | A covered word can be opened, and the line heard once more, for a coin out of [the purse](#the-purse) |
| Pay | One coin for a lift from 25 percent, two if the line is new or rested, 2, 4 or 6 for bronze, silver or gold by the score of the round, and what is left in the purse. No line pays more than three times a day, in Practice either |
| Rest | 1, 2, 4, 8 and 16 days. An average of 78 percent makes it longer, 55 leaves it, less means tomorrow |
| The end | Every take of every line with its score. A press shows it once more under the voice |

### At the bag

Six lines stand on the numbers of the punches: jab, cross, left hook, right hook, left uppercut, right uppercut. A voice counts out a combination in the language of the town, from two numbers up to six, and one says
what is on them in one go. The core judges all of it at once and splits it at the ends of the lines, each lands as hard as it came across, and both voices stand under each other as at the bar. A bout has 9, 15 or 24
combinations.

Up to 60 lines are ready for a bout, and six others stand on the numbers after every three combinations: words, phrases, sentences, or all of them mixed. They are about
[as hard as they should be](#how-hard-it-is), and come in an order in which any six neighbors make a good hand: two of each kind if they are mixed, one that is easier, from different people, and no two that are nearly the
same. Among those that are as hard as each other the learner's own cards come first, then lines out of talks and what came with the language in turns, and what came up in the last three bouts waits. A line gets its card in
Practice only when it comes up for the first time (`gym/boxing/items.rs`), so nothing is left behind of the others. Practice holds a take against the lines of its own combination, and no longer
against the first ones of the bout.

### At the speed bag

Words, phrases or sentences come up one at a time. In a mix three of any six are words here, two are phrases of up to four words, and one is a sentence of up to seven. The next one is there as soon as one has said the one before: it goes by how loud it is, and by nothing else (`ear.ts`), so it knows of no language. What is still
to come is not there to read, because whoever reads ahead says two of them in one go, and the words lag behind from there on. The microphone stays on for all of it.
Each word is cut out as soon as it is over and judged while the next ones come, and joins the belt with both pictures. It counts how many were right to the minute.
Every second right one pays a coin. It was every fourth, so that ten perfect ones brought no more than two, while a round at the bar brings up to 42.

The ear was tried on 20 takes of a real voice, one after the other with 0.35 to 0.8 seconds between them. In a quiet room, and with a microphone that sends nothing at all in pauses, it counted 12 of 12 and 17 for
16, and knew it 0.2 to 0.5 seconds after the last sound. With noise of -45 dB under the voice it counts a few too many (15 for 12). A pause inside a sentence that is longer than 0.6 seconds brings the next one too early.

### How hard it is

The user wants to set how hard things are, and to have them go by themselves as well: "I shouldn't be getting things like gracias" (30 December, 08:52).

**How hard something is** is worked out for each learner and out of their own save only, from 0 to 100 (`native/src/world/hardness/`). There is no list of easy words. What they have said themselves is easy, what they have only
heard is in between, and what never came up is hard. A word is at 80 at first, at 50 once it was said, at 25 after four times and at 8 after twenty, and it has to be heard about seven times to count as much as saying it
once. These numbers were chosen by us. Besides that:

- Words that were looked up, opened with a coin or taken for another one are harder than their count says, until they come well again. Those that came well in games are easier, most of all those that were covered. Which word
  somebody looked up in a talk is only known since the garden keeps it. Before that it is taken to be the one they knew least.
- A word that begins or ends like one that is known well is easier for it, as in "gato" and "gatos". Where a script writes no spaces, two signs that follow one another take the place of a word, and a sign that means something by
  itself, as Chinese ones do, helps in every pair that it is in.
- A line is harder than its hardest word, and longer ones are harder than short ones.
- As long as there is hardly anything to go by, the level of the learner says where to begin, with the phrases, the phrasebook and the names of things that came with the language, each written for some level.
- What is short and was said a dozen times is known by heart, and does not come up at all.

In a copy of a played save (counts only) the middle of 474 lines out of Spanish talks is at 76, that of the words in them at 64, and that of the greetings at 11. Going through the 407 messages takes 8 ms in a quick build,
and thirteen times as many 50. All there is to choose from is put together in 30 to 65, and in up to 115 if it is mixed.

**How hard it should be** can be set from 0 to 100, for each station. Otherwise it follows the learner, for each language and each station by itself, from one round to the next and never in the middle of one
(`world/games.rs`, `gym/challenge.rs`). Nothing of it is stored: it follows from the rounds that are over. What came off without help, from 80 percent on, leads up a little, and what did not leads down so much further that
both are even at 83 of 100. In a simulation it settles between 82 and 84, and is there after two or three rounds. A round never leads further than 6 up and 12 down, and twice as far up until something has led down for the
first time. It goes on from where the last round was, whoever wanted it there. Help is no mistake: where a word was opened or a line heard again, it only does not count that it came off.

**What comes up** is what is closest. Within 8 points everything counts as equally hard, and then it goes by what is liked better. About one line of six is 25 points easier, so that something goes well. What somebody
wants and what there is can be far apart: whoever has just begun gets the easiest there is, even if that is still hard.

### The purse

The user on the bar, 30 December, 08:55: "right now it's a memory game and that's not what we're going for". So help costs coins that one has for nothing else, and never one's own.

- Every round begins with three coins for each line in a purse. A covered word takes one to open, and so does hearing the line while some of it is covered. The same word costs once for each time around.
- With an empty purse all of that goes on for nothing. Nobody is ever stuck.
- What is left in the end is paid: a coin at most for each lift that paid. So leaving at once brings nothing, and lines that pay no more that day bring no purse, and help is free from the start.
- What was opened counts as read and not as remembered, and a line that was just heard as not remembered at all.
- The medals pay 2, 4 and 6 now and not 3, 6 and 10. Whoever opens every word has a gold medal too, and it brought back what that had cost.

| Four lines, three times around | Coins | By the minute |
| --- | --- | --- |
| Everything right, nothing opened | 42 | 15 |
| Everything right, everything opened | 30 | 11 |
| Before there was a purse, everything right | 34 | 12 |
| A talk (43 of them in the same save) | 65 | 34 |

A round takes just under three minutes. That is what the user's first one took.

### What came of the open points

- **Words in every script.** Parts are the words of Unicode, and two signs at a time where a script does not write spaces. A word that is heard in two pieces, or two as one, is the same word
  (`native/src/world/gym/judge.rs`). In the pictures words are matched by their letters alone, so that marks on them do not keep two from standing under each other.
- **The voice of the talk** is cut out of the message by the times of its letters (`voice.rs`). Where it is gone, the app reads the line aloud.
- **Nothing is kept twice.** The lines are cards of Practice, with the talk as their source. Save format 94 keeps what the gym adds: the rounds, the lifts, the bouts, what stands in it, and when a line is rested. Format 96
  keeps how hard a round was to be, how hard each of its lines was then, and what was opened.
- **What a line means** comes out of the talk as well, where that was found out there. The third sentence of a message is the third of its translation, as long as both have as many (`gym/meanings.rs`). That fits all 1,108
  sentences of a played save. Nothing is said where only a part of a line is explained.

### What the user's own recordings showed

Looked at in a copy of the save, on that computer only (counts, no words):

- **Word times were thrown away in a quarter of all takes** (78 of 307), and then there is nothing to line up, here and in Practice. In 77 of them the only fault was that the last word ends after the recording,
  by up to half a second. The service often says so. Now such a word ends with the recording, and all times are kept (`native/src/ai/transport/transcription_timing.rs`, `ui/src/domain/audio/word-alignment.ts`).
- **All of 200 lines** out of the user's talks still have the voice of the talk, with a time for every word.
- **A take of the user's own**, played into the app as its microphone, stood under the voice of the villager word by word, with a pause of 0.68 seconds in it.
- **A run at the speed bag** with ten of their takes one after the other brought each next word as soon as one was over.
- **Their first shift in the café** had six of six right at once, and the rush after it ten guests, three of them only after asking again. Nobody's order was said back for a tip, so that key may not be seen.

Not built: "Practice" in the top bar leading here, a bench, and answering without a microphone.

## The café as it is built

Built on 29 December 2026, on top of 5.7.0 and the gym.

| Part | How it is |
| --- | --- |
| Where | In every café that is open. "Serve guests" stands in the bar of its room |
| What one does | A guest says what they would like. One presses it on the shelf, as often as it was ordered, and serves it. The door shows these three steps, and the first guest of all is told step by step |
| Who comes | People of this language one has talked with, in their own voices, and the neighbors of the café. Everybody once before anybody comes again |
| What they order | Written by hand for 39 languages in `content/world/cafe.yaml`: up to nine things, each in the form of one, two and three, and whole orders around them |
| How it gets harder | Seven steps, from one coffee to three things of several each, with somebody who changes their mind. Five of six right by ear lead on, fewer than three right at once lead back. Whoever starts with an easier or a harder language for talks starts at 1, 3 or 5. One can choose a step as well, and it goes on by itself from the last one that was played |
| A wrong tray | They say it again, with the words there to read. After the second one they show it in pictures |
| The words | Can be shown all the time. That costs nothing, but does not lead to longer orders |
| Saying it back | For a tip, with the microphone of the gym |
| The rush | After the first shift: 90 seconds, up to three guests at a time, one coin each, and five for a new record |
| Pay | Two coins for a tray that is right at once, one for a later one, one for a tip, three if all six were right at once. One entry in the book for each shift |
| Voices | Never two at a time. Nobody speaks on the way to the counter, or while the microphone is on |
| Leaving in the middle | Pays for whoever was served. The same when the app is closed |

Save format 93 keeps the shifts and their guests. The words of the orders were written by a language model and read once more by a second one. No speaker of these languages has read them yet.

## The garden as it is built

Built on 30 December 2026 on top of 5.9.0. **Nobody but scripts and helpers has played it.** It is a click on the garden of a town, and one can put one on an empty lot.

![A night with the slingshot](mini-games/garden-night.png)

| Part | How it is |
| --- | --- |
| What grows | Words out of talks with what they meant there, and names of things in rooms and shops. A word that is looked up in a talk is a seed at once. Not in it: names, words that hold others together, words that are known by heart, and two that mean the same or sound alike in one round |
| How it grows | Seed, sprout, leaves, bud, flower. A step for a word that somebody knew by themselves on its day, and then it rests for 1, 2, 4, 8 and 16 days, as in the gym. Nothing wilts. A flower can be picked for 5 coins, and is a bud again |
| By day | All that grows is there to see. A click on a plant opens its card with the word, who has said it, and what it means. Skelly waters something now and then |
| **Slingshot** | It gets dark and beetles come down in up to six rows, each with a word on its back: a picture and its meaning. A voice calls one, and one hits the beetle that carries it. Letters fall off, and a butterfly flies away. Three butterflies carry off a beetle that has come too near. A wrong shot costs time: he looks for another stone for 1.3 seconds, and 0.8 longer for each further miss, so that nobody gets through by shooting at everything |
| **Megaphone** | The same the other way round. Nobody calls: one says the word of any beetle there, and the microphone stays on for all of the night. The names of new ones stand under them for a few seconds |
| **Watering can** | Calm, one plant after the other or whichever pot somebody presses next, with both voices as spectrograms and a score as in the gym. A new word is said first and read, and comes once more at the end without that. A word that was known has its plant shoot up at once, and a butterfly comes for each one that was said well, and stays |
| Who comes | Walkers, quick runners, twins with two words, a golden one that is worth three, and in the end the king with five. He walks as fast as one has just been, so that it is close for a beginner and for somebody quick |
| How much of it | A night lasts 80 to 110 seconds. It begins with three words, and another one comes for every three that came off, up to 12 (megaphone: 10, watering: 6), of which 8, 6 and 4 may be new |
| How hard it is | A slider for each of the three, or adaptive. It says how fast a night begins and which words come up. During the night the tempo follows whoever plays |
| Help | "Show it" writes down what was called, and a press on a beetle shows its name to whoever has the megaphone. After 3.6 seconds the word is called again, after 7 or two misses its beetle gives itself away. Where nobody does anything for 20 seconds the night stands still until they are back |
| What it comes to | How many of all were right, as in 38/45, and that in percent. What beetles have eaten from was known too late and counts as wrong |
| What it pays | One coin for a word that has grown, one for six freed beetles (megaphone: three), 5 for more than ever before, one for a word said right while watering. A perfect first night brought 20 |
| The morning after | After every third night there is a small scene without a word, 8 seconds long: the king comes back for his crown, a beetle and a rubber boot, Skelly falls asleep while watering. A press ends it |

**One voice at a time.** Everything that speaks goes through one door (`lines/useSay.ts`): a new voice ends the one before. Nothing is said while the microphone is on, and the sounds of a hit are shorter
than what the recorder takes for a voice (`platform/audio/world/dry.ts`).

**Nothing goes on where nobody is.** Whoever goes to another page, opens the card of a word or a page over the game is not spoken to and not recorded meanwhile, no time runs, and the microphone goes on again by itself once
they are back (`usePresence` in `world/going.ts`). Before, a round at the bar went on behind the chat: it said lines aloud and opened the microphone. Practice still ends a round, because there is only ever one of them, but
the round then comes to what was done by then. It used to ask for "Retry" forever.

**What is known of it.** Scripts have played it in the preview and in the real app, with made voices and the real recognizer:

| | |
| --- | --- |
| Two voices at once, or a voice into the microphone | never, in some 40 nights |
| First voice after pressing "Begin" | 1.3 to 1.6 seconds |
| Pictures | 60 a second on a computer, also at the size of a phone |
| Freed in a night, made-up players | 18 for somebody new (the king is beaten every other time), 30 for a learner, 43 for somebody quick |
| Megaphone, real app: words said, heard, taken for the right one | 113 of 113, three voices, one of them with an English accent |
| Something else said into it, 38 times | never taken for one of the words |
| Watering can, real app | 8 of 8 turns heard, each of the four new words had grown by the end |
| Nobody can read a word aloud | It is asked for once more where the service was only busy, and otherwise stands there to read. Before, the night went on in silence |
| From the end of a word until the beetle is hit | about half a second |

**How the rules are kept apart.** `night.ts` knows the rules and no screen; `stage*.ts` draws and knows no rules; `useNight.ts` puts both together with the voices and the microphone. The core keeps plants, rounds and
finds (`native/src/world/garden/`, save format 96).

### What two newcomers said

Two helpers that had not seen anything of it played all games as if they had just bought the app, one on a computer and one with the touches of a finger on a phone. They are no people, and a script pressed the keys for them. What
they thought of playing it again, from 0 to 10, before the changes below it:

| | Slingshot | Megaphone | Watering can | Bar | Bag | Speed bag | Café | Rush |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Computer | 8 | 7 | 6 | 6 | 5 | 4 | 6 | 7 |
| Phone | 8 | 6 | 4 | 7 | 7 | 5 | 6 | 8 |

| What they stumbled over | Now |
| --- | --- |
| In the rush "Serve" gave the tray to somebody else | It goes to whoever has ordered what is on it, and another guest can be pressed |
| Nobody said no to a wrong order | A cross over them, and what they did not want leaves the tray |
| At the bag the lines and the score of the last combination stood there while one said the next one | While one speaks it is the lines of now |
| Speed bag: missed words said nothing, and ten perfect ones paid 2 coins | A dull sound, and 5 coins |
| "I freed 38, missed 7 and got 68 percent" | 38/45 stands beside it |
| Watering can: "runs by itself, nothing to decide" | One presses the pot that is to be next, and sees at once what grows and who comes |
| On a narrow phone signs hung over the edge, marks on Arabic letters were cut off, and Skelly's face was behind the numbers | None of that is so any more |
| Broken off after two of nine: "Best 8 %" | Such a round does not count for that |
| The café on a high phone: half of it bare wall | Shelves, a window and pictures hang there |

They have not played it again since.

### What changed in the gym with it

- **The bag comes by itself.** Six lines for three combinations, then six others; a line that did not land comes back after one hand. The first combination of a hand has three lines at most, because each new line is said
  first, and none has more than 16 words. It gets longer after a clean one and shorter after a slip. There is nothing to press, and the next numbers are called before the last take is understood.
- **The speed bag** has a belt: for each word the voice to come near to and one's own under it, as spectrograms, with the score.
- **In the real app** (made voices, French, words and phrases and sentences mixed): nine combinations of two to six lines, all of them heard to the last word. 5 to 11 seconds from the end of one answer to the beginning
  of the next, most of it hearing lines that are new. At the speed bag ten of ten, and the next one was said 1 to 1.3 seconds after the one before, reaction included.
- **At the end** the lines that went worst are there, and the two combinations. All others come for a press.
- **Skelly has hips, shorts and legs** in the gym as well. In a low picture its edge cuts him off at the knees, and in a high one he steps back until his boots are there (`gym/frame.ts`).
- **What a recognizer is told** was wrong for several lines in one go, and for long ones everywhere: [48](48-what-a-recognizer-is-told.md).

## The square as it is built

Built on 30 December 2026 on top of 5.10.1. **Nobody but scripts and helpers has played it.** It is on the square of every town, as soon as the brambles there are gone: a click on the square, then "Who are they looking for?". Where the
descriptions come from and how good they are stands in [49](49-the-square.md).

![Somebody was found](mini-games/square-played.png)

| Part | How it is |
| --- | --- |
| How it goes | A crowd stands on the square. A villager comes up and says whom they have lost sight of, and one presses that person. The two are glad and leave together, somebody new joins the crowd, and the next villager speaks without anything being pressed. After eight it is over |
| What one gets | Only the voice. The words of the line lie covered under the picture, and each opens for a press. Once somebody is found all of it can be read, with what it means |
| A wrong one | is crossed out until the right one is found, and the villager says it again. After two the line can be read, and after three the one who is meant waves |
| Sooner pays more | The coins there are to be earned stand beside whoever speaks, and melt away: one falls off when they have finished, and all but one after a wrong press. In 40 of 100 lines it is clear before the last thing is said who is meant. In the others somebody else still fits as well, and at the harder steps some take a color back: "a green shirt, no, sorry, a red one", mostly while somebody in green is standing there |
| Who speaks | Villagers one has met, also in other towns with the same language, each in their own voice. Not those who are still stuck in brambles |
| Who stands there | Strangers who look like people of that town. No hair color and no haircut is on more than half of them, and no shirt and no thing on more than a third. They hold one of 18 things, from a cat to an umbrella. Who is a man is plain to see, because it is said of everybody who is looked for |
| How hard it is | A slider, or adaptive. From four people and one thing in at most six words ("Meine Schwester trägt ein weißes Hemd") to twelve who are much alike and three things, among them what somebody does not have. It begins where talks are for the learner, and then follows how many were found at once by ear |
| Help | "Hear it again", also with the space bar or a press on the bubble. After six seconds of quiet it is said again by itself, twice. Slower voices and all words as everywhere. What a line means is there for a press as well, for that line only, because it would tell all of it at once. Help costs nothing, and what was read does not count for how hard it gets. Only the coin for being early is for the ear |
| What it comes to | How many of the eight were found at once, and every line with the face that was meant. Those that went wrong come first |
| What it pays | 2 coins for each who was found at once, 3 in the harder half, 1 after somebody else, 1 on top before the villager has finished, 3 on top for all eight, and 5 for a better round than ever before. Harder rounds pay more because they take longer: otherwise the easiest ones would bring the most in a minute |
| On the map | There is no sign for it. Signs tell towns apart, and every town has a square. Posts on SkellyNet talk of what happened there |

**What is known of it.** Scripts have played it in the preview and in the real app, with real sentences and voices:

| | |
| --- | --- |
| Rounds in the real app | Thirteen, in Spanish, Arabic, German, Italian and Japanese, from the easiest step to the hardest |
| Two voices at once | never, in 120 voices |
| A round is written | 2.0 to 4.8 seconds after the door has opened. Whoever presses "Begin" sooner sees people come by |
| First voice after "Begin" | 1.7 to 2.8 seconds, in which the crowd comes in |
| From the right person to the next voice | 2.0 to 2.3 seconds |
| How long a round is | 34 seconds for somebody who knows each at once and has the easiest, 61 with three things to hear, 91 to 108 with three to six wrong ones |
| Somebody goes to another page | It is quiet at once, and said again 0.2 seconds after they are back |
| Somebody leaves in the middle | Those who were found have paid |
| The AI answers nothing | Nobody hears of it before they press "Begin". Then it says so, and "Retry" works |
| Pictures | 60 a second on a computer, 56 to 60 at the size of a phone with the computer slowed down six times. No real phone has shown it yet |

There is no clock, and it is quick all the same: whoever knows at once has the next villager in front of them two seconds later.

**How the rules are kept apart.** `calls.ts` knows the rules and no screen; `stage*.ts` draws and knows no rules; `useSquare.ts` puts both together with the voices. The core throws the crowd, has the lines written and checked, and keeps
rounds and who was found (`native/src/world/square/`, save format 97).

### What two newcomers said of it

Two helpers that had seen nothing of it played five and six rounds in the preview, one with a mouse and one with a finger on a phone. They are no people, they read what was said, and the lines there are made up and all built alike.
Both gave it 6 of 10 for fun before the changes below, and liked the faces, the reunions and "red, no, sorry, black" best.

| What they stumbled over | Now |
| --- | --- |
| "Sooner pays more doesn't show" | The coins stand beside whoever speaks, and melt away |
| With the words on, the English was there while somebody still spoke, and pressing early paid all the same | What it means comes after somebody was found, or for a press. Being early pays by ear only |
| "Hard pays like easy" | A coin more for each person in the harder half |
| After a round there was no way to change how hard it is but out into the town and in again | A key beside "Another round" |
| "Brothers" who looked like grandmothers | Only a man with a beard has more than short hair |
| Every line was built the same way | The real ones begin in four ways: I am looking for, have you seen, where is, and first what can be seen and then the question |
| To close the card of a word one had to press somebody, and that was a wrong answer | Such a press only closes the card |
| When the line underneath changed, three in a row became two | Everybody keeps their place during a round |
| The panel dragged up left tiny people and keys that floated | It takes at most a bit more than half of the screen, and the keys stay at its foot |
| Escape dropped a round | Not during a round |
| "8 found" beside "7/8", "+28, new record" and then "Best 23" | "7 found at once", "New record 23", with a coin |

Not changed: "?" on the card of a word leads out of the game into the chat, as in every game, and the X leaves without asking, because what was found by then has paid already.

## What research says

The findings are from abstracts, and what follows from them is ours: nobody has studied spoken games of a minute or two.

| Finding | Source | So |
| --- | --- | --- |
| Trying to say a new word before hearing it beat hearing and repeating it, at once and after two days, without harm to pronunciation | [Kang, Gollan and Pashler 2013](https://doi.org/10.3758/s13423-013-0450-z) [@kang_gollan_pashler2013] | In the gym one tries first |
| Repeating a new word right after hearing it got in the way of learning it. With four seconds in between it did not | [Kapnoula and Samuel 2023](https://doi.org/10.1080/23273798.2022.2144917) [@kapnoula_samuel2023] | In the warm-up all four lines are heard before the first is said |
| Recalling keeps more than recognizing | [Rowland 2014](https://doi.org/10.1037/a0037559) [@rowland2014] | Finding the meaning is for young plants. To flower, a word has to be said |
| Coming back on later days beats doing it all at once | [Kim and Webb 2022](https://doi.org/10.1111/lang.12479) [@kim_webb2022_spacing] | Lines rest |
| Words said aloud stay better than words read silently | [Icht and Mama 2022](https://doi.org/10.1177/1362168819883894) [@icht_mama2022] | The microphone pays more than picking |
| The same talk with less and less time makes one faster and not more correct. The gain lasts only if the talk stays the same | [Thai and Boers 2016](https://doi.org/10.1002/tesq.232) [@thai_boers2016], [de Jong and Perfetti 2011](https://doi.org/10.1111/j.1467-9922.2010.00620.x) [@dejong_perfetti2011], 20 and 24 people | The clock is for lines one knows |
| Practice with speech recognition works better when it says what was wrong, and not within days | [Ngo, Chen and Lai 2024](https://doi.org/10.1017/S0958344023000113) [@ngo_chen_lai2024], 15 studies | Every word has its own plate |
| Words of one kind get in each other's way, words of one scene help each other | [Tinkham 1997](https://doi.org/10.1191/026765897672376469) [@tinkham1997] | A round in the garden comes from one talk |
| Whoever takes part and asks gets further with questions than whoever listens | [Mackey 1999](https://doi.org/10.1017/S0272263199004027) [@mackey1999], 34 people | Whose bag is it? |
| Telling similar sounds apart in many voices trains the ear for long, and helps one's own speaking only a little | [Uchihara and others 2025](https://doi.org/10.1017/S0272263125100879) [@uchihara_karas_thomson2025], [2024](https://doi.org/10.1017/S0142716424000195) [@uchihara_karas_thomson2024] | Fish that whisper are a game for the ear, without speaking |
| Phrases that were sung stayed better than phrases that were spoken, after 15 minutes | [Ludke, Ferreira and Overy 2014](https://doi.org/10.3758/s13421-013-0342-5) [@ludke_ferreira_overy2014], 60 people | The song by the fire is worth a try |
| Games made for fun taught a little more than games made to teach | [Dixon and others 2022](https://doi.org/10.64152/10125/73464) [@dixon_dixon_jordan2022] | It has to be a good game first |
| Steps up and down that are not of the same size settle at any share of right answers one wants, and a little sooner than waiting for two right ones in a row | [Kaernbach 1991](https://doi.org/10.3758/bf03214307) [@kaernbach1991] | How hard it is follows the learner by such steps |
| Algorithms that learn from their errors to tell two things apart learn quickest where about 85 of 100 are right. Nobody has tried that with people | [Wilson and others 2019](https://doi.org/10.1038/s41467-019-12552-4) [@wilson_et_al2019] | About 83 of 100 should come off |
| Rewards do no harm when they go by how well something was done. Others find harm more often | [Cameron and others 2001](https://doi.org/10.1007/BF03392017) [@cameron_banko_pierce2001], against [@deci_koestner_ryan1999] | Coins for lifts that came off, none for opening the door |

## Kinds of mini games

Read by a helper on 29 December, mostly on the pages that are linked. "Voice" says whether a kind can live with a second or two until the app has heard somebody.

| Kind | Known from | Clock | Trains | Voice | Here |
| --- | --- | --- | --- | --- | --- |
| Call and response | [PaRappa](https://en.wikipedia.org/wiki/PaRappa_the_Rapper), Rhythm Heaven | Beat | Lines, rhythm | If it is judged after the line | Camp |
| Lifting, boxing | Punch-Out, sports games | Either | Lines | As a turn, or if the next is there at once | **Gym** |
| Waves that come down | [Plants vs. Zombies](https://en.wikipedia.org/wiki/Plants_vs._Zombies_(video_game)) | Rising | Finding words | If they stand still while one speaks | **Garden** |
| Shooting by typing | [Typing of the Dead](https://en.wikipedia.org/wiki/The_Typing_of_the_Dead), [Epistory](https://en.wikipedia.org/wiki/Epistory_%E2%80%93_Typing_Chronicles) | Yes | Writing words | Partly | The garden without a microphone |
| Planting and tending | [Stardew Valley](https://en.wikipedia.org/wiki/Stardew_Valley) | Days | Coming back | Yes | **Garden** |
| Serving orders | [Diner Dash](https://en.wikipedia.org/wiki/Diner_Dash), [Overcooked](https://en.wikipedia.org/wiki/Overcooked) | Yes | The ear | Taps carry it | **Café** |
| Guess who, twenty questions | [Guess Who?](https://en.wikipedia.org/wiki/Guess_Who%3F) | No | Asking | Yes: waiting looks like thinking | **Square** |
| Explaining a word | [Taboo](https://en.wikipedia.org/wiki/Taboo_(game)) | A minute | Talking around a word | If the clock waits | Later, at somebody's home |
| Haggling | [Recettear](https://en.wikipedia.org/wiki/Recettear:_An_Item_Shop%27s_Tale) | No | Numbers, being polite | Yes | Shop |
| Fishing | Stardew Valley | Reflexes | Sounds | Only by tapping | Water's edge |
| Shouting instructions | [Spaceteam](https://en.wikipedia.org/wiki/Spaceteam) | Yes | Commands | Risky | The switchboard, by tapping |
| Sorting, putting together | [Unpacking](https://en.wikipedia.org/wiki/Unpacking_(video_game)) | No | Words and their order | Yes | Workshop |
| Hidden things | [Hidden object games](https://en.wikipedia.org/wiki/Hidden_object_game) | Either | Names of things | Yes | Not taken: rooms name their things already |
| Pairs | [Concentration](https://en.wikipedia.org/wiki/Concentration_(card_game)) | No | Meanings | Yes | Not taken: the garden does it with a reason |
| Three seconds each | [WarioWare](https://en.wikipedia.org/wiki/WarioWare) | Yes | Anything | No | Not taken |
| A puzzle a day | [Wordle](https://en.wikipedia.org/wiki/Wordle) | Once a day | Spelling | Yes | Not taken: it lives by alphabets |

What others have learned, as far as it changed something here:

- **Falling pay is hated, and the same as a bonus is liked.** World of Warcraft paid less the longer one played, "and people just hated it". Turned around, as double pay for whoever had rested, the same numbers were welcome
  ([Psychology of Games](https://www.psychologyofgames.com/2010/03/framing-and-world-of-warcrafts-rest-system/)). So a line is rested and pays double. Nobody is told that it is used up.
- **A side game that starts too hard is hated.** The maker of Stardew Valley says so of his fishing, which he likes himself ([PC Gamer](https://www.pcgamer.com/games/life-sim/a-lot-of-people-hate-it-but-i-think-its-fun-eric-barone-backs-stardew-valleys-fishing-minigame-but-does-admit-that-it-starts-too-hard/)).
  So the first round of each game cannot go wrong.
- **Pressure belongs beside calm, and has to be chosen.** Rewards that are too large turn anything cozy into work ([Project Horseshoe on cozy games](https://lostgarden.com/2018/01/24/cozy-games/)).
- **Games played with the voice lose people where one has to be quick.** Lifeline was found to understand 60 to 70 percent, and what it did not understand hurt most in fights
  ([Gamecritics](https://gamecritics.com/brad-gallaway/1625/)).


What players say about games that teach languages. The first two were checked, the others stand as a helper read them:

- **A voice that is misheard must not cost anything.** In Noun Town, a town that gets its color back as one learns, a word is closed for the day when the last heart is gone. A reviewer said "deckchair" for a quarter of
  an hour, and it was not heard ([Steam](https://steamcommunity.com/app/2313720/reviews/?browsefilter=toprated)).
- **The garden of Memrise did not fail.** It went in April 2017 "to unify the look and feel of the Memrise apps and websites"
  ([release notes](https://memriseforum.mylittlewordland.com/community.memrise.com/t/course-banners-whats-with-the-purple-and-blue-banners-in-the-website-version/11975.html)). In 2018 people still asked for
  it back ([forum](https://memriseforum.mylittlewordland.com/community.memrise.com/t/goodbye-ziggy/275714658.html?page=2)).
- **What can be won without the language gets in the way.** That is said of the fights in Terra Alia ([Steam](https://steamcommunity.com/app/1183580/negativereviews/)).
- **More time for money is resented,** as in Duolingo's Match Madness ([Duoplanet](https://duoplanet.com/duolingo-match-madness/)).

## Open

1. Is one gym enough for a language, or does every town want its own? As built one is enough, and nobody keeps a second one from being built.
2. Ninety coins, or should the first one be free?
