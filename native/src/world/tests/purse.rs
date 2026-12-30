//! The purse at the bar: what it takes to open a word or hear a line once more, that nobody is ever stuck, and what is left in
//! the end.
use super::lifting::{TOLD, begin, finish, half, lift_with, nothing_else, play, take, with_gym};
use super::*;
use crate::model::ErrorCode;
use gym::{GymLineView, GymPeekView, GymRoundView, PeekGymLineInput};

fn peek(
    workspace: &Store,
    round: &GymRoundView,
    line: &GymLineView,
    nth: u32,
    word: Option<u32>,
) -> crate::model::Result<GymPeekView> {
    gym::peek(
        &workspace.connection,
        &workspace.config,
        &PeekGymLineInput {
            round_id: round.id.clone(),
            item_id: line.item_id.clone(),
            nth,
            word,
        },
    )
}

fn left(
    workspace: &Store,
    round: &GymRoundView,
    line: &GymLineView,
    word: Option<u32>,
) -> (u32, u32) {
    let peek = peek(workspace, round, line, 1, word).unwrap();
    (peek.purse, peek.cost)
}

#[test]
fn a_word_takes_a_coin_and_with_an_empty_purse_help_goes_on() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    assert_eq!(round.purse, 12, "three for each of the four lines");
    let line = &round.lines[1];
    assert_eq!(left(&workspace, &round, line, Some(2)), (11, 1));
    // The same word of the same time around is open already. The next time around it is covered again.
    assert_eq!(left(&workspace, &round, line, Some(2)), (11, 0));
    assert_eq!(
        peek(&workspace, &round, line, 2, Some(2)).unwrap(),
        GymPeekView { purse: 10, cost: 1 }
    );
    // Hearing it takes one as well, each time.
    assert_eq!(left(&workspace, &round, line, None), (9, 1));
    assert_eq!(left(&workspace, &round, line, None), (8, 1));
    for (nth, line) in round.lines[2..].iter().enumerate() {
        for word in 0..4 {
            let taken = nth as u32 * 4 + word + 1;
            assert_eq!(left(&workspace, &round, line, Some(word)), (8 - taken, 1));
        }
    }
    // There is nothing left, and nobody is stuck for that.
    for word in [Some(0), Some(1), None, None] {
        assert_eq!(left(&workspace, &round, line, word), (0, 0));
    }
    for (item, nth, word, message) in [
        (&line.item_id, 1, Some(8), "That line has no such word."),
        (
            &line.item_id,
            3,
            Some(0),
            "A line is not lifted that often in a round.",
        ),
        (
            &"another".to_owned(),
            1,
            None,
            "That line is not part of this round.",
        ),
    ] {
        let line = GymLineView {
            item_id: item.clone(),
            ..line.clone()
        };
        let refused = peek(&workspace, &round, &line, nth, word).unwrap_err();
        assert_eq!(refused.message, message);
    }
    finish(&workspace, &round);
    let late = peek(&workspace, &round, line, 1, Some(4)).unwrap_err();
    assert_eq!(
        (late.code, late.message.as_str()),
        (ErrorCode::Conflict, "That round is over.")
    );
}

#[test]
fn whoever_opens_everything_is_paid_and_whoever_opens_nothing_clearly_more() {
    let open = |words: &dyn Fn(&GymLineView) -> u32| {
        let (_dir, workspace) = world();
        let village = with_gym(&workspace, &TOLD);
        let before = look_around(&workspace).coin_balance;
        let round = begin(&workspace, &village).unwrap();
        for nth in 0..3 {
            for line in &round.lines {
                for word in 0..words(line) {
                    peek(&workspace, &round, line, nth, Some(word)).unwrap();
                }
            }
        }
        play(&workspace, &round, str::to_owned);
        let done = finish(&workspace, &round);
        assert_eq!(done.snapshot.coin_balance, before + i64::from(done.coins));
        let entry = &done.snapshot.recent_ledger[0];
        assert_eq!(entry.metadata["purse"], done.purse);
        (done.coins, done.purse, done.medal_coins)
    };
    let nothing = open(&|_| 0);
    let some = open(&|line| u32::from(line.words.len() > 5));
    let everything = open(&|line| line.words.len() as u32);
    assert_eq!(nothing, (42, 12, 6));
    assert_eq!(
        some,
        (33, 3, 6),
        "one word of three lines, three times around"
    );
    assert_eq!(everything, (30, 0, 6));
}

#[test]
fn only_a_lift_that_pays_brings_a_coin_out_of_the_purse() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let before = look_around(&workspace).coin_balance;
    // Whoever leaves at once has earned nothing.
    let round = begin(&workspace, &village).unwrap();
    let done = finish(&workspace, &round);
    assert_eq!((done.coins, done.purse), (0, 0));
    // Two lifts that came off, and one of which nothing did.
    let round = begin(&workspace, &village).unwrap();
    let line = &round.lines[1];
    for (nth, said) in [line.text.as_str(), &half(&line.text), "luz"]
        .into_iter()
        .enumerate()
    {
        let take = take(&workspace, &round, &line.item_id, said, "accepted");
        lift_with(&workspace, &round, &line.item_id, nth as u32, 0, &take).unwrap();
    }
    let done = finish(&workspace, &round);
    assert_eq!((done.coins, done.purse), (6, 2));
    assert_eq!(done.snapshot.coin_balance, before + 6);
}

#[test]
fn with_lines_that_pay_nothing_more_today_help_is_free_from_the_beginning() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD[..1]);
    let round = begin(&workspace, &village).unwrap();
    play(&workspace, &round, str::to_owned);
    finish(&workspace, &round);
    nothing_else(&workspace);
    let round = begin(&workspace, &village).unwrap();
    assert!(round.lines.iter().all(|line| !line.rested));
    assert_eq!(round.purse, 0);
    assert_eq!(left(&workspace, &round, &round.lines[1], Some(0)), (0, 0));
    play(&workspace, &round, str::to_owned);
    let done = finish(&workspace, &round);
    assert_eq!((done.coins, done.purse, done.medal_coins), (6, 0, 6));
}

#[test]
fn what_was_opened_was_read_and_not_remembered() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = begin(&workspace, &village).unwrap();
    let line = &round.lines[1];
    let words = line.words.len() as u32;
    let lift = |nth: u32| {
        let take = take(&workspace, &round, &line.item_id, &line.text, "accepted");
        lift_with(&workspace, &round, &line.item_id, nth, words, &take).unwrap()
    };
    let covered = |nth: u32| -> u32 {
        let sql = "SELECT covered FROM gym_lifts WHERE round_id=?1 AND nth=?2";
        let db = &workspace.connection;
        db.query_row(sql, params![round.id, nth], |r| r.get(0))
            .unwrap()
    };
    // Two of eight were opened, so six were remembered.
    for word in [1, 5] {
        peek(&workspace, &round, line, 1, Some(word)).unwrap();
    }
    assert_eq!((lift(1).score, covered(1)), (100, words - 2));
    // Whoever has just heard all of it did not have to remember any of it.
    peek(&workspace, &round, line, 2, None).unwrap();
    assert_eq!((lift(2).score, covered(2)), (100, 0));
    let done = finish(&workspace, &round);
    assert!(!done.lines[1].from_memory);
    assert_eq!(done.gym.from_memory, 0);
    sleep(&workspace);
    nothing_else(&workspace);
    let next = begin(&workspace, &village).unwrap();
    let again = next
        .lines
        .iter()
        .find(|other| other.item_id == line.item_id);
    assert_eq!(again.unwrap().held, words - 2);
}

/// A night goes by.
fn sleep(workspace: &Store) {
    let db = &workspace.connection;
    db.execute("UPDATE gym_lines SET rested_on=rested_on-1", [])
        .unwrap();
}
