//! A conversation with a villager is a visit: a greeting, a set number of their replies,
//! and a goodbye. Staying to talk is always possible. Nothing about a visit is stored;
//! how far one got is read from the turns on record.
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::Registry;
use crate::conversations::conversation_prompt::{Visit, VisitStage};
use crate::model::{Conversation, Difficulty, Result};
use rusqlite::{Connection, OptionalExtension, params};

/// The role of whoever runs the welcome center.
pub(super) const GUIDE: &str = "guide";

/// What a villager still has in mind of the last visit.
const REMEMBERED_MESSAGES: u32 = 6;
const REMEMBERED_LENGTH: usize = 200;

/// A hello that nobody answered is said again after this many hours.
const HELLO_WAITS: f64 = 0.25;

/// True of a turn `t` that a partner replied to and nobody has rewritten since.
pub(super) const ANSWERED: &str =
    "NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=t.id)
     AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=t.id AND o.channel='persona_reply')
     AND EXISTS(SELECT 1 FROM messages m WHERE m.turn_id=t.id AND m.role='assistant')";

/// How many replies one visit with somebody in this role has, the goodbye included.
pub(super) fn length(config: &Registry, role: &str) -> u32 {
    let policy = &config.behavioral_shaping().visits;
    if role == GUIDE {
        policy.guide_replies
    } else {
        policy.replies
    }
}

/// One conversation with a villager, as far as it got.
pub(super) struct Recorded {
    pub conversation: String,
    /// Somebody has said something.
    pub started: bool,
    replies: u32,
    /// Walking up to the villager again carries on with this one.
    open: bool,
}

/// Every conversation with this villager, the one last used first.
pub(super) fn recorded(
    db: &Connection,
    config: &Registry,
    contact: &str,
    role: &str,
) -> Result<Vec<Recorded>> {
    let length = length(config, role);
    let resume_hours = f64::from(config.behavioral_shaping().visits.resume_within_hours);
    Ok(db
        .prepare(&format!(
            "SELECT c.id,c.archived,
                    EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id)
                      OR EXISTS(SELECT 1 FROM conversation_openings WHERE conversation_id=c.id),
                    EXISTS(SELECT 1 FROM turns WHERE conversation_id=c.id AND state='pending'),
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {ANSWERED}),
                    EXISTS(SELECT 1 FROM messages WHERE conversation_id=c.id AND role='user'),
                    (SELECT (julianday('now')-julianday(MAX(created_at)))*24.0
                     FROM messages WHERE conversation_id=c.id)
             FROM conversations c WHERE c.contact_id=?1 ORDER BY c.last_used DESC,c.id"
        ))?
        .query_map([contact], |r| {
            let (archived, started, pending): (bool, bool, bool) =
                (r.get(1)?, r.get(2)?, r.get(3)?);
            let replies: u32 = r.get(4)?;
            let spoken: bool = r.get(5)?;
            let idle: Option<f64> = r.get(6)?;
            let idle_for = |hours: f64| idle.is_none_or(|idle| idle >= hours);
            // Until the learner has said something there is no visit to come back to: only
            // a hello, which may never have arrived.
            let over = if spoken {
                replies > 0 && idle_for(resume_hours)
            } else {
                started && idle_for(HELLO_WAITS)
            };
            Ok(Recorded {
                conversation: r.get(0)?,
                started,
                replies,
                open: !archived && (pending || (replies < length && !over)),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// The visit that walking up to this villager continues, if there is one.
pub(super) fn current(visits: &[Recorded]) -> Option<&Recorded> {
    visits.iter().find(|visit| visit.open)
}

/// How many visits got as far as a reply, leaving out the one with this id.
pub(super) fn had(visits: &[Recorded], besides: Option<&str>) -> u32 {
    let had = visits
        .iter()
        .filter(|visit| visit.replies > 0 && Some(visit.conversation.as_str()) != besides)
        .count();
    u32::try_from(had).unwrap_or(u32::MAX)
}

fn clipped(text: &str) -> String {
    if text.chars().count() <= REMEMBERED_LENGTH {
        return text.to_owned();
    }
    let mut kept: String = text.chars().take(REMEMBERED_LENGTH - 1).collect();
    kept.push('…');
    kept
}

/// The last things said in a conversation, oldest first.
fn ending(db: &Connection, conversation: &str) -> Result<Vec<PromptMessage>> {
    let mut said = db
        .prepare(
            "SELECT m.role,m.text FROM messages m
             WHERE m.conversation_id=?1
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=m.turn_id)
               AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=m.turn_id
                            AND o.channel IN ('persona_reply','persona_opening'))
             ORDER BY m.sequence DESC LIMIT ?2",
        )?
        .query_map(params![conversation, REMEMBERED_MESSAGES], |r| {
            Ok(PromptMessage {
                role: r.get(0)?,
                content: clipped(&r.get::<_, String>(1)?),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    said.reverse();
    Ok(said)
}

/// What a villager says first, word for word, to somebody who would not get far with
/// anything else: always at the easiest level, and at the next one when they first meet.
/// Comes with the id it has in the phrasebook.
pub(crate) fn first_line(
    db: &Connection,
    config: &Registry,
    conversation: &Conversation,
    difficulty: &Difficulty,
) -> Result<Option<(String, String)>> {
    let villager: Option<(String, String)> = db
        .query_row(
            "SELECT role,display_name FROM village_npcs WHERE contact_id=?1",
            [&conversation.contact_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((role, name)) = villager else {
        return Ok(None);
    };
    let visits = recorded(db, config, &conversation.contact_id, &role)?;
    let earlier = had(&visits, Some(&conversation.id));
    let written = match difficulty {
        Difficulty::AbsoluteZero => true,
        Difficulty::Beginner => earlier == 0,
        _ => false,
    };
    if !written {
        return Ok(None);
    }
    Ok(config
        .phrasebook()
        .opener(
            &conversation.language_id,
            &conversation.settings.variety_id,
            &role,
            earlier,
        )
        .map(|(opener, line)| (opener.id.clone(), line.text.replace("{name}", &name))))
}

/// What the partner's next message should know about the visit it belongs to, or
/// `None` when the partner does not live in a village. `replaced` is the turn that the
/// learner is saying differently, whose old reply no longer counts.
pub(crate) fn for_turn(
    db: &Connection,
    config: &Registry,
    contact: &str,
    conversation: &str,
    replaced: Option<&str>,
    opening: bool,
) -> Result<Option<Visit>> {
    let villager: Option<(String, u32, String, String)> = db
        .query_row(
            "SELECT n.role,n.friendship_xp,v.language_id,v.variety_id
             FROM village_npcs n JOIN villages v ON v.id=n.village_id WHERE n.contact_id=?1",
            [contact],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?;
    let Some((role, friendship, language, variety)) = villager else {
        return Ok(None);
    };
    let answered: u32 = db.query_row(
        &format!(
            "SELECT COUNT(*) FROM turns t
             WHERE t.conversation_id=?1 AND (?2 IS NULL OR t.id<>?2) AND {ANSWERED}"
        ),
        params![conversation, replaced],
        |r| r.get(0),
    )?;
    let last = length(config, &role);
    let stage = match answered + 1 {
        _ if opening => VisitStage::Talking,
        reply if reply > last => VisitStage::Staying,
        reply if reply == last => VisitStage::Goodbye,
        reply if reply + 1 == last => VisitStage::Closing,
        _ => VisitStage::Talking,
    };
    let visits = recorded(db, config, contact, &role)?;
    let before = visits
        .iter()
        .find(|visit| visit.replies > 0 && visit.conversation != conversation);
    Ok(Some(Visit {
        stage,
        earlier: had(&visits, Some(conversation)),
        hearts: friendship / config.behavioral_shaping().growth.friendship_xp_per_heart,
        remembered: before
            .map_or_else(|| Ok(Vec::new()), |visit| ending(db, &visit.conversation))?,
        phrases: config
            .phrasebook()
            .sheet(&language, &variety)
            .into_iter()
            .map(|(text, meaning)| (text.to_owned(), meaning.to_owned()))
            .collect(),
    }))
}
