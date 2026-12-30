# Mini games: one for every building

- **Status:** Research and design, 29 December 2026, on top of 5.6.0, and built on top of 5.7.0. The user has played the sketch and [decided the order](#what-was-decided) the same day. The gym [is built](#the-gym-as-it-is-built),
  was played by the user that evening, and was [made anew](#what-the-user-said-of-the-gym) after that. The café [is built](#the-café-as-it-is-built) too. The user has served one shift and one rush in it, and has not
  said yet how it was. Nobody has played the gym as it is now. Everything about the other games is still a proposal.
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
- **What it pays:** a coin for each lift, two if the line is rested, and 3, 6 or 10 for bronze, silver or gold. At most 34 for a round. A talk of the same length brings about 46. No line pays more than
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
| The hall | One enters it first. Barbell, punching bag and speed bag stand side by side, each with one's best. What is not there yet has its price on it (60 and 40 coins) and is added from there. Three pictures say how each of them goes, by themselves for the first three times and behind a question mark after that |
| What can be chosen | Difficulty, thinking time (1, 2, 3 or 5 seconds of quiet, or a press), 2 to 8 lines, how long they are, whether all are heard first, whether it goes on by itself, and how fast voices speak. At the bags words, phrases or sentences, how many, the time for each, and lines or numbers only |

### At the bar

| Part | How it is |
| --- | --- |
| Which lines | Rested ones and new ones, half and half, or whatever there is of either. The newest talks first, each line from another message, town and person if possible. Whole sentences without names, of the length one has chosen. With too few of them, the first phrases that come with every language |
| Target and take | The voice of the talk stands there as a spectrogram with its words. What one says grows in the recorder, flies up under it once it is over, and bends until the same words stand under each other, each in the color of how it went. All of this is Practice's own: the pictures, the times of the words, the clip that flies |
| Hearing them | Either of them whole, by dragging through it, or one word out of both with one press. Nothing is played that nobody asked for. The voice that used to say the line after every take is gone |
| Score | In percent, the same number that Practice has for that take, and 100 only if every word came. It counts up with the plates. A press on it shows all that was measured: the words wanted over the words heard, length, speaking time, pace and pauses |
| Harder and easier | Nothing is covered at first. With 80 percent a quarter more of the words is covered the next time, with less than 50 a quarter less. "Easy" stops at a quarter, "Hard" begins with half and goes on to all of them. A line that was held well before begins one step below that |
| How long it waits | As long as one has chosen when words are covered, and half of that when all of them can be read. It used to be 0.9 to 1.5 seconds, which cut the user off |
| Saying it again | As often as one likes. The better take counts, and pays once |
| Pay | One coin for a lift from 25 percent, two if the line is new or rested, and 3, 6 or 10 for bronze, silver or gold by the score of the round. No line pays more than three times a day, in Practice either |
| Rest | 1, 2, 4, 8 and 16 days. An average of 78 percent makes it longer, 55 leaves it, less means tomorrow |
| The end | Every take of every line with its score. A press shows it once more under the voice |

### At the bag

Six lines stand on the numbers of the punches: jab, cross, left hook, right hook, left uppercut, right uppercut. They are proposed, and each can be changed for another one: things in rooms and in the shop with
their names, phrases of the phrasebook, lines and words out of one's own talks, and the learner's own cards first. Skelly throws the punch while each line is said once. Then a voice counts out a combination in
the language of the town, from two numbers up to six, and one says what is on them in one go. The core judges all of it at once and splits it at the ends of the lines, each lands as hard as it came across, and
both voices stand under each other as at the bar. Eight combinations make a bout.

### At the speed bag

Words, phrases or sentences come up one at a time. The next one is there as soon as one has said the one before: it goes by how loud it is, and by nothing else (`ear.ts`), so it knows of no language. What is still
to come is not there to read, because whoever reads ahead says two of them in one go, and the words lag behind from there on. What was said is one recording for up to ten of them, and is judged after that. It
counts how many were right to the minute.

The ear was tried on 20 takes of a real voice, one after the other with 0.35 to 0.8 seconds between them. In a quiet room, and with a microphone that sends nothing at all in pauses, it counted 12 of 12 and 17 for
16, and knew it 0.2 to 0.5 seconds after the last sound. With noise of -45 dB under the voice it counts a few too many (15 for 12). A pause inside a sentence that is longer than 0.6 seconds brings the next one too early.

What the open points of the design came to:

- **Words in every script.** Parts are the words of Unicode, and two signs at a time where a script does not write spaces. A word that is heard in two pieces, or two as one, is the same word
  (`native/src/world/gym/judge.rs`). In the pictures words are matched by their letters alone, so that marks on them do not keep two from standing under each other.
- **The voice of the talk** is cut out of the message by the times of its letters (`voice.rs`). Where it is gone, the app reads the line aloud.
- **Nothing is kept twice.** The lines are cards of Practice, with the talk as their source. Save format 94 keeps what the gym adds: the rounds, the lifts, the bouts, what stands in it, and when a line is rested.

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
| How it gets harder | Seven steps, from one coffee to three things of several each, with somebody who changes their mind. Five of six right by ear lead on, fewer than three right at once lead back. Whoever starts with an easier or a harder language for talks starts at 1, 3 or 5 |
| A wrong tray | They say it again, with the words there to read. After the second one they show it in pictures |
| The words | Can be shown all the time. That costs nothing, but does not lead to longer orders |
| Saying it back | For a tip, with the microphone of the gym |
| The rush | After the first shift: 90 seconds, up to three guests at a time, one coin each, and five for a new record |
| Pay | Two coins for a tray that is right at once, one for a later one, one for a tip, three if all six were right at once. One entry in the book for each shift |
| Voices | Never two at a time. Nobody speaks on the way to the counter, or while the microphone is on |
| Leaving in the middle | Pays for whoever was served. The same when the app is closed |

Save format 93 keeps the shifts and their guests. The words of the orders were written by Claude and read once more by a second one. No speaker of these languages has read them yet.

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
