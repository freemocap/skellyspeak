//! Brambles let go of a village one patch at a time, for every reply that was understood in it.
use super::*;

fn place<'a>(village: &'a VillageView, archetype: &str) -> &'a VillageBuildingView {
    village
        .buildings
        .iter()
        .find(|building| building.archetype_id == archetype)
        .unwrap()
}

/// How far each place has got: patches gone while it is closed, or nothing once it is open.
fn cleared(village: &VillageView) -> Vec<(&str, u32)> {
    let mut places: Vec<_> = village
        .buildings
        .iter()
        .filter(|building| building.tier == 0)
        .map(|building| (building.archetype_id.as_str(), building.cleared))
        .collect();
    places.sort_unstable();
    places
}

fn here(workspace: &Store) -> VillageView {
    look_around(workspace).villages.remove(0)
}

fn understood(workspace: &Store, chat: &str, times: u32) {
    let known: u32 = workspace
        .connection
        .query_row("SELECT COUNT(*) FROM effort_awards", [], |r| r.get(0))
        .unwrap();
    for nth in 0..times {
        effort(
            workspace,
            chat,
            "partner_understood",
            &format!("heard-{}", known + nth),
        );
    }
}

#[test]
fn a_new_village_is_shut_in_except_for_its_welcome_center() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    assert!(!village.awake);
    let all: Vec<_> = village
        .buildings
        .iter()
        .map(|building| {
            (
                building.archetype_id.as_str(),
                building.thorns,
                building.tier,
            )
        })
        .collect();
    assert_eq!(
        all,
        [
            ("plaza", 3, 0),
            ("shop", 3, 0),
            ("workshop", 3, 0),
            ("home", 3, 0),
            ("garden", 3, 0),
            ("welcome", 0, 1),
            ("cafe", 3, 0),
        ]
    );
    // Everybody is there, stuck where they belong.
    assert_eq!(village.npcs.len(), 7);
    let who = |of: &dyn Fn(&VillageNpcView) -> bool| -> Vec<&str> {
        let mut who: Vec<_> = village
            .npcs
            .iter()
            .filter(|npc| of(npc))
            .map(|npc| npc.template_npc_id.as_str())
            .collect();
        who.sort_unstable();
        who
    };
    assert_eq!(who(&|npc| npc.free), ["guide"]);
    assert_eq!(who(&|npc| npc.asks), Vec::<&str>::new());
}

#[test]
fn whoever_is_talked_with_first_is_the_first_to_be_free() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let barista = role(&village, "barista").id.clone();
    let cafe = place(&village, "cafe").thorns;
    let chat = talk(&workspace, &village.id, &barista).conversation_id;
    understood(&workspace, &chat, cafe);
    let village = here(&workspace);
    assert_eq!(place(&village, "cafe").tier, 1);
    assert_eq!(place(&village, "plaza").tier, 0, "the square can wait");
    assert!(village.awake, "one of them is out");
    assert!(role(&village, "barista").free);
    let map = look_around(&workspace).overland;
    let spot = map
        .places
        .iter()
        .find(|spot| spot.id == "oaxaca-valley")
        .unwrap();
    assert!(spot.free, "and the village counts on the map");
}

#[test]
fn one_understood_reply_is_one_patch_and_three_are_not_a_village() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "levant-hills", None);
    let guide = role(&village, "guide");
    let square = place(&village, "plaza").slot_id.clone();
    assert_eq!(guide.clears.as_deref(), Some(square.as_str()));
    let chat = talk(&workspace, &village.id, &guide.id).conversation_id;
    understood(&workspace, &chat, 1);
    let village = here(&workspace);
    assert_eq!(place(&village, "plaza").cleared, 1);
    // Looking again clears nothing more.
    assert_eq!(place(&here(&workspace), "plaza").cleared, 1);
    // The last patches wait for the square's own talk.
    understood(&workspace, &chat, 2);
    let village = here(&workspace);
    assert_eq!(place(&village, "plaza").cleared, 1);
    assert!(!village.awake);
    assert_eq!(cleared(&village).len(), 6, "nothing is open yet");
    assert_eq!(role(&village, "guide").talk.understood, 3);
    // Drops are not money.
    assert_eq!(look_around(&workspace).coin_balance, 0);
}

#[test]
fn a_place_opens_with_its_last_patch_and_the_next_drop_goes_further() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let mateo = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &mateo).conversation_id;
    understood(&workspace, &chat, 2);
    assert!(!here(&workspace).awake);
    understood(&workspace, &chat, 3);
    let village = here(&workspace);
    assert!(village.awake);
    assert_eq!(place(&village, "plaza").tier, 1);
    assert!(role(&village, "greeter-neighbor").free);
    assert_eq!(
        cleared(&village),
        [
            ("cafe", 0),
            ("garden", 0),
            ("home", 1),
            ("shop", 1),
            ("workshop", 0)
        ]
    );
}

#[test]
fn the_last_patches_around_somebody_wait_for_a_talk_with_them() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    understood(&workspace, &chat, 30);
    let village = here(&workspace);
    assert!(role(&village, "guide").clears.is_none());
    let left: Vec<_> = village
        .buildings
        .iter()
        .filter(|place| place.tier == 0)
        .map(|place| place.thorns - place.cleared)
        .collect();
    assert_eq!(left, [2; 5]);
    // It takes their own two replies, and then they are free.
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper).conversation_id;
    understood(&workspace, &chat, 1);
    assert!(!role(&here(&workspace), "shopkeeper").free);
    understood(&workspace, &chat, 1);
    assert!(role(&here(&workspace), "shopkeeper").free);
}

#[test]
fn whoever_is_stuck_and_talked_with_comes_first() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let gardener = role(&village, "gardener").id.clone();
    let chat = talk(&workspace, &village.id, &gardener).conversation_id;
    understood(&workspace, &chat, 2);
    let village = here(&workspace);
    assert_eq!(
        (
            place(&village, "garden").cleared,
            place(&village, "shop").cleared
        ),
        (2, 0)
    );
    let own = Some(place(&village, "garden").slot_id.as_str());
    assert_eq!(role(&village, "gardener").clears.as_deref(), own);
}

/// What was understood is judged by an AI, which can be turned off or out of reach.
#[test]
fn a_whole_visit_clears_two_patches_even_when_nobody_judged_it() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let mateo = role(&village, "greeter-neighbor").id.clone();
    let chat = talk(&workspace, &village.id, &mateo).conversation_id;
    let turns = ["one", "two", "three", "four", "five"];
    for turn in turns {
        assert_eq!(place(&here(&workspace), "plaza").cleared, 0);
        answer(&workspace, &chat, turn);
    }
    assert_eq!(place(&here(&workspace), "plaza").cleared, 2);
    assert!(!here(&workspace).awake);
    // Verdicts that come in late count only as far as they go beyond that, opening the square on the third.
    for (nth, turn) in turns.into_iter().enumerate() {
        effort(&workspace, &chat, "partner_understood", turn);
        let total = place(&here(&workspace), "plaza").cleared
            + place(&here(&workspace), "shop").cleared
            + place(&here(&workspace), "home").cleared;
        assert_eq!(total, [2, 2, 3, 4, 5][nth], "{turn}");
    }
    assert!(here(&workspace).awake);
}

/// Only a visit with somebody who is stuck goes on for as long as it takes.
#[test]
fn staying_to_talk_without_being_understood_clears_nothing_more() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    for nth in 0..9 {
        answer(&workspace, &chat, &format!("turn-{nth}"));
    }
    assert_eq!(place(&here(&workspace), "plaza").cleared, 1);
}

#[test]
fn a_visit_that_went_well_brings_no_more_than_it_was_understood() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    for turn in ["one", "two", "three"] {
        answer(&workspace, &chat, turn);
        effort(&workspace, &chat, "partner_understood", turn);
        here(&workspace);
    }
    assert_eq!(place(&here(&workspace), "plaza").cleared, 1);
}

/// How many patches a place has is content, and may come to be fewer than somebody has cleared.
#[test]
fn a_place_that_needs_fewer_patches_than_are_gone_is_open() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["plaza"]);
    let keeper = role(&village, "shopkeeper").id.clone();
    let chat = talk(&workspace, &village.id, &keeper).conversation_id;
    understood(&workspace, &chat, 3);
    assert!(role(&here(&workspace), "shopkeeper").free);
    // As it was when the shop had more of them.
    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET tier=0 WHERE archetype_id='shop'",
            [],
        )
        .unwrap();
    let village = here(&workspace);
    assert!(role(&village, "shopkeeper").free);
    assert_eq!(
        (
            place(&village, "shop").tier,
            place(&village, "home").cleared
        ),
        (1, 0)
    );
}

/// The learner is a skeleton and walks right through, however far in somebody is.
#[test]
fn anybody_can_be_talked_with_at_any_time() {
    let (_dir, workspace) = world();
    let village = found_asleep(&workspace, "oaxaca-valley", None);
    for villager in ["shopkeeper", "greeter-neighbor", "barista"] {
        let opened = villagers::open_npc_conversation(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            &village.id,
            &role(&village, villager).id,
            false,
            None,
        );
        assert!(opened.is_ok(), "{villager}: {:?}", opened.err());
    }
}

/// Before there were brambles, understanding was paid in coins, and most places stood open.
#[test]
fn what_was_paid_for_before_the_thorns_came_clears_nothing() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide).conversation_id;
    effort(&workspace, &chat, "partner_understood", "paid");
    workspace
        .connection
        .execute(
            "INSERT INTO currency_ledger(id,learner_id,village_id,delta,reason,source_kind,source_id,policy_id)
             SELECT 'old',id,?1,8,'turn_understood','turn','paid','open-book-town-v4' FROM learner",
            [&village.id],
        )
        .unwrap();
    let village = here(&workspace);
    assert_eq!(
        cleared(&village),
        [("cafe", 0), ("garden", 0), ("workshop", 0)]
    );
    assert_eq!(look_around(&workspace).coin_balance, 8);
}

#[test]
fn once_all_thorns_are_gone_there_is_nothing_left_to_clear() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "levant-hills", None);
    thorns::clear(
        &workspace.connection,
        &village.id,
        &["cafe", "workshop", "garden"],
    );
    let barista = role(&village, "barista").id.clone();
    let chat = talk(&workspace, &village.id, &barista).conversation_id;
    understood(&workspace, &chat, 2);
    let village = here(&workspace);
    assert!(cleared(&village).is_empty());
    assert!(
        village
            .npcs
            .iter()
            .all(|npc| npc.free && npc.clears.is_none())
    );
    assert!(
        village
            .buildings
            .iter()
            .all(|building| building.cleared == 0)
    );
    // It still made friends.
    assert_eq!(role(&village, "barista").friendship_xp, 6);
}

#[test]
fn one_village_does_not_open_the_next() {
    let (_dir, workspace) = world();
    let first = found(&workspace, "oaxaca-valley", None);
    let second = found_asleep(&workspace, "levant-hills", None);
    let world = look_around(&workspace);
    let awake = |id: &str| {
        let village = world.villages.iter().find(|village| village.id == id);
        village.unwrap().awake
    };
    assert_eq!((awake(&first.id), awake(&second.id)), (true, false));
}
