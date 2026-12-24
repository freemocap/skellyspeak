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
