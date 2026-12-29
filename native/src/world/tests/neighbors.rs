//! What the people of one town tell about it: each of them something else first. Two in a row both had the cacao.
use super::overland::enter;
use super::*;
use std::collections::BTreeSet;

fn arrive(workspace: &Store, place: &str) -> VillageView {
    let there = enter(workspace, place, None, Some(false));
    let mut villages = there.snapshot.villages.into_iter();
    villages.find(|one| one.id == there.village_id).unwrap()
}

/// Everybody who lives there, one after the other.
fn people<'a>(workspace: &Store, village: &'a VillageView) -> Vec<&'a VillageNpcView> {
    let known = &workspace.config.village_templates().villagers;
    let there = |id: &str| village.npcs.iter().find(|npc| npc.template_npc_id == id);
    known.iter().filter_map(|one| there(&one.id)).collect()
}

/// What stands after this among everything they know.
fn told(visit: &Visit, begins: &str) -> String {
    let mut facts = visit.facts.iter();
    let own = facts.find_map(|fact| fact.strip_prefix(begins));
    own.unwrap_or_else(|| panic!("{begins}: {:?}", visit.facts))
        .to_owned()
}

const DETAIL: &str = "A local detail you know firsthand: ";
const LEAD: &str = "If travel comes up naturally, you know of ";

/// With somebody who can say more than what is written for them.
fn talks(
    workspace: &Store,
    village: &VillageView,
    npc: &VillageNpcView,
) -> OpenNpcConversationResult {
    talk_at(workspace, &village.id, &npc.id, Some(Difficulty::Beginner))
}

fn hears(workspace: &Store, village: &VillageView, npc: &VillageNpcView) -> Coming {
    beginning(workspace, &talks(workspace, village, npc))
}

/// The learner says something in this talk, and it is understood.
fn understood(workspace: &Store, chat: &OpenNpcConversationResult, turn: &str) {
    exchange(workspace, chat, turn, "Sí", "");
    let conversation = &chat.conversation_id;
    effort(workspace, conversation, "partner_understood", turn);
    moment();
    look_around(workspace);
}

/// Everything in this column, the oldest first.
fn column(workspace: &Store, sql: &str) -> Vec<String> {
    let mut rows = workspace.connection.prepare(sql).unwrap();
    let rows = rows.query_map([], |r| r.get(0)).unwrap();
    rows.collect::<rusqlite::Result<_>>().unwrap()
}

const STAMPS: &str = "SELECT summary FROM atlas_discoveries ORDER BY unlocked_at";

#[test]
fn neighbors_open_with_different_angles_and_different_details() {
    let (_dir, workspace) = world();
    // Somebody has written about Tuxtla: four things, and three places nearby.
    let tuxtla = arrive(&workspace, "city-tuxtla");
    let people = people(&workspace, &tuxtla);
    let first: Vec<Coming> = people
        .iter()
        .map(|npc| hears(&workspace, &tuxtla, npc))
        .collect();
    let different = |all: &dyn Fn(&Coming) -> String| {
        let all: BTreeSet<String> = first.iter().map(all).collect();
        all.len()
    };
    // The others come later.
    assert_eq!(first.len(), 3);
    assert_eq!(different(&|one| told(one, DETAIL)), 3);
    assert_eq!(different(&|one| told(one, LEAD)), 3);
    let opens = |one: &Coming| one.organic.clone().unwrap().opening_hook;
    assert_eq!(different(&opens), 3);
}

/// The atlas gets what was told. And whoever has told it keeps to it for the rest of the visit: they used to go on to the
/// next thing, which was what their neighbor then began with.
#[test]
fn what_somebody_tells_is_theirs_for_the_whole_visit_and_goes_into_the_atlas() {
    let (_dir, workspace) = world();
    let tuxtla = arrive(&workspace, "city-tuxtla");
    let people = people(&workspace, &tuxtla);
    let pins = "SELECT hook FROM cross_town_leads ORDER BY pinned_at";
    let mut heard = Vec::new();
    // Not from the first of them on: the atlas used to go by the order of the book.
    for nth in [2, 0, 1] {
        let chat = talks(&workspace, &tuxtla, people[nth]);
        let begins = beginning(&workspace, &chat);
        let (detail, lead) = (told(&begins, DETAIL), told(&begins, LEAD));
        assert!(!heard.contains(&detail), "{detail}");
        for reply in 0..3 {
            let coming = coming(&workspace, &chat, "Sí", "");
            assert_eq!(told(&coming, DETAIL), detail);
            assert_eq!(told(&coming, LEAD), lead);
            understood(&workspace, &chat, &format!("{nth}-{reply}"));
        }
        heard.push(detail);
        assert_eq!(column(&workspace, STAMPS), heard);
        let pinned = column(&workspace, pins);
        assert_eq!(pinned.len(), heard.len());
        assert!(lead.ends_with(pinned.last().unwrap()), "{lead}: {pinned:?}");
    }
    // Whoever is talked with again another day has come to the one thing that nobody has told yet.
    wait(&workspace, 13 * 60);
    let again = hears(&workspace, &tuxtla, people[2]);
    assert!(!heard.contains(&told(&again, DETAIL)));
}

#[test]
fn where_nobody_has_written_much_each_has_their_own_of_what_there_is() {
    let (_dir, workspace) = world();
    // Bursa is known for three things, and Suchitoto only for its blue dye.
    let known = |place: &str, name: &str| -> Vec<String> {
        let village = arrive(&workspace, place);
        let begins = format!("{name} is known for ");
        people(&workspace, &village)
            .iter()
            .map(|npc| told(&hears(&workspace, &village, npc), &begins))
            .collect()
    };
    let dye = known("suchitoto", "Suchitoto");
    assert_eq!(dye[0], "blue dye.");
    for others in &dye[1..] {
        assert!(others.starts_with("blue dye. ") && others.ends_with("begin with something else."));
    }
    let bursa = known("city-bursa", "Bursa");
    let own = |text: &String| text.split_once(". Of that, ").unwrap().1.to_owned();
    let own: Vec<String> = bursa.iter().map(own).collect();
    let different: BTreeSet<&String> = own.iter().take(3).collect();
    assert_eq!(different.len(), 3, "{own:?}");
}

/// Every line is written there, and whatever else they know is as it always was: the same for everybody, and the next thing
/// that the atlas does not have yet.
#[test]
fn at_absolute_zero_nobody_has_anything_of_their_own() {
    let (_dir, workspace) = world();
    let tuxtla = arrive(&workspace, "city-tuxtla");
    let book = workspace.config.dossier_for_place("city-tuxtla").unwrap();
    let (name, known_for) = (&tuxtla.name, tuxtla.flavor["knownFor"].as_str().unwrap());
    let known_for = format!("{name} is known for {known_for}.");
    let detail = |visit: &Visit| {
        assert!(visit.facts.contains(&known_for), "{:?}", visit.facts);
        assert!(told(visit, LEAD).ends_with(&book.neighbors[0].hook));
        told(visit, DETAIL)
    };
    let everybody = people(&workspace, &tuxtla);
    let level = || Some(Difficulty::AbsoluteZero);
    for npc in &everybody {
        let chat = talk_at(&workspace, &tuxtla.id, &npc.id, level());
        assert_eq!(detail(&beginning(&workspace, &chat)), book.facts[0].summary);
    }
    for (nth, npc) in everybody.iter().enumerate() {
        let chat = talk_at(&workspace, &tuxtla.id, &npc.id, level());
        assert_eq!(
            detail(&beginning(&workspace, &chat)),
            book.facts[nth].summary
        );
        understood(&workspace, &chat, &nth.to_string());
        let known: Vec<&String> = book.facts[..=nth]
            .iter()
            .map(|fact| &fact.summary)
            .collect();
        assert_eq!(column(&workspace, STAMPS).iter().collect::<Vec<_>>(), known);
        assert_eq!(
            detail(&coming(&workspace, &chat, "Sí", "")),
            book.facts[nth + 1].summary
        );
    }
}
