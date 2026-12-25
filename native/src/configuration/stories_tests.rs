use super::stories::{Standing, Stories};
use super::*;

fn check(change: impl Fn(&mut Stories)) -> std::result::Result<(), String> {
    let registry = Registry::bundled().unwrap();
    let mut stories = registry.stories().clone();
    change(&mut stories);
    stories
        .validate(registry.village_templates(), registry.phrasebook())
        .map_err(|error| error.code)
}

fn refused(code: &str) -> std::result::Result<(), String> {
    Err(code.to_owned())
}

#[test]
fn every_villager_has_a_story_and_every_story_can_be_told() {
    assert_eq!(check(|_| ()), Ok(()));
    assert_eq!(
        check(|all| drop(all.villagers.pop())),
        refused("missing_story")
    );
    assert_eq!(
        check(|all| all.villagers[0].villager = "nobody".into()),
        refused("missing_story")
    );
    assert_eq!(
        check(|all| all.villagers[1].later.clear()),
        refused("incomplete_story")
    );
    assert_eq!(
        check(|all| all.villagers[1].freed = None),
        refused("incomplete_story")
    );
    assert_eq!(
        check(|all| all.villagers[0].later[0].id = "shop-bread".into()),
        refused("duplicate_id")
    );
}

#[test]
fn scenes_only_name_what_a_village_can_fill_in() {
    let scene = |text: &str| {
        let text = text.to_owned();
        check(move |all| all.villagers[0].later[0].scene = text.clone())
    };
    assert_eq!(scene("Welcome to {town}."), refused("unknown_placeholder"));
    assert_eq!(scene(&"word ".repeat(200)), refused("invalid_scene"));
    assert_eq!(scene("On the shelves in {village}: {stock}"), Ok(()));
    assert_eq!(
        check(|all| all.villagers[0].later[0].title = "{village}".into()),
        refused("invalid_title")
    );
}

#[test]
fn whoever_is_only_beginning_meets_nobody_without_words() {
    let registry = Registry::bundled().unwrap();
    let with = |change: &dyn Fn(&mut phrasebook::Phrasebook)| {
        let mut book = registry.phrasebook().clone();
        change(&mut book);
        registry
            .stories()
            .validate(registry.village_templates(), &book)
            .map_err(|error| error.code)
    };
    assert_eq!(
        with(&|book| book.openers.retain(|opener| opener.id != "shop-bread")),
        refused("missing_first_line")
    );
    assert_eq!(
        with(&|book| book.openers[0].id = "nowhere".into()),
        refused("missing_first_line")
    );
    // A choice is made with the words that were offered for it.
    assert_eq!(
        with(&|book| {
            let awning = book
                .openers
                .iter_mut()
                .find(|opener| opener.id == "shop-awning");
            awning.unwrap().answers.pop();
        }),
        refused("invalid_options")
    );
}

#[test]
fn a_wish_belongs_to_the_visit_after_the_thorns() {
    assert_eq!(
        check(|all| all.wishes[0].scene = "square-anybody".into()),
        refused("unknown_scene")
    );
    assert_eq!(
        check(|all| all.wishes[0].fact = "Something is new.".into()),
        refused("invalid_fact")
    );
    assert_eq!(
        check(|all| all.wishes[1].id = all.wishes[0].id.clone()),
        refused("duplicate_id")
    );
}

#[test]
fn scenes_come_in_the_order_of_a_story() {
    let registry = Registry::bundled().unwrap();
    let told = |villager: &str, thorns, earlier, since| {
        let story = registry.stories().of(villager).unwrap();
        story
            .scene(Standing {
                thorns,
                earlier,
                since,
            })
            .id
            .clone()
    };
    let shop: Vec<_> = (0..3)
        .map(|visit| told("shopkeeper", true, visit, 0))
        .collect();
    assert_eq!(shop, ["shop-bread", "shop-nibbler", "shop-bread"]);
    let shop: Vec<_> = (0..5)
        .map(|visit| told("shopkeeper", false, visit + 2, visit))
        .collect();
    assert_eq!(
        shop,
        [
            "shop-awning",
            "shop-box",
            "shop-window",
            "shop-button",
            "shop-box"
        ]
    );
    let guide: Vec<_> = (0..4)
        .map(|visit| told("guide", true, visit, visit))
        .collect();
    assert_eq!(
        guide,
        ["guide-arrival", "guide-listen", "guide-map", "guide-listen"]
    );
    // Whoever has nobody left to free is met for the first time all the same.
    assert_eq!(told("guide", false, 0, 0), "guide-arrival");
    assert_eq!(told("guide", false, 2, 2), "guide-sign");
}

/// The complaint that began this: everybody asked for a name and how the learner was.
#[test]
fn no_first_line_is_an_interview() {
    let registry = Registry::bundled().unwrap();
    let book = registry.phrasebook();
    for opener in &book.openers {
        let meaning = opener.meaning.to_lowercase();
        for worn in [
            "your name",
            "how are you",
            "nice to meet",
            "where are you from",
        ] {
            assert!(!meaning.contains(worn), "{}: {meaning}", opener.id);
        }
    }
    let different: BTreeSet<_> = book.openers.iter().map(|opener| &opener.meaning).collect();
    assert_eq!(different.len(), book.openers.len());
}
