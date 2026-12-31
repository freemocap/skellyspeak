//! Rounds on the squares, and whoever was looking for somebody in them. A round belongs to the device that it was played on, so
//! there is nothing to compare.
use super::exists_id;
use super::towns::IdMap;
use crate::model::Result;
use rusqlite::{Connection, params};

/// After the sessions of Practice, which rounds belong to.
pub(super) fn merge(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    map: &IdMap,
) -> Result<u32> {
    let mut rows = 0;
    let mut rounds = src.prepare(
        "SELECT id,village_id,language_id,session_id,challenge,chosen,started_at,finished_at,came_off,coins FROM square_rounds",
    )?;
    let mut all = rounds.query([])?;
    while let Some(r) = all.next()? {
        let session: String = r.get(3)?;
        if !exists_id(dst, "drill_sessions", &session)? {
            continue;
        }
        let village: Option<String> = r.get(1)?;
        let village = village
            .map(|village| map.village(&village).to_owned())
            .filter(|village| exists_id(dst, "villages", village).unwrap_or(false));
        rows += dst.execute(
            "INSERT OR IGNORE INTO square_rounds(id,learner_id,village_id,language_id,session_id,challenge,chosen,started_at,finished_at,came_off,coins)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                r.get::<_, String>(0)?,
                learner_id,
                village,
                r.get::<_, String>(2)?,
                session,
                r.get::<_, i64>(4)?,
                r.get::<_, bool>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, Option<i64>>(8)?,
                r.get::<_, Option<i64>>(9)?,
            ],
        )?;
    }
    let mut calls = src.prepare(
        "SELECT round_id,npc_id,nth,text,person,misses,read,early,seconds,coins,found_at FROM square_calls",
    )?;
    let mut all = calls.query([])?;
    while let Some(r) = all.next()? {
        let round: String = r.get(0)?;
        if !exists_id(dst, "square_rounds", &round)? {
            continue;
        }
        let npc: Option<String> = r.get(1)?;
        let npc = npc
            .map(|npc| map.npc(&npc).to_owned())
            .filter(|npc| exists_id(dst, "village_npcs", npc).unwrap_or(false));
        rows += dst.execute(
            "INSERT OR IGNORE INTO square_calls(round_id,npc_id,nth,text,person,misses,read,early,seconds,coins,found_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                round,
                npc,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, bool>(6)?,
                r.get::<_, bool>(7)?,
                r.get::<_, Option<f64>>(8)?,
                r.get::<_, i64>(9)?,
                r.get::<_, Option<String>>(10)?,
            ],
        )?;
    }
    Ok(u32::try_from(rows).unwrap_or(u32::MAX))
}

#[cfg(test)]
#[path = "square_tests.rs"]
mod tests;
