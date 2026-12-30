//! Plants, rounds and finds of the garden. A word that grows on two devices is one plant, and stands where it is on the one
//! that got further with it.
use super::towns::IdMap;
use super::{exists_id, remap_ids};
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, Row, params};

/// A plant without the number it has on a device.
#[derive(Clone, PartialEq)]
struct Plant {
    text: String,
    variety: String,
    /// What it means, and in which language.
    gloss: Option<(String, String)>,
    label: Option<String>,
    thing: Option<String>,
    npc: Option<String>,
    message: Option<String>,
    looked_up: bool,
    left_out: bool,
    /// How often its flower was picked, how far it has grown since, and when it can again.
    stands: (u32, u32, Option<i64>),
    created_at: String,
}

const COLUMNS: &str = "text,variety_id,gloss,gloss_language_id,label,thing,npc_id,message_id,looked_up,left_out,picked,step,due_on,created_at";

impl Plant {
    /// `from` is the first of the columns.
    fn read(r: &Row<'_>, from: usize) -> rusqlite::Result<Self> {
        let gloss: Option<String> = r.get(from + 2)?;
        let language: Option<String> = r.get(from + 3)?;
        Ok(Self {
            text: r.get(from)?,
            variety: r.get(from + 1)?,
            gloss: gloss.zip(language),
            label: r.get(from + 4)?,
            thing: r.get(from + 5)?,
            npc: r.get(from + 6)?,
            message: r.get(from + 7)?,
            looked_up: r.get(from + 8)?,
            left_out: r.get(from + 9)?,
            stands: (r.get(from + 10)?, r.get(from + 11)?, r.get(from + 12)?),
            created_at: r.get(from + 13)?,
        })
    }

    /// It is as it was first, with whatever only the other one knows, and as far as either of them has got. That comes out the
    /// same on both devices.
    fn with(self, other: Self) -> Self {
        let order = |plant: &Self| (plant.created_at.clone(), plant.text.clone());
        let (first, second) = if order(&self) <= order(&other) {
            (self, other)
        } else {
            (other, self)
        };
        Self {
            gloss: first.gloss.or(second.gloss),
            label: first.label.or(second.label),
            thing: first.thing.or(second.thing),
            npc: first.npc.or(second.npc),
            message: first.message.or(second.message),
            looked_up: first.looked_up || second.looked_up,
            left_out: first.left_out || second.left_out,
            stands: first.stands.max(second.stands),
            ..first
        }
    }

    fn write(&self, db: &Connection, sql: &str, key: &[&dyn rusqlite::ToSql]) -> Result<()> {
        let (gloss, language) = self.gloss.clone().unzip();
        let (picked, step, due_on) = self.stands;
        let own = params![
            self.text,
            self.variety,
            gloss,
            language,
            self.label,
            self.thing,
            self.npc,
            self.message,
            self.looked_up,
            self.left_out,
            picked,
            step,
            due_on,
            self.created_at,
        ];
        let all: Vec<&dyn rusqlite::ToSql> = own.iter().chain(key).copied().collect();
        db.execute(sql, all.as_slice())?;
        Ok(())
    }
}

fn merge_plants(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    map: &mut IdMap,
) -> Result<u32> {
    let mut rows = 0;
    let theirs = src
        .prepare(&format!(
            "SELECT id,language_id,view,{COLUMNS} FROM garden_plants ORDER BY id"
        ))?
        .query_map([], |r| {
            let key: (i64, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
            Ok((key, Plant::read(r, 3)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for ((their_id, language, view), mut plant) in theirs {
        let npc = plant.npc.take().map(|npc| map.npc(&npc).to_owned());
        plant.npc = npc.filter(|npc| exists_id(dst, "village_npcs", npc).unwrap_or(false));
        let ours: Option<(i64, Plant)> = dst
            .query_row(
                &format!(
                    "SELECT id,{COLUMNS} FROM garden_plants WHERE learner_id=?1 AND language_id=?2 AND view=?3"
                ),
                params![learner_id, language, view],
                |r| Ok((r.get(0)?, Plant::read(r, 1)?)),
            )
            .optional()?;
        let id = if let Some((id, ours)) = ours {
            let both = ours.clone().with(plant);
            if both != ours {
                both.write(
                    dst,
                    "UPDATE garden_plants SET text=?1,variety_id=?2,gloss=?3,gloss_language_id=?4,label=?5,thing=?6,npc_id=?7,
                       message_id=?8,looked_up=?9,left_out=?10,picked=?11,step=?12,due_on=?13,created_at=?14 WHERE id=?15",
                    params![id],
                )?;
                rows += 1;
            }
            id
        } else {
            plant.write(
                dst,
                &format!(
                    "INSERT INTO garden_plants({COLUMNS},learner_id,language_id,view)
                     VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)"
                ),
                params![learner_id, language, view],
            )?;
            rows += 1;
            dst.last_insert_rowid()
        };
        map.garden_plants.insert(their_id, id);
    }
    Ok(rows)
}

fn merge_rounds(dst: &Connection, src: &Connection, learner_id: &str, map: &IdMap) -> Result<u32> {
    let mut rows = 0;
    let mut rounds = src.prepare(
        "SELECT id,village_id,language_id,session_id,game,plants_json,drill_item_id,own_card,started_at,finished_at,freed,chain,score,coins,challenge,chosen,came_off
         FROM garden_rounds",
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
        let card: Option<String> = r.get(6)?;
        let card = card
            .map(|card| map.drill_item(&card).to_owned())
            .filter(|card| exists_id(dst, "drill_items", card).unwrap_or(false));
        let plants: String = r.get(5)?;
        let plants = map.rewrite_text(&remap_ids(&plants, "plant", &map.garden_plants)?);
        let added = dst.execute(
            "INSERT OR IGNORE INTO garden_rounds(id,learner_id,village_id,language_id,session_id,game,plants_json,drill_item_id,own_card,
               started_at,finished_at,freed,chain,score,coins,challenge,chosen,came_off)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
            params![
                r.get::<_, String>(0)?,
                learner_id,
                village,
                r.get::<_, String>(2)?,
                session,
                r.get::<_, String>(4)?,
                plants,
                card,
                r.get::<_, bool>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, Option<String>>(9)?,
                r.get::<_, Option<i64>>(10)?,
                r.get::<_, Option<i64>>(11)?,
                r.get::<_, Option<i64>>(12)?,
                r.get::<_, Option<i64>>(13)?,
                r.get::<_, i64>(14)?,
                r.get::<_, bool>(15)?,
                r.get::<_, Option<i64>>(16)?,
            ],
        )?;
        rows += u32::try_from(added).unwrap_or(0);
    }
    Ok(rows)
}

fn merge_finds(dst: &Connection, src: &Connection, map: &IdMap) -> Result<u32> {
    let mut rows = 0;
    let plant = |id: i64| map.garden_plants.get(&id).copied();
    let mut finds = src.prepare(
        "SELECT round_id,plant_id,taken_id,nth,was_right,helped,recording_id,score,seconds,coins,day,found_at FROM garden_finds",
    )?;
    let mut all = finds.query([])?;
    while let Some(r) = all.next()? {
        let round: String = r.get(0)?;
        let Some(found) = plant(r.get(1)?) else {
            continue;
        };
        if !exists_id(dst, "garden_rounds", &round)? {
            continue;
        }
        let added = dst.execute(
            "INSERT OR IGNORE INTO garden_finds(round_id,plant_id,taken_id,nth,was_right,helped,recording_id,score,seconds,coins,day,found_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                round,
                found,
                r.get::<_, Option<i64>>(2)?.and_then(plant),
                r.get::<_, i64>(3)?,
                r.get::<_, bool>(4)?,
                r.get::<_, bool>(5)?,
                r.get::<_, Option<String>>(6)?,
                r.get::<_, Option<i64>>(7)?,
                r.get::<_, Option<f64>>(8)?,
                r.get::<_, i64>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, String>(11)?,
            ],
        )?;
        rows += u32::try_from(added).unwrap_or(0);
    }
    Ok(rows)
}

/// After the cards of Practice and its sessions, which rounds belong to.
pub(super) fn merge(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    map: &mut IdMap,
) -> Result<u32> {
    let plants = merge_plants(dst, src, learner_id, map)?;
    let rounds = merge_rounds(dst, src, learner_id, map)?;
    Ok(plants + rounds + merge_finds(dst, src, map)?)
}

#[cfg(test)]
#[path = "garden_tests.rs"]
mod tests;
