//! What a save says about the words of a language, one thing after the other as it happened: what the learner has said and heard
//! in talks, what they looked up there, and what became of everything in the games.
use crate::learning::learner::pacing::evidence::Cause;
use crate::model::Result;
use crate::world::cards::joined;
use rusqlite::{Connection, Row, params};
use std::collections::HashMap;

/// So many messages are gone through, and so much of each game, the newest of them. Whoever has said more than that has said
/// everything again since that they still know.
const MESSAGES: u32 = 3000;
const TAKES: u32 = 1000;

/// What saying a word once in one's own words is worth, and everything else measured by that. How much was chosen by us: a word
/// has to be heard about seven times to be known as well as one that was said once.
const SAID: f64 = 1.0;
const GIVEN: f64 = 0.4;
const NOT_MADE_OUT: f64 = 0.5;
const HEARD: f64 = 0.15;
const READ_ALOUD: f64 = 0.3;
const UNDERSTOOD: f64 = 0.5;
/// What it says that a word had to be looked up or was taken for another one, and that it was not there when it was wanted. That
/// can also be up to whoever writes down what was said.
const NOT_KNOWN: f64 = 1.0;
const MISSED: f64 = 0.5;

pub(super) enum Event {
    /// Somebody has said this to the learner, in this talk.
    Heard { talk: String, text: String },
    /// The learner has said this in it, and before that they have looked up something in what was said to them.
    Said {
        talk: String,
        text: String,
        worth: f64,
        lookups: Option<Lookups>,
    },
    /// This was there to be said, and that is what was understood. Every word that came is worth something, and every other one
    /// was hard. The words at these places had been opened, so they could be read.
    Played {
        text: String,
        said: String,
        came: f64,
        missed: f64,
        opened: Vec<u32>,
    },
    /// All of this was understood, or heard at least.
    Came { text: String, worth: f64 },
    /// All of this was hard.
    Hard { text: String, weight: f64 },
    /// The learner has asked what this means, and it grows in the garden since.
    LookedUp { text: String },
    /// One word of a line was hard, which is the part at this place.
    Opened { text: String, word: u32 },
}

/// So many words of a message were looked up. Which ones is only known where they grow in the garden.
#[derive(Clone, Copy)]
pub(super) enum Lookups {
    Words(u32),
    /// They read what all of it means, or did not follow at all.
    Much,
}

impl Event {
    /// What hearing something is worth, and saying it with the words there to read, and how hard something was that had to be looked
    /// up or opened, or that was in a message nobody could follow.
    pub const HEARD: f64 = HEARD;
    pub const READ_ALOUD: f64 = READ_ALOUD;
    pub const LOOKED_UP: f64 = NOT_KNOWN;
    pub const NOT_FOLLOWED: f64 = MISSED;
}

/// When something happened, and what that was.
type Moment = (String, Event);

/// What a message of the learner's is worth, by what is on record of how they made it.
fn worth(cause: Option<Cause>) -> f64 {
    match cause {
        Some(Cause::Given | Cause::ReadyUsed) => GIVEN,
        Some(Cause::NotMadeOut) => NOT_MADE_OUT,
        _ => SAID,
    }
}

fn lookups(cause: Option<Cause>, words: u32) -> Option<Lookups> {
    match cause {
        Some(Cause::Lost | Cause::Translated | Cause::AllWords) => Some(Lookups::Much),
        _ if words > 0 => Some(Lookups::Words(words)),
        _ => None,
    }
}

fn talks(db: &Connection, learner: &str, language: &str) -> Result<Vec<Moment>> {
    let cause = |r: &Row<'_>, column: usize| -> rusqlite::Result<Option<Cause>> {
        let cause: Option<String> = r.get(column)?;
        Ok(cause.as_deref().and_then(Cause::parse))
    };
    Ok(db
        .prepare(
            "SELECT m.created_at,m.conversation_id,m.role,m.text,s.cause,u.cause,COALESCE(u.looked_up,0)
             FROM messages m
             JOIN conversations c ON c.id=m.conversation_id AND c.language_id=?2
             JOIN turn_execution_owners o ON o.turn_id=m.turn_id AND o.channel IN ('persona_reply','persona_opening')
             LEFT JOIN pacing_moves s ON m.role='user' AND s.learner_id=?1 AND s.side='speaking' AND s.source_kind='turn' AND s.source_id=m.turn_id
             LEFT JOIN pacing_moves u ON m.role='user' AND u.learner_id=?1 AND u.side='understanding' AND u.source_kind='turn' AND u.source_id=m.turn_id
             WHERE NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=m.turn_id)
             ORDER BY m.created_at DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, MESSAGES], |r| {
            let (talk, role, text): (String, String, String) = (r.get(1)?, r.get(2)?, r.get(3)?);
            let event = if role == "user" {
                Event::Said {
                    talk,
                    text,
                    worth: worth(cause(r, 4)?),
                    lookups: lookups(cause(r, 5)?, r.get(6)?),
                }
            } else {
                Event::Heard { talk, text }
            };
            Ok((r.get(0)?, event))
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// Lines at the bar, and the words of them that were opened. A word that was covered says more than one that was there to read.
fn lifts(db: &Connection, learner: &str, language: &str) -> Result<Vec<Moment>> {
    type Row = (String, String, String, f64, String);
    let rows: Vec<Row> = db
        .prepare(
            "SELECT f.lifted_at,i.text,CASE WHEN f.came=f.words THEN i.text ELSE a.transcript END,1.0*f.covered/f.words,
                    (SELECT json_group_array(p.word) FROM gym_peeks p WHERE p.round_id=f.round_id AND p.line_id=f.line_id AND p.nth=f.nth
                       AND p.word IS NOT NULL AND p.peeked_at<=f.lifted_at)
             FROM gym_lifts f JOIN gym_lines l ON l.id=f.line_id AND l.learner_id=?1 AND l.language_id=?2
             JOIN drill_items i ON i.id=l.drill_item_id
             LEFT JOIN drill_attempts a ON a.transcription_attempt_id=f.recording_id
             WHERE f.came=f.words OR a.transcript IS NOT NULL
             ORDER BY f.lifted_at DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, TAKES], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut lifts = Vec::with_capacity(rows.len());
    for (at, text, said, covered, opened) in rows {
        let event = Event::Played {
            text,
            said,
            came: READ_ALOUD + (SAID - READ_ALOUD) * covered,
            missed: MISSED * (1.0 + covered) / 2.0,
            opened: serde_json::from_str(&opened)?,
        };
        lifts.push((at, event));
    }
    let opened = db
        .prepare(
            "SELECT p.peeked_at,i.text,p.word FROM gym_peeks p JOIN gym_lines l ON l.id=p.line_id AND l.learner_id=?1 AND l.language_id=?2
             JOIN drill_items i ON i.id=l.drill_item_id WHERE p.word IS NOT NULL ORDER BY p.peeked_at DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, TAKES], |r| {
            let (text, word) = (r.get(1)?, r.get(2)?);
            Ok((r.get(0)?, Event::Opened { text, word }))
        })?
        .collect::<rusqlite::Result<Vec<Moment>>>()?;
    lifts.extend(opened);
    Ok(lifts)
}

/// What was said at the bags. There it could mostly be read, and something else that was said for it is a miss.
fn combos(db: &Connection, learner: &str, language: &str) -> Result<Vec<Moment>> {
    #[derive(serde::Deserialize)]
    struct Item {
        item: String,
    }
    let rows = db
        .prepare(
            "SELECT COALESCE(c.landed_at,b.started_at),b.items_json,c.order_json,a.transcript
             FROM gym_combos c JOIN gym_bouts b ON b.id=c.bout_id AND b.learner_id=?1 AND b.language_id=?2
             LEFT JOIN drill_attempts a ON a.transcription_attempt_id=c.recording_id
             WHERE a.transcript IS NOT NULL OR (c.recording_id IS NULL AND c.seconds IS NOT NULL)
             ORDER BY b.rowid DESC,c.nth DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, TAKES], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let texts: HashMap<String, String> = db
        .prepare("SELECT id,text FROM drill_items WHERE language_id=?1")?
        .query_map([language], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let mut moments = Vec::with_capacity(rows.len());
    // All combinations of a bout have the same items.
    let mut last: (String, Vec<Item>) = Default::default();
    for (at, items, order, said) in rows {
        if last.0 != items {
            last = (items.clone(), serde_json::from_str(&items)?);
        }
        let order: Vec<usize> = serde_json::from_str(&order)?;
        let called = order.iter().filter_map(|place| last.1.get(*place));
        let text = joined(called.filter_map(|item| Some(texts.get(&item.item)?.as_str())));
        let event = Event::Played {
            text,
            said: said.unwrap_or_default(),
            came: READ_ALOUD,
            missed: MISSED,
            opened: Vec::new(),
        };
        moments.push((at, event));
    }
    Ok(moments)
}

/// What guests have ordered. Whoever brought it at once has understood all of it by ear.
fn orders(db: &Connection, learner: &str, language: &str) -> Result<Vec<Moment>> {
    let rows = db
        .prepare(
            "SELECT g.served_at,g.text,g.back,g.misses=0 AND g.read=0,g.misses>0,g.tip>0
             FROM cafe_guests g JOIN cafe_shifts s ON s.id=g.shift_id AND s.learner_id=?1 AND s.language_id=?2
             WHERE g.served_at IS NOT NULL ORDER BY g.served_at DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, TAKES], |r| {
            let at: String = r.get(0)?;
            let (text, back): (String, String) = (r.get(1)?, r.get(2)?);
            let (by_ear, missed, said): (bool, bool, bool) = (r.get(3)?, r.get(4)?, r.get(5)?);
            let worth = if by_ear { UNDERSTOOD } else { HEARD };
            let mut events = vec![(at.clone(), Event::Came { text, worth })];
            if missed {
                let hard = Event::Hard {
                    text: back.clone(),
                    weight: MISSED,
                };
                events.push((at.clone(), hard));
            }
            if said {
                let worth = READ_ALOUD;
                events.push((at, Event::Came { text: back, worth }));
            }
            Ok(events)
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows.into_iter().flatten().collect())
}

/// What grows in the garden: the words that were looked up, and those that were found or taken for others.
fn finds(db: &Connection, learner: &str, language: &str) -> Result<Vec<Moment>> {
    let mut finds: Vec<Moment> = db
        .prepare(
            "SELECT f.found_at,p.text,f.was_right,f.helped,f.recording_id IS NOT NULL
             FROM garden_finds f JOIN garden_plants p ON p.id=f.plant_id AND p.learner_id=?1 AND p.language_id=?2
             ORDER BY f.found_at DESC LIMIT ?3",
        )?
        .query_map(params![learner, language, TAKES], |r| {
            let text = r.get(1)?;
            let (right, helped, said): (bool, bool, bool) = (r.get(2)?, r.get(3)?, r.get(4)?);
            let event = match (right, helped, said) {
                (false, ..) => Event::Hard {
                    text,
                    weight: NOT_KNOWN,
                },
                (true, true, _) => Event::Came {
                    text,
                    worth: READ_ALOUD,
                },
                (true, false, true) => Event::Came { text, worth: SAID },
                (true, false, false) => Event::Came {
                    text,
                    worth: UNDERSTOOD,
                },
            };
            Ok((r.get(0)?, event))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let looked_up = db
        .prepare(
            "SELECT created_at,text FROM garden_plants WHERE learner_id=?1 AND language_id=?2 AND looked_up=1",
        )?
        .query_map([learner, language], |r| {
            Ok((r.get(0)?, Event::LookedUp { text: r.get(1)? }))
        })?
        .collect::<rusqlite::Result<Vec<Moment>>>()?;
    finds.extend(looked_up);
    Ok(finds)
}

/// Everything there is, the oldest first.
pub(super) fn read(db: &Connection, learner: &str, language: &str) -> Result<Vec<Event>> {
    let mut all = talks(db, learner, language)?;
    for read in [lifts, combos, orders, finds] {
        all.extend(read(db, learner, language)?);
    }
    all.sort_by(|(one, _), (other, _)| one.cmp(other));
    Ok(all.into_iter().map(|(_, event)| event).collect())
}
