//! What stands in a town that two devices know, and what was paid for it.
use crate::storage::join::tests::{coins_of, new_device, open_store};
use crate::storage::join::{join, small, small::Part};
use crate::storage::store::Store;
use crate::world::overland::{self, EnterPlaceInput};
use crate::world::{BuildOnLotInput, UpgradeBuildingInput, economy};
use tempfile::TempDir;

const COINS: i64 = 1000;

/// How one device hears of another: by one file, or by the parts that a sync sends, how things stand coming first or last.
#[derive(Clone, Copy, Debug)]
enum By {
    File,
    Parts,
    PartsTurned,
}

#[derive(Clone, Copy)]
enum On {
    Pc,
    Phone,
}

/// Two devices of a learner who has been to Copán, where there are three empty lots.
struct Devices {
    dir: TempDir,
    pc: Store,
    phone: Store,
    village: String,
    lots: Vec<String>,
    by: By,
}

/// Somebody comes to Copán for the first time.
fn enter(store: &Store) -> String {
    let input = EnterPlaceInput {
        place_id: "copan".into(),
        language_id: None,
        variety_id: None,
        template_id: None,
        name: None,
        land: None,
        coastal: Some(false),
        high: None,
        sea_dx: None,
        sea_dy: None,
        sea_near: None,
        sea_around: None,
        river: None,
    };
    overland::enter_place(&store.connection, &store.session_id, &store.config, input)
        .unwrap()
        .village_id
}

impl Devices {
    fn new(by: By) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let pc = open_store(&dir, "pc.sqlite3");
        let village = enter(&pc);
        pc.connection
            .execute(
                "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
                 SELECT 'saved',id,?1,'adjustment','transaction','saved','test' FROM learner",
                [COINS],
            )
            .unwrap();
        // The phone has got the same save.
        let there = dir.path().join("phone.sqlite3");
        pc.connection
            .execute("VACUUM INTO ?1", [there.to_str().unwrap()])
            .unwrap();
        let phone = Store::open(&there).unwrap();
        let lots: Vec<String> = {
            let lots =
                "SELECT slot_id FROM village_buildings WHERE archetype_id='lot' ORDER BY slot_id";
            let mut lots = phone.connection.prepare(lots).unwrap();
            let lots = lots.query_map([], |r| r.get(0)).unwrap();
            lots.collect::<rusqlite::Result<_>>().unwrap()
        };
        assert_eq!(lots.len(), 3);
        Self {
            dir,
            pc,
            village,
            lots,
            by,
            phone,
        }
    }

    fn device(&self, on: On) -> &Store {
        match on {
            On::Pc => &self.pc,
            On::Phone => &self.phone,
        }
    }

    /// Something is built on a lot.
    fn build(&self, on: On, lot: usize, what: &str) {
        moment();
        let store = self.device(on);
        let input = BuildOnLotInput {
            village_id: self.village.clone(),
            slot_id: self.lots[lot].clone(),
            archetype_id: what.into(),
            action_id: uuid::Uuid::new_v4().to_string(),
        };
        let session = &store.session_id;
        economy::build_on_lot(&store.connection, session, &store.config, input).unwrap();
    }

    /// What stands there is improved.
    fn improve(&self, on: On, lot: usize) {
        moment();
        let store = self.device(on);
        let input = UpgradeBuildingInput {
            village_id: self.village.clone(),
            slot_id: self.lots[lot].clone(),
            action_id: uuid::Uuid::new_v4().to_string(),
        };
        let session = &store.session_id;
        economy::upgrade_building(&store.connection, session, &store.config, input).unwrap();
    }

    /// What a device sends now.
    fn sent(&self, by: On) -> Vec<small::Small> {
        let from = self.device(by);
        let weeks = small::weeks_in(&from.connection).unwrap();
        let mut parts = vec![Part::Now];
        parts.extend(weeks.into_iter().map(Part::Week));
        match self.by {
            By::File => parts = vec![Part::Everything],
            By::Parts => {}
            By::PartsTurned => parts.reverse(),
        }
        let parts = parts.iter().map(|part| {
            let device = new_device();
            let bytes = small::write(from, part, &device, "Main").unwrap();
            small::open(&bytes, &self.dir.path().join(device), &from.config).unwrap()
        });
        parts.collect()
    }

    fn hears(&mut self, on: On, sent: &[small::Small]) {
        let store = match on {
            On::Pc => &mut self.pc,
            On::Phone => &mut self.phone,
        };
        for part in sent {
            join(store, part).unwrap();
        }
    }

    /// What stands on the lots of a device, and how many coins were spent.
    fn stands(&self, on: On) -> (Vec<String>, i64) {
        let store = self.device(on);
        let stands = "SELECT archetype_id||' '||tier FROM village_buildings WHERE slot_id=?1";
        let lots = self.lots.iter().map(|lot| {
            let db = &store.connection;
            db.query_row(stands, [lot], |r| r.get(0)).unwrap()
        });
        (lots.collect(), COINS - coins_of(store))
    }

    /// Each hears of what the other had until then, and then the first one hears of the other once more. After that this stands
    /// there on both, and so much was spent.
    fn meet(mut self, stands: [&str; 3], spent: i64) {
        let (from_pc, from_phone) = (self.sent(On::Pc), self.sent(On::Phone));
        self.hears(On::Pc, &from_phone);
        self.hears(On::Phone, &from_pc);
        let expected = (stands.map(str::to_owned).to_vec(), spent);
        assert_eq!(self.stands(On::Pc), expected, "{:?}, on the PC", self.by);
        assert_eq!(
            self.stands(On::Phone),
            expected,
            "{:?}, on the phone",
            self.by
        );
        let once_more = self.sent(On::Phone);
        self.hears(On::Pc, &once_more);
        assert_eq!(self.stands(On::Pc), expected, "{:?}, once more", self.by);
    }
}

/// Lets the clock go on, so that one thing comes after another.
fn moment() {
    std::thread::sleep(std::time::Duration::from_millis(3));
}

#[test]
fn a_lot_never_wins_over_what_was_built_on_it() {
    for by in [By::File, By::Parts] {
        let both = Devices::new(by);
        both.build(On::Pc, 0, "garden");
        both.build(On::Phone, 1, "gym");
        both.meet(["garden 1", "gym 1", "lot 1"], 75 + 90);
    }
}

#[test]
fn what_is_built_on_one_device_is_still_there_after_the_other_has_heard_of_it() {
    let mut both = Devices::new(By::Parts);
    both.build(On::Pc, 0, "garden");
    let from_pc = both.sent(On::Pc);
    both.hears(On::Phone, &from_pc);
    let from_phone = both.sent(On::Phone);
    both.hears(On::Pc, &from_phone);
    let expected = (vec!["garden 1".into(), "lot 1".into(), "lot 1".into()], 75);
    assert_eq!(both.stands(On::Phone), expected);
    assert_eq!(both.stands(On::Pc), expected);
    // Whatever was paid there is known to have been paid in that town.
    let town = "SELECT village_id FROM currency_ledger WHERE reason='building_upgrade'";
    let db = &both.phone.connection;
    let paid: Option<String> = db.query_row(town, [], |r| r.get(0)).unwrap();
    assert_eq!(paid.as_ref(), Some(&both.village));
}

#[test]
fn what_was_built_on_both_is_there_once_and_paid_once() {
    for by in [By::File, By::PartsTurned] {
        let both = Devices::new(by);
        both.build(On::Pc, 0, "garden");
        both.build(On::Phone, 0, "garden");
        both.improve(On::Phone, 0);
        both.improve(On::Pc, 0);
        // Only one of them has made it even better.
        both.improve(On::Phone, 0);
        both.meet(["garden 3", "lot 1", "lot 1"], 75 + 135 + 195);
    }
}

#[test]
fn of_two_different_buildings_one_stays_and_all_that_the_other_has_cost_comes_back() {
    for by in [By::File, By::Parts, By::PartsTurned] {
        let both = Devices::new(by);
        // Of two alike the first one stays.
        both.build(On::Phone, 0, "gym");
        both.build(On::Pc, 0, "home");
        // One that was improved does not go for being like that since later.
        both.build(On::Pc, 1, "garden");
        both.build(On::Phone, 1, "cafe");
        both.improve(On::Phone, 1);
        both.improve(On::Pc, 1);
        both.improve(On::Pc, 1);
        both.meet(["gym 1", "garden 3", "lot 1"], 90 + 75 + 135 + 195);
    }
}

#[test]
fn news_of_a_town_that_both_have_found_by_themselves_are_of_that_town_on_both() {
    let dir = tempfile::tempdir().unwrap();
    let (one, mut other) = (
        open_store(&dir, "one.sqlite3"),
        open_store(&dir, "other.sqlite3"),
    );
    let (theirs, ours) = (enter(&one), enter(&other));
    assert_ne!(theirs, ours);
    // Nothing else has happened there in that week.
    let news = "INSERT INTO world_news_ledger(id,learner_id,event_kind,village_id,npc_id,language_id,summary_key,created_at)
                  SELECT 'news',v.learner_id,'place_freed',v.id,n.id,'spanish','place_freed','2026-12-10T10:00:00.000Z'
                  FROM villages v JOIN village_npcs n ON n.village_id=v.id AND n.template_npc_id='guide'";
    assert_eq!(one.connection.execute(news, []).unwrap(), 1);
    let week = Part::Week("2026-12-07".into());
    let bytes = small::write(&one, &week, &new_device(), "Main").unwrap();
    let sent = small::open(&bytes, &dir.path().join("sent"), &one.config).unwrap();
    join(&mut other, &sent).unwrap();
    let whose = "SELECT l.village_id,n.template_npc_id FROM world_news_ledger l JOIN village_npcs n ON n.id=l.npc_id AND n.village_id=l.village_id";
    let whose = other
        .connection
        .query_row(whose, [], |r| Ok((r.get(0)?, r.get(1)?)));
    assert_eq!(whose.unwrap(), (ours, "guide".to_owned()));
}

#[test]
fn level_ups_travel_in_the_now_part() {
    let dir = tempfile::tempdir().unwrap();
    let one = open_store(&dir, "one.sqlite3");
    let mut other = open_store(&dir, "other.sqlite3");
    one.connection
        .execute(
            "INSERT INTO skill_level_events(id,learner_id,language_id,policy_id,kind,skill_id,from_level,to_level,claimed)
             SELECT 'lvl-1',id,'spanish','p1','language_level','',0,1,0 FROM learner",
            [],
        )
        .unwrap();
    let bytes = small::write(&one, &Part::Now, &new_device(), "Main").unwrap();
    let sent = small::open(&bytes, &dir.path().join("now"), &one.config).unwrap();
    join(&mut other, &sent).unwrap();
    let count: i64 = other
        .connection
        .query_row(
            "SELECT COUNT(*) FROM skill_level_events WHERE id='lvl-1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
}

#[test]
fn board_posts_of_a_town_found_on_both_remap_village_and_npc_ids() {
    let dir = tempfile::tempdir().unwrap();
    let one = open_store(&dir, "one.sqlite3");
    let mut other = open_store(&dir, "other.sqlite3");
    let (theirs, ours) = (enter(&one), enter(&other));
    assert_ne!(theirs, ours);
    one.connection
        .execute(
            "INSERT INTO board_threads(id,learner_id,author_kind,author_npc_id,author_name,village_id,village_name,language_id,variety_id,topic_tag,body,created_day,created_at,archived)
             SELECT 'thr-1',v.learner_id,'npc',n.id,n.display_name,v.id,v.name,'spanish','spanish-mexico','daily','Hola','20261210','2026-12-10T10:00:00.000Z',0
             FROM villages v JOIN village_npcs n ON n.village_id=v.id AND n.template_npc_id='guide'",
            [],
        )
        .unwrap();
    let week = Part::Week("2026-12-07".into());
    let bytes = small::write(&one, &week, &new_device(), "Main").unwrap();
    let sent = small::open(&bytes, &dir.path().join("week"), &one.config).unwrap();
    join(&mut other, &sent).unwrap();
    let mapped: (Option<String>, String) = other
        .connection
        .query_row(
            "SELECT t.village_id, n.template_npc_id
             FROM board_threads t
             JOIN village_npcs n ON n.id=t.author_npc_id AND n.village_id=t.village_id
             WHERE t.id='thr-1'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(mapped, (Some(ours), "guide".to_owned()));
}

#[test]
fn a_lot_with_a_ledger_build_recovers_its_building_on_join() {
    let mut both = Devices::new(By::File);
    both.build(On::Pc, 0, "garden");
    // Simulate a 5.9.0 save where the lot overwrote the building while the ledger kept the spend.
    both.pc
        .connection
        .execute(
            "UPDATE village_buildings SET archetype_id='lot', tier=1 WHERE village_id=?1 AND slot_id=?2",
            rusqlite::params![both.village, both.lots[0]],
        )
        .unwrap();
    let from_pc = both.sent(On::Pc);
    both.hears(On::Phone, &from_pc);
    assert_eq!(
        both.stands(On::Phone).0,
        vec![
            "garden 1".to_owned(),
            "lot 1".to_owned(),
            "lot 1".to_owned()
        ]
    );
}

#[test]
fn a_villager_whose_building_lost_a_lot_conflict_leaves_the_town() {
    let mut both = Devices::new(By::File);
    // Lot 0: gym (no villager) beats home (home-neighbor must leave).
    both.build(On::Phone, 0, "gym");
    both.build(On::Pc, 0, "home");
    // Lot 1: cafe (barista) beats garden (gardener must leave).
    both.build(On::Phone, 1, "cafe");
    both.build(On::Pc, 1, "garden");
    let from_pc = both.sent(On::Pc);
    let from_phone = both.sent(On::Phone);
    both.hears(On::Pc, &from_phone);
    both.hears(On::Phone, &from_pc);
    for on in [On::Pc, On::Phone] {
        let db = &both.device(on).connection;
        let on_gym_lot: i64 = db
            .query_row(
                "SELECT COUNT(*) FROM village_npcs WHERE village_id=?1 AND slot_id=?2 AND role<>'guest'",
                rusqlite::params![both.village, both.lots[0]],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(on_gym_lot, 0);
        let on_cafe_lot: Vec<String> = db
            .prepare(
                "SELECT template_npc_id FROM village_npcs WHERE village_id=?1 AND slot_id=?2 AND role<>'guest'",
            )
            .unwrap()
            .query_map(rusqlite::params![both.village, both.lots[1]], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(on_cafe_lot, vec!["barista".to_owned()]);
    }
}

#[test]
fn multilingual_npc_contacts_survive_join_across_devices() {
    let dir = tempfile::tempdir().unwrap();
    let pc = open_store(&dir, "pc-multi.sqlite3");
    let mut phone = open_store(&dir, "phone-multi.sqlite3");
    // Find a bundled city with 2+ open languages.
    let (city_id, lang_a, lang_b) = pc
        .config
        .cities()
        .cities
        .iter()
        .find_map(|city| {
            let mut open = Vec::new();
            for t in pc.config.tongues().heard_at(city.lat, city.lon) {
                if let Some(lang) = crate::world::board::translators::tongue_code_to_language_id(
                    &pc.config, &t.code,
                ) && pc.config.world_regions().open(lang)
                    && !open.contains(&lang.to_owned())
                {
                    open.push(lang.to_owned());
                }
            }
            (open.len() >= 2).then(|| (city.id.clone(), open[0].clone(), open[1].clone()))
        })
        .expect("bundled cities include a multilingual overlap city");

    let enter_multi = |store: &Store| {
        overland::enter_place(
            &store.connection,
            &store.session_id,
            &store.config,
            EnterPlaceInput {
                place_id: city_id.clone(),
                language_id: Some(lang_a.clone()),
                variety_id: None,
                template_id: None,
                name: None,
                land: None,
                coastal: None,
                high: None,
                sea_dx: None,
                sea_dy: None,
                sea_near: None,
                sea_around: None,
                river: None,
            },
        )
        .unwrap()
    };
    let pc_entered = enter_multi(&pc);
    let guide_id = pc_entered
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == pc_entered.village_id)
        .unwrap()
        .npcs
        .iter()
        .find(|n| n.template_npc_id == "guide")
        .unwrap()
        .id
        .clone();

    // Talk to the guide in BOTH languages on PC.
    crate::world::villagers::open_npc_conversation_with_options(
        &pc.connection,
        &pc.session_id,
        &pc.config,
        &pc_entered.village_id,
        &guide_id,
        false,
        None,
        false,
        Some(&lang_a),
    )
    .unwrap();
    crate::world::villagers::open_npc_conversation_with_options(
        &pc.connection,
        &pc.session_id,
        &pc.config,
        &pc_entered.village_id,
        &guide_id,
        false,
        None,
        false,
        Some(&lang_b),
    )
    .unwrap();

    // Export full compact save from PC and join into Phone (which has also entered the same city).
    let _phone_entered = enter_multi(&phone);
    let device = new_device();
    let bytes = small::write(&pc, &Part::Everything, &device, "PC").unwrap();
    let theirs = small::open(&bytes, &dir.path().join("pc-multi.skelly"), &pc.config).unwrap();
    join(&mut phone, &theirs).unwrap();

    let joined_langs: Vec<String> = phone
        .connection
        .prepare(
            "SELECT nc.language_id FROM village_npc_contacts nc
             JOIN village_npcs n ON n.id=nc.npc_id
             WHERE n.template_npc_id='guide'
             ORDER BY nc.language_id",
        )
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let mut expected = vec![lang_a, lang_b];
    expected.sort();
    assert_eq!(joined_langs, expected);
}
