//! Merging towns, buildings, villagers, and cross-table ID translation.
//!
//! Each device invents random UUIDs for towns and villagers. During a join,
//! towns are matched by `region_id` and villagers by `(town, template_npc_id)`.
//! All foreign keys and embedded IDs in `source_id`, `metadata_json`, and `args_json`
//! are translated consistently through `IdMap`.
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default, Debug)]
pub(crate) struct IdMap {
    pub villages: BTreeMap<String, String>,
    pub npcs: BTreeMap<String, String>,
    pub personas: BTreeMap<String, String>,
    pub contacts: BTreeMap<String, String>,
    pub drill_items: BTreeMap<String, String>,
    pub gym_lines: BTreeMap<i64, i64>,
    pub garden_plants: BTreeMap<i64, i64>,
    pub translators: BTreeMap<String, String>,
    /// Incoming contacts that must be imported archived because another villager stays in town.
    pub put_away_contacts: BTreeSet<String>,
}

impl IdMap {
    pub(crate) fn village<'a>(&'a self, id: &'a str) -> &'a str {
        self.villages.get(id).map(String::as_str).unwrap_or(id)
    }

    pub(crate) fn npc<'a>(&'a self, id: &'a str) -> &'a str {
        self.npcs.get(id).map(String::as_str).unwrap_or(id)
    }

    pub(crate) fn persona<'a>(&'a self, id: &'a str) -> &'a str {
        self.personas.get(id).map(String::as_str).unwrap_or(id)
    }

    pub(crate) fn contact<'a>(&'a self, id: &'a str) -> &'a str {
        self.contacts.get(id).map(String::as_str).unwrap_or(id)
    }

    pub(crate) fn drill_item<'a>(&'a self, id: &'a str) -> &'a str {
        self.drill_items.get(id).map(String::as_str).unwrap_or(id)
    }

    pub(crate) fn gym_line(&self, id: i64) -> i64 {
        self.gym_lines.get(&id).copied().unwrap_or(id)
    }

    pub(crate) fn translator<'a>(&'a self, id: &'a str) -> &'a str {
        self.translators.get(id).map(String::as_str).unwrap_or(id)
    }

    /// Rewrites any remapped IDs embedded inside `source_id`, `metadata_json`, or `args_json`.
    pub(crate) fn rewrite_text(&self, raw: &str) -> String {
        let mut out = raw.to_owned();
        for map in [
            &self.villages,
            &self.npcs,
            &self.personas,
            &self.contacts,
            &self.translators,
            &self.drill_items,
        ] {
            for (old, new) in map {
                if old != new && out.contains(old.as_str()) {
                    out = out.replace(old.as_str(), new.as_str());
                }
            }
        }
        out
    }
}

/// An empty lot stands in the list like a building, and is only a place for one.
const LOT: &str = "lot";

/// What stands on a plot of a town, or what was paid for one: how far it was improved, since when it is like that, and what it is.
#[derive(Clone, Debug)]
pub(crate) struct Building {
    pub tier: i64,
    pub since: String,
    pub what: String,
}

impl Building {
    pub(crate) fn is_lot(&self) -> bool {
        self.what == LOT
    }

    /// Whether this one stays where another device has something else on the same plot. A lot never does. Of two buildings it is
    /// the one that was improved further, and of two alike the first one. By the time alone a building would have to go for
    /// having been improved last.
    pub(crate) fn stays_over(&self, other: &Self) -> bool {
        if self.is_lot() || other.is_lot() {
            return !self.is_lot();
        }
        (other.tier, &self.since, &self.what) < (self.tier, &other.since, &other.what)
    }
}

/// Merges `villages`, `village_buildings`, and builds `IdMap` mappings for towns and NPCs.
/// Returns `(rows_changed, new_towns_added)`.
pub(crate) fn merge_towns(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
    map: &mut IdMap,
) -> Result<(u32, u32)> {
    let mut rows = 0u32;
    let mut new_towns = 0u32;

    // 1. Match villages by region_id.
    let mut stmt = src.prepare(
        "SELECT id, region_id, template_id, name, language_id, variety_id, globe_lat, globe_lon, town_level, town_xp, local_momentum, flavor_json, created_at, last_visited_at, archived, revision, kind, seed FROM villages",
    )?;
    let incoming = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, f64>(6)?,
                r.get::<_, f64>(7)?,
                r.get::<_, i64>(8)?,
                r.get::<_, i64>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, String>(11)?,
                r.get::<_, String>(12)?,
                r.get::<_, String>(13)?,
                r.get::<_, i64>(14)?,
                r.get::<_, i64>(15)?,
                r.get::<_, String>(16)?,
                r.get::<_, i64>(17)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (
        their_id,
        region_id,
        template_id,
        name,
        lang,
        variety,
        lat,
        lon,
        level,
        xp,
        momentum,
        flavor,
        created,
        last_visited,
        archived,
        rev,
        kind,
        seed,
    ) in incoming
    {
        type ExistingVillage = (String, i64, i64, i64, String, i64, i64, String);
        let existing: Option<ExistingVillage> = dst
            .query_row(
                "SELECT id, town_level, town_xp, local_momentum, last_visited_at, archived, revision, created_at FROM villages WHERE learner_id=?1 AND region_id=?2 LIMIT 1",
                params![learner_id, region_id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                        r.get(7)?,
                    ))
                },
            )
            .optional()?;

        if let Some((local_id, l_level, l_xp, l_mom, l_vis, l_arch, l_rev, l_created)) = existing {
            map.villages.insert(their_id, local_id.clone());
            let new_level = l_level.max(level);
            let new_xp = l_xp.max(xp);
            let new_mom = l_mom.max(momentum);
            let new_vis = if last_visited > l_vis {
                last_visited
            } else {
                l_vis
            };
            let new_created = if created < l_created {
                created
            } else {
                l_created.clone()
            };
            let new_arch = if l_arch == 1 && archived == 1 { 1 } else { 0 };
            let new_rev = l_rev.max(rev);

            let change_key = format!("town/{region_id}");
            let their_t = their_changes.get(&change_key).copied().unwrap_or(0);
            let local_t = local_changes.get(&change_key).copied().unwrap_or(0);
            if their_t > local_t {
                dst.execute(
                    "UPDATE villages SET name=?2, language_id=?3, variety_id=?4, town_level=?5, town_xp=?6, local_momentum=?7, created_at=?8, last_visited_at=?9, archived=?10, revision=?11 WHERE id=?1",
                    params![
                        local_id, name, lang, variety, new_level, new_xp, new_mom, new_created,
                        new_vis, new_arch, new_rev
                    ],
                )?;
                rows += 1;
            } else if new_level != l_level
                || new_xp != l_xp
                || new_mom != l_mom
                || new_vis
                    != dst.query_row::<String, _, _>(
                        "SELECT last_visited_at FROM villages WHERE id=?1",
                        [&local_id],
                        |r| r.get(0),
                    )?
                || new_arch != l_arch
                || new_created != l_created
            {
                dst.execute(
                    "UPDATE villages SET town_level=?2, town_xp=?3, local_momentum=?4, created_at=?5, last_visited_at=?6, archived=?7, revision=?8 WHERE id=?1",
                    params![
                        local_id, new_level, new_xp, new_mom, new_created, new_vis, new_arch, new_rev
                    ],
                )?;
                rows += 1;
            }
        } else {
            map.villages.insert(their_id.clone(), their_id.clone());
            dst.execute(
                "INSERT INTO villages(id, learner_id, region_id, template_id, name, language_id, variety_id, globe_lat, globe_lon, town_level, town_xp, local_momentum, flavor_json, created_at, last_visited_at, archived, revision, kind, seed) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
                params![
                    their_id, learner_id, region_id, template_id, name, lang, variety, lat, lon,
                    level, xp, momentum, flavor, created, last_visited, archived, rev, kind, seed
                ],
            )?;
            rows += 1;
            new_towns += 1;
        }
    }

    // 2. Merge village_buildings: on every plot the better of both stays, see `Building::stays_over`.
    let mut bstmt = src.prepare(
        "SELECT village_id, slot_id, archetype_id, tier, custom_name, updated_at FROM village_buildings",
    )?;
    for row in bstmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, i64>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, String>(5)?,
        ))
    })? {
        let (their_vid, slot_id, what, tier, their_name, since) = row?;
        let vid = map.village(&their_vid).to_owned();
        let theirs = Building { tier, since, what };
        let existing: Option<(Building, Option<String>)> = dst
            .query_row(
                "SELECT archetype_id, tier, updated_at, custom_name FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
                params![vid, slot_id],
                |r| {
                    let ours = Building {
                        what: r.get(0)?,
                        tier: r.get(1)?,
                        since: r.get(2)?,
                    };
                    Ok((ours, r.get(3)?))
                },
            )
            .optional()?;
        if let Some((ours, our_name)) = existing {
            let better = theirs.stays_over(&ours);
            let our = || our_name.clone();
            let name = match (theirs.what == ours.what, better) {
                // One and the same building is called what it was called last.
                (true, _) if theirs.since > ours.since => their_name.or_else(our),
                (true, _) => our().or(their_name),
                (false, true) => their_name,
                (false, false) => our(),
            };
            if better || name != our_name {
                let stays = if better { theirs } else { ours };
                dst.execute(
                    "UPDATE village_buildings SET archetype_id=?3, tier=?4, custom_name=?5, updated_at=?6 WHERE village_id=?1 AND slot_id=?2",
                    params![vid, slot_id, stays.what, stays.tier, name, stays.since],
                )?;
                rows += 1;
            }
        } else {
            dst.execute(
                "INSERT INTO village_buildings(village_id, slot_id, archetype_id, tier, custom_name, updated_at) VALUES(?1,?2,?3,?4,?5,?6)",
                params![vid, slot_id, theirs.what, theirs.tier, their_name, theirs.since],
            )?;
            rows += 1;
        }
    }

    // 3. Plan NPC & persona/contact mappings before importing contacts/conversations.
    let mut nstmt = src.prepare(
        "SELECT id, village_id, template_npc_id, display_name, contact_id, last_visited_at FROM village_npcs",
    )?;
    for row in nstmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, Option<String>>(5)?,
        ))
    })? {
        let (their_npc_id, their_vid, template_npc_id, their_name, their_contact, their_visited) =
            row?;
        let vid = map.village(&their_vid).to_owned();
        let existing: Option<(String, String, Option<String>, Option<String>)> = dst
            .query_row(
                "SELECT id, display_name, contact_id, last_visited_at FROM village_npcs WHERE village_id=?1 AND template_npc_id=?2",
                params![vid, template_npc_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;
        if let Some((local_npc_id, local_name, local_contact, local_visited)) = existing {
            map.npcs.insert(their_npc_id.clone(), local_npc_id.clone());
            if their_name == local_name {
                if let (Some(tc), Some(lc)) = (&their_contact, &local_contact) {
                    map.contacts.insert(tc.clone(), lc.clone());
                    let their_persona: Option<String> = src
                        .query_row("SELECT persona_id FROM contacts WHERE id=?1", [tc], |r| {
                            r.get(0)
                        })
                        .optional()?;
                    let local_persona: Option<String> = dst
                        .query_row("SELECT persona_id FROM contacts WHERE id=?1", [lc], |r| {
                            r.get(0)
                        })
                        .optional()?;
                    if let (Some(tp), Some(lp)) = (their_persona, local_persona) {
                        map.personas.insert(tp, lp);
                    }
                }
                // Match per-language contacts for the same villager across devices.
                let mut lang_stmt = src.prepare(
                    "SELECT language_id, contact_id FROM village_npc_contacts WHERE npc_id=?1",
                )?;
                let their_langs: Vec<(String, String)> = lang_stmt
                    .query_map([&their_npc_id], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<rusqlite::Result<_>>()?;
                for (lang, tc) in their_langs {
                    let local_cid: Option<String> = dst
                        .query_row(
                            "SELECT contact_id FROM village_npc_contacts WHERE npc_id=?1 AND language_id=?2",
                            params![local_npc_id, lang],
                            |r| r.get(0),
                        )
                        .optional()?;
                    if let Some(lc) = local_cid {
                        map.contacts.insert(tc.clone(), lc.clone());
                        let their_persona: Option<String> = src
                            .query_row("SELECT persona_id FROM contacts WHERE id=?1", [&tc], |r| {
                                r.get(0)
                            })
                            .optional()?;
                        let local_persona: Option<String> = dst
                            .query_row("SELECT persona_id FROM contacts WHERE id=?1", [&lc], |r| {
                                r.get(0)
                            })
                            .optional()?;
                        if let (Some(tp), Some(lp)) = (their_persona, local_persona) {
                            map.personas.insert(tp, lp);
                        }
                    }
                }
            } else {
                // Different villager names in the same slot: whoever was talked with first stays in town.
                let local_first =
                    earliest_contact_time(dst, local_contact.as_deref(), local_visited.as_deref())?;
                let their_first =
                    earliest_contact_time(src, their_contact.as_deref(), their_visited.as_deref())?;
                let their_wins = match (&their_first, &local_first) {
                    (Some(t), Some(l)) => t < l,
                    (Some(_), None) => true,
                    _ => false,
                };
                if !their_wins {
                    if let Some(tc) = their_contact {
                        map.put_away_contacts.insert(tc);
                    }
                    let mut nc_stmt =
                        src.prepare("SELECT contact_id FROM village_npc_contacts WHERE npc_id=?1")?;
                    for cid in nc_stmt.query_map([&their_npc_id], |r| r.get::<_, String>(0))? {
                        map.put_away_contacts.insert(cid?);
                    }
                }
            }
        }
    }

    Ok((rows, new_towns))
}

/// Completes merging `village_npcs` after `personas` and `contacts` have been imported.
pub(crate) fn merge_npcs(dst: &Connection, src: &Connection, map: &mut IdMap) -> Result<u32> {
    let mut rows = 0u32;
    let mut stmt = src.prepare(
        "SELECT id, village_id, slot_id, template_npc_id, role, display_name, personality_seed, contact_id, friendship_xp, friendship_level, story_hooks_json, last_visited_at, look_json, voice, romanized_name FROM village_npcs",
    )?;
    for row in stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
            r.get::<_, Option<String>>(7)?,
            r.get::<_, i64>(8)?,
            r.get::<_, i64>(9)?,
            r.get::<_, String>(10)?,
            r.get::<_, Option<String>>(11)?,
            r.get::<_, String>(12)?,
            r.get::<_, String>(13)?,
            r.get::<_, String>(14)?,
        ))
    })? {
        let (
            their_id,
            their_vid,
            slot_id,
            template_npc_id,
            role,
            display_name,
            seed,
            their_contact,
            fxp,
            flevel,
            hooks_raw,
            last_visited,
            look_json,
            voice,
            romanized,
        ) = row?;
        let vid = map.village(&their_vid).to_owned();
        let mapped_contact = their_contact.as_deref().map(|c| map.contact(c).to_owned());

        type ExistingNpc = (
            String,
            String,
            Option<String>,
            i64,
            i64,
            String,
            Option<String>,
        );
        let existing: Option<ExistingNpc> = dst
            .query_row(
                "SELECT id, display_name, contact_id, friendship_xp, friendship_level, story_hooks_json, last_visited_at FROM village_npcs WHERE village_id=?1 AND template_npc_id=?2",
                params![vid, template_npc_id],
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
            )
            .optional()?;

        if let Some((local_id, local_name, local_contact, l_fxp, l_flevel, l_hooks, l_vis)) =
            existing
        {
            map.npcs.insert(their_id, local_id.clone());
            let merged_hooks = merge_json_arrays(&l_hooks, &hooks_raw)?;
            let new_fxp = l_fxp.max(fxp);
            let new_flevel = l_flevel.max(flevel);
            let new_vis = max_opt_str(l_vis.clone(), last_visited.clone());

            if local_name != display_name {
                let local_first =
                    earliest_contact_time(dst, local_contact.as_deref(), l_vis.as_deref())?;
                let their_first =
                    earliest_contact_time(src, their_contact.as_deref(), last_visited.as_deref())?;
                let their_wins = match (&their_first, &local_first) {
                    (Some(t), Some(l)) => t < l,
                    (Some(_), None) => true,
                    _ => false,
                };
                if their_wins {
                    if let Some(lc) = &local_contact {
                        dst.execute("UPDATE contacts SET archived=1 WHERE id=?1", [lc])?;
                    }
                    dst.execute(
                        "UPDATE contacts SET archived=1 WHERE id IN (SELECT contact_id FROM village_npc_contacts WHERE npc_id=?1)",
                        [&local_id],
                    )?;
                    dst.execute(
                        "DELETE FROM village_npc_contacts WHERE npc_id=?1",
                        [&local_id],
                    )?;
                    dst.execute(
                        "UPDATE village_npcs SET display_name=?2, personality_seed=?3, contact_id=?4, friendship_xp=?5, friendship_level=?6, story_hooks_json=?7, last_visited_at=?8, look_json=?9, voice=?10, romanized_name=?11 WHERE id=?1",
                        params![
                            local_id, display_name, seed, mapped_contact, new_fxp, new_flevel,
                            merged_hooks, new_vis, look_json, voice, romanized
                        ],
                    )?;
                    rows += 1;
                    continue;
                }
            }
            let next_contact = local_contact.or(mapped_contact);
            if new_fxp != l_fxp
                || new_flevel != l_flevel
                || merged_hooks != l_hooks
                || new_vis != l_vis
            {
                dst.execute(
                    "UPDATE village_npcs SET contact_id=?2, friendship_xp=?3, friendship_level=?4, story_hooks_json=?5, last_visited_at=?6 WHERE id=?1",
                    params![local_id, next_contact, new_fxp, new_flevel, merged_hooks, new_vis],
                )?;
                rows += 1;
            }
        } else {
            map.npcs.insert(their_id.clone(), their_id.clone());
            dst.execute(
                "INSERT INTO village_npcs(id, village_id, slot_id, template_npc_id, role, display_name, personality_seed, contact_id, friendship_xp, friendship_level, story_hooks_json, last_visited_at, look_json, voice, romanized_name) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
                params![
                    their_id, vid, slot_id, template_npc_id, role, display_name, seed,
                    mapped_contact, fxp, flevel, hooks_raw, last_visited, look_json, voice, romanized
                ],
            )?;
            rows += 1;
        }
    }

    // Merge per-language villager contacts, ignoring any put-away contacts from lost name collisions.
    let mut nc_stmt =
        src.prepare("SELECT npc_id, language_id, contact_id FROM village_npc_contacts")?;
    for row in nc_stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })? {
        let (their_npc_id, language_id, their_contact_id) = row?;
        if map.put_away_contacts.contains(&their_contact_id) {
            continue;
        }
        let local_npc_id = map.npc(&their_npc_id).to_owned();
        let local_contact_id = map.contact(&their_contact_id).to_owned();
        let valid: bool = dst.query_row(
            "SELECT EXISTS(SELECT 1 FROM village_npcs WHERE id=?1) AND EXISTS(SELECT 1 FROM contacts WHERE id=?2)",
            params![local_npc_id, local_contact_id],
            |r| r.get(0),
        )?;
        if !valid {
            continue;
        }
        let changed = dst.execute(
            "INSERT OR IGNORE INTO village_npc_contacts(npc_id, language_id, contact_id) VALUES(?1,?2,?3)",
            params![local_npc_id, language_id, local_contact_id],
        )?;
        rows += changed as u32;
    }
    Ok(rows)
}

fn earliest_contact_time(
    db: &Connection,
    contact_id: Option<&str>,
    fallback_visited: Option<&str>,
) -> Result<Option<String>> {
    if let Some(cid) = contact_id {
        let earliest: Option<String> = db
            .query_row(
                "SELECT MIN(t.created_at) FROM turns t JOIN conversations c ON c.id=t.conversation_id WHERE c.contact_id=?1",
                [cid],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        if earliest.is_some() {
            return Ok(earliest);
        }
    }
    Ok(fallback_visited.map(str::to_owned))
}

fn merge_json_arrays(a: &str, b: &str) -> Result<String> {
    let mut list: Vec<serde_json::Value> = serde_json::from_str(a).unwrap_or_default();
    let other: Vec<serde_json::Value> = serde_json::from_str(b).unwrap_or_default();
    for item in other {
        if !list.contains(&item) {
            list.push(item);
        }
    }
    Ok(serde_json::to_string(&list)?)
}

fn max_opt_str(a: Option<String>, b: Option<String>) -> Option<String> {
    match (a, b) {
        (Some(x), Some(y)) => Some(if x >= y { x } else { y }),
        (Some(x), None) | (None, Some(x)) => Some(x),
        (None, None) => None,
    }
}

#[cfg(test)]
#[path = "town_tests.rs"]
mod tests;
