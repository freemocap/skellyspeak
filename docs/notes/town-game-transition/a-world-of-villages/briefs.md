# Briefs for writing the bricks

- **Status:** Draft, 2026-12-25. Part of [the plan](../12-plan-central-america.md).
- **Tried on:** [central-america.yaml](central-america.yaml) (42 places), [sample-bricks.yaml](sample-bricks.yaml) (a sight
  and a village), [people.yaml](people.yaml) (82 small scenes), [landing-places.yaml](landing-places.yaml) (76 places) and
  [where-languages-are-spoken.txt](where-languages-are-spoken.txt) (354 languages). The bricks and the scenes were read with the last
  brief and corrected.

These are prompts for a large model, ours or anybody else's. Each is run once for a map or for a list, while we build. What
comes out is checked, corrected by hand and shipped as plain YAML. Nothing here runs while somebody plays, and nothing
about how a text was made is kept: the text is what counts.

## How a brief is run

1. Give the model **the common rules**, one brief, and the files it names.
2. Save the answer as it is, under `content/world/`.
3. `npm run content:check` refuses what cannot work: unknown phrases, blanks nobody can fill, a scene with too few beats.
4. Give the result to a model that has not seen any of this, with **the reader's brief**. Correct what it finds.
5. Hold one scene of every brick with the model that plays the villagers. If it goes wrong there, the scene is changed, not the
   model.

## The common rules

> You are writing for a cozy game in which somebody learns a language by talking with people. The player is a small, friendly
> skeleton. Brambles have grown over the world because people stopped understanding each other, and they let go wherever
> the player is understood.
>
> - Warm, dry and a little absurd. One odd, concrete detail is worth more than three nice ones.
> - Only what can be seen, or has been told. If it is not on the list of what can be seen, it is not there.
> - Something is always going on, and what the player says changes it, visibly.
> - No small talk. Nobody asks where somebody is from, what they do or what their hobbies are.
> - Whoever is stuck says by their second message what they want.
> - What the player refuses does not happen. Every answer that is offered leads somewhere.
> - No two scenes are built alike.
> - No borders, no countries, no flags, no governments, no wars, no religion, no price of real things.
> - Nobody is a type. A place is known for what people there make or do, never for what people there are like. Leave out whatever
>   only visitors find funny about it.
> - Ask what a thing stands for in the place itself, and look it up. Shoes in the water, a roof that sinks and a cave with bones are not
>   funny everywhere.
> - No jokes that only work in one language, no wordplay, nothing that needs English to be understood. Nobody says "one" and means
>   people. An answer is never a single word with two meanings, like "right" or "left".
> - A picture stays as it is. What became of something never says that the thing itself looks different now.
> - Plain words. It will be translated into eight languages and said by a small model.
> - Answer with YAML in the form of the example, and with nothing else.

## 1. The places of a map

*Gets:* the map's middle and its size, the languages spoken there, the places of the maps next to it.

> Write 26 villages and 16 sights for this map. Villages are real towns, rather small than famous. Sights are real things
> somebody would walk a day to see, or something that could have happened on the way there. Give each its name, latitude and
> longitude, what it is known for in at most eight words, who is there, what the player gets once it is free, and the one
> thing people elsewhere say about it. No two are known for the same thing. Keep them at least 60 km apart, spread over all
> of the land, islands included. A third of the sights should be things that happened: something broke down, ran away, got
> stuck or will not stop.

## 2. The trades

*Gets:* what the villages are known for, the phrasebook, one finished trade.

> Write one brick for each thing a village here is known for, and one for each everyday trade on the list: the building, what land suits it, what is made there, which trades it needs, what stands in
> the middle of a village known for it, everything that can be seen, who works there with a manner and two or three things they
> know, and scenes. What a village is known for gets three: stuck, one that ends in a decision, one for later. An everyday trade is
> met in many villages and gets six: two, one and three. The decision has to be one that can be seen from then on, by everybody, at a
> glance.

## 3. The sights

*Gets:* the sights of the map, the phrasebook, one finished sight.

> Write one brick for each sight, with one to three people or animals and three scenes: stuck, freed, later. Say what it is good
> for once it is free, out of this list: takes the player somewhere, shows what lies farther off, gives a thing, tells a story,
> lets somebody be heard.

## 4. The people

*Gets:* the ways of speaking on the map, the looks and voices the game can draw and read.

> Write, for each way of speaking, 30 first names for women, 30 for men and 10 for anybody, as people there are really called
> across four generations, with how they are written in Latin letters where the language is not. Then write 40 characters that fit
> anybody: a manner in one sentence, something they love, something they cannot stand, and something they have been meaning to do
> for years. Nothing about anybody's looks, health, money or beliefs.

## 5. What people say about each other

*Gets:* all places of the map and who is next to whom.

> For every two places next to each other, write one line that somebody in the first says about the second, and what the
> second has that the first needs. The lines are for people who ask what is around. They make somebody want to go there.

## 6. The words

*Gets:* all scenes, the phrasebook, one language and one way of speaking it.

> List every answer and every name of a thing the scenes use that the phrasebook does not have. Write each the way people
> there say it to somebody they have just met, with how it sounds in Latin letters where the app shows that. List other forms
> that count as the same. Then write the first line of every scene that somebody can meet as a beginner, in at most twelve words.
> Say which lines you are not sure of.

## 7. Out in the wilderness

*Gets:* the kinds of land, what the game can draw already, the scenes there are, the phrasebook.

> Write 20 scenes for this kind of land. Somebody is out there with one thing that can be seen from far off and that needs no
> explaining: a kite in a tree, a door without a house. Say what the spot is called afterwards. Then: what they call out through the brambles,
> in at most ten words; what they need decided, in at most two sentences, with two answers of at most five words each; how they take
> each answer; and what became of it, for somebody who comes back days later. Both answers are good ones, and both end
> somewhere the player would not have guessed. Nobody is in danger, nobody is sad, and nobody needs anything fetched. No thing appears twice, not even in
> another kind of land. List what has to be drawn, in at most ten words.

## 8. The reader

*Gets:* the finished bricks, and nothing else.

> Read these scenes as somebody who knows only what is on the screen. List, with the line: anything that is mentioned but cannot
> be seen and was not told; a question that cannot be answered with the answers given; a beat that does not follow from the one
> before, whatever was answered; two scenes that feel the same; anything that makes somebody a type, or that a person from there
> would wince at; anything that is dull. Do not praise. If a scene is fine, leave it out.
