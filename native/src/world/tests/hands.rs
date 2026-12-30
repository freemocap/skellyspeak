//! Lines that change at the bag: many are ready, six at a time stand on the punches, and nothing is left behind of those that never
//! came up.
use super::boxing::{
    add, all_cards, begin, begin_with, cards, finish, hit_the, land, picks_of, throw, with_bags,
};
use super::hard::Talk;
use super::*;
use crate::drill::comparison::matching_view;
use crate::world::named::things_in;
use gym::GymStation;
use gym::boxing::{GymBoutView, GymKind, GymPick};
use std::collections::BTreeSet;

fn text(workspace: &Store, item: &str) -> Option<String> {
    let sql = "SELECT text FROM drill_items WHERE id=?1";
    let db = &workspace.connection;
    db.query_row(sql, [item], |r| r.get(0)).ok()
}

/// So many combinations are said of the same six lines.
const OF_ONE_HAND: u32 = 3;

/// After that six others stand on the punches, as the screen does it. Gives every place that came up.
fn box_it(workspace: &Store, bout: &GymBoutView) -> BTreeSet<u32> {
    let mut came_up = BTreeSet::new();
    for (nth, call) in bout.calls.iter().enumerate() {
        let first = nth as u32 / OF_ONE_HAND * 6;
        let order: Vec<u32> = call.iter().map(|punch| first + punch).collect();
        let combo = throw(workspace, bout, &order).unwrap();
        // Practice holds what is said now against exactly this.
        let expected = text(workspace, &bout.item_id).unwrap();
        let first = &bout.items[order[0] as usize].text;
        assert!(
            expected.starts_with(first.trim_end_matches('.')),
            "{expected}"
        );
        land(workspace, bout, &combo, &combo.text, None).unwrap();
        came_up.extend(order);
    }
    came_up
}

#[test]
fn many_lines_are_ready_and_six_at_a_time_are_on_the_punches() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let picks = picks_of(&workspace, &village, GymStation::Bag, GymKind::Mixed, None).picks;
    // Six more than there are turns for.
    let combos = workspace
        .config
        .behavioral_shaping()
        .gym
        .bag
        .combos_to_choose[1];
    let many = (combos.div_ceil(OF_ONE_HAND) as usize + 1) * 6;
    let texts: Vec<&str> = picks
        .iter()
        .take(many)
        .map(|pick| pick.text.as_str())
        .collect();
    assert_eq!(texts.len(), many);
    let (had, open) = (all_cards(&workspace), cards(&workspace));
    let bout = begin_with(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Mixed,
        &texts,
        Some(combos),
    )
    .unwrap();
    assert_eq!(
        (bout.items.len(), bout.calls.len()),
        (many, combos as usize)
    );
    assert!(bout.calls.iter().flatten().all(|punch| *punch < 6));
    // There is one card for all of it so far, and none for a line that has not come up yet.
    assert_eq!(all_cards(&workspace), had + 1);
    let waiting = &bout.items[many - 1];
    assert_eq!(text(&workspace, &waiting.item_id), None);
    assert!(
        gym::voice(&workspace.connection, &waiting.item_id)
            .unwrap()
            .is_none()
    );

    let came_up = box_it(&workspace, &bout);
    assert!(came_up.len() <= many - 6, "{came_up:?}");
    let done = finish(&workspace, &bout);
    assert_eq!((done.score, done.coins), (100, 2 * combos));
    for (place, item) in done.items.iter().enumerate() {
        let was_there = came_up.contains(&(place as u32));
        assert_eq!(item.thrown > 0, was_there, "{place}");
        assert_eq!(item.score, if was_there { 100 } else { 0 });
        // Those that came up have a card, which nobody sees in Practice, and there is no trace of the others.
        assert_eq!(
            text(&workspace, &item.item_id).is_some(),
            was_there,
            "{place}"
        );
    }
    assert_eq!(cards(&workspace), open);
    let db = &workspace.connection;
    let kept: String = db
        .query_row(
            "SELECT items_json FROM gym_bouts WHERE id=?1",
            [&bout.id],
            |r| r.get(0),
        )
        .unwrap();
    // What would stand on a card is only kept for as long as somebody could still say it.
    let kept: Vec<serde_json::Value> = serde_json::from_str(&kept).unwrap();
    assert_eq!(kept.len(), many);
    assert!(
        kept.iter().all(|item| item.get("waits").is_none()),
        "{kept:?}"
    );
    let deleted: i64 = db
        .query_row("SELECT COUNT(*) FROM deleted_items", [], |r| r.get(0))
        .unwrap();
    assert_eq!(deleted, 0);
    // The next bout with the same lines takes the same cards.
    let again = begin(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Mixed,
        &texts,
    )
    .unwrap();
    for place in &came_up {
        let place = *place as usize;
        assert_eq!(again.items[place].item_id, bout.items[place].item_id);
    }
}

#[test]
fn a_bout_is_as_long_as_somebody_wants_it() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let start = |texts: &[&str], combos| {
        begin_with(
            &workspace,
            &village,
            GymStation::Bag,
            GymKind::Words,
            texts,
            combos,
        )
    };
    let two = ["el mercado", "la playa"];
    let bag = &workspace.config.behavioral_shaping().gym.bag;
    let most = bag.combos_to_choose[bag.combos_to_choose.len() - 1];
    assert_eq!(start(&two, None).unwrap().calls.len(), bag.combos as usize);
    let long = start(&two, Some(most)).unwrap();
    assert_eq!(long.calls.len(), most as usize);
    assert!(long.calls.iter().flatten().all(|punch| *punch < 2));
    let refused = start(&two, Some(most + 1)).unwrap_err();
    assert_eq!(
        refused.message,
        "A bout does not have that many combinations."
    );
    let many: Vec<String> = (0..61)
        .map(|nth| "ja ".repeat(nth + 1).trim().to_owned())
        .collect();
    let many: Vec<&str> = many.iter().map(String::as_str).collect();
    let refused = start(&many, None).unwrap_err();
    assert_eq!(refused.message, "There is room for 2 to 60 here.");
}

#[test]
fn any_six_neighbors_are_a_good_hand() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let view = picks_of(
        &workspace,
        &village,
        GymStation::Bag,
        GymKind::Mixed,
        Some(90),
    );
    assert_eq!((view.challenge, view.kind), (90, GymKind::Mixed));
    // The longest bout goes through so many of them.
    let bag = &workspace.config.behavioral_shaping().gym.bag;
    let most = bag.combos_to_choose[bag.combos_to_choose.len() - 1];
    let many = most.div_ceil(OF_ONE_HAND) as usize * 6;
    assert!(view.picks.len() >= many, "{}", view.picks.len());
    let shortest = workspace.config.behavioral_shaping().gym.lengths.middle[0] as usize;
    let is_sentence =
        |pick: &&GymPick| pick.label.is_none() && pick.text.split(' ').count() >= shortest;
    for hand in view.picks[..many].windows(6) {
        assert_eq!(hand.iter().filter(is_sentence).count(), 2, "{hand:?}");
        // Nobody wants to say nearly the same twice.
        let views: BTreeSet<String> = hand.iter().map(|pick| matching_view(&pick.text)).collect();
        assert_eq!(views.len(), 6);
    }
    // What came out of a talk is worth more than what came with the language where both are as hard.
    assert!(view.picks[..12].iter().any(|pick| pick.who.is_some()));
}

/// A gym with both bags in a town of this language, where nobody has said anything but these lines so far.
fn bags_in(workspace: &Store, language: (&str, &str), told: &[&str]) -> VillageView {
    let talk = Talk::in_a(workspace, language);
    for line in told {
        talk.goes_on(line, "…");
    }
    // These towns have no lots, so it stands where something else did.
    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET archetype_id='gym',tier=1 WHERE village_id=?1 AND archetype_id='garden'",
            [&talk.village.id],
        )
        .unwrap();
    save_up(workspace, 100);
    for station in [GymStation::Bag, GymStation::SpeedBag] {
        add(workspace, &talk.village, station).unwrap();
    }
    talk.village
}

#[test]
fn a_mix_is_one_however_little_was_said_and_however_hard_it_should_be() {
    for (language, told) in [
        (
            ("french", "french-france"),
            [
                "Le boulanger ferme sa boutique à midi.",
                "Ma voisine garde trois poules dans son jardin.",
            ],
        ),
        (
            ("arabic", "arabic-levantine"),
            [
                "جَارِي عِنْدُه تِلَات قُطَط سُود بِالبَيْت.",
                "المَخْبَز بِسَكِّر السَّاعَة تِنْتَيْن بَعْد الضُّهْر.",
            ],
        ),
        (
            ("japanese", "japanese-japan"),
            [
                "隣の人は毎朝公園で犬と走ります。",
                "新しい店で青い傘を二本買いました。",
            ],
        ),
    ] {
        let (_dir, workspace) = world();
        let village = bags_in(&workspace, language, &told);
        let lengths = &workspace.config.behavioral_shaping().gym.lengths;
        let things = things_in(&workspace.config, language.0, language.1);
        let parts = |pick: &GymPick| gym::judge::parts(&pick.text).len() as u32;
        // What has a label is a thing or out of the phrasebook, where a phrase can be as long as a short sentence.
        let sentence = |pick: &&GymPick| pick.label.is_none() && parts(pick) >= lengths.middle[0];
        let named = |pick: &GymPick| things.iter().any(|thing| thing.text == pick.text);
        let word = |pick: &&GymPick| parts(pick) <= 2 || named(pick);
        let of = |six: &[GymPick]| {
            (
                six.iter().filter(sentence).count(),
                six.iter().filter(word).count(),
            )
        };
        for challenge in [None, Some(0), Some(50), Some(100)] {
            let mixed =
                |station| picks_of(&workspace, &village, station, GymKind::Mixed, challenge).picks;
            // At the bag there is as much of everything. For the longest bout there are too few sentences in some languages as
            // long as nobody has said any.
            for six in mixed(GymStation::Bag)[..30].windows(6) {
                let (sentences, words) = of(six);
                assert!(sentences == 2 && words >= 2, "{challenge:?}: {six:?}");
            }
            // At the speed bag most of it is words, and no sentence is a long one.
            let quick = mixed(GymStation::SpeedBag);
            for six in quick[..20].windows(6) {
                let (sentences, words) = of(six);
                assert!(sentences == 1 && words >= 3, "{challenge:?}: {six:?}");
            }
            let short = |pick: &GymPick| parts(pick) <= lengths.middle[1] || named(pick);
            assert!(quick.iter().all(short), "{challenge:?}: {quick:?}");
        }
    }
}

#[test]
fn what_one_says_all_the_time_never_comes_up() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let chat: String = workspace
        .connection
        .query_row("SELECT id FROM conversations", [], |r| r.get(0))
        .unwrap();
    let there = |challenge| {
        let kinds = [GymKind::Words, GymKind::Phrases, GymKind::Mixed];
        kinds.iter().any(|kind| {
            let view = picks_of(
                &workspace,
                &village,
                GymStation::SpeedBag,
                *kind,
                Some(challenge),
            );
            view.picks
                .iter()
                .any(|pick| matching_view(&pick.text) == "gracias")
        })
    };
    assert!(
        there(50),
        "it is as good as any other as long as they have never said it"
    );
    for nth in 0..20 {
        let said = [("user", "¡Gracias!"), ("assistant", "…")];
        write_down(
            &workspace,
            &chat,
            &format!("thanks-{nth}"),
            "persona_reply",
            &said,
        );
    }
    for challenge in (0..=100).step_by(10) {
        assert!(!there(challenge), "{challenge}");
    }
}

#[test]
fn at_the_speed_bag_only_what_was_said_has_a_card() {
    let (_dir, workspace) = world();
    let village = with_bags(&workspace);
    let had = all_cards(&workspace);
    let texts = ["la taza", "un té", "la campana", "el martillo"];
    let bout = begin(
        &workspace,
        &village,
        GymStation::SpeedBag,
        GymKind::Words,
        &texts,
    )
    .unwrap();
    assert_eq!(all_cards(&workspace), had + 1);
    for (places, said) in [
        (vec![0], "la taza"),
        (vec![1], "buenas noches"),
        (vec![3, 2], "el martillo"),
    ] {
        hit_the(&workspace, &bout, &places, said);
    }
    finish(&workspace, &bout);
    let there: Vec<bool> = bout
        .items
        .iter()
        .map(|item| text(&workspace, &item.item_id).is_some())
        .collect();
    // Nobody has said anything to the third one. For the second one it was something else.
    assert_eq!(there, [true, true, false, true]);
}
