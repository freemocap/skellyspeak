//! What is said aloud in a garden: through the megaphone, where it is one of several words, and to one plant.
use super::*;

#[test]
fn whatever_is_called_through_the_megaphone_is_one_of_the_words_that_are_there() {
    let garden = Garden::new("oaxaca-valley");
    let round = garden.start(GardenGame::Megaphone);
    let card = round.item_id.clone().unwrap();
    let ids: Vec<i64> = round.plants.iter().map(|plant| plant.id).collect();
    let text = |nth: usize| round.plants[nth].text.as_str();
    let first = garden.say(&round, &card, text(2), "accepted");
    for there in [&ids[..], &ids[..1]] {
        let heard = garden.hear(&round, there, &[], &first).unwrap();
        assert_eq!((heard.heard, heard.plant), (true, Some(ids[2])));
        assert_eq!((heard.score, heard.transcript.as_str()), (100, text(2)));
    }
    let nobody = garden.say(&round, &card, "buenas noches", "accepted");
    let heard = garden.hear(&round, &ids, &[], &nobody).unwrap();
    assert_eq!((heard.heard, heard.plant, heard.score), (true, None, 0));
    // It has to be one that is there.
    let away = garden.say(&round, &card, text(0), "accepted");
    let heard = garden.hear(&round, &ids[1..], &[], &away).unwrap();
    assert_eq!((heard.heard, heard.plant), (true, None));
    let noise = garden.say(&round, &card, text(0), "no_speech");
    let heard = garden.hear(&round, &ids, &[], &noise).unwrap();
    assert_eq!((heard.heard, heard.plant), (false, None));
    let helped = garden.say(&round, &card, text(1), "accepted");
    garden.hear(&round, &ids, &[ids[1]], &helped).unwrap();
    let refused = garden.hear(&round, &[999], &[], &helped).unwrap_err();
    assert_eq!(refused.message, "That plant is not part of this round.");
    let refused = garden.call(&round, ids[0], None, false).unwrap_err();
    assert_eq!(refused.message, "That is not how this game goes.");

    let before = look_around(&garden.workspace).coin_balance;
    let done = garden.finish(&round, 6, &[]);
    let grown = done.plants.iter().filter(|plant| plant.grew);
    let grown: Vec<i64> = grown.map(|plant| plant.id).collect();
    assert_eq!(grown, [ids[2]]);
    // One coin for the plant, and two for six beetles.
    assert_eq!((done.score, done.coins, done.record), (100, 3, false));
    assert_eq!(done.snapshot.coin_balance, before + 3);
    let entry = &done.snapshot.recent_ledger[0];
    assert_eq!(
        entry.metadata["kind"], "gardenRound",
        "it does not pay as practice too"
    );
    assert_eq!(entry.metadata["game"], "megaphone");
    assert_eq!(done.garden.bests.megaphone, Some(6));
    assert_eq!(done.garden.bests.slingshot, None);
}

#[test]
fn watering_counts_the_better_take_and_pays_once() {
    let garden = Garden::new("oaxaca-valley");
    let mut paid = 0;
    for nth in 0..5 {
        let round = garden.start(GardenGame::Watering);
        let plant = round.plants.iter().find(|plant| {
            // One of several words, so that a part of it can be said.
            plant.words.len() == 2 && (nth == 0 || !plant.is_new)
        });
        let Some(plant) = plant.cloned() else {
            continue;
        };
        let nothing = garden.water(&round, &plant, "", false);
        assert_eq!((nothing.heard, nothing.coins), (false, 0));
        let part = plant.text.split(' ').next().unwrap();
        let half = garden.water(&round, &plant, part, false);
        assert!(half.score < 60 && half.coins == 0, "{}", half.score);
        assert_eq!(half.words.len(), 2);
        let whole = garden.water(&round, &plant, &plant.text, false);
        assert_eq!(whole.score, 100);
        paid += whole.coins;
        let worse = garden.water(&round, &plant, part, false);
        assert_eq!((worse.coins, worse.best), (0, Some(100)));
        let done = garden.finish(&round, 9, &[]);
        let result = done.plants.iter().find(|one| one.id == plant.id).unwrap();
        assert_eq!((result.right, result.wrong), (1, 0));
        // Nobody frees anything while watering.
        assert_eq!((done.freed, done.score), (0, 100));
        assert_eq!(done.coins, whole.coins + u32::from(result.grew));
        // It comes up again today, because nothing else does.
        let db = &garden.workspace.connection;
        db.execute(
            "UPDATE garden_plants SET left_out=1 WHERE id<>?1 AND due_on IS NOT NULL",
            [plant.id],
        )
        .unwrap();
        db.execute("UPDATE garden_plants SET due_on=due_on-20", [])
            .unwrap();
    }
    assert_eq!(paid, 3, "three times a day at most");
}

fn all(text: &str) -> String {
    text.to_owned()
}

/// Without its last letter it is still that word.
fn nearly(text: &str) -> String {
    text.chars().take(text.chars().count() - 1).collect()
}

/// Only the article, where it has one.
fn part(text: &str) -> String {
    text.split(' ').next().unwrap().to_owned()
}

#[test]
fn whoever_has_known_a_word_by_themselves_once_has_known_it() {
    let garden = Garden::new("oaxaca-valley");
    let round = garden.start(GardenGame::Watering);
    let mut plants: Vec<&GardenPlantView> = round.plants.iter().collect();
    plants.sort_by_key(|plant| plant.words.len() < 2);
    /// What somebody says, and whether the word was there to read.
    type Take = (fn(&str) -> String, bool);
    // Whether a plant has grown after these.
    let cases: [(&[Take], bool); 4] = [
        // Wrong, until it was there to read.
        (&[(part, false), (all, true)], false),
        // Right at once, and better with the word in sight.
        (&[(nearly, false), (all, true)], true),
        // Read each time.
        (&[(nearly, true), (all, true)], false),
        // Told first and known by themselves later, though no better than before.
        (&[(all, true), (nearly, false)], true),
    ];
    for (nth, (plant, (takes, _))) in plants.iter().zip(cases).enumerate() {
        for (at, (say, helped)) in takes.iter().enumerate() {
            let watered = garden.water(&round, plant, &say(&plant.text), *helped);
            let right = (nth, at) != (0, 0);
            assert_eq!(watered.score >= 60, right, "{}", plant.text);
            // It is said at once, so that it can be seen to grow.
            let known = takes[..=at].iter().any(|(_, helped)| !helped) && right && cases[nth].1;
            assert_eq!(watered.grows, known, "{}", plant.text);
        }
    }
    let done = garden.finish(&round, 0, &[]);
    for (plant, (_, grows)) in plants.iter().zip(cases) {
        let result = done.plants.iter().find(|one| one.id == plant.id).unwrap();
        assert_eq!((result.right, result.wrong), (1, 0));
        assert_eq!(result.grew, grows, "{}", plant.text);
    }
    assert_eq!(done.score, 100, "the better of both counts");
    assert_eq!(garden.came_off(&round), None, "two of them say nothing");
}

#[test]
fn a_round_comes_to_what_was_said_and_the_next_one_goes_by_what_came_off_without_help() {
    let garden = Garden::new("oaxaca-valley");
    let round = garden.start(GardenGame::Slingshot);
    let ids: Vec<i64> = round.plants.iter().map(|plant| plant.id).collect();
    let call = |round: &GardenRoundView, plant, taken, helped| {
        garden.call(round, plant, Some(taken), helped).unwrap();
    };
    // Everybody has to be told first what a seed is called, so that says nothing.
    for id in &ids[..4] {
        call(&round, *id, *id, true);
    }
    for id in &ids[..3] {
        call(&round, *id, *id, false);
    }
    call(&round, ids[3], ids[0], false);
    // Seven of eight were right, and one beetle came through. By themselves they knew three of four.
    let done = garden.finish(&round, 7, &[ids[0]]);
    assert_eq!((done.score, garden.came_off(&round)), (78, Some(60)));
    // That is less than there should be, so it gets easier. The other games go by their own rounds.
    let begins = &garden
        .workspace
        .config
        .behavioral_shaping()
        .garden
        .begins_at;
    let follows = done.garden.follows;
    assert!(follows.slingshot < 40, "{}", follows.slingshot);
    assert_eq!(
        (follows.megaphone, follows.watering),
        (begins.megaphone, begins.watering)
    );

    // Whoever needs help with a word that has grown did not know it.
    garden.sleep(2);
    let round = garden.try_start(GardenGame::Slingshot, None).unwrap();
    assert_eq!(round.challenge, follows.slingshot);
    let (grown, seeds): (Vec<_>, Vec<_>) = round.plants.iter().partition(|plant| plant.step > 0);
    assert!(grown.len() == 2 && seeds.len() > 1, "{}", seeds.len());
    for plant in grown.iter().chain(&seeds[..2]) {
        call(&round, plant.id, plant.id, plant.step > 0);
    }
    let done = garden.finish(&round, 4, &[]);
    assert_eq!((done.score, garden.came_off(&round)), (100, Some(50)));
    assert!(done.garden.follows.slingshot < follows.slingshot);

    // Said aloud, a word counts for as much of it as came across.
    let round = garden.start(GardenGame::Megaphone);
    let card = round.item_id.clone().unwrap();
    let there: Vec<i64> = round.plants.iter().map(|plant| plant.id).collect();
    let shout = |plant: usize, say: fn(&str) -> String| {
        let recording = garden.say(&round, &card, &say(&round.plants[plant].text), "accepted");
        let heard = garden.hear(&round, &there, &[], &recording).unwrap();
        assert_eq!(heard.plant, Some(there[plant]));
        heard.score
    };
    assert_eq!(shout(0, all), 100);
    let some = shout(1, nearly);
    assert!((60..100).contains(&some), "{some}");
    let done = garden.finish(&round, 2, &[]);
    assert_eq!(done.score, (100 + some).div_ceil(2));
    // Two words are too few to say how hard it should be.
    assert_eq!(garden.came_off(&round), None);
    assert_eq!(done.garden.follows.megaphone, begins.megaphone);

    // Nobody knows how many beetles came through a round that was broken off.
    let round = garden.start(GardenGame::Slingshot);
    garden.know_all(&round);
    garden.start(GardenGame::Watering);
    assert_eq!(garden.came_off(&round), None);
    assert_eq!(garden.view().follows, done.garden.follows);
}
