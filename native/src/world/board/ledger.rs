//! Compact world news ledger ("your story precedes you"). Deterministic, zero-LLM event log
//! that feeds <=4 concise lines into board waves and <=2 concise lines into village talks
//! (`facts.rs::known()`) in under 1 ms.
use super::games;
use crate::model::Result;
use crate::world::ring;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;
use std::collections::BTreeSet;
use uuid::Uuid;

/// Same regional reach as overland travel tips (`overland.rs::TIP_RANGE_KM`).
const REPUTATION_RANGE_KM: f64 = 900.0;
const MAX_BOARD_NEWS: usize = 4;
const MAX_VILLAGE_REPUTATION: usize = 2;

pub struct NewsEntry<'a> {
    pub event_kind: &'a str,
    pub village_id: Option<&'a str>,
    pub npc_id: Option<&'a str>,
    pub language_id: Option<&'a str>,
    pub summary_key: &'a str,
    pub args: Value,
    pub salience: u32,
}

#[derive(Debug, Clone)]
pub struct NewsRecord {
    pub id: String,
    pub event_kind: String,
    pub village_id: Option<String>,
    pub npc_id: Option<String>,
    pub language_id: Option<String>,
    pub summary_key: String,
    pub args: Value,
    pub salience: u32,
    pub times_referenced: u32,
    pub created_at: String,
}

/// Appends one world news event to `world_news_ledger`.
pub fn record_news(db: &Connection, learner: &str, entry: NewsEntry<'_>) -> Result<String> {
    let id = Uuid::new_v4().to_string();
    let args_json = if entry.args.is_object() {
        entry.args.to_string()
    } else {
        "{}".to_owned()
    };
    db.execute(
        "INSERT INTO world_news_ledger(id,learner_id,event_kind,village_id,npc_id,language_id,summary_key,args_json,salience)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
        params![
            id,
            learner,
            entry.event_kind,
            entry.village_id,
            entry.npc_id,
            entry.language_id,
            entry.summary_key,
            args_json,
            entry.salience,
        ],
    )?;
    Ok(id)
}

fn arg_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn clipped(text: &str, max_chars: usize) -> String {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.chars().count() <= max_chars {
        return clean;
    }
    let mut out: String = clean.chars().take(max_chars.saturating_sub(1)).collect();
    out.push('…');
    out
}

/// Formats one ledger record into a plain, concise 1-line factual summary for prompts.
pub fn format_news_line(record: &NewsRecord) -> String {
    if let Some(line) = games::line(record) {
        return line;
    }
    let place = arg_str(&record.args, "village")
        .or_else(|| arg_str(&record.args, "place"))
        .unwrap_or("a village");
    let npc = arg_str(&record.args, "npc").unwrap_or("a villager");
    let item = arg_str(&record.args, "item").or_else(|| arg_str(&record.args, "subject"));
    let text = arg_str(&record.args, "excerpt").or_else(|| arg_str(&record.args, "body"));
    match record.event_kind.as_str() {
        "place_freed" => format!("Skelly cleared the brambles at {place}."),
        "deed_done" => match item {
            Some(what) => format!("Skelly helped {npc} in {place} with {what}."),
            None => format!("Skelly helped {npc} in {place}."),
        },
        "wish_decided" => match item {
            Some(choice) => format!("In {place}, Skelly helped choose {choice}."),
            None => format!("Skelly helped settle a local choice in {place}."),
        },
        "building_upgraded" => match item {
            Some(building) => format!("Skelly improved the {building} in {place}."),
            None => format!("Skelly improved a building in {place}."),
        },
        "heart_reached" => format!("Skelly became closer friends with {npc} in {place}."),
        "atlas_discovered" => format!("Skelly visited and charted {place}."),
        "learner_posted" => match text {
            Some(snippet) => format!(
                "Skelly posted on the town board: \"{}\"",
                clipped(snippet, 90)
            ),
            None => "Skelly posted a note on the town notice board.".to_owned(),
        },
        "post_mediated" => {
            let target = arg_str(&record.args, "targetLanguage").unwrap_or("another language");
            format!("Skelly translated a notice board post into {target}.")
        }
        "moderator_hired" => {
            let lang_a = arg_str(&record.args, "langA");
            let lang_b = arg_str(&record.args, "langB");
            match (lang_a, lang_b) {
                (Some(a), Some(b)) => {
                    format!("{npc} in {place} joined the SkellyNet relay between {a} and {b}.")
                }
                _ => format!("{npc} in {place} joined the SkellyNet relay."),
            }
        }
        "learner_replied" => match text {
            Some(snippet) => format!(
                "Skelly replied on the SkellyNet board: \"{}\"",
                clipped(snippet, 90)
            ),
            None => "Skelly replied on the SkellyNet board.".to_owned(),
        },
        "skellynet_node_upgraded" => {
            let rank = record.args.get("rank").and_then(Value::as_u64).unwrap_or(2);
            format!("Skelly upgraded the SkellyNet hub in {place} to Rank {rank}.")
        }
        "skellynet_cable_laid" => {
            let from = arg_str(&record.args, "from").unwrap_or(place);
            let to = arg_str(&record.args, "to").unwrap_or("a distant shore");
            let kind = arg_str(&record.args, "cableKind").unwrap_or("sea");
            format!("Skelly laid a {kind} cable linking {from} and {to} on SkellyNet.")
        }
        "board_gift_claimed" => match item {
            Some(what) => format!("Skelly claimed {npc}'s {what} from the town board in {place}."),
            None => format!("Skelly claimed a neighbor's gift from the town board in {place}."),
        },
        _ => match text {
            Some(snippet) => clipped(snippet, 100),
            None => format!("{} ({place}).", record.summary_key.replace('_', " ")),
        },
    }
}

fn read_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<NewsRecord> {
    let raw_args: String = row.get(7)?;
    let args =
        serde_json::from_str(&raw_args).unwrap_or_else(|_| Value::Object(Default::default()));
    Ok(NewsRecord {
        id: row.get(0)?,
        event_kind: row.get(1)?,
        village_id: row.get(2)?,
        npc_id: row.get(3)?,
        language_id: row.get(4)?,
        summary_key: row.get(5)?,
        args,
        salience: row.get(6)?,
        times_referenced: row.get(8)?,
        created_at: row.get(9)?,
    })
}

/// Sifts up to `limit` (capped at 4) unreferenced / highest-salience news lines for board waves.
/// Returns `(record_id, concise_line)` pairs so callers can mark them referenced after adoption.
/// What came of the games has posts of its own; see `games::to_write_about`.
pub fn top_news_for_board(
    db: &Connection,
    learner: &str,
    limit: usize,
) -> Result<Vec<(String, String)>> {
    let capped = limit.min(MAX_BOARD_NEWS);
    if capped == 0 {
        return Ok(Vec::new());
    }
    let rows = db
        .prepare(
            "SELECT id,event_kind,village_id,npc_id,language_id,summary_key,salience,args_json,times_referenced,created_at
             FROM world_news_ledger
             WHERE learner_id=?1 AND event_kind NOT IN (SELECT value FROM json_each(?3))
             ORDER BY times_referenced ASC, salience DESC, created_at DESC, rowid DESC
             LIMIT ?2",
        )?
        .query_map(params![learner, capped as i64, games::kinds()], read_record)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows
        .into_iter()
        .map(|rec| {
            let line = format_news_line(&rec);
            (rec.id, line)
        })
        .collect())
}

/// Increments `times_referenced` for news ledger rows consumed by an adopted wave.
pub fn mark_referenced(db: &Connection, ids: &[String]) -> Result<()> {
    if ids.is_empty() {
        return Ok(());
    }
    let mut stmt = db.prepare(
        "UPDATE world_news_ledger SET times_referenced = times_referenced + 1 WHERE id=?1",
    )?;
    for id in ids {
        stmt.execute([id])?;
    }
    Ok(())
}

/// Returns <=2 concise 1-line reputation facts for `facts.rs::known()` (<1 ms pure SQLite read).
/// Draws from nearby `world_news_ledger` events (within 900 km) and recent shared-language board posts.
pub fn preceding_reputation_for_village(
    db: &Connection,
    learner: &str,
    village_id: &str,
    limit: usize,
) -> Result<Vec<String>> {
    let capped = limit.min(MAX_VILLAGE_REPUTATION);
    if capped == 0 {
        return Ok(Vec::new());
    }
    let target: Option<(f64, f64, String)> = db
        .query_row(
            "SELECT globe_lat,globe_lon,language_id FROM villages WHERE id=?1 AND learner_id=?2",
            params![village_id, learner],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((lat, lon, target_lang)) = target else {
        return Ok(Vec::new());
    };

    let rows = db
        .prepare(
            "SELECT n.id,n.event_kind,n.village_id,n.npc_id,n.language_id,n.summary_key,n.salience,n.args_json,n.times_referenced,n.created_at,
                    v.globe_lat,v.globe_lon
             FROM world_news_ledger n
             LEFT JOIN villages v ON v.id = n.village_id
             -- Who has played what is told for a few days, and in the town itself by whoever was there; see `games::known_to`.
             WHERE n.learner_id=?1 AND (n.event_kind NOT IN (SELECT value FROM json_each(?2))
               OR (n.village_id<>?3 AND json_extract(n.args_json,'$.day')>=?4))
             ORDER BY n.salience DESC, n.created_at DESC, n.rowid DESC
             LIMIT 32",
        )?
        .query_map(params![learner, games::kinds(), village_id, games::fresh_from(db)?], |r| {
            let rec = read_record(r)?;
            let v_lat: Option<f64> = r.get(10)?;
            let v_lon: Option<f64> = r.get(11)?;
            Ok((rec, v_lat, v_lon))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut out = Vec::new();
    let mut seen = BTreeSet::new();

    for (rec, v_lat, v_lon) in rows {
        if out.len() >= capped {
            break;
        }
        let same_village = rec.village_id.as_deref() == Some(village_id);
        let nearby = match (v_lat, v_lon) {
            (Some(olat), Some(olon)) => ring::km((lat, lon), (olat, olon)) <= REPUTATION_RANGE_KM,
            _ => false,
        };
        let shared_board = matches!(
            rec.event_kind.as_str(),
            "learner_posted" | "post_mediated" | "moderator_hired"
        ) && (rec.language_id.is_none()
            || rec.language_id.as_deref() == Some(target_lang.as_str()));

        if !(same_village || nearby || shared_board) {
            continue;
        }
        let line = format_news_line(&rec);
        if seen.insert(line.clone()) {
            out.push(line);
        }
    }

    if out.len() < capped {
        let remaining = (capped - out.len()) as i64;
        let threads = db
            .prepare(
                "SELECT author_kind,author_name,village_name,body
                 FROM board_threads
                 WHERE learner_id=?1 AND archived=0 AND language_id=?2
                   AND (village_id IS NULL OR village_id<>?3)
                 ORDER BY created_at DESC, rowid DESC
                 LIMIT ?4",
            )?
            .query_map(params![learner, target_lang, village_id, remaining], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (author_kind, author_name, village_name, body) in threads {
            if out.len() >= capped {
                break;
            }
            let snippet = clipped(&body, 80);
            let line = if author_kind == "learner" {
                format!("People saw Skelly's board notice: \"{snippet}\"")
            } else if !village_name.is_empty() {
                format!(
                    "On the notice board, {author_name} from {village_name} wrote: \"{snippet}\""
                )
            } else {
                format!("On the notice board, {author_name} wrote: \"{snippet}\"")
            };
            if seen.insert(line.clone()) {
                out.push(line);
            }
        }
    }

    Ok(out)
}
