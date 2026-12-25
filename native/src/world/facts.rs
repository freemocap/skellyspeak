//! What a villager knows as they speak: how things stand in the village at that moment. It is what
//! keeps a conversation about this place, whatever the learner has made of it so far.
use super::thorns::{self, Place};
use super::wishes;
use crate::configuration::{Registry, VisitFacts, stories::Wish};
use crate::model::Result;
use rusqlite::Connection;

/// Who is speaking, and in which conversation.
pub(super) struct Speaker<'a> {
    pub village: &'a str,
    /// Which of the village's people they are, and where they belong.
    pub villager: &'a str,
    pub home: &'a str,
    pub conversation: &'a str,
}

fn lower_first(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_lowercase().collect::<String>() + letters.as_str()
    })
}

/// "a, b or c", for the AI.
fn either(options: &[String]) -> String {
    match options {
        [] => String::new(),
        [only] => only.clone(),
        [first @ .., last] => format!("{} or {last}", first.join(", ")),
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
    speaker: &Speaker<'_>,
) -> Result<Vec<String>> {
    let words: &VisitFacts = &config.conversation_prompt().visit.facts;
    let places = thorns::places(db, config, speaker.village)?;
    let (name, latitude, longitude, hour, month): (String, f64, f64, f64, u32) = db.query_row(
        "SELECT name,globe_lat,globe_lon,
                CAST(strftime('%H','now') AS REAL)+CAST(strftime('%M','now') AS REAL)/60.0,
                CAST(strftime('%m','now') AS INTEGER)
         FROM villages WHERE id=?1",
        [speaker.village],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let people = db
        .prepare("SELECT slot_id,display_name FROM village_npcs WHERE village_id=?1")?
        .query_map([speaker.village], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let called = |place: &Place| format!("the {}", lower_first(&place.name));
    let with = |place: &Place| match people.iter().find(|(slot, _)| *slot == place.slot) {
        Some((_, person)) => format!("{} ({person})", called(place)),
        None => called(place),
    };
    let listed = |closed: bool| {
        places
            .iter()
            .filter(|place| place.slot != speaker.home && place.closed() == closed)
            .map(with)
            .collect::<Vec<_>>()
            .join(", ")
    };

    let mut facts = Vec::new();
    let (time, season) = moment(latitude, longitude, hour, month);
    facts.push(
        words
            .time
            .replace("{time}", time)
            .replace("{village}", &name),
    );
    facts.extend(season.map(|season| words.season.replace("{season}", season)));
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
        } else if begun.is_some() && own.opened > begun {
            facts.push(words.freed.replace("{place}", &called(own)));
        }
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
    facts.extend(chosen(db, config, speaker, &places)?);
    Ok(facts)
}

/// What the learner has decided for people here, and what the speaker still wants decided.
fn chosen(
    db: &Connection,
    config: &Registry,
    speaker: &Speaker<'_>,
    places: &[Place],
) -> Result<Vec<String>> {
    let meaning = |option: &str| {
        let phrase = config.phrasebook().phrases.iter().find(|p| p.id == option);
        phrase.map_or_else(|| option.to_owned(), |phrase| lower_first(&phrase.meaning))
    };
    let stories = config.stories();
    let decided = wishes::decided(db, speaker.village)?;
    let mut facts: Vec<String> = decided
        .iter()
        .filter_map(|(wish, option)| {
            let wish = stories.wishes.iter().find(|known| known.id == *wish)?;
            Some(wish.fact.replace("{choice}", &meaning(option)))
        })
        .collect();
    let free = places
        .iter()
        .any(|place| place.slot == speaker.home && !place.closed());
    let undecided = |wish: &&Wish| free && decided.iter().all(|(id, _)| *id != wish.id);
    if let Some(wish) = stories.wish_of(speaker.villager).filter(undecided) {
        let options: Vec<String> = wish.options.iter().map(|option| meaning(option)).collect();
        let words = &config.conversation_prompt().visit.facts;
        facts.push(words.undecided.replace("{options}", &either(&options)));
    }
    Ok(facts)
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

    #[test]
    fn choices_read_like_a_question() {
        let options = ["red", "blue", "green"].map(str::to_owned);
        assert_eq!(either(&options), "red, blue or green");
        assert_eq!(either(&options[..2]), "red or blue");
    }
}
