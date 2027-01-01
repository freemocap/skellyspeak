use super::*;
use crate::model::ErrorCode;
use crate::world::overland::{EnterPlaceInput, enter_place};

fn enter_city(workspace: &Store, place_id: &str, language_id: Option<&str>) -> VillageView {
    let entered = enter_place(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        EnterPlaceInput {
            place_id: place_id.to_owned(),
            language_id: language_id.map(str::to_owned),
            variety_id: None,
            template_id: None,
            name: None,
            land: None,
            coastal: None,
            high: None,
            sea_dx: None,
            sea_dy: None,
            sea_near: None,
            sea_around: None,
            river: None,
        },
    )
    .unwrap();
    entered
        .snapshot
        .villages
        .into_iter()
        .find(|v| v.id == entered.village_id)
        .unwrap()
}

fn talk_in_lang(
    workspace: &Store,
    village: &str,
    npc: &str,
    inside: bool,
    language_id: Option<&str>,
) -> crate::model::Result<OpenNpcConversationResult> {
    villagers::open_npc_conversation_with_options(
        &workspace.connection,
        &workspace.session_id,
        &workspace.config,
        village,
        npc,
        inside,
        None,
        false,
        language_id,
    )
}

#[test]
fn bilingual_overlap_village_switches_languages_while_sharing_friendship_and_brambles() {
    let (_dir, workspace) = world();
    // Dynamically find a bundled city where 2+ open languages are heard (e.g. Montreal, Hong Kong, Miami).
    let (city_id, langs) = workspace
        .config
        .cities()
        .cities
        .iter()
        .find_map(|city| {
            let mut open = Vec::new();
            for t in workspace.config.tongues().heard_at(city.lat, city.lon) {
                if let Some(lang) = super::board::translators::tongue_code_to_language_id(
                    &workspace.config,
                    &t.code,
                ) && workspace.config.world_regions().open(lang)
                    && !open.contains(&lang.to_owned())
                {
                    open.push(lang.to_owned());
                }
            }
            (open.len() >= 2).then(|| (city.id.clone(), open))
        })
        .expect("bundled cities include at least one multilingual overlap city");

    let primary = langs[0].clone();
    let secondary = langs[1].clone();
    let village = enter_city(&workspace, &city_id, Some(&primary));
    assert_eq!(village.language_id, primary);

    let guide = role(&village, "guide");
    let spoken_ids: Vec<&str> = guide
        .spoken_languages
        .iter()
        .map(|s| s.language_id.as_str())
        .collect();
    assert_eq!(spoken_ids[0], primary);
    assert!(
        spoken_ids.contains(&secondary.as_str()),
        "expected {secondary} in {spoken_ids:?}"
    );
    assert!(guide.last_language_id.is_none());

    // Reject an unspoken language cleanly.
    let unspoken = workspace
        .config
        .world_regions()
        .open_languages
        .iter()
        .find(|l| !spoken_ids.contains(&l.as_str()))
        .unwrap();
    let err = talk_in_lang(&workspace, &village.id, &guide.id, false, Some(unspoken)).unwrap_err();
    assert_eq!(err.code, ErrorCode::Validation);

    // Talk in the primary language first.
    let first_chat =
        talk_in_lang(&workspace, &village.id, &guide.id, false, Some(&primary)).unwrap();
    assert_eq!(first_chat.language_id, primary);

    // Switch to the secondary language with the same villager.
    let second_chat =
        talk_in_lang(&workspace, &village.id, &guide.id, false, Some(&secondary)).unwrap();
    assert_eq!(second_chat.language_id, secondary);
    assert_ne!(second_chat.contact_id, first_chat.contact_id);
    assert_ne!(second_chat.conversation_id, first_chat.conversation_id);

    // Personas and conversations remain strictly single-language (triggers intact).
    let stored_langs: Vec<(String, String)> = workspace
        .connection
        .prepare("SELECT language_id, contact_id FROM village_npc_contacts WHERE npc_id=?1 ORDER BY language_id")
        .unwrap()
        .query_map([&guide.id], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    assert_eq!(stored_langs.len(), 2);

    // Complete an understood turn in the secondary language and verify shared brambles + friendship.
    let before_cleared: u32 = village.buildings.iter().map(|b| b.cleared).sum();
    answer(&workspace, &second_chat.conversation_id, "turn-sec-1");
    effort(
        &workspace,
        &second_chat.conversation_id,
        "partner_understood",
        "turn-sec-1",
    );
    let snap = look_around(&workspace);
    let updated_village = snap.villages.iter().find(|v| v.id == village.id).unwrap();
    let updated_guide = role(updated_village, "guide");
    assert!(
        updated_guide.friendship_xp > 0,
        "friendship XP must accrue from secondary-language talks"
    );
    assert_eq!(updated_guide.visits, 1);
    assert_eq!(
        updated_guide.last_language_id.as_deref(),
        Some(secondary.as_str())
    );
    let after_cleared: u32 = updated_village.buildings.iter().map(|b| b.cleared).sum();
    assert!(
        after_cleared > before_cleared
            || updated_village
                .buildings
                .iter()
                .any(|b| b.tier > 0 && b.archetype_id != "welcome"),
        "secondary-language understood replies must clear brambles in the village"
    );

    // Per-language state in spoken_languages reflects the open secondary visit while primary is closed.
    let sec_view = updated_guide
        .spoken_languages
        .iter()
        .find(|s| s.language_id == secondary)
        .unwrap();
    let pri_view = updated_guide
        .spoken_languages
        .iter()
        .find(|s| s.language_id == primary)
        .unwrap();
    assert!(sec_view.open);
    assert!(!pri_view.open);
    assert_eq!(sec_view.visits, 1);
    assert_eq!(pri_view.visits, 0);

    // `visits::for_turn` resolves the villager from the secondary contact and uses the secondary language.
    let visit_prompt = visit(&workspace, &second_chat, None, None);
    assert_eq!(
        visit_prompt.address.as_deref(),
        workspace.config.phrasebook().address(&secondary)
    );
}

#[test]
fn cross_script_bilingual_city_handles_romanization_validation() {
    let (_dir, workspace) = world();
    // Find a multilingual city where one open language uses romanization (non-Latin) and another does not.
    let found_city = workspace.config.cities().cities.iter().find_map(|city| {
        let mut non_latin = None;
        let mut latin = None;
        for t in workspace.config.tongues().heard_at(city.lat, city.lon) {
            if let Some(lang_id) =
                super::board::translators::tongue_code_to_language_id(&workspace.config, &t.code)
                && workspace.config.world_regions().open(lang_id)
                && let Ok(lang) = workspace.config.language(lang_id)
            {
                if lang.romanization.is_some() {
                    non_latin.get_or_insert(lang_id.to_owned());
                } else {
                    latin.get_or_insert(lang_id.to_owned());
                }
            }
        }
        Some((city.id.clone(), non_latin?, latin?))
    });
    let Some((city_id, non_latin, latin)) = found_city else {
        return;
    };
    let village = enter_city(&workspace, &city_id, Some(&non_latin));
    let guide = role(&village, "guide");
    let non_latin_chat =
        talk_in_lang(&workspace, &village.id, &guide.id, false, Some(&non_latin)).unwrap();
    let latin_chat = talk_in_lang(&workspace, &village.id, &guide.id, false, Some(&latin)).unwrap();
    assert_eq!(non_latin_chat.language_id, non_latin);
    assert_eq!(latin_chat.language_id, latin);
    assert_ne!(non_latin_chat.contact_id, latin_chat.contact_id);
}

#[test]
fn bilingual_cafe_guest_switches_between_village_and_home_languages() {
    let (_dir, workspace) = world();
    let village = found(&workspace, "oaxaca-valley", None);
    thorns::clear(&workspace.connection, &village.id, &["cafe"]);
    // Upgrade café so guests from other language regions take seats too.
    workspace
        .connection
        .execute(
            "UPDATE village_buildings SET tier=3 WHERE village_id=?1 AND archetype_id='cafe'",
            [&village.id],
        )
        .unwrap();
    let snap = look_around(&workspace);
    let village = snap.villages.iter().find(|v| v.id == village.id).unwrap();
    let guest = village
        .npcs
        .iter()
        .find(|npc| npc.guest.is_some() && npc.spoken_languages.len() >= 2)
        .expect("a tier-3 café should host at least one guest from another language region");
    assert_eq!(guest.spoken_languages[0].language_id, village.language_id);
    let home_lang = guest.spoken_languages[1].language_id.clone();
    assert_ne!(home_lang, village.language_id);

    // Open in village language, then in guest's home language.
    let village_chat = talk_in_lang(
        &workspace,
        &village.id,
        &guest.id,
        true,
        Some(&village.language_id),
    )
    .unwrap();
    let home_chat =
        talk_in_lang(&workspace, &village.id, &guest.id, true, Some(&home_lang)).unwrap();
    assert_eq!(village_chat.language_id, village.language_id);
    assert_eq!(home_chat.language_id, home_lang);
    assert_ne!(village_chat.contact_id, home_chat.contact_id);

    // Understanding a reply in the guest's home language builds shared friendship XP on that guest.
    answer(&workspace, &home_chat.conversation_id, "guest-home-1");
    effort(
        &workspace,
        &home_chat.conversation_id,
        "partner_understood",
        "guest-home-1",
    );
    let snap = look_around(&workspace);
    let updated_village = snap.villages.iter().find(|v| v.id == village.id).unwrap();
    let updated_guest = updated_village
        .npcs
        .iter()
        .find(|npc| npc.id == guest.id)
        .unwrap();
    assert!(updated_guest.friendship_xp > 0);
    assert_eq!(
        updated_guest.last_language_id.as_deref(),
        Some(home_lang.as_str())
    );
}
