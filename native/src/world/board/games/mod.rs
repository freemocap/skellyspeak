//! What people hear of the games. Skelly has served guests in a café, has been to a gym, was busy in a garden or has found
//! somebody on a square, and whoever
//! lives there knows of it, writes about it now and then, and may mention it in a talk. A game says what came of a round with
//! `tell`, once it is over. There is one piece of news at most for each town, game and day, and the best of the day stays.
//! That one can go into a gym, a café or a garden from now on, and that something else hangs in a gym, is news as well.
//!
//! Everything in here has happened: who was there, what they wanted and what went wrong come from the round itself. Whoever
//! writes about it is given nothing else, so that nobody has to make anything up. What becomes of it is in `heard`.
use super::cadence;
use super::ledger::{NewsEntry, record_news};
use crate::configuration::Registry;
use crate::configuration::world::LocationRole;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

mod heard;

pub use heard::Happening;
pub(in crate::world) use heard::{WORD_HAS_GONE_AROUND, known_to};
pub(super) use heard::{is_about_one, latest, line, to_write_about};

/// What the ledger calls them. They are left out where it is asked for other news.
const PLAYED: &str = "game_played";
const OPENED: &str = "game_opened";
const ADDED: &str = "gym_equipped";
/// For so many days somebody talks about it.
const FRESH_DAYS: i64 = 3;
/// So many words that were hard are passed on.
const HARD: usize = 3;
/// And so many others, for the sake of whoever they belong to.
const OTHERS: usize = 4;
/// Nobody quotes more than this, in letters.
const LONGEST: usize = 90;

/// What the ledger calls everything that is told in here, as JSON.
pub(super) fn kinds() -> String {
    serde_json::json!([PLAYED, OPENED, ADDED]).to_string()
}

/// The first day that anybody still talks about.
pub(super) fn fresh_from(db: &Connection) -> Result<i64> {
    Ok(cadence::current_day(db)? - FRESH_DAYS)
}

/// The places that have a game in them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Game {
    Cafe,
    Gym,
    Garden,
    Square,
}

impl Game {
    fn of(role: LocationRole) -> Option<Self> {
        match role {
            LocationRole::Cafe => Some(Self::Cafe),
            LocationRole::Gym => Some(Self::Gym),
            LocationRole::Garden => Some(Self::Garden),
            // Every town has a square, so there is no news in that it has opened.
            _ => None,
        }
    }

    /// The same as its place is called in the village, in the ledger and on the board.
    fn key(self) -> &'static str {
        match self {
            Self::Cafe => "cafe",
            Self::Gym => "gym",
            Self::Garden => "garden",
            Self::Square => "square",
        }
    }
}

/// What came of a round, with the figures worth telling.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub(in crate::world) enum Done {
    /// So many guests got what they wanted, and so many of them at the first try. The café is `full` where they keep coming in
    /// for as long as the clock runs.
    Served {
        guests: u32,
        at_once: u32,
        full: bool,
    },
    /// So many lines were lifted at the bar.
    Lifted { lines: u32 },
    /// So many combinations were called out at the bag, and said.
    Boxed { combinations: u32 },
    /// So many words were said at the speed bag.
    Hurried { words: u32 },
    /// So many beetles were freed from the words that hold them.
    Freed { beetles: u32 },
    /// So many plants were watered, each by saying its word.
    Watered { plants: u32 },
    /// So many people were found on the square for those who were looking for them, and so many of them at the first try.
    Found { people: u32, at_once: u32 },
}

impl Done {
    fn game(&self) -> Game {
        match self {
            Self::Served { .. } => Game::Cafe,
            Self::Lifted { .. } | Self::Boxed { .. } | Self::Hurried { .. } => Game::Gym,
            Self::Freed { .. } | Self::Watered { .. } => Game::Garden,
            Self::Found { .. } => Game::Square,
        }
    }

    /// Nobody talks about somebody who went in and out again.
    fn is_something(&self) -> bool {
        match self {
            Self::Served { guests: many, .. }
            | Self::Lifted { lines: many }
            | Self::Boxed { combinations: many }
            | Self::Hurried { words: many }
            | Self::Freed { beetles: many }
            | Self::Watered { plants: many }
            | Self::Found { people: many, .. } => *many > 0,
        }
    }
}

/// Something that was said in a round: what a guest wanted, a line at the bar, or a word in the garden. It is in the language
/// of the town.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(in crate::world) struct Word {
    pub text: String,
    /// Whose it is, as far as anybody knows: the guest who wanted it, or whoever has said it to the learner once.
    pub npc: Option<String>,
    /// It went wrong, or took more than one try.
    pub hard: bool,
}

/// A round that is over.
pub(in crate::world) struct Played<'a> {
    /// Nobody talks about a round in a village that is gone.
    pub village: Option<&'a str>,
    pub done: Done,
    /// The higher of two rounds of a day stays. It only has to compare with other rounds in the same kind of place.
    pub worth: u32,
    /// The hardest ones first.
    pub words: Vec<Word>,
}

/// Somebody who lives in a village.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Neighbor {
    npc: String,
    name: String,
}

/// A word as the ledger keeps it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Kept {
    text: String,
    /// Whose it is, and where they live if that is somewhere else.
    who: Option<Neighbor>,
    from: Option<String>,
    hard: bool,
}

/// What has happened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum What {
    Played(Done),
    /// The place stands on what was an empty lot.
    Built,
    /// The brambles have let go of it, and of whoever runs it.
    Cleared {
        out: Option<Neighbor>,
    },
    /// Something was put into the gym.
    Added {
        called: String,
    },
}

/// What the ledger keeps of something that can be talked about.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct News {
    village: String,
    game: Game,
    day: i64,
    worth: u32,
    what: What,
    words: Vec<Kept>,
}

fn village_name(db: &Connection, village: &str) -> Result<String> {
    Ok(
        db.query_row("SELECT name FROM villages WHERE id=?1", [village], |r| {
            r.get(0)
        })?,
    )
}

/// Somebody of a town whom the learner has talked with: one of `there` if that is possible, and otherwise whoever that was last.
fn witness(db: &Connection, village: &str, there: &[Option<&str>]) -> Result<Option<String>> {
    let met: Vec<String> = db
        .prepare(
            "SELECT n.id FROM village_npcs n WHERE n.village_id=?1 AND n.role<>'guest'
               AND EXISTS(SELECT 1 FROM conversations c JOIN turns t ON t.conversation_id=c.id WHERE c.contact_id=n.contact_id)
             ORDER BY n.last_visited_at DESC,n.rowid",
        )?
        .query_map([village], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let was_there = met.iter().find(|npc| there.contains(&Some(npc.as_str())));
    Ok(was_there.or_else(|| met.first()).cloned())
}

fn kept(db: &Connection, village: &str, words: &[Word]) -> Result<Vec<Kept>> {
    let (hard, others): (Vec<&Word>, Vec<&Word>) = words.iter().partition(|word| word.hard);
    // Of what went well only what belongs to somebody is any news.
    let others = others.into_iter().filter(|word| word.npc.is_some());
    let mut kept: Vec<Kept> = Vec::new();
    for word in hard.into_iter().take(HARD).chain(others.take(OTHERS)) {
        let text = word.text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty()
            || text.chars().count() > LONGEST
            || kept.iter().any(|one| one.text == text)
        {
            continue;
        }
        let whose: Option<(Neighbor, String, String)> = db
            .query_row(
                "SELECT n.id,n.display_name,n.village_id,v.name FROM village_npcs n JOIN villages v ON v.id=n.village_id WHERE n.id=?1",
                [&word.npc],
                |r| {
                    let who = Neighbor {
                        npc: r.get(0)?,
                        name: r.get(1)?,
                    };
                    Ok((who, r.get(2)?, r.get(3)?))
                },
            )
            .optional()?;
        let (who, from) = match whose {
            Some((who, home, town)) => (Some(who), (home != village).then_some(town)),
            None => (None, None),
        };
        kept.push(Kept {
            text,
            who,
            from,
            hard: word.hard,
        });
    }
    Ok(kept)
}

/// Says what came of a round, once it is over. Whoever writes about a day keeps to what was known of it by then.
pub(in crate::world) fn tell(db: &Connection, learner: &str, played: &Played<'_>) -> Result<()> {
    let Some(village) = played.village.filter(|_| played.done.is_something()) else {
        return Ok(());
    };
    let (game, day) = (played.done.game(), cadence::current_day(db)?);
    // Where the learner has played on two devices there can be one from each of them.
    let known: Option<(String, String, bool)> = db
        .query_row(
            "SELECT id,args_json,times_referenced>0 FROM world_news_ledger
             WHERE learner_id=?1 AND village_id=?2 AND event_kind=?3
               AND json_extract(args_json,'$.game')=?4 AND json_extract(args_json,'$.day')=?5
             ORDER BY times_referenced DESC,json_extract(args_json,'$.worth') DESC LIMIT 1",
            params![learner, village, PLAYED, game.key(), day],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((_, before, written)) = &known {
        let before: News = serde_json::from_str(before)?;
        if *written || before.worth >= played.worth {
            return Ok(());
        }
    }
    let there: Vec<Option<&str>> = played
        .words
        .iter()
        .map(|word| word.npc.as_deref())
        .collect();
    let news = News {
        village: village_name(db, village)?,
        game,
        day,
        worth: played.worth,
        what: What::Played(played.done.clone()),
        words: kept(db, village, &played.words)?,
    };
    let witness = witness(db, village, &there)?;
    let Some((id, ..)) = known else {
        return write_down(db, learner, (PLAYED, 2), village, witness, &news);
    };
    // It stays the same piece of news, so that another device which has heard of it already does not hear of two.
    db.execute(
        "UPDATE world_news_ledger SET npc_id=?2,args_json=?3,language_id=(SELECT language_id FROM villages v WHERE v.id=village_id),
           created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1",
        params![id, witness, serde_json::to_value(&news)?.to_string()],
    )?;
    Ok(())
}

/// Puts something into the ledger, with how much it is news.
fn write_down(
    db: &Connection,
    learner: &str,
    (kind, salience): (&str, u32),
    village: &str,
    witness: Option<String>,
    news: &News,
) -> Result<()> {
    let language: String = db.query_row(
        "SELECT language_id FROM villages WHERE id=?1",
        [village],
        |r| r.get(0),
    )?;
    record_news(
        db,
        learner,
        NewsEntry {
            event_kind: kind,
            village_id: Some(village),
            npc_id: witness.as_deref(),
            language_id: Some(&language),
            summary_key: kind,
            args: serde_json::to_value(news)?,
            salience,
        },
    )?;
    Ok(())
}

/// One can go into a place from now on, because it was `built` or because no brambles are in the way any more. Only places
/// with a game in them are news.
pub(in crate::world) fn opened(
    db: &Connection,
    learner: &str,
    config: &Registry,
    (village, slot): (&str, &str),
    built: bool,
) -> Result<()> {
    let archetype: String = db.query_row(
        "SELECT archetype_id FROM village_buildings WHERE village_id=?1 AND slot_id=?2",
        [village, slot],
        |r| r.get(0),
    )?;
    let archetype = config.village_templates().archetype(&archetype);
    let Some(game) = archetype.and_then(|archetype| Game::of(archetype.role)) else {
        return Ok(());
    };
    let there = db
        .query_row(
            "SELECT id,display_name FROM village_npcs WHERE village_id=?1 AND slot_id=?2 AND role<>'guest' LIMIT 1",
            [village, slot],
            |r| {
                Ok(Neighbor {
                    npc: r.get(0)?,
                    name: r.get(1)?,
                })
            },
        )
        .optional()?;
    // Whoever runs it knows it best.
    let witness = witness(db, village, &[there.as_ref().map(|one| one.npc.as_str())])?;
    let what = if built {
        What::Built
    } else {
        What::Cleared { out: there }
    };
    let news = News {
        village: village_name(db, village)?,
        game,
        day: cadence::current_day(db)?,
        worth: 0,
        what,
        words: Vec::new(),
    };
    write_down(db, learner, (OPENED, 4), village, witness, &news)
}

/// Something else hangs in a gym now, `called` what people call it in English: “punching bag”.
pub(in crate::world) fn added(
    db: &Connection,
    learner: &str,
    village: &str,
    called: &str,
) -> Result<()> {
    let news = News {
        village: village_name(db, village)?,
        game: Game::Gym,
        day: cadence::current_day(db)?,
        worth: 0,
        what: What::Added {
            called: called.to_owned(),
        },
        words: Vec::new(),
    };
    let witness = witness(db, village, &[])?;
    write_down(db, learner, (ADDED, 3), village, witness, &news)
}
