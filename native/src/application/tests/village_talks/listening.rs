//! Has many talks with a real AI, for somebody to read. Only what the villagers say is asked for, and what is heard
//! in the learner's answers, so that a talk costs less than half a cent. The learner answers with the phrases that the
//! app offers, or with whatever the visit has for them. How to have some is in
//! tools/test-fixtures/village-talks/README.md.
use super::server::{Mode, Purse, Server};
use super::stage::{Line, SAVE, Stage};
use super::*;
use crate::configuration::Registry;
use crate::model::Difficulty;
use crate::world::overland::{EnterPlaceInput, PlantFlagInput, enter_place, plant_flag};
use crate::world::{OpenNpcConversationResult, VillageNpcView, snapshot, thorns, villagers};
use rusqlite::{OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::atomic::Ordering;

/// More than any talk has. Somebody who is stuck goes on until they are free.
const MOST_LINES: usize = 9;
/// So many times a place is another one, until the scene that is wanted is told there, and then it is somewhere else.
const SEEDS: u32 = 120;
const TRIES: usize = 30;
/// So many places are looked through for somebody.
const PLACES: usize = 700;

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct Visit {
    /// A place on the map. Without one it is the first where somebody like that is met, and speaks the language.
    #[serde(default)]
    at: Option<String>,
    /// Or somewhere in the open, and what it is like there.
    #[serde(default)]
    flag: Option<(f64, f64, String)>,
    /// The role of whoever is talked with, or the place they are at. `guest` is somebody at a table of the café.
    with: String,
    #[serde(default)]
    scene: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    variety: Option<String>,
    #[serde(default = "least")]
    level: Difficulty,
    /// Nobody there is stuck any more.
    #[serde(default)]
    free: bool,
    /// And what they were wondering about is decided. In front of their door that comes before anything else.
    #[serde(default)]
    decided: bool,
    #[serde(default)]
    inside: bool,
    /// The names of phrases, or anything else as it is. After that the learner takes what is offered.
    #[serde(default)]
    says: Vec<String>,
    /// So often the learner answers once the story has been told, because nobody else ends a talk.
    #[serde(default = "one_more")]
    stays: usize,
}

fn one_more() -> usize {
    1
}

fn least() -> Difficulty {
    Difficulty::AbsoluteZero
}

/// What the land is like where a scene is told, in the words of `local-stories.yaml`.
fn wants(config: &Registry, visit: &Visit) -> Vec<String> {
    let stories = config.local_stories();
    let scene = visit.scene.as_deref().unwrap_or_default();
    let arrival = stories.arrivals.iter().find(|one| one.id == scene);
    let sight = stories.sights.iter();
    let sight = sight
        .clone()
        .find(|one| scene == format!("{}-stuck", one.id));
    arrival
        .map(|one| one.at.clone())
        .or_else(|| sight.map(|one| one.at.clone()))
        .unwrap_or_default()
}

/// Everywhere a visit could be: where it says, or in one town after the other, or at everything there is to see.
fn places(config: &Registry, visit: &Visit) -> Vec<Visit> {
    if visit.at.is_some() {
        return vec![visit.clone()];
    }
    if let Some((lat, lon, land)) = &visit.flag {
        // Who is met in the open depends on the spot, so the ones around it are looked at as well.
        let near = |nth: u8| {
            let (up, along) = (f64::from(nth % 6) * 0.4, f64::from(nth / 6) * 0.5);
            Visit {
                flag: Some((lat + up, lon + along, land.clone())),
                ..visit.clone()
            }
        };
        return (0..30).map(near).collect();
    }
    let at = |id: &String| Visit {
        at: Some(id.clone()),
        ..visit.clone()
    };
    if !visit.with.starts_with("sight") {
        // In a town people talk as they talk there.
        let own = |city: &Visit| Visit {
            language: None,
            ..city.clone()
        };
        let cities = config.cities().cities.iter();
        return cities.map(|city| own(&at(&city.id))).take(PLACES).collect();
    }
    let kinds = wants(config, visit);
    let seen = |icon: &Option<String>| {
        let icon = icon.as_ref();
        icon.is_some_and(|icon| kinds.is_empty() || kinds.contains(icon))
    };
    let written = config.written_places().places.iter();
    let chance = config.chance_places().places.iter();
    // The stations of Antarctica are kept with the cities.
    let stations = config.cities().cities.iter();
    let stations = stations.filter(|one| seen(&one.icon)).map(|one| &one.id);
    let written = written.filter(|one| seen(&one.icon)).map(|one| &one.id);
    let chance = chance.filter(|one| seen(&one.icon)).map(|one| &one.id);
    let all = stations.chain(written).chain(chance);
    all.map(at).take(PLACES).collect()
}

fn enters(store: &crate::storage::store::Store, visit: &Visit) -> crate::model::Result<String> {
    let (db, session, config) = (&store.connection, &store.session_id, &store.config);
    let (language_id, variety_id) = (visit.language.clone(), visit.variety.clone());
    if let Some((lat, lon, land)) = visit.flag.clone() {
        let input = PlantFlagInput {
            lat,
            lon,
            land: Some(land),
            high: Some(0.2),
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: Some(1),
            language_id,
            variety_id,
        };
        return Ok(plant_flag(db, session, config, input)?.village_id);
    }
    // A scene that is only told by the sea or in the snow finds it there.
    let wanted = wants(config, visit);
    let has = |what: &str| visit.scene.is_some() && wanted.iter().any(|tag| tag == what);
    let land = [("snow", "snowcap"), ("desert", "desert")];
    let land = land.iter().find(|(tag, _)| has(tag));
    let input = EnterPlaceInput {
        place_id: visit.at.clone().expect("a place or a flag"),
        language_id,
        variety_id,
        template_id: None,
        name: None,
        land: land.map(|(_, land)| (*land).to_owned()),
        coastal: has("coast").then_some(true),
        high: has("mountain").then_some(0.6),
        sea_dx: None,
        sea_dy: None,
        sea_near: None,
        sea_around: None,
        river: has("river").then_some(5),
    };
    Ok(enter_place(db, session, config, input)?.village_id)
}

/// Everything there is open, and nobody is stuck any more.
fn all_open(store: &crate::storage::store::Store, village: &str) -> crate::model::Result<()> {
    let all = "UPDATE village_buildings SET tier=1 WHERE village_id=?1 AND tier=0 AND archetype_id<>'lot'";
    store.connection.execute(all, [village])?;
    thorns::clear(&store.connection, village, &["plaza"]);
    Ok(())
}

/// Everybody has the first of what there was to choose from.
fn all_decided(store: &crate::storage::store::Store, village: &str) -> crate::model::Result<()> {
    let decide = "INSERT OR IGNORE INTO village_wishes(village_id,wish_id,option_id,npc_id,turn_id) SELECT ?1,?2,?3,id,'before' FROM village_npcs WHERE village_id=?1 LIMIT 1";
    for wish in &store.config.stories().wishes {
        let first = wish.options.first().unwrap();
        let decision = params![village, wish.id, first];
        store.connection.execute(decide, decision)?;
    }
    Ok(())
}

/// Whoever sits at a table of the café and has the scene to tell that is wanted. Nobody has written them down yet.
fn guest_at(
    store: &crate::storage::store::Store,
    village: &str,
    visit: &Visit,
) -> crate::model::Result<Option<String>> {
    all_open(store, village)?;
    let (db, config) = (&store.connection, &store.config);
    let world = snapshot::read_world_snapshot(db, &store.session_id, config)?;
    let wanted = visit
        .scene
        .as_deref()
        .map(|id| config.guests().scene(id).unwrap());
    let speaks = |language: &String| {
        let wanted = visit.language.as_ref();
        wanted.is_none_or(|wanted| wanted == language)
    };
    let there = world.villages.iter().filter(|one| one.id == village);
    let mut there = there.filter(|one| speaks(&one.language_id));
    let mut guests = there.next().into_iter().flat_map(|one| &one.npcs);
    let tells = |npc: &&VillageNpcView| {
        npc.guest.is_some() && wanted.is_none_or(|scene| npc.talk.scene == scene.title)
    };
    Ok(guests.find(tells).map(|npc| npc.id.clone()))
}

fn meets(
    store: &crate::storage::store::Store,
    visit: &Visit,
) -> crate::model::Result<OpenNpcConversationResult> {
    let (db, config) = (&store.connection, &store.config);
    let who = "SELECT n.id FROM village_npcs n JOIN villages v ON v.id=n.village_id
         WHERE v.id=?1 AND (?3 IS NULL OR v.language_id=?3) AND (n.role=?2 OR n.slot_id=?2 OR n.template_npc_id=?2)
         ORDER BY n.slot_id LIMIT 1";
    let mut tries = 0;
    for place in places(config, visit) {
        // Nobody has ever been where nothing comes of it.
        db.execute_batch("SAVEPOINT somewhere")?;
        let village = enters(store, &place)?;
        let person = params![village, visit.with, visit.language];
        let npc = match visit.with.as_str() {
            "guest" => guest_at(store, &village, visit)?,
            _ => db.query_row(who, person, |r| r.get(0)).optional()?,
        };
        if let Some(npc) = npc {
            tries += 1;
            if let Some(chat) = talks_there(store, visit, &village, &npc)? {
                db.execute_batch("RELEASE somewhere")?;
                return Ok(chat);
            }
        }
        db.execute_batch("ROLLBACK TO somewhere; RELEASE somewhere")?;
        if tries == TRIES {
            break;
        }
    }
    let scene = visit.scene.as_deref().unwrap_or("anything");
    match tries {
        0 => panic!("nobody is {} there", visit.with),
        _ => panic!("{} tells {scene} at none of {tries} places", visit.with),
    }
}

/// Begins the talk that a visit is for, if somebody there tells its scene.
fn talks_there(
    store: &crate::storage::store::Store,
    visit: &Visit,
    village: &str,
    npc: &str,
) -> crate::model::Result<Option<OpenNpcConversationResult>> {
    let (db, session, config) = (&store.connection, &store.session_id, &store.config);
    if visit.free {
        all_open(store, village)?;
    }
    if visit.decided {
        all_decided(store, village)?;
    }
    for nth in 0..SEEDS {
        if nth > 0 {
            // Real places have seeds from everywhere, and numbers in a row would draw some scenes hardly ever.
            let seed = nth.wrapping_mul(2_654_435_761);
            let another = "UPDATE villages SET seed=?1 WHERE id=?2";
            db.execute(another, params![seed, village])?;
        }
        let level = Some(visit.level.clone());
        let chat = villagers::open_npc_conversation(
            db,
            session,
            config,
            village,
            npc,
            visit.inside,
            level,
        )?;
        let is = scene_of(store, &chat.conversation_id);
        if visit.scene.as_ref().is_none_or(|wanted| *wanted == is) {
            let quiet = "UPDATE conversation_settings SET settings=json_set(settings,'$.readAloud',json('false')) WHERE conversation_id=?1";
            db.execute(quiet, [&chat.conversation_id])?;
            return Ok(Some(chat));
        }
        // Nothing has begun there yet, and it is another place.
        let begun = "DELETE FROM village_visits WHERE conversation_id=?1";
        db.execute(begun, [&chat.conversation_id])?;
    }
    Ok(None)
}

fn scene_of(store: &crate::storage::store::Store, conversation: &str) -> String {
    let read = "SELECT COALESCE(scene_id,'') FROM village_visits WHERE conversation_id=?1";
    let found = store
        .connection
        .query_row(read, [conversation], |r| r.get(0));
    found.unwrap_or_default()
}

async fn has(visit: Visit, purse: Arc<Purse>) -> Value {
    let server = Server::listens(purse).await;
    let dir = tempfile::tempdir().unwrap();
    let app = Application::start(&dir.path().join(SAVE), None);
    server.serves(&app);
    let chat = {
        let mut store = app.lock().unwrap();
        store.prepare_chat().unwrap();
        let route = "UPDATE ai_config SET route='custom',custom_config=json_set(custom_config,'$.baseUrl',?1,'$.bearerAuth',json('false'))";
        store.connection.execute(route, [&server.base]).unwrap();
        meets(&store, &visit).unwrap()
    };
    let client = provider::client().unwrap();
    let stage = Stage {
        app,
        server,
        client,
        chat,
        dir,
    };
    let mut lines = Vec::new();
    let mut stuck = !stage.free();
    let mut stays = visit.stays;
    let mut turn = stage.opens(Mode::Replay).await;
    for nth in 0..=MOST_LINES {
        let (theirs, mut offered, open) = stage.heard(&turn);
        let state = stage.state(&turn);
        lines.push(json!({"villager": theirs, "heard": stage.goes_on(&turn), "state": state}));
        // Whoever has just got free has not had a chance to say so.
        let relief = stuck && !open;
        if theirs.is_none() || nth == MOST_LINES {
            break;
        }
        if relief {
            stuck = false;
            offered = vec!["congratulations".to_owned()];
        } else if !open {
            if stays == 0 {
                break;
            }
            stays -= 1;
        }
        let given = visit.says.get(nth).filter(|_| !relief).cloned();
        let taken = given.or_else(|| offered.get(nth % offered.len().max(1)).cloned());
        let Some(taken) = taken else { break };
        let text = stage.phrase(&taken).unwrap_or(taken.clone());
        lines.push(json!({"learner": text, "phrase": taken}));
        stage.server.turn.store(nth + 1, Ordering::SeqCst);
        let line = Line {
            say: Some(text),
            ..Line::default()
        };
        turn = stage.says(Path::new(""), &line, None).await;
        stage.settles(&turn).await;
    }
    let asked = std::mem::take(&mut *stage.server.asked.lock().unwrap());
    let world = stage.world();
    let village = &world.villages[0];
    let npc = village.npcs.iter().find(|npc| npc.id == stage.chat.npc_id);
    let scene = scene_of(&stage.app.lock().unwrap(), &stage.chat.conversation_id);
    let told = json!({
        "at": village.name, "language": village.language_id, "variety": village.variety_id,
        "who": npc.map(|npc| (&npc.role, &npc.display_name, &npc.romanized_name)), "level": visit.level,
        "scene": scene, "lines": lines, "asked": asked,
    });
    stage.rests().await;
    told
}

/// Has the visits in the file that SKELLY_VISITS names, a few at a time, and writes what was said next to it, one
/// talk on every line. SKELLY_SPEND is what all of it may cost in dollars, with whatever has been spent before.
#[tokio::test(flavor = "multi_thread", worker_threads = 6)]
#[ignore = "asks the local server, which costs half a cent for each talk"]
async fn listens_to_villagers() {
    use std::io::Write;
    let path = PathBuf::from(std::env::var("SKELLY_VISITS").expect("the file with the visits"));
    let limit = std::env::var("SKELLY_SPEND").expect("what it may cost, in dollars");
    let visits: Vec<Visit> =
        serde_yaml_ng::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
    let purse = path.with_file_name("spent.txt");
    let purse = Arc::new(Purse::open(purse, limit.parse().unwrap()));
    let seats = Arc::new(tokio::sync::Semaphore::new(5));
    let mut having = tokio::task::JoinSet::new();
    for (nth, visit) in visits.into_iter().enumerate() {
        let (seats, purse) = (seats.clone(), purse.clone());
        having.spawn(async move {
            let _seat = seats.acquire().await.unwrap();
            (nth, has(visit, purse).await)
        });
    }
    let mut into = std::fs::File::create(path.with_extension("heard.jsonl")).unwrap();
    while let Some(had) = having.join_next().await {
        match had {
            Ok((nth, mut told)) => {
                told["nth"] = json!(nth);
                writeln!(into, "{told}").unwrap();
                println!("{nth}: {} {}", told["at"], told["scene"]);
            }
            Err(why) => println!("a talk went wrong: {why}"),
        }
    }
    println!("${:.4} have been spent", purse.spent());
}
