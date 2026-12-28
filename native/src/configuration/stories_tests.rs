use super::stories::{Standing, Stories};
use super::*;

fn check(change: impl Fn(&mut Stories)) -> std::result::Result<(), String> {
    let registry = Registry::bundled().unwrap();
    let mut stories = registry.stories().clone();
    change(&mut stories);
    stories
        .validate(
            registry.village_templates(),
            registry.phrasebook(),
            registry.first_words(),
            &registry.behavioral_shaping().visits,
        )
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
        check(|all| all.villagers[0].later[0].id = "shop-stuck".into()),
        refused("duplicate_id")
    );
    // Stuck villagers may have multiple thorn scenes so different villages get distinct rescues.
    assert_eq!(
        check(|all| {
            let mut other = all.villagers[1].thorns[0].clone();
            other.id = "square-still-stuck".into();
            all.villagers[1].thorns.push(other);
        }),
        Ok(())
    );
}

#[test]
fn a_visit_has_something_to_say_for_every_reply() {
    // Three for whoever runs the welcome center, five for the others, and the first line.
    assert_eq!(
        check(|all| drop(all.villagers[0].later[0].beats.pop())),
        refused("invalid_beats")
    );
    assert_eq!(
        check(|all| {
            let extra = all.villagers[1].later[0].beats[1].clone();
            all.villagers[1].later[0].beats.push(extra);
        }),
        refused("invalid_beats")
    );
    // Nobody knows how long it takes until somebody is free.
    assert_eq!(
        check(|all| drop(all.villagers[1].thorns[1].beats.pop())),
        Ok(())
    );
    assert_eq!(
        check(|all| all.villagers[1].thorns[1].beats.truncate(1)),
        refused("invalid_beats")
    );
    assert_eq!(
        check(|all| all.villagers[1].later[0].beats[1].say = " ".into()),
        refused("invalid_beat")
    );
    assert_eq!(
        check(|all| all.more[0].answers.push("whatever".into())),
        refused("unknown_phrase")
    );
}

#[test]
fn only_somebody_with_a_room_and_out_of_the_thorns_is_visited_inside() {
    assert_eq!(
        check(|all| all.villagers[1].later[0].inside = true),
        refused("invalid_place"),
        "the square has no walls"
    );
    // A room nobody has anything to say in is an empty one.
    assert_eq!(
        check(|all| {
            let shop = all.villagers.iter_mut();
            let shop = shop
                .into_iter()
                .find(|story| story.villager == "shopkeeper");
            shop.unwrap().later.retain(|scene| !scene.inside);
        }),
        refused("incomplete_story")
    );
    let shop = |change: &dyn Fn(&mut stories::VillagerStory)| {
        check(|all| {
            let story = all.villagers.iter_mut();
            change(
                story
                    .into_iter()
                    .find(|story| story.villager == "shopkeeper")
                    .unwrap(),
            );
        })
    };
    assert_eq!(
        shop(&|story| story.thorns[0].inside = true),
        refused("invalid_place")
    );
    assert_eq!(
        shop(&|story| story.later[1].inside = false),
        refused("invalid_place"),
        "a box that nobody can see"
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
    assert_eq!(scene("In the café of {village}: {menu}"), Ok(()));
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
            .validate(
                registry.village_templates(),
                &book,
                registry.first_words(),
                &registry.behavioral_shaping().visits,
            )
            .map_err(|error| error.code)
    };
    assert_eq!(
        with(&|book| book.openers.retain(|opener| opener.id != "shop-stuck")),
        refused("missing_first_line")
    );
    assert_eq!(
        with(&|book| {
            let mut stray = book.openers[0].clone();
            stray.id = "nowhere".into();
            book.openers.push(stray);
        }),
        refused("unknown_scene")
    );
}

#[test]
fn a_wish_belongs_to_the_visit_after_the_thorns() {
    assert_eq!(
        check(|all| {
            let mut early = all.wishes[0].clone();
            early.id = "early".into();
            early.scene = "square-stuck".into();
            all.wishes.push(early);
        }),
        refused("unknown_scene")
    );
    assert_eq!(check(|all| drop(all.wishes.pop())), refused("missing_wish"));
    // A choice is made with the words that are offered for it.
    assert_eq!(
        check(|all| drop(all.wishes[0].options.pop())),
        refused("invalid_options")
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
fn what_is_told_goes_by_the_thorns_by_the_wish_and_by_the_place() {
    let registry = Registry::bundled().unwrap();
    let told = |villager: &str, inside, new, thorns, undecided| {
        let story = registry.stories().of(villager).unwrap();
        let at = Standing {
            new,
            thorns,
            undecided,
        };
        let scenes = story.turns(inside, at).into_iter();
        scenes.map(|scene| scene.id.as_str()).collect::<Vec<_>>()
    };
    let (outside, inside) = (false, true);
    // Over the thorns, there are outdoor rescue scenes and no way in.
    let stuck = told("shopkeeper", outside, true, true, true);
    assert_eq!((stuck[0], stuck.len()), ("shop-stuck", 3));
    assert!(stuck.iter().all(|scene| scene.starts_with("shop-stuck")));
    assert!(told("shopkeeper", inside, true, true, true).is_empty());
    // What they need comes up at the door until it has been decided. After that they ask in.
    let free = |place, undecided| told("shopkeeper", place, false, false, undecided);
    assert_eq!(free(outside, true), ["shop-awning"]);
    assert!(free(outside, false).is_empty());
    let shop = ["shop-counter", "shop-box", "shop-window", "shop-order"];
    assert_eq!(
        (free(inside, true), free(inside, false)),
        (shop.to_vec(), shop.to_vec())
    );
    // The square has no walls.
    let square = |place| told("greeter-neighbor", place, false, false, false);
    let news = [
        "square-news",
        "square-key",
        "square-notice",
        "square-market",
    ];
    assert_eq!(square(outside), news);
    assert!(square(inside).is_empty());
    // Whoever runs the welcome center is met wherever that is, and talks about the thorns as long
    // as there are any.
    let guide = |place, new, thorns| told("guide", place, new, thorns, false);
    assert_eq!(guide(outside, true, true), ["guide-arrival"]);
    assert_eq!(guide(inside, true, false), ["guide-arrival"]);
    assert!(guide(outside, false, true).is_empty());
    assert_eq!(
        guide(inside, false, true),
        ["guide-next", "guide-map", "guide-place"]
    );
    assert_eq!(
        guide(inside, false, false),
        ["guide-sign", "guide-postcard", "guide-day", "guide-room"]
    );
}

#[test]
fn in_the_cafe_it_is_about_ordering_and_in_the_shop_about_buying() {
    let registry = Registry::bundled().unwrap();
    for (villager, scene) in [("barista", "cafe-order"), ("shopkeeper", "shop-counter")] {
        let first = &registry.stories().of(villager).unwrap().later[0];
        assert_eq!(first.id, scene);
        assert!(first.inside && first.beats[0].wares, "{scene}");
    }
    // Nobody else has anything to sell.
    assert_eq!(
        check(|all| all.villagers[0].later[0].beats[0].wares = true),
        refused("nothing_to_sell")
    );
    let menu = |change: &dyn Fn(&mut world::VillageTemplates)| {
        let mut templates = registry.village_templates().clone();
        change(&mut templates);
        let (first, visits) = (
            registry.first_words(),
            &registry.behavioral_shaping().visits,
        );
        templates
            .validate()
            .and_then(|()| {
                registry
                    .stories()
                    .validate(&templates, registry.phrasebook(), first, visits)
            })
            .map_err(|error| error.code)
    };
    assert_eq!(menu(&|_| ()), Ok(()));
    assert_eq!(
        menu(&|all| all.menu[0].phrase = "lobster".into()),
        refused("unknown_phrase")
    );
    assert_eq!(menu(&|all| all.menu[0].price = 0), refused("invalid_menu"));
    assert_eq!(menu(&|all| all.menu.clear()), refused("empty_menu"));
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

/// A talk in Riyadh began with “Do you want red, blue or green?”, and nobody could tell what for.
#[test]
fn nobody_begins_with_a_question_about_nothing() {
    // The second scene of the welcome center asks yes or no, and the sign about the learner for a color.
    let first = |short: &str| {
        let short = short.to_owned();
        check(move |all| {
            let beat = &mut all.villagers[0].later[0].beats[0];
            beat.answers = ["red", "blue", "green"].map(str::to_owned).to_vec();
            beat.short = short.clone();
        })
    };
    assert_eq!(
        first("Hello! A door for our town! Red, blue or green?"),
        Ok(())
    );
    for nonsense in [
        "Do you want red, blue or green?",
        "Hello! Red, blue or green?",
    ] {
        assert_eq!(first(nonsense), refused("nothing_to_talk_about"));
    }
}

#[test]
fn what_is_said_to_a_beginner_is_short_and_whole() {
    let later = |short: &str, answers: &[&str]| {
        let answers: Vec<String> = answers.iter().map(|one| (*one).to_owned()).collect();
        let short = short.to_owned();
        check(move |all| {
            let beat = &mut all.villagers[0].later[0].beats[1];
            beat.answers.clone_from(&answers);
            beat.short = short.clone();
        })
    };
    assert_eq!(later("Good! Coffee or tea?", &["coffee", "tea"]), Ok(()));
    // Whatever the AI fills in counts as one word.
    let filled = "[One thing that this place is known for, in two words], here! Is it good?";
    assert_eq!(later(filled, &["yes", "no"]), Ok(()));
    for wrong in [
        "",
        "Hello {name}",
        "The [known is here! Is it good?",
        &"word ".repeat(15),
    ] {
        assert_eq!(later(wrong, &["yes"]), refused("invalid_short"), "{wrong}");
    }
    assert_eq!(
        later("And what now?", &["coffee", "tea"]),
        refused("nothing_to_choose")
    );
    assert_eq!(
        later("It is good.", &["yes", "no"]),
        refused("invalid_question")
    );
    // Whoever has just begun does not know what a scarecrow is, and no talk is made of such words.
    assert_eq!(
        later("Do you like my scarecrow?", &["yes", "no"]),
        refused("not_a_first_word")
    );
    // The line that was written in every language is the same one.
    assert_eq!(
        check(
            |all| all.villagers[0].first.as_mut().unwrap().beats[0].short =
                "A skeleton! Do you speak my language?".into()
        ),
        refused("other_first_line")
    );
}
