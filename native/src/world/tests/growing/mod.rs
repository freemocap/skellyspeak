//! The garden: which words come up in it, what is found there, how they grow and rest, and what that pays.
use super::lifting::{named, take_in};
use super::*;
use crate::model::{ErrorCode, Result};
use garden::{
    DropGardenSeedInput, FinishGardenRoundInput, GardenGame, GardenHeardView, GardenPlantInput,
    GardenPlantView, GardenResultView, GardenRoundView, GardenView, GardenWateredView,
    HearGardenWordInput, NoteGardenCallInput, StartGardenRoundInput, WaterGardenPlantInput,
};

mod planting;
mod saying;

/// A village whose garden is open, and somebody in it who talks with the learner.
struct Garden {
    _dir: TempDir,
    workspace: Store,
    village: VillageView,
    chat: String,
    said: std::cell::Cell<u32>,
}

impl Garden {
    fn new(region: &str) -> Self {
        let (_dir, workspace) = world();
        let village = found(&workspace, region, None);
        thorns::clear(&workspace.connection, &village.id, &["garden"]);
        let village = named(&workspace, &village.id);
        let chat = talk(&workspace, &village.id, &role(&village, "guide").id).conversation_id;
        Self {
            _dir,
            workspace,
            village,
            chat,
            said: std::cell::Cell::new(0),
        }
    }

    /// Somebody says something, and each of these words of it means that. Returns the message.
    fn tell(&self, text: &str, words: &[(&str, &str)]) -> String {
        self.tell_in(text, words, "english")
    }

    fn tell_in(&self, text: &str, words: &[(&str, &str)], explanation: &str) -> String {
        let nth = self.said.replace(self.said.get() + 1);
        let turn = format!("told-{nth}");
        let said = [("user", "…"), ("assistant", text)];
        write_down(&self.workspace, &self.chat, &turn, "persona_reply", &said);
        self.explain(&turn, "assistant", text, words, explanation);
        format!("{turn}-assistant")
    }

    fn explain(
        &self,
        turn: &str,
        speaker: &str,
        text: &str,
        words: &[(&str, &str)],
        explanation: &str,
    ) {
        let mut from = 0;
        let segments: Vec<serde_json::Value> = words
            .iter()
            .map(|(word, gloss)| {
                let start = from + text[from..].find(word).expect(word);
                from = start + word.len();
                let units = |byte: usize| text[..byte].encode_utf16().count();
                serde_json::json!({
                    "start": units(start), "end": units(from), "kind": "gloss", "gloss": gloss,
                })
            })
            .collect();
        let gloss = serde_json::json!({
            "sourceMessageId": format!("{turn}-{speaker}"),
            "targetLanguageId": self.village.language_id,
            "explanationLanguageId": explanation,
            "coverage": "complete",
            "segments": segments,
        });
        let field = if speaker == "user" {
            "$.userWordGloss"
        } else {
            "$.wordGloss"
        };
        let changed = self.workspace.connection.execute(
            "UPDATE turns SET context=json_set(context,?2,json(?3)) WHERE id=?1",
            [turn, field, &gloss.to_string()],
        );
        assert_eq!(changed.unwrap(), 1);
    }

    fn words(&self) -> Vec<(String, String)> {
        let language = &self.village.language_id;
        garden::out_of_talks(&self.workspace.connection, language, "english").unwrap()
    }

    fn drop(&self, message: &str, start: u32) -> bool {
        let input = DropGardenSeedInput {
            message_id: message.into(),
            start,
        };
        garden::drop_seed(&self.workspace.connection, &input).unwrap()
    }

    fn view(&self) -> GardenView {
        let Self {
            workspace, village, ..
        } = self;
        garden::read(&workspace.connection, &workspace.config, &village.id).unwrap()
    }

    fn try_start(&self, game: GardenGame, challenge: Option<u8>) -> Result<GardenRoundView> {
        garden::start(
            &self.workspace.connection,
            &self.workspace.config,
            &StartGardenRoundInput {
                village_id: self.village.id.clone(),
                game,
                challenge,
                explanation: "english".into(),
                explanation_variety: None,
            },
        )
    }

    fn start(&self, game: GardenGame) -> GardenRoundView {
        self.try_start(game, Some(40)).unwrap()
    }

    fn call(
        &self,
        round: &GardenRoundView,
        plant: i64,
        taken: Option<i64>,
        helped: bool,
    ) -> Result<()> {
        garden::note_call(
            &self.workspace.connection,
            &NoteGardenCallInput {
                round_id: round.id.clone(),
                plant,
                taken,
                helped,
                seconds: 1.5,
            },
        )
    }

    /// Every word is called once, and the right beetle hit.
    fn know_all(&self, round: &GardenRoundView) {
        for plant in &round.plants {
            self.call(round, plant.id, Some(plant.id), false).unwrap();
        }
    }

    fn say(&self, round: &GardenRoundView, card: &str, said: &str, reason: &str) -> String {
        take_in(&self.workspace, &round.session_id, card, said, reason)
    }

    fn hear(
        &self,
        round: &GardenRoundView,
        there: &[i64],
        helped: &[i64],
        recording: &str,
    ) -> Result<GardenHeardView> {
        garden::hear(
            &self.workspace.connection,
            &self.workspace.config,
            &HearGardenWordInput {
                round_id: round.id.clone(),
                recording_id: recording.into(),
                there: there.to_vec(),
                helped: helped.to_vec(),
            },
        )
    }

    fn water(
        &self,
        round: &GardenRoundView,
        plant: &GardenPlantView,
        said: &str,
        helped: bool,
    ) -> GardenWateredView {
        let card = plant.item_id.as_ref().unwrap();
        let recording = self.say(round, card, said, "accepted");
        let water = || {
            garden::water(
                &self.workspace.connection,
                &self.workspace.config,
                &WaterGardenPlantInput {
                    round_id: round.id.clone(),
                    plant: plant.id,
                    recording_id: recording.clone(),
                    helped,
                },
            )
            .unwrap()
        };
        let first = water();
        // However often it is asked about, it is the same.
        assert_eq!(water().score, first.score);
        first
    }

    fn finish(&self, round: &GardenRoundView, freed: u32, eaten: &[i64]) -> GardenResultView {
        garden::finish(
            &self.workspace.connection,
            &self.workspace.session_id,
            &self.workspace.config,
            &FinishGardenRoundInput {
                round_id: round.id.clone(),
                freed,
                chain: freed.min(3),
                eaten: eaten.to_vec(),
            },
        )
        .unwrap()
    }

    fn input(&self, plant: i64) -> GardenPlantInput {
        GardenPlantInput {
            village_id: self.village.id.clone(),
            plant,
        }
    }

    /// So many days go by.
    fn sleep(&self, days: i64) {
        for (table, column) in [("garden_plants", "due_on"), ("garden_finds", "day")] {
            let sql = format!("UPDATE {table} SET {column}={column}-?1");
            self.workspace.connection.execute(&sql, [days]).unwrap();
        }
    }

    /// How much of a round came off without any help, as far as it says anything.
    fn came_off(&self, round: &GardenRoundView) -> Option<u32> {
        let sql = "SELECT came_off FROM garden_rounds WHERE id=?1";
        let db = &self.workspace.connection;
        db.query_row(sql, [&round.id], |r| r.get(0)).unwrap()
    }

    fn plant(&self, id: i64) -> GardenPlantView {
        let mut plants = self.view().plants.into_iter();
        plants.find(|plant| plant.id == id).unwrap()
    }

    fn open_cards(&self) -> i64 {
        let sql = "SELECT COUNT(*) FROM drill_items WHERE archived=0";
        let db = &self.workspace.connection;
        db.query_row(sql, [], |r| r.get(0)).unwrap()
    }
}

#[test]
fn a_word_that_is_known_grows_and_rests_longer_each_time_until_it_is_a_flower() {
    let garden = Garden::new("oaxaca-valley");
    let followed = garden.start(GardenGame::Slingshot).plants[0].id;
    for (step, rests, grew) in [
        (1, 2, true),
        (2, 4, true),
        (3, 8, true),
        (4, 16, true),
        (4, 16, false),
    ] {
        let round = garden.start(GardenGame::Slingshot);
        assert!((4..=12).contains(&round.plants.len()));
        garden.know_all(&round);
        let done = garden.finish(&round, 4, &[]);
        let result = done.plants.iter().find(|one| one.id == followed).unwrap();
        assert_eq!((result.right, result.wrong), (1, 0));
        assert_eq!((result.grew, result.step), (grew, step));
        let plant = garden.plant(followed);
        assert_eq!((plant.step, plant.due_in_days), (step, rests));
        assert!(!plant.is_new);
        // Before that it does not grow, however well somebody knows it.
        let early = garden.start(GardenGame::Slingshot);
        if early.plants.iter().any(|plant| plant.id == followed) {
            garden.know_all(&early);
            garden.finish(&early, 0, &[]);
            assert_eq!(garden.plant(followed).due_in_days, rests);
        }
        // All others are thrown out, so that this one comes up when it can.
        let db = &garden.workspace.connection;
        db.execute(
            "UPDATE garden_plants SET left_out=1 WHERE id<>?1",
            [followed],
        )
        .unwrap();
        garden.sleep(i64::from(rests));
        assert_eq!(garden.view().due, 1);
    }
    // Its flower is picked once, and it is a bud again.
    let before = look_around(&garden.workspace).coin_balance;
    let pick = || {
        garden::pick(
            &garden.workspace.connection,
            &garden.workspace.session_id,
            &garden.workspace.config,
            &garden.input(followed),
        )
    };
    assert_eq!(garden.view().flowers, 1);
    let picked = pick().unwrap();
    assert_eq!((picked.coins, picked.garden.flowers), (5, 0));
    assert_eq!(picked.snapshot.coin_balance, before + 5);
    assert_eq!(
        picked.snapshot.recent_ledger[0].metadata["kind"],
        "gardenFlower"
    );
    let bud = garden.plant(followed);
    assert_eq!((bud.step, bud.due_in_days), (3, 8));
    assert_eq!(pick().unwrap_err().message, "That plant has no flower yet.");
}

#[test]
fn a_word_that_was_not_known_is_there_again_tomorrow() {
    let garden = Garden::new("oaxaca-valley");
    // One round to have others besides new ones, which rest.
    let first = garden.start(GardenGame::Slingshot);
    garden.know_all(&first);
    garden.finish(&first, 4, &[]);
    let round = garden.start(GardenGame::Slingshot);
    let of = |is_new: bool| -> Vec<i64> {
        let plants = round.plants.iter().filter(|plant| plant.is_new == is_new);
        plants.map(|plant| plant.id).collect()
    };
    let (new, resting) = (of(true), of(false));
    assert!(new.len() >= 4 && resting.len() >= 3, "{}", resting.len());
    let call = |plant, taken, helped| garden.call(&round, plant, taken, helped).unwrap();
    // As often right as wrong, and right at last.
    for (taken, helped) in [(None, false), (Some(new[0]), true), (Some(new[0]), false)] {
        call(new[0], taken, helped);
    }
    // Right, but only with help. Right, and eaten all the same. Nothing at all.
    call(new[1], Some(new[1]), true);
    call(new[2], Some(new[2]), false);
    // Known, and it still rests.
    call(resting[0], Some(resting[0]), false);
    // Taken for another one.
    call(resting[1], Some(resting[2]), false);
    for (plant, taken) in [(new[0], Some(999)), (999, None)] {
        let refused = garden.call(&round, plant, taken, false).unwrap_err();
        assert_eq!(refused.message, "That plant is not part of this round.");
    }
    let done = garden.finish(&round, 3, &[new[2]]);
    let result = |id: i64| {
        let one = done.plants.iter().find(|one| one.id == id).unwrap();
        (one.right, one.wrong, one.grew, one.step)
    };
    assert_eq!(result(new[0]), (2, 1, true, 1));
    assert_eq!(result(new[1]), (1, 0, false, 0));
    assert_eq!(result(new[2]), (1, 0, false, 0));
    assert_eq!(result(new[3]), (0, 0, false, 0));
    assert_eq!(result(resting[0]), (1, 0, false, 1));
    assert_eq!(result(resting[1]), (0, 1, false, 1));
    // Five of seven, and one that was eaten.
    assert_eq!((done.score, done.freed, done.chain), (63, 3, 3));
    let days = new.iter().map(|id| garden.plant(*id).due_in_days);
    assert_eq!(days.take(4).collect::<Vec<_>>(), [2, 1, 1, 0]);
    assert!(garden.plant(new[3]).is_new, "it never came up");
    assert_eq!(garden.plant(resting[1]).due_in_days, 2);
    assert_eq!(garden.view().rounds, 2);
}

#[test]
fn the_town_hears_of_a_night_and_of_the_words_that_were_hard() {
    let garden = Garden::new("oaxaca-valley");
    let db = &garden.workspace.connection;
    let told = || -> Vec<serde_json::Value> {
        let sql = "SELECT args_json FROM world_news_ledger WHERE event_kind='game_played'";
        let mut news = db.prepare(sql).unwrap();
        let news = news.query_map([], |r| r.get::<_, String>(0)).unwrap();
        news.map(|args| serde_json::from_str(&args.unwrap()).unwrap())
            .collect()
    };
    // Nobody talks about somebody who went in and out again.
    let nothing = garden.start(GardenGame::Slingshot);
    garden.finish(&nothing, 0, &[]);
    assert_eq!(told().len(), 0);
    let round = garden.start(GardenGame::Slingshot);
    let [right, wrong, eaten] = [0, 1, 2].map(|nth: usize| &round.plants[nth]);
    let call = |plant: &GardenPlantView, taken: &GardenPlantView| {
        garden
            .call(&round, plant.id, Some(taken.id), false)
            .unwrap()
    };
    call(right, right);
    call(wrong, right);
    garden.finish(&round, 9, &[eaten.id]);
    let news = told();
    assert_eq!(news.len(), 1);
    assert_eq!(news[0]["game"], "garden");
    assert_eq!(
        news[0]["what"]["played"],
        serde_json::json!({ "kind": "freed", "beetles": 9 })
    );
    let words = news[0]["words"].as_array().unwrap().iter();
    let words: Vec<&str> = words.map(|word| word["text"].as_str().unwrap()).collect();
    assert_eq!(words, [&*wrong.text, &*eaten.text]);
}

#[test]
fn more_beetles_than_ever_are_a_record_and_a_swarm_does_not_pay_for_itself() {
    let garden = Garden::new("oaxaca-valley");
    for (freed, coins, record) in [
        (12, 4 + 2, false),
        (30, 4 + 2 + 5, true),
        (30, 4 + 2, false),
    ] {
        let round = garden.start(GardenGame::Slingshot);
        // Four right ones, so twelve beetles pay at most.
        let new: Vec<i64> = round.plants.iter().take(4).map(|plant| plant.id).collect();
        for plant in &new {
            garden.call(&round, *plant, Some(*plant), false).unwrap();
        }
        let done = garden.finish(&round, freed, &[]);
        assert_eq!(
            (done.freed, done.coins, done.record),
            (freed, coins, record)
        );
        // Asked for once more, it is the same, and pays nothing more.
        let balance = done.snapshot.coin_balance;
        let again = garden.finish(&round, 99, &new);
        assert_eq!(
            (again.freed, again.coins, again.record),
            (freed, coins, record)
        );
        assert_eq!(again.snapshot.coin_balance, balance);
        garden.sleep(20);
    }
    assert_eq!(garden.view().bests.slingshot, Some(30));
}

#[test]
fn whatever_was_found_counts_however_a_round_ends() {
    let garden = Garden::new("oaxaca-valley");
    let before = look_around(&garden.workspace).coin_balance;
    let round = garden.start(GardenGame::Slingshot);
    let ids: Vec<i64> = round.plants.iter().map(|plant| plant.id).collect();
    garden.call(&round, ids[0], Some(ids[0]), false).unwrap();
    garden.call(&round, ids[1], None, false).unwrap();
    assert_eq!(look_around(&garden.workspace).coin_balance, before);
    // The app was closed, and is opened again.
    crate::drill::sessions::recover(&garden.workspace.connection).unwrap();
    assert_eq!(look_around(&garden.workspace).coin_balance, before + 1);
    assert_eq!(garden.plant(ids[0]).step, 1);
    assert_eq!(garden.plant(ids[1]).due_in_days, 1);
    assert!(garden.plant(ids[2]).is_new && garden.plant(ids[3]).is_new);
    assert_eq!(garden.view().bests.slingshot, Some(1));
    let refused = garden.call(&round, ids[2], None, false).unwrap_err();
    assert_eq!(
        (refused.code, refused.message.as_str()),
        (ErrorCode::Conflict, "That round is over.")
    );
    // Another round ends the one before it, and pays for that first.
    let second = garden.start(GardenGame::Megaphone);
    let card = second.item_id.clone().unwrap();
    let new = second.plants.iter().find(|plant| plant.is_new).unwrap();
    let recording = garden.say(&second, &card, &new.text, "accepted");
    let there = [new.id];
    garden.hear(&second, &there, &[], &recording).unwrap();
    garden.start(GardenGame::Watering);
    assert!(look_around(&garden.workspace).coin_balance > before + 1);
    let late = garden.hear(&second, &there, &[], &recording).unwrap_err();
    assert_eq!(late.code, ErrorCode::Conflict);
}
