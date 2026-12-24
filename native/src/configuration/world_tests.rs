use super::*;

#[test]
fn bundled_world_and_behavioral_shaping_content_loads_and_validates() {
    let registry = Registry::bundled().expect("bundled registry must validate");
    assert!(
        registry.world_regions().regions.len() >= 21,
        "world regions should cover all bundled languages"
    );
    assert!(
        registry.village_templates().templates.len() >= 3,
        "expected curated starter village templates"
    );
    assert!(registry.behavioral_shaping().transparency.open_book);
    assert!(
        registry
            .behavioral_shaping()
            .shop_pricing
            .gesture_assisted_allowed
    );
    assert_eq!(
        registry
            .behavioral_shaping()
            .effective_shop_price(100, false),
        100
    );
    assert_eq!(
        registry
            .behavioral_shaping()
            .effective_shop_price(100, true),
        70
    );
}

#[test]
fn world_regions_reject_out_of_range_coordinates_and_unknown_references() {
    let registry = Registry::bundled().unwrap();
    let templates = registry.village_templates();

    let mut bad_coords = registry.world_regions().clone();
    bad_coords.regions[0].coordinates.lat = 95.0;
    assert_eq!(
        bad_coords
            .validate(&registry.languages, templates)
            .unwrap_err()
            .code,
        "invalid_coordinates"
    );

    for zone in ["", "Madrid", "Europe/", "Europe/Madrid (summer)", "+01:00"] {
        let mut bad_zone = registry.world_regions().clone();
        bad_zone.regions[0].time_zone = zone.into();
        assert_eq!(
            bad_zone
                .validate(&registry.languages, templates)
                .unwrap_err()
                .code,
            "invalid_time_zone",
            "{zone}"
        );
    }

    let mut bad_lang = registry.world_regions().clone();
    bad_lang.regions[0].default_language = "klingon".into();
    assert_eq!(
        bad_lang
            .validate(&registry.languages, templates)
            .unwrap_err()
            .code,
        "unknown_language"
    );

    let mut bad_variety = registry.world_regions().clone();
    bad_variety.regions[0].default_variety = "french-france".into();
    assert_eq!(
        bad_variety
            .validate(&registry.languages, templates)
            .unwrap_err()
            .code,
        "unknown_variety"
    );

    let mut bad_template = registry.world_regions().clone();
    bad_template.regions[0].default_template = "nonexistent-template".into();
    assert_eq!(
        bad_template
            .validate(&registry.languages, templates)
            .unwrap_err()
            .code,
        "unknown_template"
    );
}

#[test]
fn village_templates_reject_bad_tiers_and_out_of_bounds_slots() {
    let registry = Registry::bundled().unwrap();

    let mut bad_tiers = registry.village_templates().clone();
    bad_tiers.location_archetypes[0].tiers[1].tier = 4;
    assert_eq!(bad_tiers.validate().unwrap_err().code, "tier_sequence");

    let mut bad_slot = registry.village_templates().clone();
    bad_slot.templates[0].layout_slots[0].x = 1.5;
    assert_eq!(
        bad_slot.validate().unwrap_err().code,
        "invalid_slot_coordinates"
    );
}

#[test]
fn behavioral_shaping_rejects_secret_policy_gaps_and_impossible_drop_tables() {
    let registry = Registry::bundled().unwrap();

    let mut secret = registry.behavioral_shaping().clone();
    secret.transparency.open_book = false;
    assert_eq!(secret.validate().unwrap_err().code, "transparency_required");

    let mut bad_arc = registry.behavioral_shaping().clone();
    bad_arc.difficulty_pacing.session_arc[1].min_turn = 4;
    assert_eq!(bad_arc.validate().unwrap_err().code, "session_arc_gap");

    let mut bad_drops = registry.behavioral_shaping().clone();
    bad_drops.variable_rewards.drop_table[0].probability = 0.9;
    bad_drops.variable_rewards.drop_table[1].probability = 0.3;
    assert_eq!(
        bad_drops.validate().unwrap_err().code,
        "drop_probability_exceeds_one"
    );
}

#[test]
fn every_region_names_one_resident_per_villager_with_the_right_romanization() {
    let registry = Registry::bundled().unwrap();
    let rejects = |change: &dyn Fn(&mut world::WorldRegions), code: &str| {
        let mut regions = registry.world_regions().clone();
        change(&mut regions);
        assert_eq!(
            regions
                .validate(&registry.languages, registry.village_templates())
                .unwrap_err()
                .code,
            code
        );
    };
    rejects(
        &|regions| {
            regions.regions[0].residents.pop();
        },
        "missing_resident",
    );
    rejects(
        &|regions| {
            let copy = regions.regions[0].residents[0].name.clone();
            regions.regions[0].residents[1].name = copy;
        },
        "invalid_resident_name",
    );
    rejects(
        &|regions| regions.regions[0].residents[0].romanized_name = Some("Carmen".into()),
        "resident_romanization",
    );
    rejects(
        &|regions| {
            for region in &mut regions.regions {
                region.residents[0].romanized_name = None;
            }
        },
        "resident_romanization",
    );
    rejects(
        &|regions| regions.regions[0].look.paints.clear(),
        "empty_look_choice",
    );
    rejects(
        &|regions| {
            regions
                .regions
                .retain(|region| region.default_language != "irish");
        },
        "language_without_region",
    );
}

#[test]
fn a_language_spoken_away_from_home_borrows_residents_who_speak_it() {
    let registry = Registry::bundled().unwrap();
    let regions = registry.world_regions();
    let keeper = |region: &str, language: &str, variety: &str| {
        regions
            .resident(region, language, variety, "shopkeeper")
            .unwrap()
            .name
            .clone()
    };
    assert_eq!(
        keeper("oaxaca-valley", "spanish", "spanish-spain"),
        "Carmen"
    );
    assert_eq!(keeper("kyoto-lanes", "spanish", "spanish-spain"), "Manuel");
    assert_eq!(
        keeper("kyoto-lanes", "french", "french-canada"),
        "Geneviève"
    );
}

#[test]
fn scenes_only_use_placeholders_the_village_can_fill() {
    let registry = Registry::bundled().unwrap();
    let mut templates = registry.village_templates().clone();
    templates.villagers[0].scene = "Welcome to {town}.".into();
    assert_eq!(
        templates.validate().unwrap_err().code,
        "unknown_placeholder"
    );
    templates.villagers[0].scene = "word ".repeat(200);
    assert_eq!(templates.validate().unwrap_err().code, "invalid_scene");
}

#[test]
fn a_villager_opens_on_the_first_scene_once_and_then_takes_the_others_in_turn() {
    let registry = Registry::bundled().unwrap();
    let mut templates = registry.village_templates().clone();
    let keeper = templates.villager("shopkeeper").unwrap().clone();
    let scene = |earlier| templates.scene(&keeper, "Here", 1, earlier);
    let mut seen: Vec<_> = (0..=keeper.later_scenes.len()).map(scene).collect();
    assert!(
        seen.iter()
            .all(|scene| scene.contains("Here") && scene.contains("Loaf of bread (15)"))
    );
    assert_eq!(scene(keeper.later_scenes.len() + 1), seen[1]);
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), keeper.later_scenes.len() + 1);

    templates.villagers[0].later_scenes[0] = "Back in {town}.".into();
    assert_eq!(
        templates.validate().unwrap_err().code,
        "unknown_placeholder"
    );
    templates.villagers[0].later_scenes.clear();
    assert_eq!(
        templates.validate().unwrap_err().code,
        "missing_later_scenes"
    );
}

#[test]
fn a_village_opens_with_a_welcome_center_and_only_in_languages_that_exist() {
    let registry = Registry::bundled().unwrap();
    let mut templates = registry.village_templates().clone();
    let welcome = templates.templates[0]
        .layout_slots
        .iter_mut()
        .find(|slot| slot.archetype_id == "welcome")
        .unwrap();
    welcome.unlocked_by_default = false;
    welcome.initial_tier = 0;
    assert_eq!(
        templates.validate().unwrap_err().code,
        "missing_starter_locations"
    );
    for (open, code) in [
        (vec![], "nothing_open"),
        (vec!["klingon".to_owned()], "unknown_language"),
    ] {
        let mut regions = registry.world_regions().clone();
        regions.open_languages = open;
        assert_eq!(
            regions
                .validate(&registry.languages, registry.village_templates())
                .unwrap_err()
                .code,
            code
        );
    }
}

#[test]
fn everybody_in_an_open_language_has_a_voice_the_app_can_speak_in() {
    let registry = Registry::bundled().unwrap();
    let check = |change: &dyn Fn(&mut world::WorldRegions)| {
        let mut regions = registry.world_regions().clone();
        change(&mut regions);
        regions
            .validate(&registry.languages, registry.village_templates())
            .map_err(|error| error.code)
    };
    let refused = || Err("resident_voice".to_owned());
    let voice = |region: &'static str, voice: Option<&'static str>| {
        check(&move |regions: &mut world::WorldRegions| {
            let place = regions.regions.iter_mut().find(|r| r.id == region).unwrap();
            place.residents[0].voice = voice.map(str::to_owned);
        })
    };
    assert_eq!(voice("levant-hills", Some("sage")), Ok(()));
    assert_eq!(voice("levant-hills", None), refused());
    assert_eq!(voice("levant-hills", Some("fable")), refused());
    // Next door to each other, people can be told apart by ear.
    for region in &registry.world_regions().regions {
        if registry.world_regions().open(&region.default_language) {
            let first: std::collections::BTreeSet<_> =
                region.residents.iter().take(4).map(|r| &r.voice).collect();
            assert_eq!(first.len(), 4, "{}", region.id);
        }
    }
}

#[test]
fn first_lines_belong_to_a_role_and_take_turns() {
    let registry = Registry::bundled().unwrap();
    let said = |variety, role, earlier| {
        registry
            .phrasebook()
            .opener("arabic", variety, role, earlier)
            .map(|(opener, line)| (opener.id.as_str(), line.text.as_str()))
            .unwrap()
    };
    let levantine = "arabic-levantine";
    assert_eq!(said(levantine, "neighbor", 0).0, "meet");
    assert_eq!(said(levantine, "shopkeeper", 0).0, "meet-keeper");
    assert_eq!(said(levantine, "shopkeeper", 3).0, "keeper-again");
    let later: Vec<_> = (1..5)
        .map(|earlier| said(levantine, "neighbor", earlier).0)
        .collect();
    assert_eq!(later, ["how-are-you", "coffee", "how-are-you", "coffee"]);
    assert_ne!(
        said(levantine, "neighbor", 0).1,
        said("arabic-modern-standard", "neighbor", 0).1
    );
    assert!(
        registry
            .phrasebook()
            .opener("thai", "thai-thailand", "neighbor", 0)
            .is_none()
    );
}

#[test]
fn the_phrasebook_says_everything_in_every_variety_that_is_open() {
    let registry = Registry::bundled().unwrap();
    let open = &registry.world_regions().open_languages;
    let goods = &registry.village_templates().shop_items;
    let check = |book: &phrasebook::Phrasebook| book.validate(&registry.languages, open, goods);
    check(registry.phrasebook()).unwrap();
    let rejects = |change: &dyn Fn(&mut phrasebook::Phrasebook), code: &str| {
        let mut book = registry.phrasebook().clone();
        change(&mut book);
        assert_eq!(check(&book).unwrap_err().code, code);
    };
    rejects(
        &|book| {
            book.languages.remove("arabic");
        },
        "missing_language",
    );
    rejects(
        &|book| {
            let spanish = book.languages.get_mut("spanish").unwrap();
            spanish.lines.remove("please");
        },
        "missing_line",
    );
    rejects(
        &|book| {
            let arabic = book.languages.get_mut("arabic").unwrap();
            arabic.goods.get_mut("warm-loaf").unwrap().romanized = None;
        },
        "line_romanization",
    );
    rejects(
        &|book| {
            let spanish = book.languages.get_mut("spanish").unwrap();
            spanish.lines.get_mut("please").unwrap().romanized = Some("por favor".into());
        },
        "line_romanization",
    );
    rejects(
        &|book| {
            let spanish = book.languages.get_mut("spanish").unwrap();
            let line = spanish.goods["warm-loaf"].clone();
            spanish.goods.insert("spaceship".into(), line);
        },
        "unknown_line",
    );
    rejects(&|book| book.farewell = "so-long".into(), "unknown_phrase");
    rejects(&|book| book.welcome = "come-in".into(), "unknown_phrase");
    rejects(&|book| book.thanks = "cheers".into(), "unknown_phrase");
    rejects(
        &|book| {
            let spanish = book.languages.get_mut("spanish").unwrap();
            spanish
                .varieties
                .insert("french-france".into(), Default::default());
        },
        "unknown_variety",
    );
    // Everybody has something to say first, which the learner has been given an answer to.
    rejects(
        &|book| book.openers.retain(|opener| opener.again),
        "missing_opener",
    );
    rejects(
        &|book| book.openers[0].answers = vec!["no-idea".into()],
        "invalid_opener",
    );
    rejects(
        &|book| {
            let arabic = book.languages.get_mut("arabic").unwrap();
            arabic.openers.remove("coffee");
        },
        "missing_line",
    );
    // Somebody who knows nothing about a language is told something about it.
    rejects(
        &|book| book.languages.get_mut("spanish").unwrap().notes.clear(),
        "invalid_notes",
    );
    rejects(
        &|book| {
            let arabic = book.languages.get_mut("arabic").unwrap();
            let levantine = arabic.varieties.get_mut("arabic-levantine").unwrap();
            levantine.notes.push(" ".into());
        },
        "invalid_notes",
    );
}

#[test]
fn a_visit_has_room_for_a_goodbye_and_pays_for_it() {
    let registry = Registry::bundled().unwrap();
    let mut short = registry.behavioral_shaping().clone();
    short.visits.guide_replies = 1;
    assert_eq!(short.validate().unwrap_err().code, "invalid_visits");
    let mut unpaid = registry.behavioral_shaping().clone();
    unpaid.economy_rewards.coins_per_finished_visit = 0;
    assert_eq!(unpaid.validate().unwrap_err().code, "invalid_visit_reward");
    let mut given_away = registry.behavioral_shaping().clone();
    given_away.visits.next_level_after = 0;
    assert_eq!(
        given_away.validate().unwrap_err().code,
        "invalid_next_level"
    );
}

#[test]
fn a_visit_pays_more_the_harder_it_was() {
    let registry = Registry::bundled().unwrap();
    let policy = registry.behavioral_shaping();
    let paid =
        crate::configuration::difficulty::LEVELS.map(|level| policy.finished_visit_coins(&level));
    assert_eq!(paid, [10, 15, 20, 25, 30]);
}

#[test]
fn coins_follow_the_published_streak_and_bonus_rules() {
    let registry = Registry::bundled().unwrap();
    let policy = registry.behavioral_shaping();
    assert_eq!(policy.understood_turn_coins(0), 8);
    assert_eq!(policy.understood_turn_coins(5), 10);
    assert_eq!(policy.understood_turn_coins(10), 12);
    assert_eq!(policy.understood_turn_coins(400), 12, "the bonus is capped");
    let drawn = (0..20_000)
        .filter(|turn| policy.bonus_for_turn(&format!("turn-{turn}")).is_some())
        .count() as f64
        / 20_000.0;
    let promised: f64 = policy
        .variable_rewards
        .drop_table
        .iter()
        .map(|drop| drop.probability)
        .sum();
    assert!(
        (drawn - promised).abs() < 0.015,
        "{drawn} against {promised}"
    );
}
