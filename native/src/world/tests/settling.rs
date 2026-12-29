//! What a town is laid out like from the moment somebody comes there.
use super::*;
use crate::configuration::world::TownSetting;
use crate::world::overland::{EnterPlaceInput, enter_place};

/// Comes to a place, and finds what the map knows about it.
fn arrive(workspace: &Store, place: &str, hints: EnterPlaceInput) -> VillageView {
    let input = EnterPlaceInput {
        place_id: place.into(),
        ..hints
    };
    let there = enter_place(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        input,
    )
    .unwrap();
    let mut villages = there.snapshot.villages.into_iter();
    villages.find(|one| one.id == there.village_id).unwrap()
}

/// A plain without water, and nothing chosen.
fn plain() -> EnterPlaceInput {
    EnterPlaceInput {
        place_id: String::new(),
        language_id: None,
        variety_id: None,
        template_id: None,
        name: None,
        land: Some("steppe".into()),
        coastal: Some(false),
        high: Some(0.1),
        sea_dx: None,
        sea_dy: None,
        sea_near: None,
        sea_around: Some(0.0),
        river: Some(0),
    }
}

#[test]
fn a_town_nobody_has_written_about_lies_as_its_land_does_and_stays_so() {
    let (_dir, workspace) = world();
    let hints = EnterPlaceInput {
        high: Some(0.65),
        ..plain()
    };
    let caracas = arrive(&workspace, "city-caracas", hints);
    assert_eq!(caracas.setting, Some(TownSetting::MountainPass));
    assert_eq!(caracas.template_id, "cozy-crossroads");
    assert_eq!(caracas.flavor["setting"], "mountain-pass");
    let variant = caracas.flavor["variant"].as_u64().unwrap();
    assert!(variant < 8);
    // Another look at the map changes nothing about it.
    let again = arrive(&workspace, "city-caracas", plain());
    assert_eq!(again.id, caracas.id);
    assert_eq!(
        (again.setting, &again.flavor),
        (caracas.setting, &caracas.flavor)
    );

    let by_the_sea = || EnterPlaceInput {
        coastal: Some(true),
        sea_dx: Some(1.0),
        sea_dy: Some(0.0),
        sea_near: Some(0.33),
        ..plain()
    };
    let coast = arrive(&workspace, "city-mumbai", by_the_sea());
    assert_eq!(coast.setting, Some(TownSetting::Harbor));
    assert_eq!(coast.template_id, "harbor-market");
    let island = EnterPlaceInput {
        sea_around: Some(0.98),
        ..by_the_sea()
    };
    let island = arrive(&workspace, "city-male", island);
    assert_eq!(island.setting, Some(TownSetting::IslandFerry));
    assert_eq!(island.template_id, "harbor-market");
    // Water that lies in no direction lies in all of them.
    let all_around = EnterPlaceInput {
        coastal: Some(true),
        sea_around: None,
        ..plain()
    };
    let island = arrive(&workspace, "city-funafuti", all_around);
    assert_eq!(island.setting, Some(TownSetting::IslandFerry));

    // One from before any of this was decided keeps its look.
    let forget = "UPDATE villages SET flavor_json=json_remove(flavor_json,'$.setting','$.variant')";
    workspace.connection.execute(forget, []).unwrap();
    let villages = look_around(&workspace).villages;
    assert_eq!(villages.len(), 4);
    assert!(villages.iter().all(|village| village.setting.is_none()));
}

#[test]
fn what_somebody_has_written_or_chosen_comes_before_what_the_map_knows() {
    let (_dir, workspace) = world();
    // The houses go with the slope that La Paz is written to lie on.
    let hints = EnterPlaceInput {
        high: Some(0.52),
        ..plain()
    };
    let la_paz = arrive(&workspace, "city-la-paz", hints);
    assert_eq!(la_paz.setting, Some(TownSetting::Hillside));
    assert_eq!(la_paz.template_id, "hillside-hamlet");
    assert!(la_paz.flavor["setting"].is_null() && la_paz.flavor["variant"].is_null());
    // Before, it had other houses, and could not even be drawn.
    let before = "UPDATE villages SET template_id='cozy-crossroads'";
    workspace.connection.execute(before, []).unwrap();
    let la_paz = &look_around(&workspace).villages[0];
    assert_eq!(la_paz.setting, Some(TownSetting::MountainPass));

    // Whoever wants the houses of a harbor in the middle of the country has them, and the harbor with them.
    let chosen = EnterPlaceInput {
        template_id: Some("harbor-market".into()),
        ..plain()
    };
    let inland = arrive(&workspace, "city-yangon", chosen);
    assert_eq!(
        (inland.setting, inland.template_id.as_str()),
        (None, "harbor-market")
    );
    // Out in the open nobody has laid out anything.
    let peak = arrive(&workspace, "bus", plain());
    assert_eq!((peak.setting, peak.kind.as_str()), (None, "sight"));
    assert!(peak.flavor["setting"].is_null());
}
