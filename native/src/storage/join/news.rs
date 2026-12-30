//! What there is to tell. A line of it can change until somebody has written about it, because a better round of the same day takes
//! the place of the one before; see `world::board::games::tell`.
use super::towns::IdMap;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, Row, params};

/// What one line says, how much that is worth, and how often it was written about.
struct News {
    npc: Option<String>,
    language: Option<String>,
    args: String,
    worth: i64,
    referenced: i64,
    at: String,
}

impl News {
    const COLUMNS: &'static str = "npc_id,language_id,args_json,COALESCE(json_extract(args_json,'$.worth'),0),times_referenced,created_at";

    fn read(r: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            npc: r.get(0)?,
            language: r.get(1)?,
            args: r.get(2)?,
            worth: r.get(3)?,
            referenced: r.get(4)?,
            at: r.get(5)?,
        })
    }

    /// Whatever somebody has written about stays as they have heard it, and otherwise the better round counts.
    fn stays_over(&self, other: &Self) -> bool {
        (self.referenced > 0, self.worth) > (other.referenced > 0, other.worth)
    }
}

pub(super) fn merge(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    map: &IdMap,
) -> Result<u32> {
    let mut rows = 0;
    let mut theirs = src.prepare(&format!(
        "SELECT {},id,event_kind,village_id,summary_key,salience FROM world_news_ledger",
        News::COLUMNS
    ))?;
    let mut theirs = theirs.query([])?;
    let ours = format!(
        "SELECT {} FROM world_news_ledger WHERE id=?1",
        News::COLUMNS
    );
    let mut ours = dst.prepare(&ours)?;
    while let Some(r) = theirs.next()? {
        let mut news = News::read(r)?;
        news.npc = news.npc.map(|npc| map.npc(&npc).to_owned());
        news.args = map.rewrite_text(&news.args);
        let id: String = r.get(6)?;
        let Some(here) = ours.query_row([&id], News::read).optional()? else {
            let village: Option<String> = r.get(8)?;
            rows += dst.execute(
                "INSERT INTO world_news_ledger(id, learner_id, event_kind, village_id, npc_id, language_id, summary_key, args_json, salience, times_referenced, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![
                    id,
                    learner_id,
                    r.get::<_, String>(7)?,
                    village.as_deref().map(|village| map.village(village)),
                    news.npc,
                    news.language,
                    r.get::<_, String>(9)?,
                    news.args,
                    r.get::<_, i64>(10)?,
                    news.referenced,
                    news.at,
                ],
            )?;
            continue;
        };
        if news.stays_over(&here) {
            rows += dst.execute(
                "UPDATE world_news_ledger SET npc_id=?2, language_id=?3, args_json=?4, created_at=?5 WHERE id=?1",
                params![id, news.npc, news.language, news.args, news.at],
            )?;
        }
        if news.referenced > here.referenced {
            rows += dst.execute(
                "UPDATE world_news_ledger SET times_referenced=?2 WHERE id=?1",
                params![id, news.referenced],
            )?;
        }
    }
    Ok(u32::try_from(rows).unwrap_or(u32::MAX))
}
