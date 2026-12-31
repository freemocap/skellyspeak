//! What belongs to Practice. Takes and what was earned with them go along with the session that they were made in, and cards that
//! were only made for a game stay out of the learner's sight on every device.
use super::small::week_of_iso;
use super::towns::IdMap;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

/// As a condition on `drill_sessions s`: it is over, and so is the round that was played in it, if there was one. Like a talk a
/// session belongs to the week that it began in, with everything in it, and nothing of it is sent before this: until then nobody
/// can tell on another device what a take was made for, and it would pay there as well.
pub(super) const OVER: &str = "s.ended_at IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM gym_rounds WHERE session_id=s.id AND finished_at IS NULL
    UNION ALL SELECT 1 FROM gym_bouts WHERE session_id=s.id AND finished_at IS NULL
    UNION ALL SELECT 1 FROM cafe_shifts WHERE session_id=s.id AND finished_at IS NULL
    UNION ALL SELECT 1 FROM garden_rounds WHERE session_id=s.id AND finished_at IS NULL
    UNION ALL SELECT 1 FROM square_rounds WHERE session_id=s.id AND finished_at IS NULL)";

/// The recordings that can be sent: these columns of `transcription_attempts t`, and then the time that says which week each
/// belongs to.
pub(super) fn takes(columns: &str) -> String {
    format!(
        "SELECT {columns},COALESCE(s.started_at,t.started_at) FROM transcription_attempts t
         LEFT JOIN drill_visits v ON v.id=t.drill_visit_id LEFT JOIN drill_sessions s ON s.id=v.session_id
         WHERE s.id IS NULL OR ({OVER})"
    )
}

/// The same for what was understood in them, with columns of `drill_attempts a`.
pub(super) fn attempts(columns: &str) -> String {
    format!(
        "SELECT {columns},COALESCE(s.started_at,a.created_at) FROM drill_attempts a
         LEFT JOIN drill_visits v ON v.id=a.visit_id LEFT JOIN drill_sessions s ON s.id=v.session_id
         WHERE s.id IS NULL OR ({OVER})"
    )
}

/// The same for what was earned, with columns of `effort_awards e`. Only what a take has earned goes along with a session.
pub(super) fn awards(columns: &str) -> String {
    format!(
        "SELECT {columns},COALESCE(s.started_at,e.created_at) FROM effort_awards e
         LEFT JOIN transcription_attempts t ON e.dimension='practice_attempts' AND t.id=e.source_id
         LEFT JOIN drill_visits v ON v.id=t.drill_visit_id LEFT JOIN drill_sessions s ON s.id=v.session_id
         WHERE s.id IS NULL OR ({OVER})"
    )
}

/// Copies what was earned in a week, or all of it.
pub(super) fn send_awards(src: &Connection, dst: &Connection, week: Option<&str>) -> Result<()> {
    let columns = "e.id,e.dimension,e.source_id,e.language_id,e.variety_id,e.conversation_id,e.policy,e.created_at,e.claimed";
    let mut keep = dst.prepare(
        "INSERT INTO effort_awards(id,dimension,source_id,language_id,variety_id,conversation_id,policy,created_at,claimed)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
    )?;
    let mut awards = src.prepare(&awards(columns))?;
    let mut rows = awards.query([])?;
    while let Some(r) = rows.next()? {
        let at: String = r.get(9)?;
        if week.is_some_and(|week| week_of_iso(&at) != week) {
            continue;
        }
        keep.execute(params![
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, Option<String>>(5)?,
            r.get::<_, String>(6)?,
            r.get::<_, String>(7)?,
            r.get::<_, bool>(8)?,
        ])?;
    }
    Ok(())
}

/// Cards that were only made for a round which has not come to its end yet. They can be seen as long as it goes on, and are put
/// away after it.
fn only_for_a_round(db: &Connection) -> Result<BTreeSet<String>> {
    let cards = "SELECT drill_item_id FROM gym_bouts WHERE finished_at IS NULL AND own_card=1
         UNION SELECT c.drill_item_id FROM gym_combos c JOIN gym_bouts b ON b.id=c.bout_id WHERE b.finished_at IS NULL AND c.own_card=1
         UNION SELECT json_extract(i.value,'$.item') FROM gym_bouts b,json_each(b.items_json) i
           WHERE b.finished_at IS NULL AND json_extract(i.value,'$.own')
         UNION SELECT g.drill_item_id FROM cafe_guests g JOIN cafe_shifts s ON s.id=g.shift_id WHERE s.finished_at IS NULL AND g.own_card=1
         UNION SELECT drill_item_id FROM garden_rounds WHERE finished_at IS NULL AND own_card=1
         UNION SELECT json_extract(p.value,'$.item') FROM garden_rounds r,json_each(r.plants_json) p
           WHERE r.finished_at IS NULL AND json_extract(p.value,'$.own')";
    let cards = db
        .prepare(cards)?
        .query_map([], |r| r.get::<_, Option<String>>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(cards.into_iter().flatten().collect())
}

/// Puts them away in what is sent, because nobody would do that there after the round.
pub(super) fn send_put_away(src: &Connection, dst: &Connection) -> Result<()> {
    let mut put_away = dst.prepare("UPDATE drill_items SET archived=1 WHERE id=?1")?;
    for card in only_for_a_round(src)? {
        put_away.execute([card])?;
    }
    Ok(())
}

fn is_at_the_bar(db: &Connection, card: &str) -> Result<bool> {
    let line = "SELECT EXISTS(SELECT 1 FROM gym_lines WHERE drill_item_id=?1)";
    Ok(db.query_row(line, [card], |r| r.get(0))?)
}

/// Cards of Practice. One can be seen if the learner has made it or a line at the bar has it, and any other was made for a game
/// and is put away.
pub(super) fn merge_cards(
    dst: &Connection,
    src: &Connection,
    deleted: &BTreeMap<(String, String), i64>,
    map: &mut IdMap,
) -> Result<u32> {
    let mut rows = 0;
    let of_a_round = only_for_a_round(dst)?;
    let mut same_text = dst.prepare(
        "SELECT id FROM drill_items WHERE language_id=?1 AND variety_id=?2 AND text=?3 AND (archived=0 OR ?4) ORDER BY archived,rowid",
    )?;
    let mut put_away = dst.prepare("UPDATE drill_items SET archived=?2 WHERE id=?1")?;
    // Those that can be seen come first, so that the others with the same text belong to them.
    let mut theirs = src.prepare(
        "SELECT id,language_id,variety_id,text,archived,source,explanation_language,explanation_variety_id,created_at
         FROM drill_items ORDER BY archived,rowid",
    )?;
    let mut theirs = theirs.query([])?;
    while let Some(r) = theirs.next()? {
        let (id, language, variety): (String, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
        let (text, away): (String, bool) = (r.get(3)?, r.get(4)?);
        if deleted.contains_key(&("card".into(), id.clone())) {
            continue;
        }
        let ours: Option<bool> = dst
            .query_row("SELECT archived FROM drill_items WHERE id=?1", [&id], |r| {
                r.get(0)
            })
            .optional()?;
        if let Some(ours) = ours {
            // Where only one of the two is put away the card was made for a game. A line at the bar brings it back for good, and
            // nothing else does.
            if ours != away && !of_a_round.contains(&id) {
                let stays_away = !is_at_the_bar(if away { dst } else { src }, &id)?;
                if ours != stays_away {
                    rows += put_away.execute(params![id, stays_away])?;
                }
            }
            map.drill_items.insert(id.clone(), id);
            continue;
        }
        // Another card with the same text is the same one, unless it can be seen there and is put away here.
        let same = same_text
            .query_map(params![language, variety, text, away], |r| {
                r.get::<_, String>(0)
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        if let Some(ours) = same.into_iter().find(|card| !of_a_round.contains(card)) {
            map.drill_items.insert(id, ours);
            continue;
        }
        rows += dst.execute(
            "INSERT INTO drill_items(id,language_id,variety_id,text,archived,source,explanation_language,explanation_variety_id,created_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                id,
                language,
                variety,
                text,
                away,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
            ],
        )?;
        map.drill_items.insert(id.clone(), id);
    }
    Ok(u32::try_from(rows).unwrap_or(u32::MAX))
}

/// A line cannot come up at the bar if its card is put away, as joining once left it. Then it takes theirs, if that can be seen
/// and no other line has it.
pub(super) fn bring_back(dst: &Connection, line: i64, theirs: &str) -> Result<u32> {
    let changed = dst.execute(
        "UPDATE gym_lines SET drill_item_id=?2 WHERE id=?1
           AND EXISTS(SELECT 1 FROM drill_items WHERE id=gym_lines.drill_item_id AND archived=1)
           AND EXISTS(SELECT 1 FROM drill_items WHERE id=?2 AND archived=0)
           AND NOT EXISTS(SELECT 1 FROM gym_lines WHERE drill_item_id=?2)",
        params![line, theirs],
    )?;
    Ok(u32::try_from(changed).unwrap_or(u32::MAX))
}

#[cfg(test)]
#[path = "practice_tests.rs"]
mod tests;
