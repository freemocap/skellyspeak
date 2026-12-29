//! Durable Traveler's Atlas discoveries and cross-town geographic story leads.
//! Domain learning evidence remains strictly separate (`learning/`); this module stores
//! real-world cultural/geographic stamps unlocked through grounded talks.
use super::details::Teller;
use super::store;
use crate::model::Result;
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use ts_rs::TS;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AtlasDiscoveryView {
    pub id: String,
    pub place_id: String,
    pub dossier_id: String,
    pub fact_id: String,
    pub atlas_label: String,
    pub summary: String,
    pub source_url: String,
    pub conversation_id: Option<String>,
    pub turn_id: Option<String>,
    pub unlocked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CrossTownLeadView {
    pub id: String,
    pub from_place_id: String,
    pub to_place_id: String,
    pub shared_thread: String,
    pub hook: String,
    pub distance_km: u32,
    pub status: String,
    pub pinned_at: String,
    pub resolved_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AtlasSnapshot {
    pub session_id: String,
    pub discoveries: Vec<AtlasDiscoveryView>,
    pub leads: Vec<CrossTownLeadView>,
}

/// Parameters for recording one verified real-world discovery stamp.
pub struct DiscoveryRecord<'a> {
    pub place_id: &'a str,
    pub dossier_id: &'a str,
    pub fact_id: &'a str,
    pub atlas_label: &'a str,
    pub summary: &'a str,
    pub source_url: &'a str,
    pub conversation_id: Option<&'a str>,
    pub turn_id: Option<&'a str>,
}

/// Parameters for pinning a real geographic story lead to a neighboring place.
pub struct LeadRecord<'a> {
    pub from_place_id: &'a str,
    pub to_place_id: &'a str,
    pub shared_thread: &'a str,
    pub hook: &'a str,
    pub distance_km: u32,
}

/// Reads the learner's complete Traveler's Atlas snapshot (newest discoveries & leads first).
pub fn read_atlas_snapshot(db: &Connection, session_id: &str) -> Result<AtlasSnapshot> {
    let learner = store::learner_id(db)?;
    let mut discovery_stmt = db.prepare(
        "SELECT id, place_id, dossier_id, fact_id, atlas_label, summary, source_url,
                conversation_id, turn_id, unlocked_at
         FROM atlas_discoveries
         WHERE learner_id = ?1
         ORDER BY unlocked_at DESC, id DESC",
    )?;
    let discoveries = discovery_stmt
        .query_map([&learner], |r| {
            Ok(AtlasDiscoveryView {
                id: r.get(0)?,
                place_id: r.get(1)?,
                dossier_id: r.get(2)?,
                fact_id: r.get(3)?,
                atlas_label: r.get(4)?,
                summary: r.get(5)?,
                source_url: r.get(6)?,
                conversation_id: r.get(7)?,
                turn_id: r.get(8)?,
                unlocked_at: r.get(9)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;

    let mut lead_stmt = db.prepare(
        "SELECT id, from_place_id, to_place_id, shared_thread, hook, distance_km,
                status, pinned_at, resolved_at
         FROM cross_town_leads
         WHERE learner_id = ?1
         ORDER BY CASE status WHEN 'pinned' THEN 0 WHEN 'visited' THEN 1 ELSE 2 END,
                  pinned_at DESC, id DESC",
    )?;
    let leads = lead_stmt
        .query_map([&learner], |r| {
            Ok(CrossTownLeadView {
                id: r.get(0)?,
                from_place_id: r.get(1)?,
                to_place_id: r.get(2)?,
                shared_thread: r.get(3)?,
                hook: r.get(4)?,
                distance_km: r.get::<_, u32>(5)?,
                status: r.get(6)?,
                pinned_at: r.get(7)?,
                resolved_at: r.get(8)?,
            })
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;

    Ok(AtlasSnapshot {
        session_id: session_id.to_owned(),
        discoveries,
        leads,
    })
}

/// Records a real-world discovery stamp idempotently. Returns `true` if newly stamped.
pub fn record_discovery(db: &Connection, entry: &DiscoveryRecord<'_>) -> Result<bool> {
    let learner = store::learner_id(db)?;
    let id = Uuid::new_v4().to_string();
    let inserted = db.execute(
        "INSERT OR IGNORE INTO atlas_discoveries(
             id, learner_id, place_id, dossier_id, fact_id, atlas_label, summary, source_url,
             conversation_id, turn_id
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            learner,
            entry.place_id,
            entry.dossier_id,
            entry.fact_id,
            entry.atlas_label,
            entry.summary,
            entry.source_url,
            entry.conversation_id,
            entry.turn_id,
        ],
    )?;
    Ok(inserted > 0)
}

/// Pins a geographic cross-town lead idempotently. Returns `true` if newly pinned.
pub fn pin_lead(db: &Connection, lead: &LeadRecord<'_>) -> Result<bool> {
    let learner = store::learner_id(db)?;
    let id = Uuid::new_v4().to_string();
    let inserted = db.execute(
        "INSERT OR IGNORE INTO cross_town_leads(
             id, learner_id, from_place_id, to_place_id, shared_thread, hook, distance_km, status
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pinned')",
        params![
            id,
            learner,
            lead.from_place_id,
            lead.to_place_id,
            lead.shared_thread,
            lead.hook,
            lead.distance_km,
        ],
    )?;
    Ok(inserted > 0)
}

/// Marks any pinned leads pointing to `place_id` as `visited` when the learner arrives there.
pub fn mark_leads_visited(db: &Connection, place_id: &str) -> Result<usize> {
    let learner = store::learner_id(db)?;
    Ok(db.execute(
        "UPDATE cross_town_leads
         SET status = 'visited'
         WHERE learner_id = ?1 AND to_place_id = ?2 AND status = 'pinned'",
        params![learner, place_id],
    )?)
}

/// Marks leads pointing to `place_id` as `resolved` once the learner unlocks a fact there.
pub fn resolve_leads_for_place(db: &Connection, place_id: &str) -> Result<usize> {
    let learner = store::learner_id(db)?;
    Ok(db.execute(
        "UPDATE cross_town_leads
         SET status = 'resolved',
             resolved_at = COALESCE(resolved_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         WHERE learner_id = ?1 AND to_place_id = ?2 AND status IN ('pinned', 'visited')",
        params![learner, place_id],
    )?)
}

/// What the learner knows of a place already, by its ids.
pub(super) type Known = BTreeSet<String>;

fn known(db: &Connection, sql: &str, place_id: &str, before: Option<&str>) -> Result<Known> {
    let learner = store::learner_id(db)?;
    let mut stmt = db.prepare(sql)?;
    let ids = stmt
        .query_map(params![learner, place_id, before], |r| r.get(0))?
        .collect::<std::result::Result<_, _>>()?;
    Ok(ids)
}

/// Fact IDs already stamped for `place_id` by the active learner (<1 ms indexed lookup): all of them, or those from
/// `before` a moment.
pub(super) fn known_facts(db: &Connection, place_id: &str, before: Option<&str>) -> Result<Known> {
    let sql = "SELECT fact_id FROM atlas_discoveries
               WHERE learner_id = ?1 AND place_id = ?2 AND (?3 IS NULL OR unlocked_at < ?3)";
    known(db, sql, place_id, before)
}

/// The same for the places nearby that somebody in `place_id` has told the learner about.
pub(super) fn known_leads(db: &Connection, place_id: &str, before: Option<&str>) -> Result<Known> {
    let sql = "SELECT to_place_id FROM cross_town_leads
               WHERE learner_id = ?1 AND from_place_id = ?2 AND (?3 IS NULL OR pinned_at < ?3)";
    known(db, sql, place_id, before)
}

/// Settles Traveler's Atlas stamps and cross-town leads from completed conversations in grounded
/// pilot villages, and logs newly stamped discoveries to `world_news_ledger` (0 LLM calls).
pub(super) fn settle_discoveries(
    db: &Connection,
    learner: &str,
    config: &crate::configuration::Registry,
) -> Result<()> {
    let mut stmt = db.prepare(
        "SELECT v.id, v.region_id, v.language_id,
                (SELECT COUNT(DISTINCT d.conversation_id)
                 FROM village_dewdrops d
                 WHERE d.village_id = v.id AND d.conversation_id IS NOT NULL) AS talked
         FROM villages v
         WHERE v.learner_id = ?1 AND v.archived = 0",
    )?;
    let rows = stmt
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, u32>(3)?,
            ))
        })?
        .collect::<std::result::Result<Vec<_>, _>>()?;

    for (village_id, region_id, language_id, talked) in rows {
        if talked == 0 {
            continue;
        }
        let Some(dossier) = config.dossier_for_place(&region_id) else {
            continue;
        };
        let mut discovered = known_facts(db, &region_id, None)?;
        let target_count = (talked as usize).min(dossier.facts.len());
        if discovered.len() >= target_count {
            continue;
        }
        // The stamp is for what the learner has just been told, and that is what this neighbor began with.
        let teller = Teller::last(db, config, &village_id)?;
        let mut newly_stamped = 0usize;
        while discovered.len() < target_count {
            let Some(fact) = teller.fact(dossier, &discovered) else {
                break;
            };
            if !discovered.insert(fact.id.clone()) {
                break;
            }
            if record_discovery(
                db,
                &DiscoveryRecord {
                    place_id: &region_id,
                    dossier_id: &dossier.place_id,
                    fact_id: &fact.id,
                    atlas_label: &fact.atlas_label,
                    summary: &fact.summary,
                    source_url: &fact.source_url,
                    conversation_id: None,
                    turn_id: None,
                },
            )? {
                newly_stamped += 1;
                let _ = super::board::ledger::record_news(
                    db,
                    learner,
                    super::board::ledger::NewsEntry {
                        event_kind: "atlas_discovered",
                        village_id: Some(&village_id),
                        npc_id: None,
                        language_id: Some(&language_id),
                        summary_key: "atlas_discovered",
                        args: serde_json::json!({ "place": dossier.name, "label": fact.atlas_label }),
                        salience: 2,
                    },
                );
            }
        }
        if newly_stamped > 0 {
            let _ = resolve_leads_for_place(db, &region_id)?;
            let told = known_leads(db, &region_id, None)?;
            if let Some(neighbor) = teller.lead(dossier, &told) {
                let _ = pin_lead(
                    db,
                    &LeadRecord {
                        from_place_id: &region_id,
                        to_place_id: &neighbor.target_place_id,
                        shared_thread: &neighbor.shared_thread,
                        hook: &neighbor.hook,
                        distance_km: neighbor.distance_km,
                    },
                )?;
            }
        }
    }
    Ok(())
}
