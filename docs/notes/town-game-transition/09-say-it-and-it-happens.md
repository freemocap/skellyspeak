# Say it and it happens

- **Status:** Implemented behavior, decisions and verification, 2026-12-25.
- **Follows:** [talks that make sense](08-talks-that-make-sense.md), which the user played the next morning.

## What was asked for

1. Diego "started out nicely recognizing that he was stuck, and then kind of jumped straight into cafe conversation".
   What people say has to belong to what is going on.
2. On going into the café, the first thing he said there was the "adiós" from the talk before.
3. Talking with him inside "kicked me out into the outer world again". Inside the café it should be about the café: coffee,
   tea, drinking. And people should be sitting at the tables.
4. Giving something, and saying goodbye, was a button. It should be done by saying it, be recognized in the
   conversation, and a goodbye should be highlighted and bring something extra.
5. After a talk, a press on the ground did not make the skeleton walk any more. The arrow keys did.

And later the same day, about the first version of this:

6. No list of phrases: "this game has LLMs built into its DNA". Whether something somebody says does this or that is a question for
   an AI, "like a JEV thing or whatever the latest version of Jev is", with questions made up on the fly.
7. Tests have to push real behavior through the app, recorded or generated: "we can't have our tests just be structural".

## Where a talk is held

**A talk belongs to the place it begins in.** Every villager has a talk at their door (`talk`), and whoever has a room and
is free has another one inside (`room`). Whoever is inside with somebody stays inside.

- What somebody needs for their house is told at the door and waits there. Inside, the scenes are about what goes on
  inside. In the café that is an order, and in the shop what is on the shelf.
- Whoever has nothing more to show outside asks the learner in, as before.
- Which scene a visit is about and where it is held is written down when it begins (`village_visits`). A talk goes on
  where it was broken off, at the door or inside.
- A goodbye that is still in the air stays outside when the learner goes through a door. Whoever has said goodbye in
  the talk does not say it again in the village.

**Whoever is stuck talks about being stuck.** The scenes of the thorns were written again: who is there, what holds them,
how to help, what changes as the thorns let go. The other matters of the place come after that. What the learner
says is answered first, and a beginner is now answered in up to twenty words instead of ten: in ten there was only room for
the next question.

## What is done by saying it

| The learner says | What happens |
| --- | --- |
| Something that hands over what is in their bag: "¿Quieres este pan?", "Toma, un pan", "Un pan para ti" | It changes hands. 5 coins, and friendship as before |
| Something about a thing in their bag: "Tengo pan" | They ask whether it is for them. A yes gives it, a no does not, and nobody asks twice |
| That they want something in the shop, or what it costs | They hear the price, at the discount for asking. A yes buys it |
| What they would like in the café | It stands on the counter in front of them, and is paid. Whoever has no coins left gets it all the same |
| Goodbye, in any form | The talk ends by itself a moment after the answer. 5 coins, once for a visit with more than one reply |
| Something that cannot be done: through the thorns, with nothing in the bag, for too few coins | They say so |

- **An AI is asked what a message does**, before anybody answers it; see [below](#how-a-message-is-heard). So whoever answers
  already knows what is happening, and it works for any wording in any language.
- **It comes true with the answer**, so that they are the one to say so. A message that gets no answer has done nothing, and one
  that is said differently does not do it twice.
- **The part of the message that did it is marked** in the learner's own words.
- **The answer to a question is an answer.** "Bread" is no present when they have asked what there should be to eat.
- "Give something" on somebody's card, and "Ask" on the shelf, open the talk with the sentence ready. Pointing at the
  shelf still buys at the full price, for whoever cannot say it yet.
- "It is yours" is a yes to whether it is for them, and "not for you" hands nothing over.
- Taking leave shows the words, what they are worth, and a button to stay after all. The cross still closes the talk without
  a word, and without coins.

## How a message is heard

At every moment of a talk the app knows everything that can come of the next message: whom the learner talks with and where,
what they have with them, what is to be had there and for how much, what waits for a yes, what they are to decide. **All of that
is laid out as questions**, made for this moment, and a small decision model (Jev) picks one answer for each and says how likely
every answer is. Nothing knows any language, and nothing is looked up.

| Question | Answers |
| --- | --- |
| Are they taking leave? | no, yes |
| What do they do with what was just said? | answer, answer and ask, only ask, they did not understand |
| For each thing they have with them: do they give it away? | no, yes, they only show it |
| For each thing that is to be had here: do they want it? | no, yes, they ask what it costs |
| What waits for a yes: is it one? | neither, yes, no |
| What they are to decide: which of these? | each option, none yet |
| For each part of the message: what is it about? | taking leave, each of the things, none of it |

> **Since 25 December the answer no longer waits for this.** Both are asked for at the same time. What that broke, and how whoever answers
> knows what a message can be all the same, is in [26](26-talks-that-go-on.md).

From there on it is code, the same every time: what the message does (`outcome.rs`), what whoever answers is told about it, and what
changes in the village. The conclusion is kept in the workspace before anybody is asked for an answer.

- In the graph of a reply these are two operations before it: `hearing` asks, `telling` draws the conclusion and completes the
  instructions. The assessment and the translations of the message run beside them, as before.
- When the hearing fails, there is no answer either, and the learner can try again. Nothing is guessed.
- It takes about half a second and costs $0.00005 to $0.0001. An answer costs ten times as much.
- The app asks the newest version of Jev that the server knows (`decisions.models` of its protocol), or else 1.13. The server in this
  branch knows 1.16 as well. **It is not deployed**; until then everybody gets 1.13.
- Contacts outside the villages are not listened to in this way. Nothing they are told can happen.

### How well it hears

Measured with 215 made-up sentences in Spanish, Arabic, French, Mandarin and English, of which 209 can only be read in one way, and with 34 that the
user really said in their own talks. All of them are the kind a list of phrases does not know: other words, slips, "I am not leaving yet".

| | Made up, wrong of 209 | Really said, wrong of 34 |
| --- | --- | --- |
| Jev 1.16, the newest | 3 | 0 |
| Jev 1.13, on the deployed server | 9 | 1 |
| The list of phrases, over the first 198 of them | about 43, and 8 of 29 decisions | not measured |

What was learned on the way, for whoever changes the questions:

- One question for each thing. One question with all things as its answers was right for 125 of 198: the model then picks one of
  them, whatever was said.
- What does not count belongs into the "no", in words. "No time for coffee now" was a goodbye until the "no" said that it is none. That
  sentence came from the user's own talk; no made-up one had shown it.
- Names help in both languages, and an option needs to be named inside the question.
- Whoever gives something away has to be sure (0.7). In doubt the villager asks whether it is for them.

## The café

Four guests sit at the tables, one more with every stage of the café. They are residents of other villages: two who speak
the language of this one, and others who are learning it. Every three quarters of an hour somebody else comes. They say
phrases from the first words to each other, with what they mean; whoever is walked up to greets the learner. Nothing they do
uses AI, and the person behind the counter knows that they are there.

## The press on the ground

Reproduced with real mouse events: as long as the app takes a walking key to be down, every press on the ground is
swallowed. That happens when the key is let go while the app is not listening: while another window or a dictation tool has the
keyboard, together with Ctrl or Alt, or in a text field. Pressing the same key again ends it, which fits both that the arrow
keys worked and that it went away by itself. **It could not be shown that this is what happened that morning.**

Now a press on the ground counts for more than a key; letting a key go counts wherever the keyboard is by then; and all keys
are let go when the window loses it.

## Decisions taken on the way

| Decision | Why | If it is wrong |
| --- | --- | --- |
| Heard by an AI, not by forms in the phrasebook. This replaces the first version, which did it the other way round | The user's decision, and it is wrong a tenth as often | Half a second more before an answer. Leaving it out for a message with nothing to give, buy or decide would save it there |
| One conclusion in code, not left to whoever answers | What happens in the village is certain, and the answer cannot promise something else | `outcome.rs` |
| No answer without a hearing | An answer that does not know what happened is worse than a second try | One line in the graph |
| The assessment of a message stays on Jev 1.13 | Its thresholds were measured with it | Measured again before it moves |
| Both of the shop's prices stay | Whoever cannot ask yet can still point | One line in the policy |
| Asking uses up no understood replies any more | Saying it is the effort now | |
| Nobody in the café goes without for want of coins | Being turned away for 3 coins teaches nothing | `hearing.rs` |
| The guests are drawn from other villages by the clock, not saved | Nothing depends on who sits there | They would need a table of their own |
| Presents are not on display in people's rooms | Not asked for | Their villager remembers them |

## Where it lives

| Part | Place |
| --- | --- |
| What can be asked about a message, and what follows | `native/src/world/hearing/`: `questions.rs`, `outcome.rs`, `record.rs` |
| How it is asked | `content/prompts/conversation/hearing.yaml` |
| The two operations | `native/src/conversations/execution/hearing_graph.rs`; requests to Jev in `native/src/ai/decisions.rs` |
| Letting it come true | `native/src/world/deeds.rs`; formats 79 and 80 |
| What a visit is about, and where | `native/src/world/scenes.rs`, `visits.rs` |
| What whoever answers is told | `content/prompts/conversation/visit.yaml` (`deeds`, `facts`), `native/src/conversations/visit_prompt.rs`, `native/src/world/facts.rs` |
| Phrases that are offered, scenes, menu, coins | `phrasebook.yaml` (`suggestions`), `stories.yaml` (`about` for what a decision is about), `village-templates.yaml` (`menu`), `behavioral-shaping.yaml` |
| Lines to say, the bag, the goodbye, the marks | `ui/src/features/world/talk/`: `useTalk`, `TalkAside`, `Leaving`, `SaidWords` |
| Guests | `ui/src/features/world/town/guests.ts`, `useOverheard.ts`; tables and seats in `ui/src/domain/world/interior.ts` |
| Keys and presses | `ui/src/features/world/town/`: `engine.ts`, `useWalkingKeys.ts`, `Grounds.tsx` |

## To be read by speakers

Nobody who speaks them has read any of this: 6 new phrases in Mexican and Castilian Spanish, Levantine and Modern Standard Arabic; 26
texts of the interface in seven languages; and the made-up sentences and talks in the tests. The 60 other forms of saying the same are gone.

## Tests with real talks

The native tests now play whole talks through the whole application, offline: five made-up ones, one of them said aloud, with
everything a real AI answered to them, and 215 single sentences. A line goes in as it does from the screen, and what is looked at is what became
of the village. How they are made, and how somebody plays their own again, is in
[the guide](../../../tools/test-fixtures/village-talks/README.md); `npm run talks` plays them.

The user's own nine talks of 24 and 25 December were taken out of their save, with 39 recordings of their voice, and played through this
version as well. They stay on this computer. What they changed:

- That there was no time for something was heard as a goodbye. The question says now what a goodbye is not.
- Asking Carmen for bread at her counter was answered with "¡Aquí no hay pan!". Now she names the price.
- The app's own work for a message grew with every line; see
  [the efficiency note](../ai-graph-efficiency-audit.md).

What a message did is shown completely now: bread and coffee ordered in one sentence are two pieces of news, and a present that comes with a
goodbye is one as well. An answer that has not come has buttons in the app's own look, and the line under the message says that it is being
understood.

## After a quarter of an hour of play

The user played this version on the desktop on the afternoon of 2026-12-25, with the hosted server and its older Jev: 25 spoken messages to five
villagers in 14 minutes, "it worked pretty well". The log holds no error and no warning. 24 of the 25 were heard right, and waits no longer
grow with a talk. What was wrong, and what has become of it:

| What happened | Why | Now |
| --- | --- | --- |
| Something to eat "with my coffee", ordered after the coffee was served, brought and charged a second coffee | The older Jev was 0.67 sure that coffee was wanted too, and 0.4 was enough | What has been served at a visit is served again at 0.8 (`enough.wants_again`). A real second one has 0.87 with the older Jev and 1.00 with the newest. The questions are the same, so nothing had to be asked again |
| Two messages showed no words for the skills they were credited with | The small model likes one entry for each quote, and its answer has room for as many entries as there are skills. So each skill it names twice leaves another one out, and the answer was turned away. That had happened to 4 of the 16 messages with four or more skills in the save | Entries for the same skill are put together. One that is left out is only without quotes, and says so (`left_out`) |
| Progress numbers were read about 80 times for a message | Every step of the app counts as a change of the conversation, and each made the screen read everything about the learner again | About 22 times; see [the efficiency note](../ai-graph-efficiency-audit.md) |
| On Android, the button for a new version opens a page that is gone | The documentation has moved | It downloads the package for the phone's processor from the newest release, or opens the release where there is none. Versions up to 5.0.0 keep the old address |

**Still open:** the answer about skills would be better as one with a place for each skill, where none can be named twice or left out. That changes
what the AI is asked for, so it has to be measured with real answers first.

**Taking one's own talks out of a save** left out what had been given away since the talk, and kept the answers to messages that were
taken back. Both are repaired. A test plays a talk, takes a message back in it, takes the talk out of the save, and plays that.

### Put together with main

The branch now holds the commit "Reduce idle CPU usage in world audio, rendering, and native polling" and the
[dependency updates](https://github.com/freemocap/skellyspeak/pull/52), and is proposed for `main` in
[one pull request](https://github.com/freemocap/skellyspeak/pull/53). Two things to know about it:

- The village and the globe stand still while their window is not in front. Any press in it wakes them as well, for systems that do not say
  when it is there again. Whoever drives the app from outside has to send it a `focus`.
- A conversation is looked at every two seconds and otherwise when something has happened. In the app, played from recordings, answers come as
  quickly as before: a message is heard after about a second, and what the villager says stands there after four to six.

## On the phone

The user played it on a Pixel 9 Pro XL on the same afternoon. What did not feel right there:

| What happened | Why | Now |
| --- | --- | --- |
| Cards, bubbles and buttons squashed to strips | The app drew without the graphics chip, and WebView has a mistake in how it does that | The chip draws again. Where it has failed, the app goes without it; see [squashed pictures on Android](../android-squashed-pictures-2026-12-25.md) |
| The loop around a busy button was two flashing lines | It stood a pixel outside the button, where a row that scrolls sideways cuts it off | It runs along the inside of the edge |
| The camera could not be moved, and somebody at the edge of the village stood at the edge of the screen | It stopped at the edge of the village, and at that closeness a village was hardly higher than the screen | Any point of the village can be in the middle of the view. The learner is in the middle wherever they stand, from the start |
| Coming closer jumped from step to step, and only the wheel did it | The closeness was a whole number at any moment | Two fingers bring it closer and move it at once. It comes to rest on the next whole number, where the art is crisp. The place under the fingers, or under the mouse, stays where it is |
| In a room, "Back to where you are" lay over the next step | Both belong to the lower edge | On a narrow screen the next step makes room |

Past the edge there is something to see now: thorns around the whole village, darker the farther away. They are the story as well. Oaxaca is
free for as far as people talk with each other, and the thorns begin where that ends. They stand in one pattern
that repeats, drawn once for all villages (`town/wilds.ts`), so they cost nothing while playing. By a harbor the sea goes on. A little of it is
painted with the village, below the end of the pier, and that repeats. The village at the very beginning can be looked around in like this too.

## Verification

Everything below ran on Windows on 2026-12-25, after all of that.

| Check | Result |
| --- | --- |
| Native tests; format; Clippy with warnings denied, also for the recording build and the programs | 1,169 passed, 11 ignored; passed |
| Contracts, content, readiness, schemas, benchmark fixtures | Passed |
| UI tests | 3,085 passed in 365 files |
| Server tests | 625 passed, 8 skipped. With the updated dependencies they ran on the build server only |
| `check:fast`, `npm run build`, docs links and demos, tool checks | Passed |
| What learners say, heard by a live Jev through the local server | See the table above |
| Five talks with a live AI, through the local server | The café in Spanish and in Arabic, the shop, Diego stuck, and the square with a spoken voice. They are the recordings |
| The user's own fourteen talks, with their voice | Played offline. For the first nine, what was heard comes from Jev's real answers to their sentences; the last five have it on record. The second coffee is gone |
| Eight more talks with a live AI, in the desktop app, in words no phrasebook has | "Pues que haya canciones y guitarras" is music for the square, "el color del cielo" a blue awning, "la que es como el carbón" a black cat, "متل لون السما" blue as well. "No me voy" is no goodbye, "ahí nos vemos" and "يلا باي" are. A cup "pensando en ti" is asked about first and then taken. 27 answers, the middle one after 2.4 s |
| The desktop app, isolated, answered from the recordings in the time an AI takes | The café from the first word to the goodbye: at desktop size, as narrow as a phone, light and dark, in Spanish, and in Arabic with the interface from right to left. A hearing that fails, and a second try. After the merge once more, with the village by day and by night and the globe |
| Linux, the Android and the iPhone build | On the build servers, with the [pull request](https://github.com/freemocap/skellyspeak/pull/53). An Android build for a Pixel was made here as well |

**Not played with a live AI in this version:** the counters of the café and the shop beyond the recorded talks, the café's sign, the vane, the soup,
the chair, the guide. Also not played: on a phone, on macOS, on Linux, with a screen reader.
