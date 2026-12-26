//! What a villager knows as they speak: how things stand in the village at that moment. It is what
//! keeps a conversation about this place, whatever the learner has made of it so far.
use super::here::Here;
use super::thorns::Place;
use crate::configuration::{Registry, VisitFacts, stories::Wish, world::LocationRole};
use crate::model::Result;
use rusqlite::{Connection, params};

/// Who is speaking, and in which conversation.
pub(super) struct Speaker<'a> {
    /// Template villager id (`guide`, `shopkeeper`, etc.).
    pub villager: &'a str,
    /// Where they belong.
    pub home: &'a str,
    pub contact: &'a str,
    pub conversation: &'a str,
    /// It is held inside their place.
    pub inside: bool,
    /// What the learner has decided in it, maybe before the village shows it.
    pub chosen: Option<(&'a Wish, String)>,
}

fn lower_first(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_lowercase().collect::<String>() + letters.as_str()
    })
}

pub(super) fn called(place: &Place) -> String {
    format!("the {}", lower_first(&place.name))
}

/// What a thing is, by its label in the shop or by the phrase that orders it.
pub(super) fn thing(config: &Registry, item: &str) -> String {
    let label = match config.village_templates().shop_item(item) {
        Some(good) => good.label.as_str(),
        None => {
            let mut phrases = config.phrasebook().phrases.iter();
            let phrase = phrases.find(|phrase| phrase.id == item);
            phrase.map_or(item, |phrase| phrase.meaning.as_str())
        }
    };
    lower_first(label)
}

/// What a thing is called, in English and by those who live here.
pub(super) fn named(config: &Registry, here: &Here, item: &str) -> String {
    let Here {
        language, variety, ..
    } = here;
    let plain = thing(config, item);
    let book = config.phrasebook();
    let own = match config.village_templates().shop_item(item) {
        Some(_) => book.name(language, variety, item),
        None => book.line(language, variety, item),
    };
    match own {
        Some(own) => format!("{plain} (“{own}”)"),
        None => plain,
    }
}

/// The time of day by the sun, which is also what lights the village on screen, and the season
/// where there are four.
fn moment(
    latitude: f64,
    longitude: f64,
    hour: f64,
    month: u32,
) -> (&'static str, Option<&'static str>) {
    let time = match (hour + longitude / 15.0).rem_euclid(24.0) {
        hour if hour < 5.0 => "night",
        hour if hour < 8.0 => "early morning",
        hour if hour < 11.5 => "morning",
        hour if hour < 13.5 => "around noon",
        hour if hour < 18.0 => "afternoon",
        hour if hour < 22.0 => "evening",
        _ => "night",
    };
    // South of the equator the year runs half a turn ahead.
    let month = if latitude < 0.0 {
        (month + 5) % 12 + 1
    } else {
        month
    };
    let season = match month {
        12 | 1 | 2 => "winter",
        3..=5 => "spring",
        6..=8 => "summer",
        _ => "autumn",
    };
    (time, (latitude.abs() >= 23.5).then_some(season))
}

/// Everything that is true right now, one line each, the speaker's own place first.
pub(super) fn known(
    db: &Connection,
    config: &Registry,
    here: &Here,
    speaker: &Speaker<'_>,
) -> Result<Vec<String>> {
    let words: &VisitFacts = &config.conversation_prompt().visit.facts;
    let places = &here.places;
    let (name, region_id, seed, latitude, longitude, hour, month): (
        String,
        String,
        u32,
        f64,
        f64,
        f64,
        u32,
    ) = db.query_row(
        "SELECT name,region_id,seed,globe_lat,globe_lon,
                CAST(strftime('%H','now') AS REAL)+CAST(strftime('%M','now') AS REAL)/60.0,
                CAST(strftime('%m','now') AS INTEGER)
         FROM villages WHERE id=?1",
        [&here.village],
        |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
            ))
        },
    )?;
    let people = db
        .prepare("SELECT slot_id,display_name FROM village_npcs WHERE village_id=?1")?
        .query_map([&here.village], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let with = |place: &Place| match people.iter().find(|(slot, _)| *slot == place.slot) {
        Some((_, person)) => format!("{} ({person})", called(place)),
        None => called(place),
    };
    let listed = |closed: bool| {
        places
            .iter()
            .filter(|place| {
                place.slot != speaker.home
                    && place.role != LocationRole::Lot
                    && place.closed() == closed
            })
            .map(with)
            .collect::<Vec<_>>()
            .join(", ")
    };

    let mut facts = Vec::new();
    let (time, season) = moment(latitude, longitude, hour, month);
    let generic_name = matches!(name.as_str(), "Village" | "Sight" | "Wilderness");
    let display_place = if here.kind == "flag" && name == "Wilderness" {
        "this wilderness clearing"
    } else if generic_name {
        "this village"
    } else {
        name.as_str()
    };
    facts.push(
        words
            .time
            .replace("{time}", time)
            .replace("{village}", display_place),
    );
    facts.extend(season.map(|season| words.season.replace("{season}", season)));
    if here.kind == "flag"
        && let Some(traveler) = here
            .wild_slots
            .get(speaker.home)
            .and_then(|wid| config.wild_catalog().get(wid))
    {
        facts.push(format!(
            "Right beside you both can be seen: {}.",
            traveler.seen
        ));
    }
    if let Some(flavor) = super::overland::place_flavor(config, &region_id, seed) {
        if !flavor.known_for.is_empty() {
            if generic_name {
                facts.push(format!("This village is known for {}.", flavor.known_for));
            } else {
                facts.push(format!("{name} is known for {}.", flavor.known_for));
            }
        }
        if !flavor.who.is_empty() {
            if speaker.villager == "guide" {
                facts.push(format!("Around here you are known as {}.", flavor.who));
            } else {
                facts.push(format!("A well-known local here is {}.", flavor.who));
            }
        }
        if !flavor.gives.is_empty() && !flavor.gives.contains(':') {
            facts.push(format!("Visitors often come here for {}.", flavor.gives));
        }
    }
    let begun: Option<String> = db.query_row(
        "SELECT MIN(created_at) FROM messages WHERE conversation_id=?1",
        [speaker.conversation],
        |r| r.get(0),
    )?;
    if let Some(own) = places.iter().find(|place| place.slot == speaker.home) {
        if own.closed() {
            facts.push(
                words
                    .stuck
                    .replace("{place}", &called(own))
                    .replace("{gone}", &own.gone.to_string())
                    .replace("{all}", &own.all.to_string()),
            );
        } else {
            let where_they_are = if speaker.inside {
                &words.inside
            } else {
                &words.outside
            };
            facts.push(where_they_are.replace("{place}", &called(own)));
            if speaker.inside && own.role == LocationRole::Cafe {
                facts.push(words.guests.clone());
            }
            if begun.is_some() && own.opened > begun {
                facts.push(words.freed.replace("{place}", &called(own)));
            }
        }
    }
    let had = |kind: &str, same: &str, from: &str| -> Result<Vec<String>> {
        let items = db
            .prepare(&format!(
                "SELECT item_id FROM village_deeds d
                 WHERE d.kind=?1 AND d.done_at IS NOT NULL AND {same} ORDER BY d.sequence DESC LIMIT 4"
            ))?
            .query_map(params![kind, from], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(items.iter().rev().map(|item| thing(config, item)).collect())
    };
    let served = had("order", "d.conversation_id=?2", speaker.conversation)?;
    if !served.is_empty() {
        facts.push(words.served.replace("{items}", &served.join(", ")));
    }
    let gifts = had(
        "gift",
        "d.npc_id=(SELECT id FROM village_npcs WHERE contact_id=?2)",
        speaker.contact,
    )?;
    if !gifts.is_empty() {
        facts.push(words.gifts.replace("{items}", &gifts.join(", ")));
    }
    let cleared = db
        .prepare(
            "SELECT slot_id,COUNT(*) FROM village_dewdrops
             WHERE conversation_id=?1 AND slot_id IS NOT NULL GROUP BY slot_id ORDER BY MIN(sequence)",
        )?
        .query_map([speaker.conversation], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if !cleared.is_empty() {
        let at: Vec<String> = cleared
            .iter()
            .filter_map(|(slot, _)| places.iter().find(|place| place.slot == *slot))
            .map(called)
            .collect();
        let count: u32 = cleared.iter().map(|(_, count)| count).sum();
        facts.push(
            words
                .let_go
                .replace("{count}", &count.to_string())
                .replace("{place}", &at.join(" and ")),
        );
    }
    let (open, closed) = (listed(false), listed(true));
    if !open.is_empty() {
        facts.push(words.open.replace("{places}", &open));
    }
    if !closed.is_empty() {
        facts.push(words.closed.replace("{places}", &closed));
    } else if places.iter().all(|place| !place.closed()) {
        facts.push(words.all_open.clone());
    }
    facts.extend(chosen(config, here, speaker));
    Ok(facts)
}

/// What the learner has decided for people here, a moment ago or before.
fn chosen(config: &Registry, here: &Here, speaker: &Speaker<'_>) -> Vec<String> {
    let stories = config.stories();
    let mut facts: Vec<String> = here
        .decided
        .iter()
        .filter_map(|decision| {
            let wish = stories
                .wishes
                .iter()
                .find(|wish| wish.id == decision.wish)?;
            Some(
                wish.fact
                    .replace("{choice}", &thing(config, &decision.option)),
            )
        })
        .collect();
    if let Some((wish, option)) = &speaker.chosen
        && here.decision(&wish.id).is_none()
    {
        facts.push(wish.fact.replace("{choice}", &thing(config, option)));
    }
    facts
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_time_is_what_the_sun_says_there() {
        let greenwich = |hour| moment(50.0, 0.0, hour, 7).0;
        for (hour, time) in [
            (0.0, "night"),
            (6.5, "early morning"),
            (9.0, "morning"),
            (12.0, "around noon"),
            (15.0, "afternoon"),
            (20.0, "evening"),
            (23.0, "night"),
        ] {
            assert_eq!(greenwich(hour), time, "{hour}");
        }
        // Noon in London is before dawn in Oaxaca and evening in Kyoto.
        assert_eq!(moment(17.0, -96.7, 12.0, 7).0, "early morning");
        assert_eq!(moment(35.0, 135.7, 12.0, 7).0, "evening");
    }

    #[test]
    fn seasons_turn_around_at_the_equator_and_are_left_out_near_it() {
        assert_eq!(moment(40.0, 0.0, 12.0, 1).1, Some("winter"));
        assert_eq!(moment(-40.0, 0.0, 12.0, 1).1, Some("summer"));
        assert_eq!(moment(-40.0, 0.0, 12.0, 6).1, Some("winter"));
        assert_eq!(moment(17.0, 0.0, 12.0, 1).1, None);
    }
}
