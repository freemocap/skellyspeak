//! Boxing in the gym: what is put into it, what there is to box with, and what comes of a bout.
use super::lifting::{named, take_in, with_gym};
use super::*;
use crate::model::ErrorCode;
use gym::boxing::{
    self, GymBoutResultView, GymBoutView, GymComboView, GymKind, GymLandedView, GymPick,
    GymPickInput, GymPicksInput, GymPicksView, GymWordHitView, HitGymWordInput, LandGymComboInput,
    StartGymBoutInput, ThrowGymComboInput,
};
use gym::{AddGymEquipmentInput, GymOutcome, GymStation};
use std::collections::BTreeSet;

pub(super) const TOLD: [&str; 6] = [
    "¡Hola! ¿Quieres un mapa del mercado?",
    "El mercado abre temprano. ¿Vienes conmigo?",
    "Me gusta mucho el mercado de los domingos.",
    "Vendemos pescado fresco cada domingo.",
    "Mi hermana pinta barcos en la playa.",
    "Los barcos salen muy temprano de aquí.",
];

pub(super) fn add(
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
pub(super) fn with_bags(workspace: &Store) -> VillageView {
    let village = with_gym(workspace, &TOLD);
    for station in [GymStation::Bag, GymStation::SpeedBag] {
        add(workspace, &village, station).unwrap();
    }
    named(workspace, &village.id)
}

pub(super) fn picks_of(
    workspace: &Store,
    village: &VillageView,
    station: GymStation,
    kind: GymKind,
    challenge: Option<u8>,
) -> GymPicksView {
    let input = GymPicksInput {
        village_id: village.id.clone(),
        station,
        kind,
        challenge,
        explanation: "english".into(),
        explanation_variety: None,
    };
    boxing::picks(&workspace.connection, &workspace.config, &input).unwrap()
}

fn picks(workspace: &Store, village: &VillageView, kind: GymKind) -> Vec<GymPick> {
    picks_of(workspace, village, GymStation::Bag, kind, None).picks
}

pub(super) fn begin(
    workspace: &Store,
    village: &VillageView,
    station: GymStation,
    kind: GymKind,
    texts: &[&str],
) -> crate::model::Result<GymBoutView> {
    begin_with(workspace, village, station, kind, texts, None)
}

pub(super) fn begin_with(
    workspace: &Store,
    village: &VillageView,
    station: GymStation,
    kind: GymKind,
    texts: &[&str],
    combos: Option<u32>,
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
            challenge: None,
            combos,
            explanation: "english".into(),
            explanation_variety: None,
        },
    )
}

pub(super) fn throw(
    workspace: &Store,
    bout: &GymBoutView,
    order: &[u32],
) -> crate::model::Result<GymComboView> {
    throw_again(workspace, bout, order, None)
}

fn throw_again(
    workspace: &Store,
    bout: &GymBoutView,
    order: &[u32],
    again: Option<u32>,
) -> crate::model::Result<GymComboView> {
    boxing::throw(
        &workspace.connection,
        &ThrowGymComboInput {
            bout_id: bout.id.clone(),
            order: order.to_vec(),
            again,
        },
    )
}

pub(super) fn land(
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

pub(super) fn finish(workspace: &Store, bout: &GymBoutView) -> GymBoutResultView {
    boxing::finish(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &bout.id,
    )
    .unwrap()
}

/// Those that one sees in Practice, and all there are.
pub(super) fn cards(workspace: &Store) -> i64 {
    let sql = "SELECT COUNT(*) FROM drill_items WHERE archived=0";
    let db = &workspace.connection;
    db.query_row(sql, [], |r| r.get(0)).unwrap()
}

pub(super) fn all_cards(workspace: &Store) -> i64 {
    let sql = "SELECT COUNT(*) FROM drill_items";
    let db = &workspace.connection;
    db.query_row(sql, [], |r| r.get(0)).unwrap()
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
    let kinds = [
        GymKind::Words,
        GymKind::Phrases,
        GymKind::Sentences,
        GymKind::Mixed,
    ];
    for kind in kinds {
        let all = picks(&workspace, &village, kind);
        assert!((12..=60).contains(&all.len()), "{kind:?}: {}", all.len());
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
        // Some of it was said to the learner, by somebody who is still known. Of single words that is only so where it is known
        // what they mean by themselves.
        let said = all.iter().any(|pick| pick.who.is_some());
        assert_eq!(said, kind != GymKind::Words, "{kind:?}");
    }
    let words = picks(&workspace, &village, GymKind::Words);
    let mine: Vec<&GymPick> = words.iter().filter(|pick| pick.own).collect();
    assert!(mine.len() == 1 && mine[0].text == "la cometa");
    // Where it is as hard as what is wanted, what they have put there themself comes first.
    let hard = Some(mine[0].hardness);
    let near = picks_of(&workspace, &village, GymStation::Bag, GymKind::Words, hard);
    let first = near.picks[..2].iter().any(|pick| pick.own);
    assert!(first, "one of the first two can be the one that is easier");
    let named = words.iter().find(|pick| pick.label.is_some()).unwrap();
    assert!(!named.own && named.who.is_none());
    // It comes up often enough to be a word, and it is no name and no beginning of a sentence.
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
        (&texts[..1], "There is room for 2 to 60 here."),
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
    assert_eq!(bout.calls.len(), 9);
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
    // Several lines in one go are told word by word, or the recognizer leaves out one that it was told.
    let told = || crate::drill::owner(&bout.item_id).scope(&workspace);
    let words = "el, mercado, mi, hermana, pinta, barcos, en, la, playa, vienes, conmigo\nes";
    let context = told().unwrap().context.unwrap();
    assert!(context.starts_with(words), "{context}");
    // Asked for again before anything was said it is the same one, and all of them are on the card of the bout. Nobody sees
    // the cards of its lines in Practice.
    let same = throw(&workspace, &bout, &[0, 1, 0, 2]).unwrap();
    assert_eq!((same.nth, &combo.item_id), (0, &bout.item_id));
    assert_eq!(cards(&workspace), had + 1);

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
    assert_eq!((next.nth, &next.item_id), (1, &bout.item_id));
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
    // Two of the nine that make a bout were clean.
    assert_eq!(
        (done.score, done.record, done.words_per_minute),
        (22, false, None)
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
    // They have broken it off, so that is not the best they can do.
    assert_eq!((done.gym.bouts, done.gym.best_bag), (1, None));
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
fn what_was_said_for_one_combination_is_not_said_for_another_as_well() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let texts = ["el mercado", "la playa"];
    let start = |station| begin(&workspace, &village, station, GymKind::Words, &texts).unwrap();
    let bout = start(GymStation::Bag);
    let recording = say(&workspace, &bout, "el mercado, la playa", "accepted");
    let land_it = |nth| {
        let input = LandGymComboInput {
            bout_id: bout.id.clone(),
            nth,
            recording_id: recording.clone(),
            seconds: None,
        };
        boxing::land(&workspace.connection, &workspace.config, &input)
    };
    assert_eq!(land_it(0).unwrap_err().code, ErrorCode::NotFound);
    let first = throw(&workspace, &bout, &[0, 1]).unwrap();
    for _ in 0..2 {
        let landed = land_it(first.nth).unwrap();
        assert_eq!((landed.score, landed.coins), (100, 2));
    }
    let second = throw(&workspace, &bout, &[0, 1]).unwrap();
    assert_eq!(second.nth, 1);
    let refused = land_it(second.nth).unwrap_err();
    assert_eq!(refused.code, ErrorCode::Conflict, "{}", refused.message);
}

#[test]
fn a_combination_that_was_not_heard_counts_once_when_it_comes_again() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let texts = ["el mercado", "la playa"];
    let bout = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Words,
        &texts,
    )
    .unwrap();
    let mut left: Vec<&Vec<u32>> = bout.calls.iter().collect();
    // Nobody could make out what was said for the first one, and it comes once more after all the others.
    let first = left.remove(0);
    let missed = throw(&workspace, &bout, first).unwrap();
    assert!(!land(&workspace, &bout, &missed, "", None).unwrap().heard);
    for call in left {
        let combo = throw(&workspace, &bout, call).unwrap();
        assert_ne!(combo.nth, missed.nth);
        land(&workspace, &bout, &combo, &combo.text, None).unwrap();
    }
    let again = throw_again(&workspace, &bout, first, Some(missed.nth)).unwrap();
    assert_eq!(again.nth, missed.nth);
    land(&workspace, &bout, &again, &again.text, None).unwrap();
    // Once something was heard for it, it is another one.
    let more = throw_again(&workspace, &bout, first, Some(missed.nth)).unwrap();
    assert_eq!(more.nth as usize, bout.calls.len());
    land(&workspace, &bout, &more, &more.text, None).unwrap();
    let done = finish(&workspace, &bout);
    assert_eq!((done.score, done.gym.best_bag), (100, Some(100)));
    assert!(done.items.iter().all(|item| item.score == 100));
}

#[test]
fn the_card_of_a_whole_bout_is_never_that_of_a_line_in_it() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    // So long that there is only room for the first of them on the card.
    let long = |word: &str| format!("Hoy {} al mercado.", format!("{word} ").repeat(24).trim());
    let texts = [long("vamos"), long("vienes"), long("vuelves")];
    let texts = texts.each_ref().map(String::as_str);
    let on = |card: &str| -> String {
        let sql = "SELECT text FROM drill_items WHERE id=?1";
        let db = &workspace.connection;
        db.query_row(sql, [card], |r| r.get(0)).unwrap()
    };
    for _ in 0..3 {
        let bout = begin(
            &workspace,
            &village,
            GymStation::Bag,
            GymKind::Sentences,
            &texts,
        )
        .unwrap();
        for order in [&[0, 1][..], &[2, 0], &[1, 2]] {
            let combo = throw(&workspace, &bout, order).unwrap();
            let landed = land(&workspace, &bout, &combo, &combo.text, None).unwrap();
            assert_eq!(landed.score, 100);
        }
        for (item, text) in bout.items.iter().zip(texts) {
            assert_ne!(item.item_id, bout.item_id);
            assert_eq!(on(&item.item_id), text);
        }
        finish(&workspace, &bout);
    }
}

#[test]
fn a_better_bout_than_any_before_pays_for_it() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let texts = ["el mercado", "la playa"];
    let mut kept = None;
    // How many are called out, how many of those are clean, and what that comes to.
    for (called, clean, score, record, coins, best) in [
        (9, 2, 22, false, 4, 22),
        (9, 4, 44, true, 13, 44),
        (9, 3, 33, false, 6, 44),
        // Whoever breaks one off is paid for what they have said.
        (6, 6, 67, false, 12, 44),
    ] {
        let bout = begin(
            &workspace,
            &village,
            GymStation::Bag,
            GymKind::Words,
            &texts,
        )
        .unwrap();
        // The same cards are taken out again, so that there are not more and more of them. That for all of a bout is a new one.
        let items: Vec<String> = bout.items.iter().map(|item| item.item_id.clone()).collect();
        assert_eq!(*kept.get_or_insert(items.clone()), items);
        assert!(!items.contains(&bout.item_id));
        for (nth, call) in bout.calls[..called].iter().enumerate() {
            let combo = throw(&workspace, &bout, call).unwrap();
            if nth < clean {
                land(&workspace, &bout, &combo, &combo.text, None).unwrap();
            }
        }
        let done = finish(&workspace, &bout);
        assert_eq!(
            (done.score, done.record, done.coins),
            (score, record, coins)
        );
        assert_eq!(done.bonus, if record { 5 } else { 0 });
        assert_eq!(done.gym.best_bag, Some(best));
    }
}

const WORDS: [&str; 10] = [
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

fn at_the_speed_bag(workspace: &Store) -> GymBoutView {
    let villages = look_around(workspace).villages;
    begin(
        workspace,
        &villages[0],
        GymStation::SpeedBag,
        GymKind::Words,
        &WORDS,
    )
    .unwrap()
}

/// Something is said into the microphone, which stays on for all of the bout.
fn say(workspace: &Store, bout: &GymBoutView, said: &str, reason: &str) -> String {
    take_in(workspace, &bout.session_id, &bout.item_id, said, reason)
}

fn hit(
    workspace: &Store,
    bout: &GymBoutView,
    places: &[u32],
    recording: &str,
    seconds: Option<f64>,
) -> crate::model::Result<GymWordHitView> {
    boxing::hit(
        &workspace.connection,
        &workspace.config,
        &HitGymWordInput {
            bout_id: bout.id.clone(),
            places: places.to_vec(),
            recording_id: recording.into(),
            seconds,
        },
    )
}

/// Something is said at the speed bag that should be one of these.
pub(super) fn hit_the(workspace: &Store, bout: &GymBoutView, places: &[u32], said: &str) {
    let recording = say(workspace, bout, said, "accepted");
    hit(workspace, bout, places, &recording, Some(1.5)).unwrap();
}

#[test]
fn the_speed_bag_counts_right_words_to_the_minute() {
    let (_dir, workspace) = world();
    with_bags(&workspace);
    let mut best = None;
    for (seconds, right, record) in [(3.0, 10, false), (2.0, 10, true), (2.0, 8, false)] {
        let bout = at_the_speed_bag(&workspace);
        assert!(bout.calls.is_empty());
        // One word at a time is written down better when it is known which ones there are.
        let told = crate::drill::owner(&bout.item_id).scope(&workspace);
        assert!(told.unwrap().context.unwrap().contains(WORDS[0]));
        let (mut coins, mut words) = (0, 0);
        for (place, text) in WORDS.iter().enumerate().take(right) {
            let recording = say(&workspace, &bout, text, "accepted");
            for seconds in [0.0, -1.0, f64::NAN, 700.0] {
                let refused = hit(&workspace, &bout, &[0], &recording, Some(seconds));
                assert_eq!(refused.unwrap_err().code, ErrorCode::Validation);
            }
            let place = place as u32;
            let hit = hit(&workspace, &bout, &[place], &recording, Some(seconds)).unwrap();
            assert_eq!((hit.heard, hit.place, hit.score), (true, Some(place), 100));
            coins += hit.coins;
            words += hit.words.len();
        }
        assert_eq!(coins as usize, right / 2, "so many right ones pay a coin");
        let done = finish(&workspace, &bout);
        let speed = (words as f64 * 60.0 / (seconds * right as f64)).round() as u32;
        assert_eq!((done.words_per_minute, done.record), (Some(speed), record));
        assert_eq!(done.score as usize, right * 10);
        assert_eq!(done.coins, coins + done.bonus);
        let scores: Vec<(u32, u32)> = done.items.iter().map(|i| (i.thrown, i.score)).collect();
        assert_eq!(scores[0], (1, 100));
        assert_eq!(scores[9], (1, if right == 10 { 100 } else { 0 }));
        best = best.max(Some(speed));
        assert_eq!(done.gym.best_speed, best);
    }
    // A handful of them says nothing about how fast somebody is, and what was missed takes its time as well.
    for (said, speed) in [(7, None), (10, Some(38))] {
        let bout = at_the_speed_bag(&workspace);
        for (place, text) in WORDS.iter().enumerate().take(said) {
            let text = if place < 7 { text } else { "buenas noches" };
            let recording = say(&workspace, &bout, text, "accepted");
            hit(&workspace, &bout, &[place as u32], &recording, Some(2.4)).unwrap();
        }
        let done = finish(&workspace, &bout);
        assert_eq!((done.words_per_minute, done.record), (speed, false));
        assert_eq!(done.score, 70);
    }
}

#[test]
fn what_is_said_at_the_speed_bag_counts_for_the_word_that_it_was() {
    let (_dir, workspace) = world();
    with_bags(&workspace);
    let had = cards(&workspace);
    let bout = at_the_speed_bag(&workspace);
    // The microphone stays on, and one card is there for everything.
    let text: String = workspace
        .connection
        .query_row(
            "SELECT text FROM drill_items WHERE id=?1",
            [&bout.item_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(text.starts_with("la taza. el libro de visitas. un té. "));
    let of = |said: &str, reason: &str, places: &[u32]| {
        let recording = say(&workspace, &bout, said, reason);
        let first = hit(&workspace, &bout, places, &recording, Some(1.5)).unwrap();
        // However often it is asked about, it is the same.
        let again = hit(&workspace, &bout, places, &recording, Some(1.5)).unwrap();
        assert_eq!((again.place, again.score), (first.place, first.score));
        first
    };
    // What was up a moment ago was said, and not what is up now.
    let late = of("La taza.", "accepted", &[1, 0, 2]);
    assert_eq!((late.heard, late.place, late.score), (true, Some(0), 100));
    assert_eq!(late.words, [GymOutcome::Came; 2]);
    // An article alone is none of them, and neither is anything else that somebody says.
    for said in ["la", "Buenas noches"] {
        let other = of(said, "accepted", &[0, 4, 6]);
        assert_eq!((other.heard, other.place), (true, None), "{said}");
        assert_eq!((other.score, other.coins, other.words.len()), (0, 0, 0));
    }
    for (said, reason) in [
        ("", "accepted"),
        ("la silla", "no_speech"),
        ("la sierra", "low_confidence"),
    ] {
        let quiet = of(said, reason, &[6, 4]);
        assert_eq!((quiet.heard, quiet.place), (false, None), "{said}");
    }
    // A recognizer that is not sure of itself is believed if it is the word.
    let sure = of("la silla", "low_confidence", &[6, 4]);
    assert_eq!((sure.heard, sure.place), (true, Some(6)));
    // Whoever says it once more keeps the better of both. Less than half of it could be anything.
    assert_eq!(of("el libro", "accepted", &[1]).place, None);
    assert_eq!(of("el libro de", "accepted", &[1]).score, 75);
    assert_eq!(of("el libro de visitas", "accepted", &[1]).score, 100);
    assert_eq!(of("el libro de", "accepted", &[1]).score, 75);
    for (places, message) in [
        (&[][..], "There is nothing at one of those numbers."),
        (&[10][..], "There is nothing at one of those numbers."),
    ] {
        let recording = say(&workspace, &bout, "la taza", "accepted");
        let refused = hit(&workspace, &bout, places, &recording, None).unwrap_err();
        assert_eq!(refused.message, message);
    }
    let refused = throw(&workspace, &bout, &[0, 1]).unwrap_err();
    assert_eq!(
        refused.message,
        "At the speed bag every word comes by itself."
    );
    let done = finish(&workspace, &bout);
    let scores: Vec<u32> = done.items.iter().map(|item| item.score).collect();
    assert_eq!(scores, [100, 100, 0, 0, 0, 0, 100, 0, 0, 0]);
    // Three were right, and every second one pays.
    assert_eq!((done.score, done.coins), (30, 1));
    assert_eq!(cards(&workspace), had);

    let village = look_around(&workspace).villages.remove(0);
    let bag = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Words,
        &WORDS[..3],
    )
    .unwrap();
    let recording = say(&workspace, &bag, "la taza", "accepted");
    let refused = hit(&workspace, &bag, &[0], &recording, None).unwrap_err();
    assert_eq!(
        refused.message,
        "Words come one by one at the speed bag only."
    );
}

#[test]
fn a_bout_from_before_there_was_one_card_for_all_of_it_is_still_read_right() {
    let (_dir, workspace) = world();
    with_bags(&workspace);
    let before = look_around(&workspace).coin_balance;
    let had = cards(&workspace);
    let bout = at_the_speed_bag(&workspace);
    // Ten words in one go, on a card of their own. The app was closed before anybody counted.
    let db = &workspace.connection;
    db.execute_batch(
        "UPDATE drill_items SET archived=1 WHERE id=(SELECT drill_item_id FROM gym_bouts);
         UPDATE gym_bouts SET drill_item_id=NULL,own_card=0,combos=NULL;
         INSERT INTO drill_items(id,language_id,variety_id,explanation_language,explanation_variety_id,text)
           VALUES('old','spanish','spanish-mexico','english','english-united-states','la taza. el libro de visitas.');
         INSERT INTO gym_combos(bout_id,nth,order_json,drill_item_id,own_card,recording_id,hits_json,words_right,seconds,score,coins)
           SELECT id,0,'[0,1,2,3,4,5,6,7,8,9]','old',1,'before','[100,100,100,100,100,100,100,40,0,0]',14,20.0,74,1 FROM gym_bouts;",
    )
    .unwrap();
    crate::drill::sessions::recover(db).unwrap();
    assert_eq!(look_around(&workspace).coin_balance, before + 1);
    assert_eq!(cards(&workspace), had);
    let done = finish(&workspace, &bout);
    assert_eq!((done.score, done.words_per_minute), (74, Some(42)));
    let scores: Vec<(u32, u32)> = done.items.iter().map(|i| (i.thrown, i.score)).collect();
    assert_eq!(scores[6..], [(1, 100), (1, 40), (1, 0), (1, 0)]);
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
