//! On a square: whoever is looking for somebody, who is pressed, and what it pays.
use super::*;
use crate::model::ErrorCode;
use crate::world::games::Played;
use crate::world::square::{
    PickSquarePersonInput, Ready, SquareCallView, SquarePersonView, SquarePickedView,
    SquareResultView, SquareRoundView, SquareView,
};

const TOWN: &str = "oaxaca-valley";

fn square(workspace: &Store, village: &VillageView) -> crate::model::Result<SquareView> {
    square::read(&workspace.connection, &workspace.config, &village.id)
}

/// A round that is ready, as if somebody had written its lines. Whoever is meant by a line has its number.
pub(super) fn ready(workspace: &Store, village: &VillageView, calls: u32) -> Ready {
    let db = &workspace.connection;
    let who = people::speaker(db, &workspace.config, &role(village, "guide").id);
    let who = who.unwrap().unwrap();
    let person = |seed: u32| SquarePersonView {
        look: who.look.clone(),
        mustache: false,
        earrings: false,
        tie: false,
        flower: false,
        holds: None,
        seed,
    };
    let call = |nth: u32| SquareCallView {
        nth,
        who: who.clone(),
        text: format!("Busco a la persona {nth}."),
        person: nth,
        comes: (nth + 1 < calls).then_some(calls + nth),
    };
    Ready {
        village: village.id.clone(),
        chosen: false,
        view: SquareRoundView {
            id: uuid::Uuid::new_v4().to_string(),
            language_id: village.language_id.clone(),
            variety_id: village.variety_id.clone(),
            challenge: 40,
            people: (0..calls * 2).map(person).collect(),
            there: (0..calls).collect(),
            calls: (0..calls).map(call).collect(),
        },
    }
}

pub(super) fn begin(workspace: &Store, village: &VillageView) -> SquareRoundView {
    let ready = ready(workspace, village, 8);
    square::begin(&workspace.connection, &workspace.config, &ready).unwrap();
    ready.view
}

/// Presses somebody. `how` is whether they were still speaking, and whether it was there to read.
pub(super) fn press(
    workspace: &Store,
    round: &SquareRoundView,
    (nth, person): (u32, u32),
    (early, read): (bool, bool),
) -> crate::model::Result<SquarePickedView> {
    let input = PickSquarePersonInput {
        round_id: round.id.clone(),
        nth,
        person,
        early,
        read,
        seconds: 3.5,
    };
    square::pick(&workspace.connection, &workspace.config, &input)
}

pub(super) fn finish(workspace: &Store, round: &SquareRoundView) -> SquareResultView {
    square::finish(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &round.id,
    )
    .unwrap()
}

/// Everybody is found at once, and so many of them early.
fn find_all(workspace: &Store, round: &SquareRoundView, early: u32) {
    for nth in 0..8 {
        assert!(
            press(workspace, round, (nth, nth), (nth < early, false))
                .unwrap()
                .right
        );
    }
}

#[test]
fn whoever_finds_everybody_is_paid_once_and_it_gets_harder() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let before = look_around(&workspace).coin_balance;
    let first = square(&workspace, &village).unwrap();
    assert_eq!((first.rounds, first.best), (0, None));
    let round = begin(&workspace, &village);
    find_all(&workspace, &round, 3);
    let result = finish(&workspace, &round);
    assert_eq!((result.calls, result.found, result.at_once), (8, 8, 8));
    assert_eq!(result.early, 3);
    // Two for each, one more for those who were found early, and three because it was all of them.
    assert_eq!((result.coins, result.bonus, result.record), (22, 3, false));
    assert_eq!((result.square.rounds, result.square.best), (1, Some(22)));
    assert_eq!(result.snapshot.coin_balance, before + 22);
    let entry = &result.snapshot.recent_ledger[0];
    assert_eq!(entry.metadata["kind"], "squareRound");
    // It goes on from how hard this one was.
    assert!(result.square.follows > 40, "{}", result.square.follows);

    let again = finish(&workspace, &round);
    assert_eq!((again.coins, again.record), (22, false));
    assert_eq!(again.snapshot.coin_balance, before + 22);
    let late = press(&workspace, &round, (0, 0), (false, false)).unwrap_err();
    assert_eq!(late.code, ErrorCode::Conflict);
}

#[test]
fn somebody_else_is_out_and_the_right_one_pays_less_after_that() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let round = begin(&workspace, &village);
    let wrong = press(&workspace, &round, (0, 5), (true, false)).unwrap();
    assert_eq!((wrong.right, wrong.coins), (false, 0));
    // It is not early any more either.
    let right = press(&workspace, &round, (0, 0), (true, false)).unwrap();
    assert_eq!((right.right, right.coins), (true, 1));
    // However often they are pressed, they were found once.
    let again = press(&workspace, &round, (0, 5), (false, false)).unwrap();
    assert_eq!((again.right, again.coins), (true, 1));
    assert_eq!(
        press(&workspace, &round, (1, 1), (false, false))
            .unwrap()
            .coins,
        2
    );
    assert_eq!(
        press(&workspace, &round, (2, 2), (true, false))
            .unwrap()
            .coins,
        3
    );
    let nobody = press(&workspace, &round, (9, 1), (false, false)).unwrap_err();
    assert_eq!(nobody.code, ErrorCode::NotFound);

    let result = finish(&workspace, &round);
    assert_eq!((result.calls, result.found), (8, 3));
    assert_eq!((result.at_once, result.early), (2, 1));
    assert_eq!((result.coins, result.bonus), (6, 0));
}

#[test]
fn what_is_harder_takes_longer_and_pays_more() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let mut pays = Vec::new();
    for challenge in [0, 40, 60, 100] {
        let mut ready = ready(&workspace, &village, 8);
        ready.view.challenge = challenge;
        square::begin(&workspace.connection, &workspace.config, &ready).unwrap();
        find_all(&workspace, &ready.view, 0);
        let result = finish(&workspace, &ready.view);
        pays.push(result.square.best.unwrap());
        // After somebody else it is the same for everybody.
        let next = begin(&workspace, &village);
        press(&workspace, &next, (0, 3), (false, false)).unwrap();
        let later = press(&workspace, &next, (0, 0), (false, false)).unwrap();
        assert_eq!(later.coins, 1);
        finish(&workspace, &next);
    }
    assert_eq!(pays, [19, 19, 27, 27]);
}

#[test]
fn more_than_ever_before_pays_a_little_on_top() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let first = begin(&workspace, &village);
    press(&workspace, &first, (0, 0), (false, false)).unwrap();
    assert!(!finish(&workspace, &first).record);
    let second = begin(&workspace, &village);
    press(&workspace, &second, (0, 0), (true, false)).unwrap();
    let result = finish(&workspace, &second);
    assert!(result.record);
    assert_eq!((result.coins, result.bonus), (8, 5));
    assert_eq!(result.square.best, Some(3));
    // As good as the best is not better.
    let third = begin(&workspace, &village);
    press(&workspace, &third, (0, 0), (true, false)).unwrap();
    assert!(!finish(&workspace, &third).record);
    // And it stays a record, whatever came after it.
    assert!(finish(&workspace, &second).record);
}

#[test]
fn reading_costs_nothing_and_says_nothing_about_how_hard_it_should_be() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let follows = |workspace: &Store| square(workspace, &village).unwrap().follows;
    let before = follows(&workspace);
    let round = begin(&workspace, &village);
    for nth in 0..8 {
        // Whoever reads knows all of it at once, so there is nothing on top for being early.
        let found = press(&workspace, &round, (nth, nth), (true, true)).unwrap();
        assert_eq!(found.coins, 2);
    }
    let result = finish(&workspace, &round);
    assert_eq!((result.coins, result.early), (19, 0));
    assert_eq!(follows(&workspace), before);
    // Neither does a round that somebody has left at once.
    let round = begin(&workspace, &village);
    press(&workspace, &round, (0, 3), (false, false)).unwrap();
    finish(&workspace, &round);
    assert_eq!(follows(&workspace), before);
    // Whoever takes somebody else first most of the time gets an easier one.
    let round = begin(&workspace, &village);
    for nth in 0..8 {
        press(&workspace, &round, (nth, nth + 1), (false, false)).unwrap();
        press(&workspace, &round, (nth, nth), (false, true)).unwrap();
    }
    finish(&workspace, &round);
    assert!(follows(&workspace) < 40);
}

#[test]
fn it_begins_where_talks_are_by_now() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let policy = &workspace.config.behavioral_shaping().square.begins_at;
    let level = village.difficulty.clone();
    let now = square(&workspace, &village).unwrap().follows;
    assert_eq!(now, policy.at(&level));
    let round = Played {
        challenge: now,
        chosen: false,
        came_off: 100,
    };
    let gym = &workspace.config.behavioral_shaping().gym.challenge;
    assert!(games::climb(gym, now, &[round]) > now);
}

#[test]
fn another_game_or_the_end_of_the_app_ends_a_round_and_it_pays_all_the_same() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let before = look_around(&workspace).coin_balance;
    let round = begin(&workspace, &village);
    press(&workspace, &round, (0, 0), (false, false)).unwrap();
    let next = begin(&workspace, &village);
    assert_eq!(look_around(&workspace).coin_balance, before + 2);
    let late = press(&workspace, &round, (1, 1), (false, false)).unwrap_err();
    assert_eq!(late.code, ErrorCode::Conflict);
    press(&workspace, &next, (0, 0), (false, false)).unwrap();
    crate::drill::sessions::recover(&workspace.connection).unwrap();
    assert_eq!(look_around(&workspace).coin_balance, before + 4);
    // Nobody has found anybody there.
    let empty = begin(&workspace, &village);
    let result = finish(&workspace, &empty);
    assert_eq!((result.coins, result.found), (0, 0));
    assert_eq!(result.square.rounds, 2);
}

#[test]
fn nobody_plays_where_brambles_have_the_square() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, TOWN, None);
    let refused = square(&workspace, &village).unwrap_err();
    assert_eq!(refused.code, ErrorCode::Validation);
    let ready = ready(&workspace, &village, 8);
    assert!(square::begin(&workspace.connection, &workspace.config, &ready).is_err());
}

#[test]
fn what_was_said_and_who_was_found_is_news() {
    let (_dir, workspace) = world();
    let village = found(&workspace, TOWN, None);
    let round = begin(&workspace, &village);
    press(&workspace, &round, (0, 4), (false, false)).unwrap();
    press(&workspace, &round, (0, 0), (false, false)).unwrap();
    press(&workspace, &round, (1, 1), (false, false)).unwrap();
    finish(&workspace, &round);
    let db = &workspace.connection;
    let sql = "SELECT args_json FROM world_news_ledger WHERE event_kind='game_played'";
    let told: String = db.query_row(sql, [], |r| r.get(0)).unwrap();
    let told: serde_json::Value = serde_json::from_str(&told).unwrap();
    assert_eq!(told["game"], "square");
    assert_eq!(told["what"]["played"]["people"], 2);
    assert_eq!(told["what"]["played"]["atOnce"], 1);
    assert_eq!(told["words"][0]["text"], "Busco a la persona 0.");
    assert_eq!(told["words"][0]["hard"], true);
}
