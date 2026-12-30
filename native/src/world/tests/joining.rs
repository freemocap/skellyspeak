//! The games on two devices of one learner. Whatever was played on one of them is on both once they have heard of each other. It
//! pays once and counts once, also if one has heard of it in the middle of a round.
use super::gossip::{served, told};
use super::lifting::{TOLD, begin, finish, lift, take, take_in, with_gym};
use super::*;
use crate::storage::join::{join, small, small::Part};
use garden::{FinishGardenRoundInput, GardenGame, StartGardenRoundInput, WaterGardenPlantInput};

fn another(dir: &TempDir) -> Store {
    Store::open(&dir.path().join("another.sqlite3")).unwrap()
}

/// One device hears of another by the parts that a sync sends, and somebody looks at the world there.
fn hears(dir: &TempDir, to: &mut Store, from: &Store) {
    let mut parts = vec![Part::Now];
    let weeks = small::weeks_in(&from.connection).unwrap();
    parts.extend(weeks.into_iter().map(Part::Week));
    for part in parts {
        let device = uuid::Uuid::new_v4().to_string();
        let bytes = small::write(from, &part, &device, "Main").unwrap();
        let opened = small::open(&bytes, &dir.path().join(device), &to.config).unwrap();
        join(to, &opened).unwrap();
    }
    look_around(to);
}

/// The coins, and everything that is on record of what was said and of what came of it.
fn on_record(workspace: &Store) -> Vec<String> {
    let mut all = Vec::new();
    for sql in [
        "SELECT 'coins '||COALESCE(SUM(delta),0) FROM currency_ledger",
        "SELECT 'paid '||source_kind||' '||source_id||' '||delta FROM currency_ledger ORDER BY 1",
        "SELECT 'said '||t.id||' '||COALESCE(v.session_id||' '||a.transcript,'for nothing') FROM transcription_attempts t
           LEFT JOIN drill_visits v ON v.id=t.drill_visit_id LEFT JOIN drill_attempts a ON a.transcription_attempt_id=t.id ORDER BY 1",
        "SELECT 'earned '||dimension||' '||source_id FROM effort_awards ORDER BY 1",
        "SELECT 'session '||id||' '||COALESCE(ended_at,'goes on') FROM drill_sessions ORDER BY 1",
        "SELECT 'round '||id||' '||COALESCE(score||' '||coins,'goes on')||' '||purse_paid FROM gym_rounds ORDER BY 1",
        "SELECT 'lift '||f.round_id||' '||l.view||' '||f.nth||' '||f.score||' '||f.coins FROM gym_lifts f JOIN gym_lines l ON l.id=f.line_id ORDER BY 1",
        "SELECT 'line '||view||' '||step||' '||COALESCE(rested_on,'new') FROM gym_lines ORDER BY 1",
        "SELECT 'garden '||id||' '||COALESCE(score||' '||coins||' '||COALESCE(came_off,'-'),'goes on') FROM garden_rounds ORDER BY 1",
        "SELECT 'find '||f.round_id||' '||p.view||' '||f.score||' '||f.coins FROM garden_finds f JOIN garden_plants p ON p.id=f.plant_id ORDER BY 1",
        "SELECT 'plant '||view||' '||step||' '||COALESCE(due_on,'new') FROM garden_plants ORDER BY 1",
        "SELECT 'card '||text FROM drill_items WHERE archived=0 ORDER BY 1",
        "SELECT 'news '||id||' '||times_referenced||' '||args_json FROM world_news_ledger ORDER BY 1",
    ] {
        let mut rows = workspace.connection.prepare(sql).unwrap();
        let rows = rows.query_map([], |r| r.get::<_, String>(0)).unwrap();
        all.extend(rows.map(Result::unwrap));
    }
    all
}

fn coins(workspace: &Store) -> i64 {
    look_around(workspace).coin_balance
}

/// What can be seen in Practice.
fn cards(workspace: &Store) -> Vec<String> {
    let all = on_record(workspace).into_iter();
    all.filter(|one| one.starts_with("card ")).collect()
}

/// They hear of each other once more, and then both have what one alone would have.
fn both_have(dir: &TempDir, one: &mut Store, other: &mut Store, alone: &[String]) {
    hears(dir, other, one);
    assert_eq!(on_record(other), alone, "the one that has heard of it");
    hears(dir, one, other);
    assert_eq!(on_record(one), alone, "the one that it was played on");
}

#[test]
fn a_round_at_the_bar_pays_once_also_if_another_device_hears_of_it_halfway() {
    let (dir, mut here) = world();
    let village = with_gym(&here, &TOLD);
    let mut there = another(&dir);
    hears(&dir, &mut there, &here);
    let before = coins(&here);
    assert_eq!(coins(&there), before);

    let round = begin(&here, &village).unwrap();
    let mut lifted = 0;
    let mut around = |here: &Store, nth: u32| {
        for line in &round.lines {
            let take = take(here, &round, &line.item_id, &line.text, "accepted");
            lifted += lift(here, &round, &line.item_id, nth, &take).unwrap().coins;
        }
    };
    around(&here, 0);
    // Nothing that was said has come yet, so nothing of it can pay there. The round goes on here meanwhile.
    hears(&dir, &mut there, &here);
    assert_eq!(coins(&there), before);
    let takes = "SELECT COUNT(*) FROM transcription_attempts WHERE drill_item_id IS NOT NULL";
    let many = |device: &Store| -> i64 {
        let db = &device.connection;
        db.query_row(takes, [], |r| r.get(0)).unwrap()
    };
    assert_eq!((many(&here), many(&there)), (4, 0));
    hears(&dir, &mut here, &there);
    around(&here, 1);
    around(&here, 2);
    let done = finish(&here, &round);
    assert_eq!((lifted, done.coins), (24, 42));
    assert_eq!(coins(&here), before + 42);
    let alone = on_record(&here);
    both_have(&dir, &mut here, &mut there, &alone);
    assert_eq!(many(&there), 12);
}

#[test]
fn watering_pays_once_also_if_another_device_hears_of_it_halfway() {
    let (dir, mut here) = world();
    let village = found(&here, "oaxaca-valley", None);
    thorns::clear(&here.connection, &village.id, &["garden"]);
    let mut there = another(&dir);
    hears(&dir, &mut there, &here);
    let (before, seen) = (coins(&here), cards(&here));
    let input = StartGardenRoundInput {
        village_id: village.id.clone(),
        game: GardenGame::Watering,
        challenge: Some(40),
        explanation: "english".into(),
        explanation_variety: None,
    };
    let round = garden::start(&here.connection, &here.config, &input).unwrap();
    assert!(round.plants.len() >= 4);
    let water = |here: &Store, plants: &[garden::GardenPlantView]| {
        for plant in plants {
            let card = plant.item_id.as_ref().unwrap();
            let recording = take_in(here, &round.session_id, card, &plant.text, "accepted");
            let input = WaterGardenPlantInput {
                round_id: round.id.clone(),
                plant: plant.id,
                recording_id: recording,
                helped: false,
            };
            let watered = garden::water(&here.connection, &here.config, &input).unwrap();
            assert_eq!((watered.score, watered.coins), (100, 1));
        }
    };
    let (first, rest) = round.plants.split_at(2);
    water(&here, first);
    // Its cards are only there for the round, and nobody would put them away on the other device.
    assert!(cards(&here).len() > seen.len());
    hears(&dir, &mut there, &here);
    assert_eq!((coins(&there), cards(&there)), (before, seen.clone()));
    hears(&dir, &mut here, &there);
    water(&here, rest);
    let input = FinishGardenRoundInput {
        round_id: round.id.clone(),
        freed: 0,
        chain: 0,
        eaten: Vec::new(),
    };
    let done = garden::finish(&here.connection, &here.session_id, &here.config, &input).unwrap();
    // One for each word, and one for each plant that has grown.
    let paid = 2 * round.plants.len() as i64;
    assert_eq!(i64::from(done.coins), paid);
    assert_eq!((coins(&here), cards(&here)), (before + paid, seen));
    let alone = on_record(&here);
    both_have(&dir, &mut here, &mut there, &alone);
}

#[test]
fn a_better_round_is_the_same_piece_of_news_on_every_device() {
    let (dir, mut here) = world();
    let village = with_gym(&here, &TOLD).id;
    let mut there = another(&dir);
    let news = |workspace: &Store| -> Vec<(String, i64, i64)> {
        let sql = "SELECT id,json_extract(args_json,'$.worth'),times_referenced FROM world_news_ledger WHERE event_kind='game_played'";
        let mut rows = workspace.connection.prepare(sql).unwrap();
        let rows = rows.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)));
        rows.unwrap().collect::<rusqlite::Result<_>>().unwrap()
    };
    told(&here, &served(&village, 2));
    hears(&dir, &mut there, &here);
    let [(id, 200, 0)] = &news(&there)[..] else {
        panic!("one round is one piece of news")
    };
    moment();
    told(&here, &served(&village, 5));
    assert_eq!(news(&here), [(id.clone(), 500, 0)]);
    // The device that has heard of the first round only does not bring it back.
    hears(&dir, &mut here, &there);
    assert_eq!(news(&here), [(id.clone(), 500, 0)]);
    hears(&dir, &mut there, &here);
    assert_eq!(news(&there), [(id.clone(), 500, 0)]);
    // Somebody writes about it there, so nobody has to do that here, and a better one comes too late.
    let print = |device: &Store| {
        let weeks = small::weeks_in(&device.connection).unwrap();
        let week = Part::Week(weeks.last().unwrap().clone());
        small::fingerprint(&device.connection, &week).unwrap()
    };
    let before = print(&there);
    board::ledger::mark_referenced(&there.connection, std::slice::from_ref(id)).unwrap();
    assert_ne!(print(&there), before, "that is something to send");
    told(&here, &served(&village, 9));
    hears(&dir, &mut here, &there);
    hears(&dir, &mut there, &here);
    let written = vec![(id.clone(), 500, 1)];
    assert_eq!((news(&here), news(&there)), (written.clone(), written));
}
