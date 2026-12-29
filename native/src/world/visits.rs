//! A conversation with a villager is a visit. What is going on with them at it is a scene of the
//! stories, which has what they say in store, one message after the other. Somebody who is stuck is
//! visited until they are free; every other visit has a set number of replies, the last of them a
//! goodbye. The learner can say goodbye at any time, and staying to talk is always possible. What a
//! visit is about and where it is held is written down as it begins, and what was heard in every
//! message. How far it got is read from the turns on record.
use super::deeds::{self, DeedKind};
use super::facts::{self, Speaker};
use super::guests::GUEST;
use super::hearing::{Circumstances, Turn, record};
use super::here::Here;
use super::repeats;
use super::said::without_name;
use super::scenes::{Ends, Message, Playing, Telling};
use super::thorns::Place;
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::Registry;
use crate::conversations::visit_prompt::{Cue, Direction, Next, Purpose, Visit};
use crate::model::{Conversation, Difficulty, Result};
use rusqlite::{Connection, OptionalExtension, params};

/// The role of whoever runs the welcome center.
pub(super) const GUIDE: &str = "guide";

/// What a villager still has in mind of the last visit.
const REMEMBERED_MESSAGES: u32 = 6;
const REMEMBERED_LENGTH: usize = 200;
/// As much of a message as it takes to tell what the next one means.
const HEARD_LENGTH: usize = 600;

/// A hello that nobody answered is said again after this many hours.
const HELLO_WAITS: f64 = 0.25;

/// True of a turn `t` that a partner replied to and nobody has rewritten since.
pub(super) const ANSWERED: &str =
    "NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=t.id)
     AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=t.id AND o.channel='persona_reply')
     AND EXISTS(SELECT 1 FROM messages m WHERE m.turn_id=t.id AND m.role='assistant')";

/// How many replies make a visit with somebody in this role a whole one. Whoever is met again out in the open has as
/// much to say as their story has, and so has a guest at the café. The talk goes on for as long as the learner likes.
pub(super) fn length(config: &Registry, role: &str, scene: Option<&str>) -> u32 {
    let told = |scene| {
        let back = config.back_outdoors(scene);
        back.or_else(|| config.guests().scene(scene))
    };
    if let Some(scene) = scene.and_then(told) {
        return u32::try_from(scene.beats.len().saturating_sub(1)).unwrap_or(u32::MAX);
    }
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
    /// What it is about, and whether it is held inside their place. Nobody wrote that down before
    /// the learner could go inside.
    pub scene: Option<String>,
    pub inside: Option<bool>,
    /// Somebody has said something.
    pub started: bool,
    /// When they did.
    pub begun: Option<String>,
    pub replies: u32,
    /// After how many replies it is a whole one. There is no telling as long as whoever it is with is
    /// stuck: that takes until they are free.
    pub length: Option<u32>,
    /// Whoever it is with has gone home in the meantime, and says goodbye with the next thing they say.
    pub gone: bool,
    /// They have told the learner about somebody elsewhere.
    pub told: bool,
    /// It is not over: talking with the villager again where it was held carries on with it.
    pub open: bool,
    /// It is a whole one, and the learner has not taken leave or gone away for long, so they may be talking still.
    pub onward: bool,
}

/// Somebody in a village: what they do there, which of its people they are, and where they belong.
#[derive(Clone, Copy)]
pub(super) struct Who<'a> {
    pub role: &'a str,
    pub id: &'a str,
    pub home: &'a str,
}

/// Every conversation with this villager, the one last used first.
pub(super) fn recorded(
    db: &Connection,
    config: &Registry,
    here: &Here,
    contact: &str,
    Who { role, id, home }: Who<'_>,
) -> Result<Vec<Recorded>> {
    // The place the thorns have, or had, them in. Nobody has one who was never stuck.
    let own = here.place(home).filter(|_| role != GUEST);
    let gone = role == GUEST && here.guest(id).is_none_or(|guest| guest.seat.is_none());
    let stuck = own.is_some_and(Place::closed);
    let opened = own.and_then(|place| place.opened.clone());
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
                     FROM messages WHERE conversation_id=c.id),
                    (SELECT MIN(created_at) FROM messages WHERE conversation_id=c.id),
                    -- The replies to whatever the learner said before their place was open.
                    (SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {ANSWERED}
                       AND (SELECT MIN(created_at) FROM messages m WHERE m.turn_id=t.id AND m.role='user')<=?2),
                    v.scene_id,v.indoors,
                    -- The last thing the learner said was goodbye.
                    EXISTS(SELECT 1 FROM village_deeds d WHERE d.kind='goodbye' AND d.turn_id=(
                      SELECT t.id FROM turns t WHERE t.conversation_id=c.id AND {ANSWERED}
                      ORDER BY t.rowid DESC LIMIT 1)),
                    EXISTS(SELECT 1 FROM place_marks m JOIN turns t ON t.id=m.told_turn_id
                      WHERE m.kind='told' AND t.conversation_id=c.id)
             FROM conversations c LEFT JOIN village_visits v ON v.conversation_id=c.id
             WHERE c.contact_id=?1 ORDER BY c.last_used DESC,c.id"
        ))?
        .query_map(params![contact, opened], |r| {
            let (archived, started, pending): (bool, bool, bool) =
                (r.get(1)?, r.get(2)?, r.get(3)?);
            let replies: u32 = r.get(4)?;
            let spoken: bool = r.get(5)?;
            let idle: Option<f64> = r.get(6)?;
            let begun: Option<String> = r.get(7)?;
            let while_stuck: u32 = r.get(8)?;
            let left: bool = r.get(11)?;
            let scene: Option<String> = r.get(9)?;
            let usual = length(config, role, scene.as_deref());
            let length = match (&opened, &begun) {
                _ if stuck => None,
                (Some(opened), Some(begun)) if begun <= opened => Some(while_stuck),
                _ => Some(usual),
            };
            let idle_for = |hours: f64| idle.is_none_or(|idle| idle >= hours);
            // Until the learner has said something there is no visit to come back to: only
            // a hello, which may never have arrived.
            let over = if spoken {
                replies > 0 && idle_for(resume_hours)
            } else {
                started && idle_for(HELLO_WAITS)
            };
            let whole = length.is_some_and(|length| replies >= length);
            Ok(Recorded {
                conversation: r.get(0)?,
                scene,
                inside: r.get(10)?,
                started,
                begun,
                replies,
                length,
                gone,
                told: r.get(12)?,
                onward: whole && !archived && !over && !left,
                open: !archived
                    && !gone
                    && (pending
                        || (!whole && !over && !left)),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Whether a visit got to its end: the goodbye or, with somebody who was stuck as it began, the
/// moment they were free. Whatever was paid for as finished stays finished.
pub(super) fn finished(
    db: &Connection,
    config: &Registry,
    conversation: &str,
    role: &str,
    replies: u32,
) -> Result<bool> {
    let (stuck, rescue, scene): (bool, bool, Option<String>) = db.query_row(
        "SELECT b.tier=0 OR COALESCE(last.created_at>=(SELECT MIN(created_at) FROM messages WHERE conversation_id=c.id),0),
                (b.tier>0 AND COALESCE(last.conversation_id=c.id,0)) OR EXISTS(
                  SELECT 1 FROM currency_ledger l WHERE l.source_kind='bonus_drop' AND l.source_id='visit:'||c.id),
                (SELECT v.scene_id FROM village_visits v WHERE v.conversation_id=c.id)
         FROM conversations c
         JOIN village_npcs n ON n.contact_id=c.contact_id
         JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
         LEFT JOIN village_dewdrops last ON last.sequence=(
           SELECT MAX(d.sequence) FROM village_dewdrops d
           WHERE d.village_id=n.village_id AND d.slot_id=n.slot_id)
         WHERE c.id=?1",
        [conversation],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    Ok(if stuck {
        rescue
    } else {
        replies >= length(config, role, scene.as_deref())
    })
}

/// Writes down what a visit is about, as long as nothing has been said at it.
pub(super) fn settle_on(
    db: &Connection,
    conversation: &str,
    scene: &str,
    inside: bool,
) -> Result<()> {
    db.execute(
        "INSERT INTO village_visits(conversation_id,scene_id,indoors) VALUES(?1,?2,?3)
         ON CONFLICT(conversation_id) DO UPDATE SET scene_id=?2,indoors=?3",
        params![conversation, scene, inside],
    )?;
    Ok(())
}

/// How many visits got as far as a reply, leaving out the one with this id.
pub(super) fn had(visits: &[Recorded], besides: Option<&str>) -> u32 {
    let had = visits
        .iter()
        .filter(|visit| visit.replies > 0 && Some(visit.conversation.as_str()) != besides)
        .count();
    u32::try_from(had).unwrap_or(u32::MAX)
}

fn clipped(text: &str, length: usize) -> String {
    if text.chars().count() <= length {
        return text.to_owned();
    }
    let mut kept: String = text.chars().take(length - 1).collect();
    kept.push('…');
    kept
}

/// The last things said in a conversation, oldest first, so much of each, without what was said in the
/// turn that is being `replaced`.
fn ending(
    db: &Connection,
    conversation: &str,
    replaced: Option<&str>,
    length: usize,
) -> Result<Vec<PromptMessage>> {
    let mut said = db
        .prepare(
            "SELECT m.role,m.text FROM messages m
             WHERE m.conversation_id=?1 AND (?3 IS NULL OR m.turn_id<>?3)
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=m.turn_id)
               AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=m.turn_id
                            AND o.channel IN ('persona_reply','persona_opening'))
             ORDER BY m.sequence DESC LIMIT ?2",
        )?
        .query_map(params![conversation, REMEMBERED_MESSAGES, replaced], |r| {
            Ok(PromptMessage {
                role: r.get(0)?,
                content: clipped(&r.get::<_, String>(1)?, length),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    said.reverse();
    Ok(said)
}

/// What somebody has said last, for a learner who has not understood it. A small model that has its own name in front
/// of it answers with that, whatever it is asked, so it is left out.
fn last_words(earlier: &[PromptMessage], name: &str) -> Option<String> {
    let last = earlier.last().filter(|last| last.role == "assistant")?;
    Some(without_name(&last.content, name))
}

/// What a villager says first in this conversation where that is written already, with the scene
/// it belongs to.
pub(crate) fn first_line(
    db: &Connection,
    config: &Registry,
    conversation: &Conversation,
    difficulty: &Difficulty,
) -> Result<Option<(String, String)>> {
    let Some(villager) = villager(db, &conversation.contact_id)? else {
        return Ok(None);
    };
    let here = Here::look(db, config, &villager.village)?;
    let visits = recorded(db, config, &here, &conversation.contact_id, villager.who())?;
    let telling = Telling::new(config, &here, &villager.id, &villager.home, &visits)?;
    let playing = telling.during(&conversation.id)?;
    let first = had(&visits, Some(&conversation.id)) == 0;
    Ok(playing
        .written(difficulty, first)
        .map(|line| (playing.scene.id.clone(), line.to_owned())))
}

/// What was heard in everything the learner has said at a visit, in order, as far as it was answered.
pub(super) fn said(
    db: &Connection,
    conversation: &str,
    replaced: Option<&str>,
) -> Result<Vec<Message>> {
    // Each with what was said to it, and with what the learner had heard before.
    let turns = db
        .prepare(&format!(
            "SELECT t.id,
                    (SELECT a.text FROM messages a WHERE a.turn_id=t.id AND a.role='assistant' ORDER BY a.sequence LIMIT 1),
                    (SELECT a.text FROM messages a WHERE a.conversation_id=?1 AND a.role='assistant' AND a.sequence<m.sequence
                     ORDER BY a.sequence DESC LIMIT 1)
             FROM messages m JOIN turns t ON t.id=m.turn_id
             WHERE t.conversation_id=?1 AND (?2 IS NULL OR t.id<>?2) AND m.role='user' AND {ANSWERED}
             ORDER BY m.sequence"
        ))?
        .query_map(params![conversation, replaced], |r| {
            Ok((r.get::<_, String>(0)?, r.get(1)?, r.get(2)?))
        })?
        .collect::<rusqlite::Result<Vec<(String, Option<String>, Option<String>)>>>()?;
    turns
        .into_iter()
        .map(|(turn, answer, before)| {
            let heard = record::of(db, &turn)?;
            let both = before.as_deref().zip(answer.as_deref());
            Ok(Message {
                again: both.is_none_or(|(before, answer)| repeats::again(before, answer)),
                turn: heard.turn,
                deeds: deeds::of(db, &turn)?,
                decided: heard.decided,
            })
        })
        .collect()
}

/// Who somebody is in their village.
pub(super) struct Villager {
    pub role: String,
    friendship: u32,
    pub village: String,
    pub id: String,
    pub home: String,
    pub name: String,
}

impl Villager {
    pub fn who(&self) -> Who<'_> {
        Who {
            role: &self.role,
            id: &self.id,
            home: &self.home,
        }
    }

    /// What people here call them, and what they do.
    pub fn introduced(&self, config: &Registry, here: &Here) -> (String, String) {
        match here.guest(&self.id) {
            Some(guest) => (
                guest.called().to_owned(),
                guest.fill(&config.guests().words.living),
            ),
            None => (self.name.clone(), occupation(config, &self.id).to_owned()),
        }
    }
}

pub(super) fn villager(db: &Connection, contact: &str) -> Result<Option<Villager>> {
    Ok(db
        .query_row(
            "SELECT role,friendship_xp,village_id,template_npc_id,slot_id,display_name
             FROM village_npcs WHERE contact_id=?1",
            [contact],
            |r| {
                Ok(Villager {
                    role: r.get(0)?,
                    friendship: r.get(1)?,
                    village: r.get(2)?,
                    id: r.get(3)?,
                    home: r.get(4)?,
                    name: r.get(5)?,
                })
            },
        )
        .optional()?)
}

/// What the partner's next message should know about the visit it belongs to, or `None` when the
/// partner does not live in a village. `text` is what the learner has just said, and nothing where
/// the partner speaks first. `replaced` is the turn it says differently, whose old reply no longer
/// counts.
pub(crate) fn for_turn(
    db: &Connection,
    config: &Registry,
    contact: &str,
    conversation: &str,
    replaced: Option<&str>,
    text: Option<&str>,
) -> Result<Option<Visit>> {
    let Some(villager) = villager(db, contact)? else {
        return Ok(None);
    };
    let here = Here::look(db, config, &villager.village)?;
    let visits = recorded(db, config, &here, contact, villager.who())?;
    let telling = Telling::new(config, &here, &villager.id, &villager.home, &visits)?;
    let playing = telling.during(conversation)?;
    let said = match text {
        None => vec![],
        Some(_) => said(db, conversation, replaced)?,
    };
    let chosen = playing.chosen(&said);
    let named = |cue: &Cue, answers: &[String]| {
        let said = cue.line().map_or("", |line| &line.short);
        let book = config.phrasebook();
        let named = book.named(&here.language, &here.variety, said, answers);
        named
            .into_iter()
            .map(|(meaning, text)| (meaning.to_owned(), text.to_owned()))
            .collect()
    };
    let direction = |(cue, answers): (Cue, Vec<String>)| Direction {
        named: named(&cue, &answers),
        cue,
    };
    let purpose = match text {
        None => {
            let beat = playing.opening();
            let say = (Cue::Say(playing.line(beat)), beat.answers.clone());
            Purpose::First(direction(say))
        }
        Some(text) => {
            let ends = visits
                .iter()
                .find(|visit| visit.conversation == conversation)
                .map(Ends::from)
                .unwrap_or_default();
            let learner = super::store::learner_id(db)?;
            // Whoever is freed first knows somebody elsewhere.
            let friend = if playing.rescues() {
                super::overland::friend_elsewhere(db, config, &learner, &villager.village)?
            } else {
                None
            };
            let tells = friend.as_ref().map(|friend| &friend.tells);
            let after = Turn::ALL
                .into_iter()
                .map(|turn| {
                    (
                        turn,
                        direction(playing.next(&said, turn, turn.goes_on(), ends, tells)),
                    )
                })
                .collect();
            let deciding = playing.deciding(&said);
            let options = deciding.iter().flat_map(|wish| &wish.options);
            let (called, living) = villager.introduced(config, &here);
            let earlier = ending(db, conversation, replaced, HEARD_LENGTH)?;
            let circumstances = Circumstances {
                config,
                here: &here,
                villager: &called,
                living: &living,
                home: &villager.home,
                inside: playing.inside,
                earlier: &earlier,
                asked_for_wares: asks_for_wares(&playing, &said),
                bag: deeds::bag(db, &learner, replaced)?,
                coins: super::earnings::balance(db, &learner)?,
                before: said.last().map_or(&[], |message| &message.deeds),
                offered: said
                    .iter()
                    .flat_map(|message| &message.deeds)
                    .any(|deed| deed.kind == DeedKind::Offer),
                served: said
                    .iter()
                    .flat_map(|message| &message.deeds)
                    .filter(|deed| deed.kind == DeedKind::Order)
                    .map(|deed| deed.item.clone())
                    .collect(),
                wish: deciding,
                wares: playing.wares.clone(),
            };
            let goods = &config.village_templates().shop_items;
            let names = goods
                .iter()
                .map(|good| &good.id)
                .chain(playing.wares.iter().map(|ware| &ware.id))
                .chain(options)
                .map(|item| (item.clone(), facts::thing(config, item)))
                .collect();
            Purpose::Next(Box::new(Next {
                moment: circumstances.moment(text)?,
                after,
                names,
                stuck: here.place(&villager.home).is_some_and(Place::closed),
                goodbye_tip: friend.map(|friend| friend.greets),
                said: last_words(&earlier, &called),
            }))
        }
    };
    let before = visits
        .iter()
        .find(|visit| visit.replies > 0 && visit.conversation != conversation);
    let earlier_visits = had(&visits, Some(conversation));
    let facts = facts::known(
        db,
        config,
        &here,
        &Speaker {
            villager: &villager.id,
            home: &villager.home,
            conversation,
            contact,
            inside: playing.inside,
            chosen,
        },
    )?;
    let village_name: String = db
        .query_row(
            "SELECT name FROM villages WHERE id=?1",
            [&here.village],
            |r| r.get(0),
        )
        .unwrap_or_default();
    let ends = visits
        .iter()
        .find(|visit| visit.conversation == conversation)
        .map(Ends::from)
        .unwrap_or_default();
    let stuck = here.place(&villager.home).is_some_and(Place::closed);
    let mechanical_opening = playing.is_mechanical_opening(&said);
    let mechanical_reply = playing.is_rescue_celebration_turn(&said, ends);
    let organic = super::conversation_sparks::build(
        &here,
        &village_name,
        &villager.id,
        occupation(config, &villager.id),
        stuck,
        earlier_visits,
        &facts,
        mechanical_opening,
        mechanical_reply,
    );
    Ok(Some(Visit {
        purpose,
        address: config
            .phrasebook()
            .address(&here.language)
            .map(str::to_owned),
        earlier: earlier_visits,
        hearts: villager.friendship / config.behavioral_shaping().growth.friendship_xp_per_heart,
        remembered: before.map_or_else(
            || Ok(Vec::new()),
            |visit| ending(db, &visit.conversation, None, REMEMBERED_LENGTH),
        )?,
        facts,
        organic: Some(organic),
    }))
}

pub(super) fn occupation<'a>(config: &'a Registry, villager: &str) -> &'a str {
    let mut villagers = config.village_templates().villagers.iter();
    villagers
        .find(|known| known.id == villager)
        .map_or("", |known| known.occupation.as_str())
}

/// Whether they were just asked what they would like to have, and nothing else is waiting for a yes.
fn asks_for_wares(playing: &Playing<'_>, said: &[Message]) -> bool {
    let waits = said
        .last()
        .is_some_and(|message| matches!(message.turn, Turn::Request | Turn::Offer));
    playing.asked_for_wares(said) && !waits
}
