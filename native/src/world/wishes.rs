//! What the learner decides for a villager by saying it. Nothing has to be pressed and no AI is
//! asked: the word is enough, in any form the phrasebook lists.
use super::{earnings, thorns};
use crate::configuration::{Registry, phrasebook::Phrasebook, stories::Wish};
use crate::drill::comparison::matching_view;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use unicode_segmentation::UnicodeSegmentation;

/// The words of a text as they are compared: whatever the writing system, without marks,
/// capitals and punctuation.
fn words(text: &str) -> Vec<String> {
    text.unicode_words()
        .map(matching_view)
        .filter(|word| !word.is_empty())
        .collect()
}

/// The one option a text names. Naming two of them decides nothing.
fn named<'a>(
    book: &Phrasebook,
    language: &str,
    variety: &str,
    wish: &'a Wish,
    text: &str,
) -> Option<&'a str> {
    let said = words(text);
    let mut found = wish.options.iter().filter(|option| {
        book.forms(language, variety, option).iter().any(|form| {
            let form = words(form);
            !form.is_empty() && said.windows(form.len()).any(|run| run == form)
        })
    });
    let only = found.next()?;
    found.next().is_none().then_some(only.as_str())
}

/// What has been decided in a village: each wish with the option that was chosen.
pub(super) fn decided(db: &Connection, village: &str) -> Result<Vec<(String, String)>> {
    Ok(db
        .prepare(
            "SELECT wish_id,option_id FROM village_wishes WHERE village_id=?1 ORDER BY created_at,wish_id",
        )?
        .query_map([village], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Grants whatever the learner has said since the thorns let go of whoever wishes for it.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let villages = db
        .prepare(
            "SELECT id,language_id,variety_id FROM villages WHERE learner_id=?1 AND archived=0",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (village, language, variety) in &villages {
        let known = decided(db, village)?;
        let open: Vec<&Wish> = config
            .stories()
            .wishes
            .iter()
            .filter(|wish| known.iter().all(|(id, _)| *id != wish.id))
            .collect();
        if open.is_empty() {
            continue;
        }
        let places = thorns::places(db, config, village)?;
        for wish in open {
            let somebody: Option<(String, String)> = db
                .query_row(
                    "SELECT id,slot_id FROM village_npcs WHERE village_id=?1 AND template_npc_id=?2 AND contact_id IS NOT NULL",
                    params![village, wish.villager],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let Some((npc, home)) = somebody else {
                continue;
            };
            let Some(place) = places
                .iter()
                .find(|place| place.slot == home && !place.closed())
            else {
                continue;
            };
            // Only what was said at a visit that asked for it: one that began afterward.
            let said = db
                .prepare(
                    "SELECT m.turn_id,m.text FROM messages m
                     JOIN conversations c ON c.id=m.conversation_id
                     JOIN village_npcs n ON n.contact_id=c.contact_id
                     JOIN practice_coins p ON p.learner_id=?2
                     WHERE n.id=?1 AND m.role='user' AND m.created_at>=p.counted_from
                       AND (SELECT MIN(created_at) FROM messages WHERE conversation_id=c.id)>=COALESCE(?3,'')
                     ORDER BY m.rowid",
                )?
                .query_map(params![npc, learner, place.opened], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            let chosen = said.iter().find_map(|(turn, text)| {
                named(config.phrasebook(), language, variety, wish, text)
                    .map(|option| (turn, option))
            });
            if let Some((turn, option)) = chosen {
                grant(db, learner, config, village, &npc, wish, turn, option)?;
            }
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn grant(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &str,
    npc: &str,
    wish: &Wish,
    turn: &str,
    option: &str,
) -> Result<()> {
    db.execute(
        "INSERT INTO village_wishes(village_id,wish_id,option_id,npc_id,turn_id) VALUES(?1,?2,?3,?4,?5)",
        params![village, wish.id, option, npc, turn],
    )?;
    let coins = config.behavioral_shaping().economy_rewards.coins_per_wish;
    if coins > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: Some(village),
                delta: i64::from(coins),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("wish:{village}:{}", wish.id),
                details: serde_json::json!({ "kind": "wish", "npcId": npc, "wishId": wish.id, "option": option }),
            },
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chosen(villager: &str, language: &str, variety: &str, text: &str) -> Option<String> {
        let registry = Registry::bundled().unwrap();
        let wish = registry.stories().wish_of(villager).unwrap();
        named(registry.phrasebook(), language, variety, wish, text).map(str::to_owned)
    }

    #[test]
    fn a_word_is_enough_in_any_form_and_any_writing() {
        let spanish = |villager, text| chosen(villager, "spanish", "spanish-mexico", text);
        for text in ["azul", "¡Azul!", "Quiero el toldo AZUL, por favor."] {
            assert_eq!(
                spanish("shopkeeper", text).as_deref(),
                Some("blue"),
                "{text}"
            );
        }
        assert_eq!(
            spanish("home-neighbor", "es negra").as_deref(),
            Some("black")
        );
        assert_eq!(spanish("artisan", "Una estrella").as_deref(), Some("star"));
        assert_eq!(spanish("barista", "cafe").as_deref(), Some("coffee"));
        assert_eq!(
            spanish("gardener", "jitomates").as_deref(),
            Some("tomatoes")
        );
        assert_eq!(spanish("gardener", "tomates").as_deref(), Some("tomatoes"));
        let arabic = |villager, text| chosen(villager, "arabic", "arabic-levantine", text);
        for text in ["أحمر", "أَحْمَر", "الأحمر", "ahmar", "aḥmar"] {
            assert_eq!(arabic("shopkeeper", text).as_deref(), Some("red"), "{text}");
        }
        let standard = |villager, text| chosen(villager, "arabic", "arabic-modern-standard", text);
        assert_eq!(standard("gardener", "طماطم").as_deref(), Some("tomatoes"));
        assert_eq!(standard("gardener", "بندورة").as_deref(), Some("tomatoes"));
    }

    #[test]
    fn two_words_or_none_decide_nothing() {
        let spanish = |text| chosen("shopkeeper", "spanish", "spanish-mexico", text);
        for text in ["¿Rojo o verde?", "No sé", "blue", "un azulejo", ""] {
            assert_eq!(spanish(text), None, "{text}");
        }
    }
}
