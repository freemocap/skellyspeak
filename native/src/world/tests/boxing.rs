//! Boxing in the gym: what is put into it, what there is to box with, and what comes of a bout.
use super::lifting::{named, take_in, with_gym};
use super::*;
use crate::model::ErrorCode;
use gym::boxing::{
    self, GymBoutResultView, GymBoutView, GymComboView, GymKind, GymLandedView, GymPick,
    GymPickInput, GymPicksInput, LandGymComboInput, StartGymBoutInput, ThrowGymComboInput,
};
use gym::{AddGymEquipmentInput, GymOutcome, GymStation};
use std::collections::BTreeSet;

const TOLD: [&str; 6] = [
    "¡Hola! ¿Quieres un mapa del mercado?",
    "El mercado abre temprano. ¿Vienes conmigo?",
    "Me gusta mucho el mercado de los domingos.",
    "Vendemos pescado fresco cada domingo.",
    "Mi hermana pinta barcos en la playa.",
    "Los barcos salen muy temprano de aquí.",
];

fn add(
    workspace: &Store,
    village: &VillageView,
    station: GymStation,
) -> crate::model::Result<gym::GymAddedView> {
    gym::add(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &AddGymEquipmentInput {
            village_id: village.id.clone(),
            station,
        },
    )
}

/// A village with a gym that has both bags in it.
fn with_bags(workspace: &Store) -> VillageView {
    let village = with_gym(workspace, &TOLD);
    for station in [GymStation::Bag, GymStation::SpeedBag] {
        add(workspace, &village, station).unwrap();
    }
    named(workspace, &village.id)
}

fn picks(workspace: &Store, village: &VillageView, kind: GymKind) -> Vec<GymPick> {
    let input = GymPicksInput {
        village_id: village.id.clone(),
        kind,
        explanation: "english".into(),
        explanation_variety: None,
    };
    boxing::picks(&workspace.connection, &workspace.config, &input)
        .unwrap()
        .picks
}

fn begin(
    workspace: &Store,
    village: &VillageView,
    station: GymStation,
    kind: GymKind,
    texts: &[&str],
) -> crate::model::Result<GymBoutView> {
    let picks = texts.iter().map(|text| GymPickInput {
        text: (*text).into(),
        variety_id: village.variety_id.clone(),
    });
    boxing::start(
        &workspace.connection,
        &workspace.config,
        &StartGymBoutInput {
            village_id: village.id.clone(),
            station,
            kind,
            picks: picks.collect(),
            explanation: "english".into(),
            explanation_variety: None,
        },
    )
}

fn throw(
    workspace: &Store,
    bout: &GymBoutView,
    order: &[u32],
) -> crate::model::Result<GymComboView> {
    boxing::throw(
        &workspace.connection,
        &workspace.config,
        &ThrowGymComboInput {
            bout_id: bout.id.clone(),
            order: order.to_vec(),
        },
    )
}

fn land(
    workspace: &Store,
    bout: &GymBoutView,
    combo: &GymComboView,
    said: &str,
    seconds: Option<f64>,
) -> crate::model::Result<GymLandedView> {
    let recording = take_in(
        workspace,
        &bout.session_id,
        &combo.item_id,
        said,
        "accepted",
    );
    boxing::land(
        &workspace.connection,
        &workspace.config,
        &LandGymComboInput {
            bout_id: bout.id.clone(),
            nth: combo.nth,
            recording_id: recording,
            seconds,
        },
    )
}

fn finish(workspace: &Store, bout: &GymBoutView) -> GymBoutResultView {
    boxing::finish(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &bout.id,
    )
    .unwrap()
}

fn cards(workspace: &Store) -> i64 {
    workspace
        .connection
        .query_row(
            "SELECT COUNT(*) FROM drill_items WHERE archived=0",
            [],
            |r| r.get(0),
        )
        .unwrap()
}

#[test]
fn bags_are_put_into_the_gym_of_one_village_for_coins() {
    let (_dir, workspace) = world();
    let village = with_gym(&workspace, &TOLD);
    let gym = gym::read(&workspace.connection, &workspace.config, &village.id).unwrap();
    assert_eq!(gym.equipment, [GymStation::Bar]);
    let before = look_around(&workspace).coin_balance;
    let added = add(&workspace, &village, GymStation::SpeedBag).unwrap();
    assert_eq!(added.gym.equipment, [GymStation::Bar, GymStation::SpeedBag]);
    assert_eq!(added.snapshot.coin_balance, before - 40);
    let entry = &added.snapshot.recent_ledger[0];
    assert_eq!(entry.delta, -40);
    assert_eq!(entry.metadata["kind"], "gymEquipment");
    assert_eq!(entry.metadata["station"], "speed_bag");
    // The bar is there anyway, and nothing is bought twice.
    for station in [GymStation::Bar, GymStation::SpeedBag] {
        let refused = add(&workspace, &village, station).unwrap_err();
        assert_eq!(refused.message, "That is in this gym already.");
    }
    let refused = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Words,
        &["el mercado", "el barco"],
    );
    assert_eq!(refused.unwrap_err().message, "That is not in this gym yet.");
    let left = look_around(&workspace).coin_balance;
    save_up(&workspace, 59 - left);
    let refused = add(&workspace, &village, GymStation::Bag).unwrap_err();
    assert!(refused.message.contains("need 60"), "{}", refused.message);
    save_up(&workspace, 1);
    let added = add(&workspace, &village, GymStation::Bag).unwrap();
    assert_eq!(added.gym.equipment.len(), 3);
    assert_eq!(added.snapshot.coin_balance, 0);
}

#[test]
fn there_is_enough_to_box_with_and_it_stays_the_same_for_a_day() {
    let (_dir, mut workspace) = world();
    let village = with_bags(&workspace);
    workspace
        .create_drill_item(crate::drill::DrillItemInput {
            text: "la cometa".into(),
            language: "spanish".into(),
            variety: None,
            explanation: "english".into(),
            explanation_variety: None,
        })
        .unwrap();
    for kind in [GymKind::Words, GymKind::Phrases, GymKind::Sentences] {
        let all = picks(&workspace, &village, kind);
        assert!((12..=40).contains(&all.len()), "{kind:?}: {}", all.len());
        let texts: Vec<&str> = all.iter().map(|pick| pick.text.as_str()).collect();
        let different: BTreeSet<&&str> = texts.iter().collect();
        assert_eq!(different.len(), texts.len(), "{kind:?}");
        assert!(texts.iter().all(|text| !text.contains('…')), "{texts:?}");
        let again = picks(&workspace, &village, kind);
        assert!(
            all.iter()
                .zip(&again)
                .all(|(one, other)| one.text == other.text)
        );
        // Some of it was said to the learner, by somebody who is still known.
        assert!(all.iter().any(|pick| pick.who.is_some()), "{kind:?}");
    }
    let words = picks(&workspace, &village, GymKind::Words);
    assert!(words[0].own && words[0].text == "la cometa");
    let named = words.iter().find(|pick| pick.label.is_some()).unwrap();
    assert!(!named.own && named.who.is_none());
    // It comes up often enough to be a word, and it is no name and no beginning of a sentence.
    assert!(words.iter().any(|pick| pick.text == "mercado"));
    assert!(words.iter().all(|pick| pick.text != "Vendemos"));
    let sentences = picks(&workspace, &village, GymKind::Sentences);
    assert!(sentences.iter().any(|pick| pick.text == TOLD[4]));
}

#[test]
fn a_combination_is_said_in_one_go_and_every_punch_lands_by_itself() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let before = look_around(&workspace).coin_balance;
    let had = cards(&workspace);
    let texts = ["el mercado", TOLD[4], "¿Vienes conmigo?"];
    for (texts, message) in [
        (&texts[..1], "There is room for 2 to 6 here."),
        (
            &["¡!", "el mercado"],
            "There is nothing to say in one of them.",
        ),
        (&["El mercado", "el mercado"], "One of them is there twice."),
    ] {
        let refused = begin(
            &workspace,
            &village,
            GymStation::Bag,
            GymKind::Phrases,
            texts,
        );
        assert_eq!(refused.unwrap_err().message, message);
    }
    let bout = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Phrases,
        &texts,
    )
    .unwrap();
    assert_eq!(
        bout.numbers,
        ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"]
    );
    let said: Vec<&str> = bout.items.iter().map(|item| item.text.as_str()).collect();
    assert_eq!(said, texts);
    assert!(bout.items[0].who.is_none() && bout.items[1].who.is_some());
    assert_eq!(bout.calls.len(), 8);
    assert!(bout.calls.iter().flatten().all(|place| *place < 3));

    let refused = throw(&workspace, &bout, &[0, 3]).unwrap_err();
    assert_eq!(refused.message, "There is nothing at one of those numbers.");
    let combo = throw(&workspace, &bout, &[0, 1, 0, 2]).unwrap();
    assert_eq!(
        combo.text,
        "el mercado. Mi hermana pinta barcos en la playa. el mercado. ¿Vienes conmigo?"
    );
    assert_eq!(
        (combo.nth, combo.words.len(), combo.ends.as_slice()),
        (0, 13, [2, 9, 11, 13].as_slice())
    );
    // Asked for again before anything was said it is the same one.
    let same = throw(&workspace, &bout, &[0, 1, 0, 2]).unwrap();
    assert_eq!((same.nth, &same.item_id), (0, &combo.item_id));

    let quiet = land(&workspace, &bout, &combo, "", None).unwrap();
    assert_eq!((quiet.heard, quiet.score, quiet.coins), (false, 0, 0));
    let landed = land(
        &workspace,
        &bout,
        &combo,
        "El mercado. Mi hermana pinta barcos. ¿Vienes conmigo?",
        None,
    )
    .unwrap();
    let hits: Vec<(u32, u32)> = landed
        .hits
        .iter()
        .map(|hit| (hit.item, hit.score))
        .collect();
    assert_eq!(hits, [(0, 100), (1, 57), (0, 0), (2, 100)]);
    assert_eq!(landed.hits[1].words[..4], [GymOutcome::Came; 4]);
    assert_eq!((landed.score, landed.coins), (64, 1));
    // Said once more it is the better one that counts, and only what is new is paid.
    let clean = land(&workspace, &bout, &combo, &combo.text, None).unwrap();
    assert_eq!((clean.score, clean.coins), (100, 1));
    let worse = land(&workspace, &bout, &combo, "el mercado", None).unwrap();
    assert_eq!((worse.score, worse.coins), (25, 0));

    let next = throw(&workspace, &bout, &[2, 1]).unwrap();
    assert_eq!(next.nth, 1);
    land(&workspace, &bout, &next, &next.text, None).unwrap();
    let skipped = throw(&workspace, &bout, &[1]).unwrap();
    assert_eq!(skipped.nth, 2);
    let session = &bout.session_id;
    let late = take_in(
        &workspace,
        session,
        &skipped.item_id,
        &skipped.text,
        "accepted",
    );
    assert!(cards(&workspace) > had);
    let done = finish(&workspace, &bout);
    // Two of the eight that make a bout were clean.
    assert_eq!(
        (done.score, done.record, done.words_per_minute),
        (25, false, None)
    );
    assert_eq!((done.coins, done.bonus), (4, 0));
    assert_eq!(done.snapshot.coin_balance, before + 4);
    let entry = &done.snapshot.recent_ledger[0];
    assert_eq!(
        entry.metadata["kind"], "gymBout",
        "it does not pay as practice too"
    );
    let thrown: Vec<(u32, u32)> = done.items.iter().map(|i| (i.thrown, i.score)).collect();
    assert_eq!(thrown, [(2, 100), (3, 67), (2, 100)]);
    assert_eq!((done.gym.bouts, done.gym.best_bag), (1, Some(25)));
    assert_eq!(
        cards(&workspace),
        had,
        "what was only made for it is put away"
    );
    let late = LandGymComboInput {
        bout_id: bout.id.clone(),
        nth: skipped.nth,
        recording_id: late,
        seconds: None,
    };
    let late = boxing::land(&workspace.connection, &workspace.config, &late).unwrap_err();
    assert_eq!(
        (late.code, late.message.as_str()),
        (ErrorCode::Conflict, "That bout is over.")
    );
}

#[test]
fn a_better_bout_than_any_before_pays_for_it() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let texts = ["el mercado", "la playa"];
    let mut kept = None;
    for (clean, score, record, coins) in [(2, 25, false, 4), (4, 50, true, 13), (3, 38, false, 6)] {
        let bout = begin(
            &workspace,
            &village,
            GymStation::Bag,
            GymKind::Words,
            &texts,
        )
        .unwrap();
        // The same cards are taken out again, so that there are not more and more of them.
        let items: Vec<String> = bout.items.iter().map(|item| item.item_id.clone()).collect();
        assert_eq!(*kept.get_or_insert(items.clone()), items);
        for call in &bout.calls[..clean] {
            let combo = throw(&workspace, &bout, call).unwrap();
            land(&workspace, &bout, &combo, &combo.text, None).unwrap();
        }
        let done = finish(&workspace, &bout);
        assert_eq!(
            (done.score, done.record, done.coins),
            (score, record, coins)
        );
        assert_eq!(done.bonus, if record { 5 } else { 0 });
        assert_eq!(
            done.gym.best_bag,
            Some(score.max(if clean == 3 { 50 } else { 0 }))
        );
    }
}

#[test]
fn the_speed_bag_counts_right_words_to_the_minute() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let texts = [
        "la taza",
        "el libro de visitas",
        "un té",
        "mercado",
        "la campana",
        "el martillo",
        "la silla",
        "barcos",
        "un chocolate caliente",
        "la llave",
    ];
    let order: Vec<u32> = (0..10).collect();
    let mut best = None;
    for (seconds, right, record) in [(30.0, 10, false), (20.0, 10, true), (20.0, 5, false)] {
        let bout = begin(
            &workspace,
            &village,
            GymStation::SpeedBag,
            GymKind::Words,
            &texts,
        )
        .unwrap();
        assert!(bout.calls.is_empty());
        let combo = throw(&workspace, &bout, &order).unwrap();
        for seconds in [0.0, -1.0, f64::NAN, 700.0] {
            let refused = land(&workspace, &bout, &combo, &combo.text, Some(seconds));
            assert_eq!(refused.unwrap_err().code, ErrorCode::Validation);
        }
        let said = texts[..right].join(", ");
        let landed = land(&workspace, &bout, &combo, &said, Some(seconds)).unwrap();
        assert_eq!(landed.coins as usize, right / 4);
        let done = finish(&workspace, &bout);
        let heard = f64::from(combo.ends[right - 1]);
        let speed = (heard * 60.0 / seconds).round() as u32;
        assert_eq!((done.words_per_minute, done.record), (Some(speed), record));
        assert_eq!(done.coins, landed.coins + done.bonus);
        best = best.max(Some(speed));
        assert_eq!(done.gym.best_speed, best);
    }
    // A handful of them says nothing about how fast somebody is.
    let bout = begin(
        &workspace,
        &village,
        GymStation::SpeedBag,
        GymKind::Words,
        &texts,
    )
    .unwrap();
    let combo = throw(&workspace, &bout, &[0, 1, 2]).unwrap();
    land(&workspace, &bout, &combo, &combo.text, Some(0.5)).unwrap();
    let done = finish(&workspace, &bout);
    assert_eq!((done.words_per_minute, done.record), (None, false));
}

#[test]
fn what_landed_counts_however_a_bout_ends() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let before = look_around(&workspace).coin_balance;
    let had = cards(&workspace);
    let texts = ["el mercado", "la playa"];
    let bout = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Words,
        &texts,
    )
    .unwrap();
    let combo = throw(&workspace, &bout, &[0, 1]).unwrap();
    land(&workspace, &bout, &combo, &combo.text, None).unwrap();
    // The app was closed, and is opened again.
    crate::drill::sessions::recover(&workspace.connection).unwrap();
    assert_eq!(look_around(&workspace).coin_balance, before + 2);
    assert_eq!(cards(&workspace), had);
    let refused = throw(&workspace, &bout, &[0]).unwrap_err();
    assert_eq!(refused.message, "That bout is over.");
}
