//! How hard it is in the gym: around what somebody has chosen, or by itself, going by how the rounds before went.
use super::boxing::{add, begin as box_with, finish as end_bout, land, picks_of, throw};
use super::lifting::{TOLD, begin_with, finish, half, lift_with, play, take, with_gym};
use super::*;
use gym::boxing::{GymKind, GymPick};
use gym::{GymFollows, GymLength, GymLineView, GymRoundView, GymStation, PeekGymLineInput};

fn follows(workspace: &Store, village: &VillageView) -> GymFollows {
    let gym = gym::read(&workspace.connection, &workspace.config, &village.id);
    gym.unwrap().follows
}

/// A round of four lines that goes by itself, or is as hard as they wanted it.
fn round(workspace: &Store, village: &VillageView, challenge: Option<u8>) -> GymRoundView {
    begin_with(workspace, village, 4, GymLength::Any, challenge).unwrap()
}

/// How hard the lines of a round were to be, as the round remembers it.
fn hardness(workspace: &Store, round: &GymRoundView) -> Vec<u8> {
    let lines: String = workspace
        .connection
        .query_row(
            "SELECT lines_json FROM gym_rounds WHERE id=?1",
            [&round.id],
            |r| r.get(0),
        )
        .unwrap();
    let lines: Vec<serde_json::Value> = serde_json::from_str(&lines).unwrap();
    let hard = lines
        .iter()
        .map(|line| line["hardness"].as_u64().unwrap() as u8);
    hard.collect()
}

#[test]
fn lines_are_about_as_hard_as_somebody_wants_them() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let refused = begin_with(&workspace, &village, 4, GymLength::Any, Some(101)).unwrap_err();
    assert_eq!(refused.message, "Nothing is harder than 100.");
    let mut before = None;
    for challenge in [50, 75, 100] {
        let round = round(&workspace, &village, Some(challenge));
        assert_eq!(round.challenge, challenge);
        let hard = hardness(&workspace, &round);
        // The first one is easier than the others.
        assert!(
            hard[1..].iter().all(|other| hard[0] <= *other),
            "{challenge}: {hard:?}"
        );
        let middle = hard[1..].iter().map(|hard| u32::from(*hard)).sum::<u32>() / 3;
        assert!(
            before.is_none_or(|before| before < middle),
            "{challenge}: {hard:?}"
        );
        before = Some(middle);
        // Nothing was tried in it, so it says nothing.
        finish(&workspace, &round);
        assert_eq!(follows(&workspace, &village).bar, 40);
    }
    // Of two lines none is easier.
    let two = begin_with(&workspace, &village, 2, GymLength::Any, Some(100)).unwrap();
    assert!(hardness(&workspace, &two).iter().all(|hard| *hard > 90));
}

#[test]
fn a_round_that_goes_well_leads_up_and_one_that_does_not_leads_down() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let begins = follows(&workspace, &village);
    assert_eq!((begins.bar, begins.bag, begins.speed_bag), (40, 35, 30));
    // It goes on by itself from where the last one was, and faster as long as nothing has gone wrong.
    for bar in [52, 64] {
        let round = round(&workspace, &village, None);
        assert_eq!(round.challenge, bar - 12);
        play(&workspace, &round, str::to_owned);
        assert_eq!(finish(&workspace, &round).gym.follows.bar, bar);
    }
    // Whoever has chosen something goes on from there, and does not go up as fast any more.
    let chosen = round(&workspace, &village, Some(80));
    play(&workspace, &chosen, str::to_owned);
    assert_eq!(finish(&workspace, &chosen).gym.follows.bar, 86);
    let next = round(&workspace, &village, None);
    assert_eq!(next.challenge, 86);
    play(&workspace, &next, half);
    let after = finish(&workspace, &next).gym.follows;
    assert_eq!(after.bar, 74, "it never leads further down than this");
    // The other stations have nothing to do with it.
    assert_eq!((after.bag, after.speed_bag), (35, 30));
}

#[test]
fn help_is_no_mistake_and_does_not_count_as_having_come_off() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let round = round(&workspace, &village, Some(80));
    let lift = |line: &GymLineView, nth: u32, said: &str| {
        let take = take(&workspace, &round, &line.item_id, said, "accepted");
        lift_with(&workspace, &round, &line.item_id, nth, 0, &take).unwrap();
    };
    for (nth, line) in round.lines.iter().enumerate() {
        // Every line is said right each time, and in half of them a word was opened or the line heard once more.
        for around in 0..3 {
            if nth % 2 == 0 {
                let input = PeekGymLineInput {
                    round_id: round.id.clone(),
                    item_id: line.item_id.clone(),
                    nth: around,
                    word: (around > 0).then_some(1),
                };
                gym::peek(&workspace.connection, &workspace.config, &input).unwrap();
            }
            lift(line, around, &line.text);
        }
    }
    // What came off without help came off, and the rest says nothing.
    assert_eq!(finish(&workspace, &round).gym.follows.bar, 86);
}

#[test]
fn what_is_far_easier_or_harder_than_it_should_be_says_nothing() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    // They wanted it hard, and all there is of these is easy. That it came off says nothing about how hard it should be.
    let round = begin_with(&workspace, &village, 4, GymLength::Any, Some(100)).unwrap();
    let easy = "UPDATE gym_rounds SET lines_json=(SELECT json_group_array(json_set(value,'$.hardness',30)) FROM json_each(lines_json))";
    workspace.connection.execute(easy, []).unwrap();
    play(&workspace, &round, str::to_owned);
    assert_eq!(finish(&workspace, &round).gym.follows.bar, 40);
}

#[test]
fn the_bags_follow_by_themselves_as_well() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    for station in [GymStation::Bag, GymStation::SpeedBag] {
        add(&workspace, &village, station).unwrap();
    }
    let view = picks_of(&workspace, &village, GymStation::Bag, GymKind::Mixed, None);
    assert_eq!(view.challenge, 35);
    let texts: Vec<&str> = view
        .picks
        .iter()
        .take(6)
        .map(|pick| pick.text.as_str())
        .collect();
    let bout = box_with(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Mixed,
        &texts,
    )
    .unwrap();
    for call in &bout.calls {
        let combo = throw(&workspace, &bout, call).unwrap();
        land(&workspace, &bout, &combo, &combo.text, None).unwrap();
    }
    let after = end_bout(&workspace, &bout).gym.follows;
    assert_eq!((after.bar, after.bag, after.speed_bag), (40, 47, 30));
    // What has just been boxed with does not come up again so soon.
    let next = picks_of(&workspace, &village, GymStation::Bag, GymKind::Mixed, None);
    assert_eq!(next.challenge, 47);
    let again = |pick: &&GymPick| texts.contains(&pick.text.as_str());
    assert_eq!(next.picks.iter().take(12).filter(again).count(), 0);
}
