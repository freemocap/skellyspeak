//! The gym: which lines are lifted there, what comes of it, and when they are rested again.
use super::*;
use crate::drill::reliability::DrillReliability;
use crate::model::ErrorCode;
use gym::{
    GymLength, GymLineInput, GymLineView, GymMedal, GymOutcome, GymResultView, GymRoundView,
    LiftGymLineInput, StartGymRoundInput,
};

/// A village in Honduras with a lot in it, where somebody has said these things to the learner, one in each message.
fn told(workspace: &Store, said: &[&str]) -> VillageView {
    let village = overland::enter(workspace, "copan", None, Some(false)).village_id;
    let village = named(workspace, &village);
    let chat = talk(workspace, &village.id, &role(&village, "guide").id).conversation_id;
    for (number, line) in said.iter().enumerate() {
        let turn = format!("told-{number}");
        let said = [("user", "Hola"), ("assistant", *line)];
        write_down(workspace, &chat, &turn, "persona_reply", &said);
    }
    village
}

pub(super) fn named(workspace: &Store, village: &str) -> VillageView {
    let villages = look_around(workspace).villages.into_iter();
    villages.into_iter().find(|v| v.id == village).unwrap()
}

pub(super) fn with_gym(workspace: &Store, said: &[&str]) -> VillageView {
    let village = told(workspace, said);
    save_up(workspace, 500);
    raise(workspace, &village).unwrap();
    named(workspace, &village.id)
}

fn raise(workspace: &Store, village: &VillageView) -> crate::model::Result<BuildOnLotResult> {
    raise_a(workspace, village, "gym")
}

pub(super) fn raise_a(
    workspace: &Store,
    village: &VillageView,
    archetype: &str,
) -> crate::model::Result<BuildOnLotResult> {
    let lot = village.buildings.iter().find(|b| b.archetype_id == "lot");
    economy::build_on_lot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BuildOnLotInput {
            village_id: village.id.clone(),
            slot_id: lot.unwrap().slot_id.clone(),
            archetype_id: archetype.into(),
            action_id: archetype.into(),
        },
    )
}

/// Four lines, as hard as they get. That is what those are for somebody new that people say in these tests.
pub(super) fn begin(
    workspace: &Store,
    village: &VillageView,
) -> crate::model::Result<GymRoundView> {
    begin_with(workspace, village, 4, GymLength::Any, Some(100))
}

pub(super) fn begin_with(
    workspace: &Store,
    village: &VillageView,
    lines: u32,
    length: GymLength,
    challenge: Option<u8>,
) -> crate::model::Result<GymRoundView> {
    gym::start(
        &workspace.connection,
        &workspace.config,
        &StartGymRoundInput {
            village_id: village.id.clone(),
            lines,
            length,
            challenge,
            explanation: "english".into(),
            explanation_variety: None,
        },
    )
}

pub(super) fn take(
    workspace: &Store,
    round: &GymRoundView,
    item: &str,
    said: &str,
    reason: &str,
) -> String {
    take_in(workspace, &round.session_id, item, said, reason)
}

/// A take of a line, as the recorder leaves it behind.
pub(super) fn take_in(
    workspace: &Store,
    session: &str,
    item: &str,
    said: &str,
    reason: &str,
) -> String {
    let db = &workspace.connection;
    let id = uuid::Uuid::new_v4().to_string();
    let visit = uuid::Uuid::new_v4().to_string();
    db.execute(
        "UPDATE drill_visits SET left_at='now' WHERE left_at IS NULL",
        [],
    )
    .unwrap();
    db.execute(
        "INSERT INTO drill_visits(id,session_id,drill_item_id) VALUES(?1,?2,?3)",
        [visit.as_str(), session, item],
    )
    .unwrap();
    db.execute(
        "INSERT INTO transcription_attempts(id,drill_item_id,drill_visit_id,route,model,profile_revision,state)
         VALUES(?1,?2,?3,'custom','fixture',1,'succeeded')",
        [id.as_str(), item, &visit],
    )
    .unwrap();
    let reliability = DrillReliability {
        policy: 1,
        accepted: reason == "accepted",
        confidence: Some(0.9),
        minimum_confidence: 0.6,
        speech_seconds: 1.0,
        no_speech_probability: None,
        source: "word_logprobs".into(),
        reason: reason.into(),
    };
    crate::drill::stage_attempt_with_reliability(
        db,
        item,
        Some(&id),
        said,
        None,
        Some(reliability),
    )
    .unwrap();
    id
}

/// With more covered every time around: nothing, half of the words, and all of them.
pub(super) fn lift(
    workspace: &Store,
    round: &GymRoundView,
    item: &str,
    nth: u32,
    recording: &str,
) -> crate::model::Result<gym::GymLiftView> {
    let line = round.lines.iter().find(|line| line.item_id == item);
    let words = line.map_or(0, |line| line.words.len() as u32);
    lift_with(workspace, round, item, nth, words * nth / 2, recording)
}

pub(super) fn lift_with(
    workspace: &Store,
    round: &GymRoundView,
    item: &str,
    nth: u32,
    covered: u32,
    recording: &str,
) -> crate::model::Result<gym::GymLiftView> {
    gym::lift(
        &workspace.connection,
        &workspace.config,
        &LiftGymLineInput {
            round_id: round.id.clone(),
            item_id: item.into(),
            nth,
            covered,
            recording_id: recording.into(),
        },
    )
}

/// Nobody wants any other lines than those that they have been told, or that were in a round already.
pub(super) fn nothing_else(workspace: &Store) {
    let phrases = workspace.config.practice_phrases("spanish", None).unwrap();
    for set in crate::configuration::practice::SETS {
        for phrase in phrases.phrases(set) {
            let view = crate::drill::comparison::matching_view(phrase);
            workspace
                .connection
                .execute(
                    "INSERT OR IGNORE INTO gym_lines(learner_id,language_id,view,left_out) SELECT id,'spanish',?1,1 FROM learner",
                    [view],
                )
                .unwrap();
        }
    }
}

/// Every line three times, with as much of it as `said` leaves.
pub(super) fn play(workspace: &Store, round: &GymRoundView, said: impl Fn(&str) -> String) -> u32 {
    let mut coins = 0;
    for nth in 0..3 {
        for line in &round.lines {
            let take = take(
                workspace,
                round,
                &line.item_id,
                &said(&line.text),
                "accepted",
            );
            let lift = lift(workspace, round, &line.item_id, nth, &take).unwrap();
            coins += lift.coins;
        }
    }
    coins
}

pub(super) fn finish(workspace: &Store, round: &GymRoundView) -> GymResultView {
    gym::finish(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &round.id,
    )
    .unwrap()
}

/// The first half of a line.
pub(super) fn half(line: &str) -> String {
    let words: Vec<&str> = line.split(' ').collect();
    words[..words.len() / 2].join(" ")
}

/// So many days go by.
fn sleep(workspace: &Store, days: i64) {
    for (table, column) in [("gym_lines", "rested_on"), ("gym_lifts", "day")] {
        let sql = format!("UPDATE {table} SET {column}={column}-?1");
        workspace.connection.execute(&sql, [days]).unwrap();
    }
}

pub(super) const TOLD: [&str; 5] = [
    "¡Hola! ¿Tienes un poco más de tiempo?",
    "Mi tienda ya está abierta para todos. Ven mañana por la tarde.",
    "Los pescadores traen cosas ricas para la cena.",
    "¿Te gusta la comida con picante?",
    "Allí hay una luz en medio del mar.",
];

#[test]
fn a_gym_is_built_on_a_lot_and_nobody_moves_in_with_it() {
    let (_dir, workspace) = world();
    let village = told(&workspace, &TOLD);
    let refused = begin(&workspace, &village).unwrap_err();
    assert_eq!(refused.message, "There is no gym here yet.");
    // The talks have paid something, and not enough yet.
    assert!(
        raise(&workspace, &village)
            .unwrap_err()
            .message
            .contains("need 90")
    );
    save_up(&workspace, 90);
    let built = raise(&workspace, &village).unwrap();
    assert_eq!(
        (built.coins_spent, built.archetype_id.as_str()),
        (90, "gym")
    );
    let after = named(&workspace, &village.id);
    let place = after.buildings.iter().find(|b| b.archetype_id == "gym");
    assert_eq!(place.map(|place| (place.tier, place.thorns)), Some((1, 0)));
    assert_eq!(after.npcs.len(), village.npcs.len());
    let seen = gym::read(&workspace.connection, &workspace.config, &village.id).unwrap();
    assert_eq!((seen.rested, seen.resting, seen.fresh), (0, 0, 6));
    assert_eq!((seen.rounds, seen.rested_in_days), (0, None));
}

#[test]
fn a_round_is_four_lines_out_of_ones_own_talks_and_pays_for_what_came() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let before = look_around(&workspace).coin_balance;
    let round = begin(&workspace, &village).unwrap();
    let lines: Vec<&str> = round.lines.iter().map(|line| line.text.as_str()).collect();
    // One that is easier, and then the newest first, one of each message.
    assert_eq!(
        lines,
        [
            "Agua, por favor.",
            "Allí hay una luz en medio del mar.",
            "¿Te gusta la comida con picante?",
            "Los pescadores traen cosas ricas para la cena.",
        ]
    );
    assert!(round.lines[0].who.is_none());
    let first = &round.lines[1];
    let who = first.who.as_ref().unwrap();
    assert_eq!(who.name, role(&village, "guide").display_name);
    assert_eq!(who.town, village.name);
    assert!(first.rested && first.fresh);
    assert_eq!(first.words.len(), 8);
    assert_eq!((first.words[1].start, first.words[1].end), (5, 8));

    let coins = play(&workspace, &round, str::to_owned);
    assert_eq!(coins, 4 * 3 * 2, "a new line pays like one that has rested");
    assert_eq!(
        look_around(&workspace).coin_balance,
        before,
        "it pays at the end"
    );
    let done = finish(&workspace, &round);
    assert_eq!((done.score, done.record), (100, false));
    assert_eq!(done.medal, Some(GymMedal::Gold));
    assert_eq!((done.gym.rounds, done.gym.best_round), (1, Some(100)));
    // Nobody has taken anything out of the purse, so it pays a coin more for every lift.
    assert_eq!((round.purse, done.purse), (12, 12));
    assert_eq!((done.coins, done.medal_coins), (42, 6));
    assert_eq!(done.snapshot.coin_balance, before + 42);
    assert_eq!(
        done.snapshot.recent_ledger[0].metadata["kind"], "gymRound",
        "what was said for it does not pay as practice too"
    );
    assert!(
        done.lines
            .iter()
            .all(|line| line.score == 100 && line.rests_days == 1 && line.from_memory)
    );
    assert!(done.lines.iter().all(|line| line.best == Some(100)));
    assert_eq!(
        (done.gym.rested, done.gym.resting, done.gym.fresh),
        (0, 4, 3)
    );
    assert_eq!((done.gym.from_memory, done.gym.medals.gold), (4, 1));
    // Asking once more pays nothing more.
    let again = finish(&workspace, &round);
    assert_eq!((again.coins, again.medal_coins), (42, 6));
    assert_eq!(again.snapshot.coin_balance, before + 42);
}

#[test]
fn a_score_is_what_practice_says_of_the_same_recording() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    let line = &round.lines[1];
    let say = |nth, said: &str, reason: &str| {
        let take = take(&workspace, &round, &line.item_id, said, reason);
        let practice: Option<f64> = workspace
            .connection
            .query_row(
                "SELECT json_extract(comparison,'$.matchRatio') FROM drill_attempts WHERE transcription_attempt_id=?1",
                [&take],
                |r| r.get(0),
            )
            .unwrap();
        let lift = lift(&workspace, &round, &line.item_id, nth, &take).unwrap();
        (lift, practice.map(|ratio| (ratio * 100.0).round() as u32))
    };
    // What says nothing about the line does not count, and can be said again.
    for (said, reason) in [
        ("Allí hay una luz en medio del mar.", "no_speech"),
        ("", "accepted"),
        ("Buenas noches", "accepted"),
        ("Allí hay un barco", "low_confidence"),
    ] {
        let (lift, _) = say(0, said, reason);
        assert_eq!(
            (lift.heard, lift.lamps, lift.coins),
            (false, 0, 0),
            "{said}"
        );
    }
    let (lift, _) = say(0, "allí hay una luz en el medio del mar", "low_confidence");
    assert_eq!((lift.heard, lift.lamps, lift.coins), (true, 3, 2));
    assert_eq!(
        (lift.score, lift.best),
        (100, None),
        "every word came, whatever was said besides"
    );
    let (lift, practice) = say(1, "allí hay una luz", "accepted");
    assert_eq!((lift.lamps, lift.coins, lift.best), (1, 2, Some(100)));
    assert_eq!((lift.score, practice), (48, Some(48)));
    assert_eq!(lift.words[..4], [GymOutcome::Came; 4]);
    assert_eq!(lift.words[4..], [GymOutcome::Missed; 4]);
    let (lift, practice) = say(2, "luz", "accepted");
    assert_eq!(
        (lift.heard, lift.score, lift.lamps, lift.coins),
        (true, 9, 0, 0),
        "it was heard, and too little of it came for a lamp"
    );
    assert_eq!(practice, Some(9));
    let done = finish(&workspace, &round);
    // Twelve times there was something to lift, and three times somebody did.
    assert_eq!((done.score, done.medal), (13, None));
    assert_eq!((done.coins, done.purse, done.medal_coins), (6, 2, 0));
    let [never, lifted] = [0, 1].map(|nth| &done.lines[nth]);
    assert_eq!((lifted.score, lifted.best), (52, Some(100)));
    assert_eq!(lifted.rests_days, 1);
    assert_eq!(never.rests_days, 0, "it was never lifted");
    assert_eq!((never.score, never.best), (0, None));
    assert!(!lifted.from_memory);
}

#[test]
fn whoever_says_it_again_keeps_the_better_of_both_and_is_paid_once() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    let (one, other) = (&round.lines[1], &round.lines[2]);
    let say = |said: &str| take(&workspace, &round, &one.item_id, said, "accepted");
    let first = say("allí hay una luz");
    let refused = |result: crate::model::Result<gym::GymLiftView>| result.unwrap_err();
    assert_eq!(
        refused(lift(&workspace, &round, &other.item_id, 0, &first)).message,
        "That recording is of another line."
    );
    assert_eq!(
        refused(lift(&workspace, &round, &one.item_id, 3, &first)).message,
        "A line is not lifted that often in a round."
    );
    assert_eq!(
        refused(lift_with(&workspace, &round, &one.item_id, 0, 9, &first)).message,
        "There are not that many words to cover."
    );
    let half = lift(&workspace, &round, &one.item_id, 0, &first).unwrap();
    assert_eq!((half.score, half.coins), (48, 2));
    // The answer may have got lost on its way, so it is there again.
    let again = lift(&workspace, &round, &one.item_id, 0, &first).unwrap();
    assert_eq!((again.score, again.coins, again.best), (48, 2, None));
    let best = lift(&workspace, &round, &one.item_id, 0, &say(&one.text)).unwrap();
    assert_eq!((best.score, best.coins, best.best), (100, 0, Some(48)));
    let worse = lift(&workspace, &round, &one.item_id, 0, &say("luz")).unwrap();
    assert_eq!((worse.score, worse.coins, worse.best), (9, 0, Some(100)));
    // What was no lift before can still become one, and a recording is only ever one.
    let third = say(&one.text);
    lift(&workspace, &round, &one.item_id, 1, &third).unwrap();
    let refused = refused(lift(&workspace, &round, &one.item_id, 2, &third));
    assert_eq!(refused.code, ErrorCode::Conflict);
    let done = finish(&workspace, &round);
    assert_eq!((done.lines[1].score, done.coins, done.purse), (67, 6, 2));
    let late = lift(&workspace, &round, &one.item_id, 2, &third);
    assert_eq!(late.unwrap_err().message, "That round is over.");
}

#[test]
fn a_line_begins_where_it_held_the_last_time() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &[TOLD[0], TOLD[2], TOLD[3], TOLD[4]]);
    nothing_else(&workspace);
    let round = begin(&workspace, &village).unwrap();
    let line = |round: &GymRoundView, item: &str| -> GymLineView {
        let mut lines = round.lines.iter();
        lines.find(|line| line.item_id == item).unwrap().clone()
    };
    let item = round.lines[0].item_id.clone();
    let words = round.lines[0].words.len() as u32;
    assert_eq!((round.lines[0].best, round.lines[0].held), (None, 0));
    for (nth, covered, said) in [
        (0, 2, round.lines[0].text.clone()),
        (1, words, half(&round.lines[0].text)),
    ] {
        let take = take(&workspace, &round, &item, &said, "accepted");
        lift_with(&workspace, &round, &item, nth, covered, &take).unwrap();
    }
    finish(&workspace, &round);
    let next = begin(&workspace, &village).unwrap();
    let now = line(&next, &item);
    assert_eq!(
        (now.best, now.held),
        (Some(100), 2),
        "with all of it covered it did not hold"
    );
    // What was broken off is nobody's best.
    let broken_off = finish(&workspace, &next);
    assert_eq!((broken_off.score, broken_off.gym.best_round), (0, None));
    // A better round than any before is a record, and the next one like it is not.
    let all: fn(&str) -> String = str::to_owned;
    for (say, record) in [
        (half as fn(&str) -> String, None),
        (all, Some(true)),
        (all, Some(false)),
    ] {
        let round = begin(&workspace, &village).unwrap();
        play(&workspace, &round, say);
        let done = finish(&workspace, &round);
        assert_eq!(done.score == 100, record.is_some(), "{}", done.score);
        assert_eq!(done.record, record == Some(true));
        assert_eq!(done.gym.best_round, Some(done.score));
    }
}

#[test]
fn a_round_has_as_many_lines_of_a_length_as_one_likes() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let refused = begin_with(&workspace, &village, 3, GymLength::Any, None);
    assert_eq!(
        refused.unwrap_err().message,
        "A round does not have that many lines."
    );
    for (lines, length, words) in [
        (2, GymLength::Middle, 4..=7),
        (4, GymLength::Short, 2..=4),
        (8, GymLength::Middle, 4..=7),
        (2, GymLength::Long, 7..=12),
    ] {
        let round = begin_with(&workspace, &village, lines, length, None).unwrap();
        assert_eq!(round.lines.len(), lines as usize, "{length:?}");
        for line in &round.lines {
            assert!(
                words.contains(&line.words.len()),
                "{length:?}: {}",
                line.text
            );
        }
        let mut items: Vec<&str> = round.lines.iter().map(|l| l.item_id.as_str()).collect();
        items.sort_unstable();
        items.dedup();
        assert_eq!(items.len(), lines as usize);
        play(&workspace, &round, str::to_owned);
        finish(&workspace, &round);
    }
    // Where there are not enough of one length, others fill it up.
    let round = begin_with(&workspace, &village, 8, GymLength::Long, None).unwrap();
    assert_eq!(round.lines.len(), 8);
    assert!(round.lines.iter().any(|line| line.words.len() >= 7));
}

#[test]
fn lines_rest_longer_every_time_that_they_come_off() {
    let (_dir, workspace) = world();
    // Four lines and no more, so that the same ones come up every time.
    let village = with_gym(&workspace, &[TOLD[0], TOLD[2], TOLD[3], TOLD[4]]);
    nothing_else(&workspace);
    let words = |line: &str, count: usize| {
        let words: Vec<&str> = line.split(' ').take(count).collect();
        words.join(" ")
    };
    for rests in [1, 2, 4, 8, 16, 16] {
        let round = begin(&workspace, &village).unwrap();
        play(&workspace, &round, str::to_owned);
        let done = finish(&workspace, &round);
        assert_eq!(done.lines[0].rests_days, rests);
        sleep(&workspace, i64::from(rests));
        let seen = gym::read(&workspace.connection, &workspace.config, &village.id).unwrap();
        assert_eq!(seen.resting, 0, "after {rests} days");
    }
    // About two thirds of it keep it where it is, and less brings it back tomorrow.
    let round = begin(&workspace, &village).unwrap();
    play(&workspace, &round, |line| words(line, 5));
    let done = finish(&workspace, &round);
    assert!(done.lines.iter().all(|line| (55..78).contains(&line.score)));
    assert!(done.lines.iter().all(|line| line.rests_days == 16));
    sleep(&workspace, 16);
    let round = begin(&workspace, &village).unwrap();
    play(&workspace, &round, |line| words(line, 3));
    let done = finish(&workspace, &round);
    assert!(done.lines.iter().all(|line| line.score < 55));
    assert!(done.lines.iter().all(|line| line.rests_days == 1));
}

#[test]
fn a_line_that_is_not_rested_pays_once_for_each_lift_and_three_times_a_day() {
    let (_dir, workspace) = world();
    // Nobody has said more than this to the learner.
    let village = with_gym(&workspace, &["¿Te gusta la comida con picante?"]);
    let first = begin(&workspace, &village).unwrap();
    assert_eq!(first.lines.len(), 4);
    let told = first.lines.iter().filter(|line| line.who.is_some());
    assert_eq!(told.count(), 1, "the rest came with the language");
    assert_eq!(play(&workspace, &first, str::to_owned), 24);
    assert_eq!(finish(&workspace, &first).coins, 42);
    // They are tired now, and there are no others.
    nothing_else(&workspace);
    let second = begin(&workspace, &village).unwrap();
    let ids = |round: &GymRoundView| {
        let mut ids: Vec<String> = round.lines.iter().map(|l| l.item_id.clone()).collect();
        ids.sort();
        ids
    };
    assert_eq!(ids(&second), ids(&first));
    assert!(second.lines.iter().all(|line| !line.rested && !line.fresh));
    assert_eq!(play(&workspace, &second, str::to_owned), 0);
    let done = finish(&workspace, &second);
    assert_eq!((done.coins, done.medal_coins), (6, 6));
    assert_eq!((second.purse, done.purse), (0, 0));
    assert!(
        done.lines.iter().all(|line| line.rests_days == 1),
        "lifting it once more does not change when it is rested"
    );
    assert_eq!(done.gym.rested_in_days, Some(1));
}

#[test]
fn whatever_was_lifted_counts_however_a_round_ends() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let before = look_around(&workspace).coin_balance;
    let round = begin(&workspace, &village).unwrap();
    let line = &round.lines[0];
    let recording = take(&workspace, &round, &line.item_id, &line.text, "accepted");
    lift(&workspace, &round, &line.item_id, 0, &recording).unwrap();
    assert_eq!(look_around(&workspace).coin_balance, before);
    // The app was closed, and is opened again.
    crate::drill::sessions::recover(&workspace.connection).unwrap();
    let world = look_around(&workspace);
    assert_eq!(world.coin_balance, before + 3);
    let refused = lift(&workspace, &round, &line.item_id, 1, &recording);
    assert_eq!(refused.unwrap_err().message, "That round is over.");
    // Another round ends the one before it, and begins with the lines that were not lifted in that.
    let second = begin(&workspace, &village).unwrap();
    let line = &second.lines[1];
    assert_eq!(line.text, round.lines[1].text);
    assert!(line.rested && line.fresh);
    let recording = take(&workspace, &second, &line.item_id, &line.text, "accepted");
    lift(&workspace, &second, &line.item_id, 0, &recording).unwrap();
    begin(&workspace, &village).unwrap();
    assert_eq!(look_around(&workspace).coin_balance, before + 6);
}

#[test]
fn a_line_that_is_thrown_out_never_comes_back_and_another_takes_its_place() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    let gone = round.lines[1].text.clone();
    let out = |round: &GymRoundView, item: &str| {
        gym::leave_out(
            &workspace.connection,
            &workspace.config,
            &GymLineInput {
                round_id: round.id.clone(),
                item_id: item.into(),
            },
        )
        .unwrap()
    };
    let changed = out(&round, &round.lines[1].item_id);
    assert_eq!(changed.lines.len(), 4);
    assert_ne!(changed.lines[1].text, gone);
    // It is about as long as the one that has gone, which had six words.
    assert!((4..=7).contains(&changed.lines[1].words.len()));
    assert_eq!(changed.lines[0].text, round.lines[0].text);
    // Once something was lifted the others go on without it.
    let line = &changed.lines[0];
    let recording = take(&workspace, &changed, &line.item_id, &line.text, "accepted");
    lift(&workspace, &changed, &line.item_id, 0, &recording).unwrap();
    let fewer = out(&changed, &changed.lines[3].item_id);
    assert_eq!(fewer.lines.len(), 3);
    // One of the nine lifts that are left.
    assert_eq!(finish(&workspace, &fewer).score, 11);
    // Afterwards it can be thrown out as well, and what the round came to stays.
    out(&fewer, &fewer.lines[2].item_id);
    assert_eq!(finish(&workspace, &fewer).score, 11);
    for _ in 0..3 {
        sleep(&workspace, 20);
        let round = begin(&workspace, &village).unwrap();
        assert!(round.lines.iter().all(|line| line.text != gone));
        let gone = [&changed.lines[3].item_id, &fewer.lines[2].item_id];
        assert!(
            round
                .lines
                .iter()
                .all(|line| !gone.contains(&&line.item_id))
        );
        play(&workspace, &round, str::to_owned);
        finish(&workspace, &round);
    }
}

#[test]
fn a_line_whose_card_was_thrown_away_in_practice_is_gone_here_too() {
    let (_dir, mut workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    play(&workspace, &round, str::to_owned);
    finish(&workspace, &round);
    let gone = round.lines[0].clone();
    workspace.delete_drill_item(&gone.item_id).unwrap();
    sleep(&workspace, 1);
    for _ in 0..2 {
        let round = begin(&workspace, &village).unwrap();
        assert_eq!(round.lines.len(), 4);
        assert!(round.lines.iter().all(|line| line.text != gone.text));
        // What it was lifted before still counts as lifted.
        play(&workspace, &round, str::to_owned);
        finish(&workspace, &round);
    }
}

#[test]
fn the_same_line_pays_three_times_a_day_in_practice() {
    let (_dir, mut workspace) = world();
    told(&workspace, &TOLD);
    let before = look_around(&workspace).coin_balance;
    let session = workspace.start_drill_session("spanish").unwrap();
    let item = workspace
        .create_drill_item(crate::drill::DrillItemInput {
            text: "Quisiera un café.".into(),
            language: "spanish".into(),
            variety: None,
            explanation: "english".into(),
            explanation_variety: None,
        })
        .unwrap()
        .id;
    let practice = GymRoundView {
        id: String::new(),
        session_id: session,
        lines: Vec::new(),
        challenge: 0,
        purse: 0,
    };
    for paid in [3, 6, 9, 9, 9] {
        take(&workspace, &practice, &item, "Quisiera un café", "accepted");
        assert_eq!(look_around(&workspace).coin_balance, before + paid);
    }
    // Tomorrow it does again.
    workspace
        .connection
        .execute(
            "UPDATE effort_awards SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'-1 day') WHERE dimension='practice_attempts'",
            [],
        )
        .unwrap();
    workspace
        .connection
        .execute(
            "UPDATE practice_coins SET counted_from='2000-01-01T00:00:00.000Z'",
            [],
        )
        .unwrap();
    take(&workspace, &practice, &item, "Quisiera un café", "accepted");
    assert_eq!(look_around(&workspace).coin_balance, before + 12);
}

#[test]
fn a_gym_takes_lines_of_every_language() {
    for (region, language, said, words) in [
        (
            "levant-hills",
            Some(("arabic", "arabic-levantine")),
            "بِدِّي قَهْوِة لَوْ سَمَحْت.",
            4,
        ),
        (
            "oaxaca-valley",
            Some(("mandarin", "mandarin-mainland-china")),
            "你想喝咖啡吗？",
            3,
        ),
    ] {
        let (_dir, workspace) = world();
        let village = found(&workspace, region, language);
        let chat = talk(&workspace, &village.id, &role(&village, "guide").id).conversation_id;
        let said = [("user", "…"), ("assistant", said)];
        write_down(&workspace, &chat, "told", "persona_reply", &said);
        // These towns have no lots, so it stands where something else did.
        workspace
            .connection
            .execute(
                "UPDATE village_buildings SET archetype_id='gym',tier=1 WHERE village_id=?1 AND archetype_id='garden'",
                [&village.id],
            )
            .unwrap();
        let round = begin(&workspace, &village).unwrap();
        assert_eq!(round.lines.len(), 4, "{region}");
        let line = round.lines.iter().find(|line| line.text == said[1].1);
        assert_eq!(line.unwrap().words.len(), words);
        assert_eq!(play(&workspace, &round, str::to_owned), 24);
        assert_eq!(finish(&workspace, &round).medal, Some(GymMedal::Gold));
    }
}
