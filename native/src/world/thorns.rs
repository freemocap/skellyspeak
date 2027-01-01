//! The brambles. A reply that was understood is a dewdrop, and every drop makes one patch of thorns
//! let go, there and then. A place is open once all of its patches have. Nobody pours anything or
//! saves anything up: what is understood is what clears the way.
use super::{board::games, earnings, guests::GUEST, visits};
use crate::configuration::{Registry, world::LocationRole};
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, params};

/// One place of a village, as far as the brambles are concerned.
pub(super) struct Place {
    pub slot: String,
    pub role: LocationRole,
    pub tier: u32,
    /// What it is called as it stands, or will be once it is open.
    pub name: String,
    /// Patches that have let go, and how many there were.
    pub gone: u32,
    pub all: u32,
    /// When the last of them did; nothing for what has always stood open.
    pub opened: Option<String>,
}

impl Place {
    pub fn closed(&self) -> bool {
        self.tier == 0
    }
}

fn missing(kind: &str, id: &str) -> AppError {
    AppError::new(
        ErrorCode::Storage,
        format!("The bundled content no longer includes {kind} '{id}'."),
    )
}

/// The places of a village in the order in which the brambles let go of them.
pub(super) fn places(db: &Connection, config: &Registry, village: &str) -> Result<Vec<Place>> {
    let templates = config.village_templates();
    let layout: String = db.query_row(
        "SELECT template_id FROM villages WHERE id=?1",
        [village],
        |r| r.get(0),
    )?;
    let layout = templates
        .template(&layout)
        .ok_or_else(|| missing("village layout", &layout))?;
    let mut places = db
        .prepare(
            "SELECT b.slot_id,b.archetype_id,b.tier,
                    (SELECT COUNT(*) FROM village_dewdrops d WHERE d.village_id=b.village_id AND d.slot_id=b.slot_id),
                    (SELECT MAX(d.created_at) FROM village_dewdrops d WHERE d.village_id=b.village_id AND d.slot_id=b.slot_id)
             FROM village_buildings b WHERE b.village_id=?1 ORDER BY b.slot_id",
        )?
        .query_map([village], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, u32>(2)?,
                r.get::<_, u32>(3)?,
                r.get::<_, Option<String>>(4)?,
            ))
        })?
        .map(|row| {
            let (slot, archetype, tier, gone, opened) = row?;
            let archetype = templates
                .archetype(&archetype)
                .ok_or_else(|| missing("kind of place", &archetype))?;
            let stands = archetype
                .tiers
                .iter()
                .find(|known| known.tier == tier.max(1))
                .or_else(|| archetype.tiers.last());
            Ok(Place {
                slot,
                role: archetype.role,
                tier,
                name: stands.map_or_else(|| archetype.label.clone(), |tier| tier.name.clone()),
                gone,
                all: archetype.thorns,
                opened: opened.filter(|_| tier > 0),
            })
        })
        .collect::<Result<Vec<_>>>()?;
    let turn = |place: &Place| {
        layout
            .layout_slots
            .iter()
            .position(|slot| slot.slot_id == place.slot)
            .unwrap_or(usize::MAX)
    };
    places.sort_by_key(turn);
    Ok(places)
}

/// Whether anybody has been got out of the brambles here, whoever it was. The learner is a skeleton
/// and walks through them, so there is no order in which people have to be talked with.
pub(super) fn awake(places: &[Place]) -> bool {
    places.iter().any(|place| {
        !place.closed()
            && (place.gone > 0 || matches!(place.role, LocationRole::Plaza | LocationRole::Camp))
    })
}

/// Where the next drop goes when somebody who belongs to `slot` understands the learner: to the
/// thorns around themselves, or else to the next ones that do not wait for a talk with somebody.
pub(super) fn next<'a>(config: &Registry, places: &'a [Place], slot: &str) -> Option<&'a Place> {
    let kept = config.behavioral_shaping().thorns.left_for_their_own_talk;
    let mut closed = places.iter().filter(|place| place.closed());
    closed
        .clone()
        .find(|place| place.slot == slot)
        .or_else(|| closed.find(|place| place.all.saturating_sub(place.gone) > kept))
}

struct Drop<'a> {
    learner: &'a str,
    village: &'a str,
    npc: &'a str,
    /// Where whoever understood belongs.
    home: &'a str,
    conversation: &'a str,
    kind: &'static str,
    source: &'a str,
}

/// Files one drop and lets go of a patch of thorns, unless it `clears` nothing.
fn let_go(db: &Connection, config: &Registry, drop: &Drop<'_>, clears: bool) -> Result<()> {
    let places = places(db, config, drop.village)?;
    let place = next(config, &places, drop.home).filter(|_| clears);
    db.execute(
        "INSERT INTO village_dewdrops(learner_id,village_id,npc_id,conversation_id,source_kind,source_id,slot_id,policy_id)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
        params![
            drop.learner,
            drop.village,
            drop.npc,
            drop.conversation,
            drop.kind,
            drop.source,
            place.map(|place| place.slot.as_str()),
            config.behavioral_shaping().policy_id,
        ],
    )?;
    if let Some(place) = place
        && place.gone + 1 >= place.all
    {
        open(db, drop.learner, config, drop.village, &place.slot)?;
    }
    Ok(())
}

fn open(
    db: &Connection,
    learner: &str,
    config: &Registry,
    village: &str,
    slot: &str,
) -> Result<()> {
    let opened = db.execute(
        "UPDATE village_buildings SET tier=1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE village_id=?1 AND slot_id=?2 AND tier=0",
        params![village, slot],
    )?;
    if opened > 0 {
        games::opened(db, learner, config, (village, slot), false)?;
    }
    Ok(())
}

struct Heard {
    conversation: String,
    npc: String,
    village: String,
    home: String,
}

/// Lets thorns go for everything that has been understood since the village was last looked at.
/// Every reply counts once, and nothing is counted that was paid for in coins before.
pub(super) fn settle(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    settle_places(db, learner, config)?;
    settle_replies(db, learner, config)?;
    settle_picked(db, learner, config)?;
    settle_whole_visits(db, learner, config)
}

/// True of a ledger entry `l` for a message whose words were not the learner's.
const PICKED: &str = "l.source_kind='turn' AND l.reason='favor_completed'
     AND json_extract(l.metadata_json,'$.way')='picked'";
/// True of one for a message to somebody who lives here. What a guest understands has nothing to do with the brambles.
const LIVES_HERE: &str = "NOT EXISTS(SELECT 1 FROM village_npcs g
       WHERE g.id=json_extract(l.metadata_json,'$.npcId') AND g.role='guest')";
/// True of one that a patch has let go for already.
const LET_GO: &str = "EXISTS(SELECT 1 FROM village_dewdrops d
       WHERE d.learner_id=l.learner_id AND d.source_kind='understood' AND d.source_id=l.source_id)";

/// How many lines were picked in a village, and how many of them have made a patch let go.
fn picked(db: &Connection, learner: &str, village: &str) -> Result<(u32, u32)> {
    Ok(db.query_row(
        &format!(
            "SELECT COUNT(*),COALESCE(SUM({LET_GO}),0) FROM currency_ledger l
             WHERE l.learner_id=?1 AND l.village_id=?2 AND {PICKED} AND {LIVES_HERE}"
        ),
        [learner, village],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?)
}

/// Picked lines that have only loosened a patch so far. The next ones let it go.
pub(super) fn loosened(
    db: &Connection,
    config: &Registry,
    learner: &str,
    village: &str,
) -> Result<u32> {
    let (lines, patches) = picked(db, learner, village)?;
    let each = config.behavioral_shaping().thorns.picked_lines_per_patch;
    Ok(lines.saturating_sub(patches * each).min(each - 1))
}

/// A picked line only loosens a patch, and it takes several to let go of one, whoever they were said
/// to. The drop belongs to the last of them.
fn settle_picked(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let each = config.behavioral_shaping().thorns.picked_lines_per_patch;
    let villages = db
        .prepare("SELECT id FROM villages WHERE learner_id=?1")?
        .query_map([learner], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for village in &villages {
        let (lines, patches) = picked(db, learner, village)?;
        let due = (lines / each).saturating_sub(patches);
        if due == 0 {
            continue;
        }
        let last = db
            .prepare(&format!(
                "SELECT l.source_id,c.id,n.id,n.slot_id FROM currency_ledger l
                 JOIN turns t ON t.id=l.source_id
                 JOIN conversations c ON c.id=t.conversation_id
                 JOIN village_npcs n ON n.id={npc} AND n.village_id=l.village_id
                 WHERE l.learner_id=?1 AND l.village_id=?2 AND {PICKED} AND {LIVES_HERE} AND NOT {LET_GO}
                 ORDER BY l.sequence DESC LIMIT ?3",
                npc = super::NPC_OF_CONTACT
            ))?
            .query_map(params![learner, village, due], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    Heard {
                        conversation: r.get(1)?,
                        npc: r.get(2)?,
                        village: village.clone(),
                        home: r.get(3)?,
                    },
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (turn, heard) in last.iter().rev() {
            understood(db, learner, config, turn, heard, true)?;
        }
    }
    Ok(())
}

/// Files the drop for a message that was understood, which brings the two closer as well.
fn understood(
    db: &Connection,
    learner: &str,
    config: &Registry,
    turn: &str,
    heard: &Heard,
    clears: bool,
) -> Result<()> {
    let drop = Drop {
        learner,
        village: &heard.village,
        npc: &heard.npc,
        home: &heard.home,
        conversation: &heard.conversation,
        kind: "understood",
        source: turn,
    };
    let_go(db, config, &drop, clears)?;
    let growth = &config.behavioral_shaping().growth;
    earnings::befriend(
        db,
        learner,
        config,
        &heard.village,
        &heard.npc,
        growth.friendship_xp_per_understood_turn,
    )?;
    Ok(())
}

/// Opens whatever has no patches left because it has come to need fewer than it did.
fn settle_places(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let villages = db
        .prepare("SELECT id FROM villages WHERE learner_id=?1 AND archived=0")?
        .query_map([learner], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for village in &villages {
        for place in places(db, config, village)? {
            if place.closed() && place.gone >= place.all {
                open(db, learner, config, village, &place.slot)?;
            }
        }
    }
    Ok(())
}

fn settle_replies(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let judged = db
        .prepare(&format!(
            "SELECT a.source_id,c.id,n.id,n.village_id,n.slot_id,
                    -- A verdict can come in after the visit it belongs to was over and had already
                    -- brought more than was known to be understood.
                    (SELECT COUNT(*) FROM village_dewdrops d
                     WHERE d.conversation_id=c.id AND d.source_kind='whole_visit'
                       AND d.created_at>=(SELECT t.created_at FROM turns t WHERE t.id=a.source_id))
                     >(SELECT COUNT(*) FROM village_dewdrops d
                       WHERE d.conversation_id=c.id AND d.source_kind='understood' AND d.slot_id IS NULL),
                    n.role
             FROM effort_awards a
             JOIN conversations c ON c.id=a.conversation_id
             JOIN village_npcs n ON n.id={npc}
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             WHERE a.dimension='partner_understood'
               AND NOT EXISTS(
                 SELECT 1 FROM village_dewdrops d
                 WHERE d.learner_id=?1 AND d.source_kind='understood' AND d.source_id=a.source_id)
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_kind='turn' AND l.source_id=a.source_id AND l.reason='turn_understood')
               -- Whoever picked their line has said nothing of their own, however well it was understood.
               AND NOT EXISTS(
                 SELECT 1 FROM currency_ledger l
                 WHERE l.learner_id=?1 AND l.source_id=a.source_id AND {PICKED})
             ORDER BY a.rowid",
            npc = super::NPC_OF_CONTACT
        ))?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                Heard {
                    conversation: r.get(1)?,
                    npc: r.get(2)?,
                    village: r.get(3)?,
                    home: r.get(4)?,
                },
                r.get::<_, bool>(5)?,
                r.get::<_, String>(6)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (turn, heard, brought, role) in &judged {
        // No brambles ever had a guest, so nothing lets go for being understood by one.
        let clears = !brought && role != GUEST;
        understood(db, learner, config, turn, heard, clears)?;
    }
    Ok(())
}

/// Whether a reply was understood is judged by an AI, which can be off or out of reach. Somebody
/// who talked to the end gets through all the same.
fn settle_whole_visits(db: &Connection, learner: &str, config: &Registry) -> Result<()> {
    let least = config.behavioral_shaping().thorns.whole_visit_at_least;
    let visits = db
        .prepare(&format!(
            "SELECT c.id,n.id,n.village_id,n.slot_id,n.role,
                    (SELECT COUNT(*) FROM turns t
                     WHERE t.conversation_id=c.id AND t.created_at>=p.counted_from AND {}),
                    (SELECT COUNT(*) FROM village_dewdrops d WHERE d.conversation_id=c.id),
                    (SELECT vv.scene_id FROM village_visits vv WHERE vv.conversation_id=c.id)
             FROM conversations c
             JOIN village_npcs n ON n.id={}
             JOIN villages v ON v.id=n.village_id AND v.learner_id=?1
             JOIN practice_coins p ON p.learner_id=v.learner_id
             WHERE n.role<>?2
             ORDER BY c.rowid",
            visits::ANSWERED,
            super::NPC_OF_CONTACT
        ))?
        .query_map([learner, GUEST], |r| {
            Ok((
                Heard {
                    conversation: r.get(0)?,
                    npc: r.get(1)?,
                    village: r.get(2)?,
                    home: r.get(3)?,
                },
                r.get::<_, String>(4)?,
                r.get::<_, u32>(5)?,
                r.get::<_, u32>(6)?,
                r.get::<_, Option<String>>(7)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (heard, role, replies, brought, scene) in &visits {
        let usual = visits::length(config, role, scene.as_deref());
        if *replies < usual {
            continue;
        }
        // Only a visit with somebody who is stuck goes on for as long as it takes.
        let stuck = places(db, config, &heard.village)?
            .iter()
            .any(|place| place.slot == heard.home && place.closed());
        let whole = if stuck { replies / usual } else { 1 };
        for nth in *brought..least * whole {
            if next(config, &places(db, config, &heard.village)?, &heard.home).is_none() {
                break;
            }
            let drop = Drop {
                learner,
                village: &heard.village,
                npc: &heard.npc,
                home: &heard.home,
                conversation: &heard.conversation,
                kind: "whole_visit",
                source: &format!("{}:{}", heard.conversation, nth + 1),
            };
            let_go(db, config, &drop, true)?;
        }
    }
    Ok(())
}

/// Lets go of everything, or of some places only, for tests about what comes after.
#[cfg(test)]
pub(crate) fn clear(db: &Connection, village: &str, archetypes: &[&str]) {
    for archetype in archetypes {
        db.execute(
            "UPDATE village_buildings SET tier=1 WHERE village_id=?1 AND archetype_id=?2 AND tier=0",
            params![village, archetype],
        )
        .unwrap();
    }
}
