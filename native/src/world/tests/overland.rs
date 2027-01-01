use super::*;
use crate::world::{
    BuildOnLotInput, WorldPlaceKind, WorldSnapshot, economy,
    overland::{
        EnterPlaceInput, EnterPlaceResult, OverlandPlaceView, OverlandTold, PlantFlagInput,
        choose_open_language, enter_place, everywhere, plant_flag, resolve_place, set_ring_pace,
        settle_at,
    },
};

pub(super) fn enter(
    workspace: &Store,
    place_id: &str,
    land: Option<&str>,
    coastal: Option<bool>,
) -> EnterPlaceResult {
    enter_place(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        EnterPlaceInput {
            place_id: place_id.into(),
            language_id: None,
            variety_id: None,
            template_id: None,
            name: None,
            land: land.map(str::to_owned),
            coastal,
            high: None,
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            sea_around: None,
            river: None,
        },
    )
    .unwrap()
}

#[test]
fn enter_place_creates_village_with_layout_by_land_and_reuses_existing_row() {
    let (_dir, workspace) = world();

    let first = enter(&workspace, "copan", None, Some(false));
    let copan = first
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == first.village_id)
        .unwrap();
    assert_eq!(copan.region_id, "copan");
    assert_eq!(copan.template_id, "cozy-crossroads");
    assert_eq!(copan.kind, "village");
    assert!(copan.seed > 0);
    assert_eq!(copan.language_id, "spanish");
    assert_eq!(copan.time_zone, "Etc/GMT+6");
    assert!(!copan.npcs.is_empty());

    let copan_spot = first
        .snapshot
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    assert!(copan_spot.heart);
    assert_eq!(copan_spot.status, "caught");
    assert_eq!(
        copan_spot.village_id.as_deref(),
        Some(first.village_id.as_str())
    );

    // Entering the same place again activates the existing row without duplicating.
    let again = enter(&workspace, "copan", None, Some(false));
    assert_eq!(again.village_id, first.village_id);
    assert_eq!(again.snapshot.villages.len(), 1);

    // Coastal place uses harbor-market.
    let coast = enter(&workspace, "livingston", None, Some(true));
    let livingston = coast
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == coast.village_id)
        .unwrap();
    assert_eq!(livingston.template_id, "harbor-market");
    assert_eq!(livingston.language_id, "spanish");

    // Mountain sight uses sight-clearing and kind="sight".
    let peak = enter(&workspace, "bus", Some("mountains"), Some(false));
    let sight = peak
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == peak.village_id)
        .unwrap();
    assert_eq!(sight.template_id, "sight-clearing");
    assert_eq!(sight.kind, "sight");
    assert_eq!(sight.npcs.len(), 2);

    // Chance-settled place also works cleanly.
    let chance_id = workspace.config.chance_places().places[0].id.clone();
    let chance = enter(&workspace, &chance_id, None, None);
    assert!(
        chance
            .snapshot
            .villages
            .iter()
            .any(|v| v.region_id == chance_id)
    );
}

#[test]
fn at_the_pole_somebody_speaks_whatever_the_visitor_does() {
    let (_dir, workspace) = world();
    let places = everywhere(&workspace.config);
    let find = |id: &str| places.iter().find(|place| place.id == id).unwrap();
    assert!(find("city-paris").capital && !find("city-new-york").capital);
    let pole = find("station-south-pole");
    assert_eq!(
        (pole.kind, pole.icon.as_deref(), pole.people),
        (WorldPlaceKind::Sight, Some("pole"), None)
    );
    // Everywhere else in Antarctica people speak what they brought along.
    let spoken = |id: &str, preferred: &str| {
        let place = resolve_place(&workspace.config, id).unwrap();
        choose_open_language(&workspace.config, &place, Some(preferred)).0
    };
    assert_eq!(spoken("station-south-pole", "arabic"), "arabic");
    assert_eq!(spoken("station-south-pole", "hindi"), "hindi");
    assert_eq!(spoken("station-concordia", "arabic"), "french");
    assert_eq!(spoken("station-esperanza", "arabic"), "spanish");
}

#[test]
fn people_talk_another_language_only_as_long_as_nobody_has_been_answered() {
    let (_dir, workspace) = world();
    let there = |language: &str| {
        let input = serde_json::json!({ "placeId": "city-tehran", "languageId": language });
        let entered = enter_place(
            &workspace.connection,
            &workspace.session_id,
            &workspace.config,
            serde_json::from_value(input).unwrap(),
        )
        .unwrap();
        village_of(&entered.snapshot, &entered.village_id)
    };
    let names = |village: &VillageView| -> Vec<String> {
        let people = village.npcs.iter();
        people.map(|npc| npc.display_name.clone()).collect()
    };
    let before = there("spanish");
    assert_eq!(before.language_id, "spanish");
    // Somebody has greeted the learner, who went away without a word.
    let greeted = |village: &VillageView| {
        let chat = talk(&workspace, &village.id, &village.npcs[0].id).conversation_id;
        let opening = "INSERT INTO conversation_openings(conversation_id,opening) VALUES(?1,'{}')";
        workspace.connection.execute(opening, [&chat]).unwrap();
        chat
    };
    let first = greeted(&before);

    let after = there("urdu");
    assert_eq!(
        (after.id.as_str(), after.seed),
        (before.id.as_str(), before.seed)
    );
    assert_eq!(after.language_id, "urdu");
    assert_eq!(after.npcs.len(), before.npcs.len());
    assert!(after.npcs.iter().all(|npc| npc.contact_id.is_none()));
    assert!(
        names(&after)
            .iter()
            .all(|name| !names(&before).contains(name))
    );
    let second = greeted(&after);
    assert_ne!(first, second);

    answer_with(&workspace, &second, "answered", "سلام");
    let kept = there("spanish");
    assert_eq!(kept.language_id, "urdu");
    assert_eq!(names(&kept), names(&after));
}

#[test]
fn opening_the_square_frees_the_place_and_expands_sight() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let caught_before = entered
        .snapshot
        .overland
        .places
        .iter()
        .filter(|p| p.status == "caught")
        .count();

    thorns::clear(&workspace.connection, &entered.village_id, &["plaza"]);
    let after = look_around(&workspace);

    let copan = after
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    assert!(copan.free);
    assert_eq!(copan.status, "free");
    assert!((copan.reach_km - ring::REACH_VILLAGE_KM).abs() < 1e-6);

    let caught_after = after
        .overland
        .places
        .iter()
        .filter(|p| p.status == "caught")
        .count();
    assert!(
        caught_after > caught_before,
        "freeing Copán (180 km reach) should reveal nearby places ({caught_before} -> {caught_after})"
    );
    assert_eq!(after.overland.rings.len(), 1);
    assert_eq!(after.overland.rings[0].heart_id, "copan");
}

fn village_of(snapshot: &WorldSnapshot, id: &str) -> VillageView {
    let mut villages = snapshot.villages.iter();
    villages.find(|village| village.id == id).unwrap().clone()
}

/// Talks with somebody until they are free, and on to what they say about that, which is what comes back.
fn free(workspace: &Store, village: &VillageView, npc: &str) -> (Coming, String) {
    let chat = talk(workspace, &village.id, npc);
    for nth in 0.. {
        let now = village_of(&look_around(workspace), &village.id);
        if now.npcs.iter().any(|one| one.id == npc && one.free) {
            break;
        }
        let turn = format!("{}-{nth}", chat.conversation_id);
        exchange(workspace, &chat, &turn, "Hola", "");
        effort(
            workspace,
            &chat.conversation_id,
            "partner_understood",
            &turn,
        );
        moment();
    }
    let turn = format!("{}-free", chat.conversation_id);
    let coming = exchange(workspace, &chat, &turn, "Hola", "");
    look_around(workspace);
    (coming, turn)
}

/// How somebody who has been freed begins to tell about a friend.
const ELSEWHERE: &str = "somebody you know elsewhere";

/// What a message of theirs is for.
fn purpose(workspace: &Store, coming: &Coming) -> String {
    assert!(matches!(coming.cue, Cue::Say(_)), "{:?}", coming.cue);
    coming.ending(workspace)
}

/// In Riyadh the guide once began with “Do you want red, blue or green?”, for he had been told to say it in six words
/// and kept the question. Now he is given the words, and they name what it is about.
#[test]
fn whoever_starts_from_zero_is_told_what_the_first_talk_in_a_town_is_about() {
    let (_dir, workspace) = world();
    let content = workspace.config.conversation_prompt();
    let entered = enter(&workspace, "city-riyadh", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    let chat = talk(&workspace, &village.id, &role(&village, "guide").id);
    let coming = beginning(&workspace, &chat);
    let arrival = workspace
        .config
        .local_stories()
        .arrivals
        .iter()
        .find(|arrival| arrival.title == role(&village, "guide").talk.scene)
        .unwrap();
    let first = &arrival.beats[0];
    assert_eq!(coming.cue, Cue::Say(first.into()));
    let told = |level| {
        coming
            .visit
            .ending(content, "Arabic (Levantine)", &level)
            .unwrap()
    };
    let zero = told(Difficulty::AbsoluteZero);
    let short = &content.visit.in_short;
    assert!(zero.contains(&format!(
        "{} {}\n> {}",
        short.begins, short.whole, first.short
    )));
    assert!(!zero.contains(&first.say));
    // Beginner+ uses the place-grounded organic opener instead of forcing the first-words `short` script.
    let beginner = told(Difficulty::Beginner);
    assert!(!beginner.contains(&short.least));
    assert!(beginner.contains("Start a genuine, lively neighborly conversation"));
}

/// In Prague she was “A clockkeeper who dusts the skeleton on the clock (runs the village's welcome center)”. Asked for her
/// work she had no first words for that, and gave her name instead, again and again. She does what the learner is shown.
#[test]
fn whoever_runs_a_welcome_center_has_no_second_job() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "city-prague", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    let guide = role(&village, "guide").id.clone();
    let chat = talk(&workspace, &village.id, &guide);
    let db = &workspace.connection;
    let does = || -> String {
        let job = "SELECT json_extract(p.details,'$.occupation') FROM personas p
             JOIN contacts c ON c.persona_id=p.id WHERE c.id=?1";
        db.query_row(job, [&chat.contact_id], |r| r.get(0)).unwrap()
    };
    let templates = workspace.config.village_templates();
    let job = templates.villager("guide").unwrap().occupation.clone();
    assert_eq!(does(), job);

    // Whoever has been talked with keeps who they are. In a save from before that is both, until they are met again.
    exchange(&workspace, &chat, "one", "Hola", "");
    let was = |job: &str| {
        let write = "UPDATE personas SET details=json_set(details,'$.occupation',?1)
             WHERE id=(SELECT persona_id FROM contacts WHERE id=?2)";
        db.execute(write, [job, &chat.contact_id]).unwrap();
        talk(&workspace, &village.id, &guide);
        does()
    };
    assert_eq!(
        was("A clockkeeper (runs the village's welcome center)"),
        job
    );
    // What the learner has written about somebody stays.
    assert_eq!(was("Makes maps (and tea)"), "Makes maps (and tea)");
}

/// What is written in the language of a place says what the AI would be told to say, and is there at once.
#[test]
fn whoever_starts_from_zero_hears_a_written_first_line_wherever_there_is_one() {
    let (_dir, workspace) = world();
    let config = &workspace.config;
    let mut heard = 0;
    for place in [
        "copan",
        "suchitoto",
        "livingston",
        "city-riyadh",
        "city-madrid",
        "city-lima",
    ] {
        let entered = enter(&workspace, place, None, Some(false));
        let village = village_of(&entered.snapshot, &entered.village_id);
        for npc in &village.npcs {
            let mut thorns = config
                .stories()
                .villagers
                .iter()
                .flat_map(|story| &story.thorns);
            let scene = thorns.find(|scene| scene.title == npc.talk.scene);
            let written = scene.and_then(|scene| {
                let book = config.phrasebook();
                book.opener(&village.language_id, &village.variety_id, &scene.id)
            });
            assert_eq!(npc.talk.first_line.as_ref(), written.map(|line| &line.text));
            heard += usize::from(written.is_some());
        }
    }
    assert!(heard > 0);
}

#[test]
fn everybody_stays_who_they_are_when_somebody_has_been_talked_with() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "city-madrid", None, Some(false));
    let people = |village: &VillageView| -> Vec<(String, String)> {
        let npcs = village.npcs.iter();
        npcs.map(|npc| (npc.template_npc_id.clone(), npc.display_name.clone()))
            .collect()
    };
    let village = village_of(&entered.snapshot, &entered.village_id);
    let before = people(&village);
    // The guide talks about the neighbors, who have to be there afterward.
    for (nth, npc) in village.npcs.iter().enumerate() {
        let chat = talk(&workspace, &village.id, &npc.id);
        exchange(&workspace, &chat, &format!("t-{nth}"), "Hola", "");
        let now = village_of(&look_around(&workspace), &village.id);
        assert_eq!(people(&now), before, "after {}", npc.display_name);
    }
}

/// In which language something was told, and which one is spoken in a village.
fn spoken_in(told: &OverlandTold) -> (Option<&str>, Option<&str>) {
    (told.language_id.as_deref(), told.variety_id.as_deref())
}
fn speaks(village: &VillageView) -> (Option<&str>, Option<&str>) {
    (Some(&village.language_id), Some(&village.variety_id))
}

/// It is a line to learn from, so whoever reads it has to know that. Nothing is left here of the talks in which it was said.
#[test]
fn what_was_told_says_in_which_language() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    for (place, town) in [("suchitoto", "Copán"), ("valladolid", "Atlantis")] {
        let mark =
            "INSERT INTO place_marks(learner_id,place_id,kind,heart,told_by,told_where,told_text)
             VALUES(?1,?2,'told',0,'Inés',?3,'Saluda a mi amiga.')";
        let of = rusqlite::params![learner, place, town];
        workspace.connection.execute(mark, of).unwrap();
    }
    let places = look_around(&workspace).overland.places;
    let told = |id: &str| {
        let place = places.iter().find(|place| place.id == id).unwrap();
        place.told.as_ref().unwrap()
    };
    assert_eq!(spoken_in(told("suchitoto")), speaks(&village));
    assert_eq!(spoken_in(told("valladolid")), (None, None));
}

#[test]
fn whoever_is_freed_first_has_a_friend_elsewhere_who_knows_about_it() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    // The guide knows nobody elsewhere, and says goodbye without another place in it.
    let guide = role(&village, "guide");
    let chat = talk(&workspace, &village.id, &guide.id);
    let replies = workspace.config.behavioral_shaping().visits.guide_replies;
    let mut last = None;
    for nth in 1..=replies {
        last = Some(exchange(
            &workspace,
            &chat,
            &format!("guide-{nth}"),
            "Hola",
            "",
        ));
    }
    assert!(!purpose(&workspace, &last.unwrap()).contains(ELSEWHERE));
    let told = |snapshot: &WorldSnapshot| -> Vec<OverlandPlaceView> {
        let places = snapshot.overland.places.iter();
        places
            .filter(|place| place.told.is_some())
            .cloned()
            .collect()
    };
    assert!(told(&look_around(&workspace)).is_empty());

    let neighbor = role(&village, "greeter-neighbor");
    let (coming, turn) = free(&workspace, &village, &neighbor.id);
    let says = purpose(&workspace, &coming);
    let places = told(&look_around(&workspace));
    assert_eq!(places.len(), 1);
    let place = &places[0];
    assert!(says.contains(ELSEWHERE), "{says}");
    assert!(
        says.contains(&place.name) && !place.name.is_empty(),
        "{says}"
    );
    assert_eq!(
        place.kind, "sight",
        "from a town one is sent to see something"
    );
    let mark = place.told.as_ref().unwrap();
    assert_eq!(
        (mark.by.as_str(), mark.where_name.as_str()),
        (neighbor.display_name.as_str(), "Copán")
    );
    assert_eq!(mark.turn_id.as_deref(), Some(turn.as_str()));
    assert_eq!(spoken_in(mark), speaks(&village));

    // One friend is enough for one place, however many are freed there.
    let shopkeeper = role(&village, "shopkeeper");
    let (coming, _) = free(&workspace, &village, &shopkeeper.id);
    assert!(!purpose(&workspace, &coming).contains(ELSEWHERE));
    assert_eq!(told(&look_around(&workspace)).len(), 1);

    // Whoever is met there first knows who has sent the learner.
    let there = enter(&workspace, &place.id, None, Some(false));
    let there = village_of(&there.snapshot, &there.village_id);
    let greeted = |npc: &VillageNpcView| {
        let chat = talk(&workspace, &there.id, &npc.id);
        let facts = beginning(&workspace, &chat).facts.join("\n");
        facts.contains(&format!(
            "{} from Copán has told the learner about you",
            neighbor.display_name
        ))
    };
    let known: Vec<bool> = there.npcs.iter().map(greeted).collect();
    assert_eq!(known.iter().filter(|known| **known).count(), 1);
}

#[test]
fn a_town_that_somebody_has_told_about_begins_with_their_greetings() {
    let (_dir, workspace) = world();
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO place_marks(learner_id,place_id,kind,heart,told_by,told_where,told_text)
             VALUES(?1,'suchitoto','told',0,'Inés','Copán','Saluda a mi amiga.')",
            [&learner],
        )
        .unwrap();
    let entered = enter(&workspace, "suchitoto", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    let guide = role(&village, "guide");
    assert_eq!(guide.talk.scene, "{name} knows who has sent you.");
    let chat = talk(&workspace, &village.id, &guide.id);
    let topic: String = workspace
        .connection
        .query_row(
            "SELECT settings FROM conversation_settings WHERE conversation_id=?1",
            [&chat.conversation_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(topic.contains("Inés from Copán is "), "{topic}");
    assert!(!topic.contains("{tie}") && !topic.contains("{village}"));
}

#[test]
fn two_people_at_something_to_see_each_have_a_story_that_belongs_there() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "w73-45", None, Some(false));
    let village = village_of(&entered.snapshot, &entered.village_id);
    assert_eq!(village.name, "Canyon de Chelly National Monument");
    let stories = workspace.config.local_stories();
    let titles: Vec<&str> = village
        .npcs
        .iter()
        .map(|npc| npc.talk.scene.as_str())
        .collect();
    let icon = resolve_place(&workspace.config, "w73-45")
        .unwrap()
        .icon
        .unwrap();
    let story = |title: &str| {
        stories
            .sights
            .iter()
            .find(|story| story.title == title)
            .unwrap()
    };
    assert_ne!(titles[0], titles[1]);
    for title in &titles {
        assert!(story(title).at.contains(&icon), "{title} at {icon}");
    }
    let first = village.npcs[0].clone();
    let (coming, _) = free(&workspace, &village, &first.id);
    // It ends with what they have been waiting to do, and nobody opens a shop there.
    let says = purpose(&workspace, &coming);
    assert!(says.contains(story(titles[0]).free.as_str()), "{says}");
    assert!(!says.contains("your place is open again"));
    assert!(
        coming
            .visit
            .facts
            .iter()
            .any(|fact| fact.contains(story(titles[0]).seen.as_str()))
    );

    // The other one still has their own story, and whoever was freed has something new to say.
    wait(&workspace, 60 * 24);
    let village = village_of(&look_around(&workspace), &village.id);
    assert_eq!(village.npcs[1].talk.scene, titles[1]);
    assert_eq!(
        village.npcs[0].talk.scene,
        "{name} is glad to see you again."
    );
    let chat = talk(&workspace, &village.id, &first.id);
    // Their visits are whole after as many replies as there is something to say, and then it goes on with something else.
    let later = &story(titles[0]).later;
    let again = village_of(&look_around(&workspace), &village.id);
    assert_eq!(again.npcs[0].talk.replies, Some(later.len() as u32 - 1));
    let mut last = None;
    for nth in 1..later.len() {
        last = Some(exchange(
            &workspace,
            &chat,
            &format!("again-{nth}"),
            "Hola",
            "",
        ));
    }
    let last_turn = last.unwrap();
    // Sight beat tracking remains intact on the cue for AbsoluteZero while Beginner+ follows the live thread.
    assert!(
        last_turn
            .cue
            .line()
            .unwrap()
            .say
            .contains(&later.last().unwrap().say)
    );
    assert!(purpose(&workspace, &last_turn).contains("keep a real, natural conversation going"));
}

#[test]
fn overland_villages_vary_residents_and_ground_conversations_in_place_facts() {
    let (_dir, workspace) = world();
    let mut guides = std::collections::BTreeSet::new();
    let mut scenes = std::collections::BTreeSet::new();
    for place_id in ["copan", "suchitoto", "la-esperanza", "livingston", "flores"] {
        let entered = enter(&workspace, place_id, None, Some(false));
        let village = entered
            .snapshot
            .villages
            .iter()
            .find(|v| v.id == entered.village_id)
            .unwrap();
        let names: std::collections::BTreeSet<_> = village
            .npcs
            .iter()
            .map(|npc| npc.display_name.as_str())
            .collect();
        assert_eq!(
            names.len(),
            village.npcs.len(),
            "{place_id} should have distinct villager names"
        );
        let guide = role(village, "guide");
        guides.insert(guide.display_name.clone());
        // Something else is going on at every place that one comes to.
        assert_ne!(guide.talk.scene, "{name} has never met a skeleton.");
        let chat = talk(&workspace, &village.id, &guide.id);
        exchange(&workspace, &chat, &format!("t-{place_id}"), "Hola", "");
        assert!(
            scenes.insert(guide.talk.scene.clone()),
            "{place_id}: {}",
            guide.talk.scene
        );
        assert_eq!(
            guide.talk.first_line, None,
            "{place_id} should generate a fresh AI opening instead of a canned opener"
        );
    }
    assert!(
        guides.len() >= 3,
        "overland villages should not all put the same resident at the front: {guides:?}"
    );

    // Suchitoto's conversation facts carry its local craft, and what one has around there.
    let world_snap = look_around(&workspace);
    let suchitoto = world_snap
        .villages
        .iter()
        .find(|v| v.region_id == "suchitoto")
        .unwrap();
    let guide = role(suchitoto, "guide");
    let chat = talk(&workspace, &suchitoto.id, &guide.id);
    let visit = beginning(&workspace, &chat);
    let joined = visit.facts.join("\n");
    assert!(
        joined.contains("Suchitoto is known for blue dye."),
        "expected known_for in facts, got:\n{joined}"
    );
    // The map's words for who lives there are no fact about the guide, whose scene says who they are.
    assert!(!joined.contains("a dyer with blue hands"), "{joined}");
    let area = workspace.config.areas().of(13.9, -89.0).unwrap();
    assert!(
        area.typical.iter().any(|one| joined.contains(one)),
        "{joined}"
    );

    // Gazetteer-enriched chance places get their real town/POI names and distilled Wikipedia facts.
    let choapas = enter(&workspace, "w58-65", None, Some(false));
    let choapas_village = choapas
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == choapas.village_id)
        .unwrap();
    assert_eq!(choapas_village.name, "Las Choapas");
    let choapas_guide = role(choapas_village, "guide");
    assert!(scenes.insert(choapas_guide.talk.scene.clone()));
    assert_eq!(choapas_guide.talk.first_line, None);
    let choapas_chat = talk(&workspace, &choapas_village.id, &choapas_guide.id);
    let choapas_facts = beginning(&workspace, &choapas_chat).facts.join("\n");
    assert!(
        choapas_facts.contains("Las Choapas is known for "),
        "expected real gazetteer known_for in facts, got:\n{choapas_facts}"
    );

    // Gazetteer-enriched wilderness sights also pull real national monuments / POIs and open in English.
    let canyon = enter(&workspace, "w73-45", None, Some(false));
    let canyon_village = canyon
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == canyon.village_id)
        .unwrap();
    assert_eq!(canyon_village.name, "Canyon de Chelly National Monument");
    assert_eq!(canyon_village.language_id, "english");
    assert_eq!(canyon_village.kind, "sight");

    // Unenriched chance places still get deterministic terrain-based local flavor without "in Village."
    let unenriched_id = workspace
        .config
        .chance_places()
        .places
        .iter()
        .find(|p| workspace.config.place_gazetteer().get(&p.id).is_none())
        .unwrap()
        .id
        .clone();
    let chance = enter(&workspace, &unenriched_id, None, Some(false));
    let chance_village = chance
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == chance.village_id)
        .unwrap();
    let chance_guide = role(chance_village, "guide");
    let chance_chat = talk(&workspace, &chance_village.id, &chance_guide.id);
    let chance_facts = beginning(&workspace, &chance_chat).facts.join("\n");
    assert!(
        chance_facts.contains("This village is known for "),
        "expected fallback chance place flavor in facts, got:\n{chance_facts}"
    );
    assert!(
        !chance_facts.contains("in Village."),
        "generic fallback name should read as 'this village', got:\n{chance_facts}"
    );
}

#[test]
fn overland_stuck_villagers_avoid_repeating_scenes_across_villages() {
    let (_dir, workspace) = world();
    let places = ["copan", "suchitoto", "la-esperanza"];
    let mut seen_scenes = std::collections::BTreeSet::new();

    for (idx, place_id) in places.iter().enumerate() {
        let entered = enter(&workspace, place_id, None, Some(false));
        let village = entered
            .snapshot
            .villages
            .iter()
            .find(|v| v.id == entered.village_id)
            .unwrap();
        let neighbor = role(village, "greeter-neighbor");
        let chat = talk(&workspace, &village.id, &neighbor.id);
        let turn_id = format!("t-repeat-{idx}");
        exchange(&workspace, &chat, &turn_id, "Hola", "");

        let scene_id: String = workspace
            .connection
            .query_row(
                "SELECT scene_id FROM village_visits WHERE conversation_id=?1",
                [&chat.conversation_id],
                |r| r.get(0),
            )
            .unwrap();
        assert!(
            seen_scenes.insert(scene_id.clone()),
            "expected {place_id} greeter-neighbor to pick an unplayed thorns scene, repeated '{scene_id}' (seen: {seen_scenes:?})"
        );
    }
    assert_eq!(seen_scenes.len(), 3);
}

#[test]
fn planting_a_wilderness_flag_casts_least_met_travelers_and_grows_reach_as_they_clear() {
    let (_dir, workspace) = world();
    let planted = plant_flag(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        PlantFlagInput {
            lat: 15.20,
            lon: -88.40,
            land: Some("jungle".into()),
            high: Some(0.2),
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: Some(3),
            language_id: None,
            variety_id: None,
        },
    )
    .unwrap();
    let flag_village = planted
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == planted.village_id)
        .unwrap();
    assert_eq!(flag_village.kind, "flag");
    assert_eq!(flag_village.template_id, "wilderness-camp");
    assert_eq!(flag_village.npcs.len(), 3);

    // Opening a conversation with a wilderness traveler must work without looking up a bundled region.
    let opened = crate::world::villagers::open_npc_conversation(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        &flag_village.id,
        &flag_village.npcs[0].id,
        false,
        None,
    )
    .expect("wilderness traveler conversation should open cleanly");
    assert!(!opened.conversation_id.is_empty());

    // Individual understood replies already nudge reach (45 -> 75 km on a non-heart camp,
    // floored at REACH_LANDING_KM = 75 km on a standalone heart camp), and freeing 1, 2, then 3
    // campers grows flag reach 105 -> 135 -> 165 km and names the flag.
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
             VALUES(?1,?2,?3,?4,'understood','t1','camp-a','test')",
            rusqlite::params![
                learner,
                flag_village.id,
                flag_village.npcs[0].id,
                opened.conversation_id
            ],
        )
        .unwrap();
    let after_one_reply = look_around(&workspace);
    let spot_one = after_one_reply
        .overland
        .places
        .iter()
        .find(|p| p.id == flag_village.region_id)
        .unwrap();
    assert!((spot_one.reach_km - 75.0).abs() < 1e-6);

    let mut expected_reaches = [105.0_f64, 135.0, 165.0].into_iter();
    for slot_id in ["camp-a", "camp-b", "camp-c"] {
        workspace
            .connection
            .execute(
                "UPDATE village_buildings SET tier=1 WHERE village_id=?1 AND slot_id=?2",
                rusqlite::params![flag_village.id, slot_id],
            )
            .unwrap();
        let snap = look_around(&workspace);
        let spot = snap
            .overland
            .places
            .iter()
            .find(|p| p.id == flag_village.region_id)
            .unwrap();
        let expected_km = expected_reaches.next().unwrap();
        assert!(
            (spot.reach_km - expected_km).abs() < 1e-6,
            "after clearing {slot_id}, expected reach {expected_km} km, got {}",
            spot.reach_km
        );
        assert_ne!(spot.name, "Wilderness");
    }

    // A second flag in the same biome avoids repeating the first flag's travelers.
    let second = plant_flag(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        PlantFlagInput {
            lat: 15.90,
            lon: -87.90,
            land: Some("jungle".into()),
            high: Some(0.2),
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            river: Some(2),
            language_id: None,
            variety_id: None,
        },
    )
    .unwrap();
    let slots_of = |vid: &str| -> std::collections::BTreeSet<String> {
        let raw: String = workspace
            .connection
            .query_row("SELECT flavor_json FROM villages WHERE id=?1", [vid], |r| {
                r.get(0)
            })
            .unwrap();
        let val: serde_json::Value = serde_json::from_str(&raw).unwrap();
        val["wildSlots"]
            .as_object()
            .unwrap()
            .values()
            .map(|v| v.as_str().unwrap().to_owned())
            .collect()
    };
    let first_set = slots_of(&planted.village_id);
    let second_set = slots_of(&second.village_id);
    assert_eq!(first_set.len(), 3);
    assert_eq!(second_set.len(), 3);
    assert!(
        first_set.is_disjoint(&second_set),
        "second flag should pick unvisited wild travelers: {first_set:?} vs {second_set:?}"
    );
}

#[test]
fn living_ring_fades_outermost_hold_respects_grace_and_never_loses_heart_or_buildings() {
    let (_dir, workspace) = world();
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    // Create heart (Copán) and neighbor (Suchitoto, ~100 km away -> same ring).
    let copan = enter(&workspace, "copan", None, Some(false));
    thorns::clear(&workspace.connection, &copan.village_id, &["plaza"]);
    let suchitoto = enter(&workspace, "suchitoto", None, Some(false));
    thorns::clear(&workspace.connection, &suchitoto.village_id, &["plaza"]);
    let snap0 = look_around(&workspace);
    assert_eq!(snap0.overland.rings.len(), 1);
    assert_eq!(snap0.overland.pace_days, 0);

    // Set timestamps to a fixed baseline day so we can test exact day offsets.
    let base = "2026-01-01T12:00:00.000Z";
    workspace
        .connection
        .execute("UPDATE village_dewdrops SET created_at=?1", [base])
        .unwrap();
    workspace
        .connection
        .execute(
            "DELETE FROM place_marks WHERE learner_id=?1 AND kind IN ('freed','lost')",
            [&learner],
        )
        .unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at) VALUES(?1,'copan','freed',1,?2),(?1,'suchitoto','freed',0,?2)",
            rusqlite::params![learner, base],
        )
        .unwrap();

    // With default pace 0 (Off), nothing decays even after a full year away.
    settle_at(
        &workspace.connection,
        &learner,
        &workspace.config,
        Some("2027-01-01T12:00:00.000Z"),
    )
    .unwrap();
    let default_after_year = crate::world::snapshot::read_world_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(
        default_after_year
            .overland
            .places
            .iter()
            .find(|p| p.id == "suchitoto")
            .unwrap()
            .free,
        "bramble time decay is off by default"
    );

    // Opting into a 7-day pace re-enables living-ring decay.
    let opted_in = set_ring_pace(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        7,
    )
    .unwrap();
    assert_eq!(opted_in.overland.pace_days, 7);
    workspace
        .connection
        .execute(
            "DELETE FROM place_marks WHERE learner_id=?1 AND kind IN ('freed','lost')",
            [&learner],
        )
        .unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO place_marks(learner_id, place_id, kind, heart, created_at) VALUES(?1,'copan','freed',1,?2),(?1,'suchitoto','freed',0,?2)",
            rusqlite::params![learner, base],
        )
        .unwrap();

    // After 7 days (still within 1 grace day + 7-day pace), nothing is lost.
    settle_at(
        &workspace.connection,
        &learner,
        &workspace.config,
        Some("2026-01-08T12:00:00.000Z"),
    )
    .unwrap();
    let after_7 = crate::world::snapshot::read_world_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    assert!(
        after_7
            .overland
            .places
            .iter()
            .find(|p| p.id == "suchitoto")
            .unwrap()
            .free
    );

    // After a full year (365 days), Suchitoto is lost, Copán (the heart) stays free, and Suchitoto's buildings are intact.
    settle_at(
        &workspace.connection,
        &learner,
        &workspace.config,
        Some("2027-01-01T12:00:00.000Z"),
    )
    .unwrap();
    let after_year = crate::world::snapshot::read_world_snapshot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
    )
    .unwrap();
    let copan_spot = after_year
        .overland
        .places
        .iter()
        .find(|p| p.id == "copan")
        .unwrap();
    let suchitoto_spot = after_year
        .overland
        .places
        .iter()
        .find(|p| p.id == "suchitoto")
        .unwrap();
    assert!(copan_spot.free, "heart must never fall even after a year");
    assert!(!suchitoto_spot.free);
    assert!(suchitoto_spot.lost_at.is_some());
    let plaza_tier: u32 = workspace
        .connection
        .query_row(
            "SELECT tier FROM village_buildings WHERE village_id=?1 AND archetype_id='plaza'",
            [&suchitoto.village_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(plaza_tier > 0, "buildings must never be lost");

    // Pace 0 (Off) persists via set_ring_pace.
    let off = set_ring_pace(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        0,
    )
    .unwrap();
    assert_eq!(off.overland.pace_days, 0);
    assert_eq!(off.behavioral_state.ring_pace_days, 0);
}

#[test]
fn small_overland_villages_start_with_empty_lots_that_can_be_built_with_coins() {
    let (_dir, workspace) = world();
    let entered = enter(&workspace, "copan", None, Some(false));
    let village = entered
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == entered.village_id)
        .unwrap();
    let empty_lots: Vec<_> = village
        .buildings
        .iter()
        .filter(|b| b.archetype_id == "lot")
        .collect();
    assert!(
        !empty_lots.is_empty(),
        "overland small village should start with empty buildable lots"
    );
    let lot_slot = empty_lots[0].slot_id.clone();
    let missing_arch = ["home", "cafe", "workshop", "garden"]
        .into_iter()
        .find(|arch| !village.buildings.iter().any(|b| b.archetype_id == *arch))
        .unwrap();

    // Grant coins and build on the empty lot.
    let learner = crate::world::store::learner_id(&workspace.connection).unwrap();
    workspace
        .connection
        .execute(
            "INSERT INTO currency_ledger(id,learner_id,delta,reason,source_kind,source_id,policy_id)
             VALUES('seed-coins',?1,200,'adjustment','transaction','seed-coins','open-book-town-v8')",
            [&learner],
        )
        .unwrap();
    let npc_count_before = village.npcs.len();
    let built = economy::build_on_lot(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        BuildOnLotInput {
            village_id: village.id.clone(),
            slot_id: lot_slot.clone(),
            archetype_id: missing_arch.into(),
            action_id: "build-lot-1".into(),
        },
    )
    .unwrap();
    let updated = built
        .snapshot
        .villages
        .iter()
        .find(|v| v.id == village.id)
        .unwrap();
    let built_slot = updated
        .buildings
        .iter()
        .find(|b| b.slot_id == lot_slot)
        .unwrap();
    assert_eq!(built_slot.archetype_id, missing_arch);
    assert_eq!(built_slot.tier, 1);
    assert_eq!(
        updated.npcs.len(),
        npc_count_before + 1,
        "constructing a building on an empty lot should move in its resident"
    );
}

/// The language of a place is the one that is heard most there, and its variety that of the nearest region.
#[test]
fn people_in_a_city_speak_what_is_spoken_there() {
    let (_dir, workspace) = world();
    let mut heard = Vec::new();
    for (city, language, variety) in [
        ("warsaw", "polish", "polish-poland"),
        ("amsterdam", "dutch", "dutch-netherlands"),
        ("stockholm", "swedish", "swedish-sweden"),
        ("oslo", "norwegian", "norwegian-norway"),
        ("copenhagen", "danish", "danish-denmark"),
        ("bucharest", "romanian", "romanian-romania"),
        ("budapest", "hungarian", "hungarian-hungary"),
        ("helsinki", "finnish", "finnish-finland"),
        ("tallinn", "estonian", "estonian-estonia"),
        ("sofia", "bulgarian", "bulgarian-bulgaria"),
        ("skopje", "macedonian", "macedonian-north-macedonia"),
        ("prague", "czech", "czech-czechia"),
        ("bratislava", "slovak", "slovak-slovakia"),
        ("zagreb", BCS, "bosnian-croatian-serbian-croatia"),
        ("belgrade", BCS, "bosnian-croatian-serbian-serbia"),
        ("sarajevo", BCS, "bosnian-croatian-serbian-bosnia"),
        ("athens", "greek", "greek-greece"),
        ("ankara", "turkish", "turkish-turkiye"),
        ("rome-2", "italian", "italian-italy"),
        ("tokyo", "japanese", "japanese-japan"),
        ("seoul", "korean", "korean-south-korea"),
        ("hanoi", "vietnamese", "vietnamese-vietnam"),
        ("bangkok", "thai", "thai-thailand"),
        ("pune", "marathi", "marathi-india"),
        ("kuala-lumpur", "malay", "malay-malaysia"),
        ("tehran", "persian", "persian-iran"),
        ("manila", "tagalog", "tagalog-philippines"),
        ("kathmandu", "nepali", "nepali-nepal"),
        ("nairobi", "swahili", "swahili-east-africa"),
        ("almaty", "kazakh", "kazakh-kazakhstan"),
        ("yerevan", "armenian", "armenian-armenia"),
        ("vilnius", "lithuanian", "lithuanian-lithuania"),
        ("tbilisi", "georgian", "georgian-georgia"),
        ("riga", "latvian", "latvian-latvia"),
        ("valletta", "maltese", "maltese-malta"),
        ("reykjavik", "icelandic", "icelandic-iceland"),
    ] {
        let entered = enter(&workspace, &format!("city-{city}"), None, Some(false));
        let village = village_of(&entered.snapshot, &entered.village_id);
        if (village.language_id.as_str(), village.variety_id.as_str()) != (language, variety) {
            heard.push(format!(
                "{city}: {} {}",
                village.language_id, village.variety_id
            ));
        }
    }
    assert!(heard.is_empty(), "{heard:#?}");
}
const BCS: &str = "bosnian-croatian-serbian";
