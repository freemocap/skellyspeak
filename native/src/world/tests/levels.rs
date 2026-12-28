//! When people offer to talk at the next level to somebody who has chosen one, and what happens to whoever
//! takes them up. Whoever is followed is offered nothing; see `pacing`.
use super::*;
use crate::learning::learner::pacing::record::Spot;
use pace::Steer;

/// A whole visit, with this many of its replies understood.
fn visit(workspace: &Store, village: &VillageView, villager: &str, understood: usize) -> String {
    let npc = role(village, villager);
    let chat = talk(workspace, &village.id, &npc.id).conversation_id;
    let mut plain = turn(workspace, false);
    for reply in 0..npc.talk.replies.unwrap_or(5) as usize {
        let said = format!("{chat} {}", plain());
        answer(workspace, &chat, &said);
        if reply < understood {
            effort(workspace, &chat, "partner_understood", &said);
        }
    }
    chat
}

/// Talks stay at this level from now on.
fn stay(workspace: &Store, village: &VillageView, level: Difficulty) {
    let learner = store::learner_id(&workspace.connection).unwrap();
    let spot = Spot {
        learner: &learner,
        language: &village.language_id,
        variety: &village.variety_id,
    };
    let steer = Steer::Stay { level };
    pace::steer(&workspace.connection, &workspace.config, spot, &steer).unwrap();
}

fn levels(workspace: &Store) -> (Difficulty, Option<Difficulty>) {
    let village = look_around(workspace).villages.remove(0);
    (village.difficulty, village.next_difficulty)
}

#[test]
fn three_visits_that_went_well_open_the_next_level() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    stay(&workspace, &village, Difficulty::AbsoluteZero);
    assert_eq!(levels(&workspace), (Difficulty::AbsoluteZero, None));
    visit(&workspace, &village, "guide", 3);
    visit(&workspace, &village, "greeter-neighbor", 6);
    assert_eq!(levels(&workspace), (Difficulty::AbsoluteZero, None));
    visit(&workspace, &village, "home-neighbor", 4);
    let offered = Some(Difficulty::Beginner);
    assert_eq!(
        levels(&workspace),
        (Difficulty::AbsoluteZero, offered.clone())
    );

    // An offer changes nothing until it is taken.
    let keeper = role(&village, "shopkeeper").id.clone();
    talk(&workspace, &village.id, &keeper);
    assert_eq!(
        levels(&workspace),
        (Difficulty::AbsoluteZero, offered.clone())
    );
    talk_at(&workspace, &village.id, &keeper, offered);
    assert_eq!(levels(&workspace), (Difficulty::Beginner, None));
    talk(&workspace, &village.id, &role(&village, "guide").id);
    assert_eq!(levels(&workspace), (Difficulty::Beginner, None));
}

#[test]
fn visits_that_were_not_understood_do_not_count_toward_the_next_level() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    stay(&workspace, &village, Difficulty::AbsoluteZero);
    for villager in ["guide", "greeter-neighbor", "home-neighbor"] {
        visit(&workspace, &village, villager, 1);
    }
    visit(&workspace, &village, "shopkeeper", 3);
    assert_eq!(levels(&workspace), (Difficulty::AbsoluteZero, None));
}

#[test]
fn nothing_comes_after_the_highest_level() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    talk_at(&workspace, &village.id, &guide, Some(Difficulty::Fluent));
    for villager in ["guide", "greeter-neighbor", "home-neighbor", "shopkeeper"] {
        visit(&workspace, &village, villager, 6);
    }
    assert_eq!(levels(&workspace), (Difficulty::Fluent, None));
}

/// The level is the learner's, so an unfinished visit does not take them back to an old one.
#[test]
fn coming_back_to_an_unfinished_visit_keeps_the_level_reached_since() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    let (guide, neighbor) = (
        role(&village, "guide").id.clone(),
        role(&village, "greeter-neighbor").id.clone(),
    );
    let unfinished = talk(&workspace, &village.id, &guide);
    answer(&workspace, &unfinished.conversation_id, "hello");
    talk_at(
        &workspace,
        &village.id,
        &neighbor,
        Some(Difficulty::Intermediate),
    );
    let again = talk(&workspace, &village.id, &guide);
    assert_eq!(again.conversation_id, unfinished.conversation_id);
    assert_eq!(levels(&workspace).0, Difficulty::Intermediate);
}

#[test]
fn a_harder_visit_pays_more_when_it_is_finished() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    talk_at(&workspace, &village.id, &guide, Some(Difficulty::Advanced));
    visit(&workspace, &village, "guide", 0);
    let world = look_around(&workspace);
    let paid = finished(&world);
    // Three levels above the easiest: 10, and 5 more for each of them.
    assert_eq!((paid.len(), paid[0].delta), (1, 25));
    assert_eq!(paid[0].metadata["difficulty"], "advanced");
}
