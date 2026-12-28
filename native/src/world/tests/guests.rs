//! The people at the tables of the café, who are from somewhere else.
use super::*;
use crate::configuration::world::WorldRegion;
use crate::conversations::visit_prompt::Line;
use crate::world::guests::GUEST;
use std::collections::BTreeSet;

/// The first village there is, as it stands now.
fn now(workspace: &Store) -> VillageView {
    look_around(workspace).villages.remove(0)
}

fn guests(village: &VillageView) -> Vec<VillageNpcView> {
    let there = village.npcs.iter().filter(|npc| npc.guest.is_some());
    there.cloned().collect()
}

/// A village with an open café, where the brambles still have the workshop and the garden.
fn with_cafe(workspace: &Store, region: &str) -> VillageView {
    let village = found(workspace, region, None);
    thorns::clear(&workspace.connection, &village.id, &["cafe"]);
    now(workspace)
}

fn sits_down(
    workspace: &Store,
    village: &str,
    guest: &VillageNpcView,
) -> OpenNpcConversationResult {
    talk_from(workspace, village, &guest.id, true, None)
}

fn region_of<'a>(workspace: &'a Store, guest: &VillageNpcView) -> &'a WorldRegion {
    let home = &guest.guest.as_ref().unwrap().region_id;
    workspace.config.world_regions().region(home).unwrap()
}

/// So many hours have gone by since anybody was talked with last.
fn hours_later(workspace: &Store, hours: u32) {
    workspace
        .connection
        .execute(
            "UPDATE village_npcs SET last_visited_at=strftime('%Y-%m-%dT%H:%M:%fZ','now',?1) WHERE last_visited_at IS NOT NULL",
            [format!("-{hours} hours")],
        )
        .unwrap();
}

/// Makes somebody of a guest who was there some days ago and is not today, and says how they are called.
fn was_here_before(workspace: &Store, village: &str, guest: &VillageNpcView) -> String {
    let here = here::Here::look(&workspace.connection, &workspace.config, village).unwrap();
    let regions = &workspace.config.world_regions().regions;
    let mut people = regions.iter().flat_map(|region| {
        let residents = region.residents.iter();
        residents.map(|one| (format!("{GUEST}:{}:{}", region.id, one.villager), &one.name))
    });
    let lives_here = |name: &String| here.guests.iter().any(|guest| guest.name == *name);
    let (person, _) = people
        .find(|(person, name)| here.guest(person).is_none() && !lives_here(name))
        .unwrap();
    let changed = workspace
        .connection
        .execute(
            "UPDATE village_npcs SET template_npc_id=?1,id=village_id||':'||?1 WHERE id=?2",
            [&person, &guest.id],
        )
        .unwrap();
    assert_eq!(changed, 1);
    person
}

#[test]
fn a_cafe_has_the_same_guests_all_day_and_more_with_every_improvement() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "oaxaca-valley");
    let come = guests(&village);
    let seats: Vec<u32> = come
        .iter()
        .map(|npc| npc.guest.as_ref().unwrap().seat)
        .collect();
    assert_eq!(seats, [0, 1, 2, 3]);
    let speak: Vec<bool> = come
        .iter()
        .map(|npc| region_of(&workspace, npc).default_language == "spanish")
        .collect();
    assert_eq!(speak, [true, true, false, false]);
    let names: BTreeSet<&str> = village
        .npcs
        .iter()
        .map(|npc| npc.display_name.as_str())
        .collect();
    assert_eq!(names.len(), village.npcs.len(), "nobody is there twice");
    for npc in &come {
        assert_ne!(region_of(&workspace, npc).id, "oaxaca-valley");
        assert_eq!(
            (npc.role.as_str(), npc.free, npc.asks),
            (GUEST, true, false)
        );
        assert_eq!((&npc.clears, npc.visits, npc.hearts), (&None, 0, 0));
        let room = npc.room.as_ref().unwrap();
        assert!(room.inside && !room.open && room.wares.is_empty());
        assert_eq!(room.replies, Some(4));
        // Whoever looks at them outside is told the same: it is where they are.
        assert_eq!(npc.talk.scene, room.scene);
    }
    let same = |one: &[VillageNpcView], other: &[VillageNpcView]| {
        let ids = |npcs: &[VillageNpcView]| -> Vec<String> {
            npcs.iter().map(|npc| npc.id.clone()).collect()
        };
        ids(one) == ids(&other[..one.len()])
    };
    assert!(same(&come, &guests(&now(&workspace))));
    save_up(&workspace, 1_000);
    build(&workspace, &village, "cafe", "one more table").unwrap();
    let more = guests(&now(&workspace));
    assert_eq!(more.len(), 5);
    assert!(same(&come, &more), "whoever was there stays there");
}

#[test]
fn nobody_sits_down_where_the_brambles_have_the_tables() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    assert_eq!(village.npcs.len(), 7);
    assert!(guests(&village).is_empty());
}

/// The complaint that began this: whoever sat in the café said hello and nothing else.
#[test]
fn a_guest_is_talked_with_like_everybody_who_lives_there() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "oaxaca-valley");
    let guest = guests(&village).remove(2);
    let home = region_of(&workspace, &guest).clone();
    let chat = sits_down(&workspace, &village.id, &guest);
    assert_eq!(chat.npc_id, guest.id);
    assert_eq!((chat.language_id.as_str(), chat.inside), ("spanish", true));

    // They say who they are, and where they are from, in words that somebody knows on their first day.
    let hello = beginning(&workspace, &chat);
    let Cue::Say(Line { say, short }) = &hello.cue else {
        panic!("{:?}", hello.cue)
    };
    assert!(
        !say.contains(['{', '}']) && !short.contains(['{', '}']),
        "{short}"
    );
    assert!(
        short.starts_with("Hello") && short.ends_with('?'),
        "{short}"
    );
    let facts = hello.facts.join("\n");
    assert!(
        facts.contains(&format!("You live in {}", home.label)),
        "{facts}"
    );
    assert!(facts.contains("at your table in the small café"), "{facts}");
    assert!(facts.contains("Diego, who runs it"), "{facts}");
    assert!(!facts.contains("your own place"), "{facts}");

    // What anybody at a table is given is theirs, and a visit is as long as what they have to say.
    let mut next = turn(&workspace, false);
    let turns: Vec<String> = (0..4).map(|_| next()).collect();
    for (nth, turn) in turns.iter().enumerate() {
        let coming = exchange(&workspace, &chat, turn, "Sí", "");
        let onward = &workspace.config.stories().onward;
        let Cue::Say(line) = &coming.cue else {
            panic!("{:?}", coming.cue)
        };
        assert_eq!(line.say.contains(onward), nth == 3, "{nth}");
        assert!(line.short.ends_with('?'), "{}", line.short);
    }
    let world = look_around(&workspace);
    assert_eq!(finished(&world).len(), 1);
    assert_eq!(finished(&world)[0].metadata["npcId"], guest.id);
    let messages = world.recent_ledger.iter();
    let paid = messages.filter(|entry| entry.metadata["kind"] == "message");
    assert_eq!(paid.count(), 4);
    let met = guests(&world.villages[0]).remove(2);
    assert_eq!((met.id.as_str(), met.visits), (guest.id.as_str(), 1));
    assert_eq!(met.contact_id.as_deref(), Some(chat.contact_id.as_str()));
    assert!(met.friendship_xp > 0);
    // Whoever has talked with them before is met as somebody they know.
    let again = sits_down(&workspace, &village.id, &met);
    assert_ne!(again.conversation_id, chat.conversation_id);
    assert_eq!(again.contact_id, chat.contact_id);
    let Cue::Say(Line { short, .. }) = beginning(&workspace, &again).cue else {
        panic!("they speak first")
    };
    assert!(short.starts_with("Hello again!"), "{short}");
}

#[test]
fn nothing_lets_go_for_what_a_guest_has_understood() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "oaxaca-valley");
    let guest = guests(&village).remove(0);
    let chat = sits_down(&workspace, &village.id, &guest);
    let gone = |village: &VillageView| -> Vec<(u32, u32)> {
        let places = village.buildings.iter();
        places.map(|place| (place.tier, place.cleared)).collect()
    };
    let before = gone(&village);
    assert!(
        before.iter().any(|(tier, _)| *tier == 0),
        "something is still closed"
    );
    for turn in ["one", "two", "three", "four", "five"] {
        exchange(&workspace, &chat, turn, "Sí", "");
        effort(
            &workspace,
            &chat.conversation_id,
            "partner_understood",
            turn,
        );
    }
    let after = now(&workspace);
    assert_eq!(gone(&after), before);
    let growth = &workspace.config.behavioral_shaping().growth;
    assert_eq!(
        guests(&after)[0].friendship_xp,
        5 * growth.friendship_xp_per_understood_turn + growth.friendship_xp_per_finished_visit
    );
    // The same talk with somebody who lives there does push them back.
    let keeper = role(&after, "shopkeeper").clone();
    let chat = talk_from(&workspace, &village.id, &keeper.id, true, None);
    exchange(&workspace, &chat, "six", "Sí", "");
    effort(
        &workspace,
        &chat.conversation_id,
        "partner_understood",
        "six",
    );
    assert_ne!(gone(&now(&workspace)), before);
}

#[test]
fn somebody_who_is_being_talked_with_keeps_their_chair() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "oaxaca-valley");
    let guest = guests(&village).remove(1);
    let chat = sits_down(&workspace, &village.id, &guest);
    exchange(&workspace, &chat, "one", "Sí", "");
    let person = was_here_before(&workspace, &village.id, &guest);
    let there = guests(&now(&workspace));
    assert_eq!(there.len(), 4);
    let stays = there.iter().find(|npc| npc.template_npc_id == person);
    assert!(stays.is_some_and(|npc| npc.visits == 1 && npc.talk.open));
    hours_later(&workspace, 3);
    let there = guests(&now(&workspace));
    assert_eq!(there.len(), 4);
    assert!(there.iter().all(|npc| npc.template_npc_id != person));
}

#[test]
fn whoever_has_left_says_goodbye_with_the_next_thing_they_say() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "oaxaca-valley");
    let guest = guests(&village).remove(0);
    let chat = sits_down(&workspace, &village.id, &guest);
    exchange(&workspace, &chat, "one", "Sí", "");
    assert!(matches!(
        coming(&workspace, &chat, "Sí", "").cue,
        Cue::Say(_)
    ));
    was_here_before(&workspace, &village.id, &guest);
    hours_later(&workspace, 3);
    let last = coming(&workspace, &chat, "Sí", "");
    assert_eq!(last.cue, Cue::Goodbye);
}

/// Names are written in many ways, and every language takes them in its own: some have two of them for everybody, and some
/// refuse a second one.
#[test]
fn everybody_can_be_talked_with_in_a_language_of_any_writing() {
    let regions = [
        "oaxaca-valley",
        "maghreb-oasis",
        "sichuan-tea-hills",
        "volga-town",
    ];
    std::thread::scope(|scope| {
        for region in regions {
            scope.spawn(move || {
                let (_dir, workspace) = world();
                let village = with_cafe(&workspace, region);
                let mut scenes = BTreeSet::new();
                for guest in guests(&village) {
                    scenes.insert(guest.talk.scene.clone());
                    let chat = sits_down(&workspace, &village.id, &guest);
                    let partner = partner(&workspace, &chat);
                    let home = region_of(&workspace, &guest);
                    assert_eq!(partner.location, home.label);
                    // Their card shows both of their names, and a talk the one that can be read there.
                    let latin = guest.romanized_name.as_ref().unwrap_or(&guest.display_name);
                    let own = [Some(latin), None].contains(&partner.romanized_name.as_ref());
                    assert!(own && [latin, &guest.display_name].contains(&&partner.name));
                }
                assert_eq!(scenes.len(), 4, "nobody begins with the same: {scenes:?}");
            });
        }
    });
}

fn partner(workspace: &Store, chat: &OpenNpcConversationResult) -> crate::model::PersonaDetails {
    let read =
        "SELECT p.details FROM personas p JOIN contacts c ON c.persona_id=p.id WHERE c.id=?1";
    let details: String = workspace
        .connection
        .query_row(read, [&chat.contact_id], |r| r.get(0))
        .unwrap();
    serde_json::from_str(&details).unwrap()
}

#[test]
fn what_guests_tell_is_true_for_them() {
    let (_dir, workspace) = world();
    let village = with_cafe(&workspace, "volga-town");
    let here = here::Here::look(&workspace.connection, &workspace.config, &village.id).unwrap();
    let all = &workspace.config.guests().scenes;
    let told = |id: &str| all.iter().find(|scene| scene.id == id).unwrap();
    for guest in here.guests.iter().filter(|guest| guest.seat.is_some()) {
        let learning = guest.can_tell(told("guest-learning"), &here);
        assert_eq!(learning, guest.learned, "{}", guest.person);
        for scene in all {
            for text in scene
                .beats
                .iter()
                .flat_map(|beat| [&beat.say, &beat.short])
                .chain([&scene.scene])
            {
                let told = guest.fill(text);
                assert!(!told.contains(['{', '}']), "{told}");
            }
        }
        let where_from = guest.fill("{home} {weather} {drink} {way}");
        assert!(where_from.contains(" by "), "{where_from}");
    }
    // As long as the brambles have the shop, nobody has been there.
    let shop = "UPDATE village_buildings SET tier=0 WHERE archetype_id='shop'";
    workspace.connection.execute(shop, []).unwrap();
    let here = here::Here::look(&workspace.connection, &workspace.config, &village.id).unwrap();
    for guest in &here.guests {
        assert!(!guest.can_tell(told("guest-shopping"), &here));
        let first = guest.first(&workspace.config, &here).unwrap();
        assert!(!first.scene.contains("{keeper}"), "{}", first.id);
    }
}
