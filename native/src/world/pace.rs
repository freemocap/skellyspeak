//! Whom talks follow, and when. Everybody in a village is talked with at the step where the learner stands in
//! what is spoken there: how much they follow, and how much they can say. That is looked up as a talk begins, and
//! the talk stays there until it is over. What each message showed is written down once it has been judged. Whoever
//! has chosen a level stays at it. The rule itself is in `learning::learner::pacing`, and everything it does can be
//! read by the learner.
use super::hearing::Turn;
use super::{store, villagers};
use crate::configuration::Registry;
use crate::configuration::difficulty::{self, ASKS, Asks, LEVELS};
use crate::configuration::execution::ExecutionMode;
use crate::configuration::pacing::PacingNumbers;
use crate::learning::coaching::{AnswerWay, InputEvidence};
use crate::learning::learner::pacing::evidence::{self, Cause, LookupPolicy, Words};
use crate::learning::learner::pacing::record::{self, Numbers, Said, Source, Spot};
use crate::learning::learner::pacing::rule::{Enough, Place, Shown, Side, Went};
use crate::model::{AppError, Difficulty, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;
use unicode_segmentation::UnicodeSegmentation;

/// So many of the last lines are gone through for what has happened, on both sides together.
const SHOWN_LINES: u32 = 400;

/// What the next message is held at.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Now {
    pub level: Difficulty,
    pub asks: Asks,
    /// Nothing is chosen, so it goes by what the learner's messages show.
    pub follows: bool,
}

/// How far somebody has got on one side.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PaceSide {
    /// Where they stand, counted from 0. A talk that is going on can still be at another step.
    pub step: u8,
    /// Good talks one after the other, and how many of them make the next step.
    pub good_talks: u8,
    pub enough: u8,
    /// Their place is still a guess. As long as it is, one good talk with a whole sentence makes a step.
    pub finding: bool,
}

/// What the messages of one talk showed on one side.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PaceCount {
    /// Without help and without anything going wrong.
    pub good: u32,
    /// With help. It counts for nothing, and never against anybody.
    pub helped: u32,
    /// What went wrong.
    pub hard: u32,
}

/// What has happened on the way: a talk, or a step from one level to another.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PaceEvent {
    #[serde(rename_all = "camelCase")]
    Talk {
        conversation_id: String,
        /// With whom, as long as the talk is there.
        with: Option<String>,
        understanding: PaceCount,
        speaking: PaceCount,
        at: String,
    },
    Step {
        side: Side,
        from: u8,
        to: u8,
        /// They put themselves there. Otherwise their talks did.
        chosen: bool,
        at: String,
    },
}

/// A non-punitive post-talk offer to ease difficulty after a dense or heavily assisted talk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PaceOffer {
    pub conversation_id: String,
    pub side: Side,
    pub from: u8,
    pub to: u8,
    /// True when the offer comes from a strained 14-day warmup talk.
    pub warmup: bool,
}

/// Where the learner stands in one variety of a language.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PaceView {
    pub language_id: String,
    pub variety_id: String,
    /// Talks go by what the learner's messages show. Otherwise they stay at `chosen`.
    pub follows: bool,
    pub chosen: Option<Difficulty>,
    pub understanding: PaceSide,
    pub speaking: PaceSide,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub offer: Option<PaceOffer>,
}

/// Everything there is to know about how talks follow the learner.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PaceReport {
    pub session_id: String,
    pub pace: PaceView,
    /// The last talks and steps, the newest first.
    pub events: Vec<PaceEvent>,
    /// Every other variety there is a record of.
    pub others: Vec<PaceView>,
    pub numbers: PacingNumbers,
    /// What whoever talks with them is told, word for word: about how to talk, for each level, and about what
    /// to ask, from a word to a reason.
    pub talk: Vec<String>,
    pub ask: Vec<String>,
    /// Messages are judged by themselves. Otherwise nobody can tell how well the learner speaks.
    pub judged: bool,
}

/// What the learner does with the reins.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Steer {
    /// Talks follow them, from where they are now.
    Follow,
    /// Talks stay at this level until they are to follow again.
    Stay { level: Difficulty },
    /// They are put there on one side, and it goes on from there.
    Place {
        side: Side,
        step: u8,
        /// When true (e.g. accepting a warmup offer), keeps `found = false` so one strong talk steps back up.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        finding: Option<bool>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SteerPaceInput {
    pub language_id: String,
    pub variety_id: String,
    pub steer: Steer,
}

/// Which step a level is on.
fn step_of(level: &Difficulty) -> u8 {
    let step = LEVELS.iter().take_while(|known| *known != level).count();
    u8::try_from(step).unwrap_or(u8::MAX)
}

fn asks_at(asks: Asks) -> u8 {
    let step = ASKS.iter().take_while(|known| **known != asks).count();
    u8::try_from(step).unwrap_or(u8::MAX)
}

fn level_at(step: u8) -> Difficulty {
    LEVELS[usize::from(step).min(LEVELS.len() - 1)].clone()
}

/// Whether anything is on record of a language.
fn counted(db: &Connection, learner: &str, language: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pacing_moves WHERE learner_id=?1 AND language_id=?2)",
        params![learner, language],
        |r| r.get(0),
    )?)
}

/// The numbers in force for one learner in one language.
fn rule<'a>(
    db: &Connection,
    config: &'a Registry,
    learner: &str,
    language: &str,
) -> Result<Numbers<'a>> {
    let shaping = config.behavioral_shaping();
    let own = villagers::preferences(db, learner)?.pacing;
    let in_force = shaping.difficulty.in_force(own.as_ref());
    // Somebody who set a level for a chat before any of this was counted begins there.
    let start = if counted(db, learner, language)? {
        [0, 0]
    } else {
        let level = villagers::set_before(db, config, learner, language)?;
        [step_of(&level), asks_at(Asks::beside(&level))]
    };
    Ok(Numbers {
        enough: Enough {
            up: in_force.good_talks,
            down: in_force.hard_talks,
        },
        lent: shaping.difficulty.new_variety_below,
        start,
        policy: &shaping.policy_id,
    })
}

fn chosen(db: &Connection, spot: Spot<'_>) -> Result<Option<Difficulty>> {
    let raw: Option<String> = db
        .query_row(
            "SELECT level FROM pacing_choices WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3",
            params![spot.learner, spot.language, spot.variety],
            |r| r.get(0),
        )
        .optional()?;
    raw.map(|raw| Ok(serde_json::from_value(raw.into())?))
        .transpose()
}

fn held(places: [Place; 2]) -> Now {
    let level = level_at(places[0].now());
    let asks = ASKS[usize::from(places[1].now()).min(ASKS.len() - 1)];
    // Why somebody thinks so is more than fits into the few words that whoever knows nothing yet can follow.
    let asks = match (&level, asks) {
        (Difficulty::AbsoluteZero, Asks::Reason) => Asks::Sentence,
        _ => asks,
    };
    Now {
        level,
        asks,
        follows: true,
    }
}

/// What the next message is held at: in a talk that has begun, or wherever somebody would be met now.
pub(crate) fn now(
    db: &Connection,
    config: &Registry,
    spot: Spot<'_>,
    talk: Option<&str>,
) -> Result<Now> {
    if let Some(level) = chosen(db, spot)? {
        return Ok(Now {
            asks: Asks::beside(&level),
            level,
            follows: false,
        });
    }
    let rule = rule(db, config, spot.learner, spot.language)?;
    let place = |side| match talk {
        Some(talk) => record::in_talk(db, spot, side, &rule, talk),
        None => record::place(db, spot, side, &rule),
    };
    Ok(held([place(Side::Understanding)?, place(Side::Speaking)?]))
}

/// The level the learner is at in a variety, for talks outside of the villages. Nothing where nothing is known
/// of the language yet. Those talks move nobody.
pub(crate) fn standing(
    db: &Connection,
    config: &Registry,
    language: &str,
    variety: &str,
) -> Result<Option<Difficulty>> {
    let learner = store::learner_id(db)?;
    if !counted(db, &learner, language)? {
        return Ok(None);
    }
    let spot = Spot {
        learner: &learner,
        language,
        variety,
    };
    Ok(Some(now(db, config, spot, None)?.level))
}

/// What a talk that begins now is held at: where they stand, or somewhat easier after a long time away.
fn beginning(
    db: &Connection,
    config: &Registry,
    spot: Spot<'_>,
    rule: &Numbers<'_>,
) -> Result<[Place; 2]> {
    let away = record::days_away(db, spot)?;
    let easier = config.behavioral_shaping().difficulty.easier(away);
    let place = |side| -> Result<Place> { Ok(record::place(db, spot, side, rule)?.begin(easier)) };
    Ok([place(Side::Understanding)?, place(Side::Speaking)?])
}

pub(super) fn at_first(db: &Connection, config: &Registry, spot: Spot<'_>) -> Result<Now> {
    if chosen(db, spot)?.is_some() {
        return now(db, config, spot, None);
    }
    let rule = rule(db, config, spot.learner, spot.language)?;
    Ok(held(beginning(db, config, spot, &rule)?))
}

/// A talk begins.
pub(super) fn begin(db: &Connection, config: &Registry, spot: Spot<'_>, talk: &str) -> Result<()> {
    if chosen(db, spot)?.is_some() {
        return Ok(());
    }
    let rule = rule(db, config, spot.learner, spot.language)?;
    let places = beginning(db, config, spot, &rule)?;
    for (side, place) in Side::BOTH.into_iter().zip(places) {
        let (source, cause) = (Source::Talk(talk), (Cause::Began, 0, 0));
        record::write(db, spot, side, source, cause, place, rule.policy)?;
    }
    Ok(())
}

/// Whose talk a conversation is, and what is spoken in it. Nothing where it is with nobody in a village.
struct Held {
    learner: String,
    language: String,
    variety: String,
}

impl Held {
    fn in_a_village(db: &Connection, conversation: &str) -> Result<Option<Self>> {
        Ok(db
            .query_row(
                "SELECT v.learner_id,c.language_id,json_extract(s.settings,'$.varietyId')
                 FROM conversations c
                 JOIN conversation_settings s ON s.conversation_id=c.id
                 JOIN village_npcs n ON n.contact_id=c.contact_id
                 JOIN villages v ON v.id=n.village_id
                 WHERE c.id=?1",
                [conversation],
                |r| {
                    Ok(Self {
                        learner: r.get(0)?,
                        language: r.get(1)?,
                        variety: r.get(2)?,
                    })
                },
            )
            .optional()?)
    }

    fn spot(&self) -> Spot<'_> {
        Spot {
            learner: &self.learner,
            language: &self.language,
            variety: &self.variety,
        }
    }
}

/// How the learner made a message, as far as that is known when it is sent.
fn made(input: &InputEvidence) -> evidence::Message {
    evidence::Message {
        words: match input.way {
            // Whoever picks among lines of which some answer nothing says how often they missed, also where
            // they never did. Any other line that was pressed is one of those that are always there.
            Some(AnswerWay::Built) => Words::Chosen,
            Some(AnswerWay::Picked) if input.missed.is_some() => Words::Chosen,
            Some(AnswerWay::Picked) => Words::Ready,
            _ if input.suggestion || input.scaffold => Words::Ready,
            _ => Words::Own,
        },
        missed: input.missed.is_some_and(|missed| missed > 0),
        looked_up: input.looked_up.map_or(0, |looked| looked.words),
        units: input.looked_up.and_then(|looked| looked.units).unwrap_or(0),
        translated: input.looked_up.is_some_and(|looked| looked.translation),
        all_words: input
            .looked_up
            .and_then(|looked| looked.all_words)
            .unwrap_or(false),
        ..Default::default()
    }
}

/// What the answer to a message that is on its way is held at, or nothing where nobody in a village answers.
pub(crate) fn sending(
    db: &Connection,
    config: &Registry,
    conversation: &str,
) -> Result<Option<Now>> {
    let Some(held) = Held::in_a_village(db, conversation)? else {
        return Ok(None);
    };
    now(db, config, held.spot(), Some(conversation)).map(Some)
}

/// What is on record about a message of the learner's.
struct Sent {
    conversation: String,
    text: String,
    their_text: Option<String>,
    input: Option<InputEvidence>,
    always_translated: bool,
    /// It is judged by itself, so its verdict is worth waiting for.
    automatic: bool,
    /// What it did, once that has been heard, and whether it could be made out, once that has been judged.
    heard: Option<Turn>,
    verdict: Option<String>,
}

impl Sent {
    /// Nothing where it says an earlier message differently: that one has counted.
    fn read(db: &Connection, turn: &str) -> Result<Option<Self>> {
        type Row = (
            String,
            String,
            Option<String>,
            bool,
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
        );
        let row: Option<Row> = db
            .query_row(
                "SELECT t.conversation_id,m.text,json_extract(t.context,'$.input'),
                        COALESCE(json_extract(t.context,'$.practiceSettings.translation'),0),
                        json_extract(t.context,'$.executionPreferences.assessment'),
                        (SELECT turn FROM village_heard WHERE turn_id=t.id),
                        json_extract(t.context,'$.skillAssessment.understandability.choice'),
                        (SELECT a.text FROM messages a
                         WHERE a.conversation_id=t.conversation_id AND a.role='assistant' AND a.sequence<m.sequence
                         ORDER BY a.sequence DESC LIMIT 1)
                 FROM turns t JOIN messages m ON m.turn_id=t.id AND m.role='user'
                 WHERE t.id=?1 AND t.replaces_turn_id IS NULL",
                [turn],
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
        let Some((
            conversation,
            text,
            input,
            always_translated,
            assessment,
            heard,
            verdict,
            their_text,
        )) = row
        else {
            return Ok(None);
        };
        let automatic = match assessment {
            Some(mode) => {
                serde_json::from_value::<ExecutionMode>(mode.into())? == ExecutionMode::Automatic
            }
            None => true,
        };
        Ok(Some(Self {
            conversation,
            text,
            their_text,
            input: input.map(|raw| serde_json::from_str(&raw)).transpose()?,
            always_translated,
            automatic,
            heard: heard.as_deref().and_then(Turn::parse),
            verdict,
        }))
    }

    /// Whether whoever they talk with can make it out. Nothing where nobody can tell.
    fn made_out(&self) -> Option<bool> {
        match self.verdict.as_deref() {
            Some("understandable") => Some(true),
            Some("needs_clarification" | "unrecoverable") => Some(false),
            _ => None,
        }
    }

    fn message(&self) -> evidence::Message {
        let mut msg = self.input.as_ref().map(made).unwrap_or_default();
        if msg.units == 0
            && let Some(theirs) = self.their_text.as_deref()
        {
            msg.units = u32::try_from(theirs.unicode_words().count()).unwrap_or(u32::MAX);
        }
        evidence::Message {
            always_translated: self.always_translated,
            lost: self.heard == Some(Turn::Lost),
            made_out: self.made_out(),
            ..msg
        }
    }
}

fn lookup_policy(config: &Registry) -> LookupPolicy {
    let difficulty = &config.behavioral_shaping().difficulty;
    LookupPolicy {
        free_min_units: difficulty.free_lookup.min_message_units,
        free_max_percent: difficulty.free_lookup.max_ratio_percent,
        heavy_min_words: difficulty.heavy_lookup.min_words,
        heavy_min_percent: difficulty.heavy_lookup.min_ratio_percent,
    }
}

/// Something has become known about a message: what it does, or how it was judged. It is written down as soon as
/// everything can be told, and only once, whatever comes first. It moves nothing before the next talk.
pub(crate) fn known(db: &Connection, config: &Registry, turn: &str) -> Result<()> {
    let Some(sent) = Sent::read(db, turn)? else {
        return Ok(());
    };
    // A goodbye shows nothing of how much they have followed.
    let Some(heard) = sent.heard.filter(|heard| *heard != Turn::Leaving) else {
        return Ok(());
    };
    let Some(held) = Held::in_a_village(db, &sent.conversation)? else {
        return Ok(());
    };
    let spot = held.spot();
    if chosen(db, spot)?.is_some() {
        return Ok(());
    }
    let waiting = sent.automatic && sent.verdict.is_none();
    if waiting && heard != Turn::Lost {
        return Ok(());
    }
    let rule = rule(db, config, spot.learner, spot.language)?;
    let message = sent.message();
    let lookup = lookup_policy(config);
    let understanding = match heard {
        // Nobody can tell from an answer that leaves open what they were asked to choose.
        Turn::Undecided => None,
        _ => evidence::understanding(
            &evidence::Message {
                // Where nothing is judged, an answer has to do as a sign that they have followed.
                made_out: message.made_out.or((!sent.automatic).then_some(true)),
                ..message
            },
            lookup,
        ),
    };
    let whole = &config.behavioral_shaping().difficulty.whole_sentence;
    let whole = message.words == Words::Own
        && evidence::is_sentence(&sent.text, whole.words, whole.letters);
    for (side, cause) in [
        (Side::Understanding, understanding),
        (Side::Speaking, evidence::speaking(&message)),
    ] {
        let Some(cause) = cause else { continue };
        let said = Said {
            talk: &sent.conversation,
            turn,
            cause: match cause {
                Cause::Answered if whole => Cause::WholeSentence,
                _ => cause,
            },
            looked_up: match side {
                Side::Understanding => message.looked_up,
                Side::Speaking => 0,
            },
            units: match side {
                Side::Understanding => message.units,
                Side::Speaking => 0,
            },
        };
        record::count(db, spot, side, &said, &rule)?;
    }
    Ok(())
}

/// The highest level that a talk was held at, or nothing where it has not followed anybody.
pub(super) fn best_of(db: &Connection, conversation: &str) -> Result<Option<Difficulty>> {
    let best: Option<u8> = db.query_row(
        "SELECT MAX(step-below) FROM pacing_moves WHERE conversation_id=?1 AND side='understanding'",
        [conversation],
        |r| r.get(0),
    )?;
    Ok(best.map(level_at))
}

pub(super) fn steer(
    db: &Connection,
    config: &Registry,
    spot: Spot<'_>,
    steer: &Steer,
) -> Result<()> {
    let known = config.language(spot.language)?;
    if !known.varieties.iter().any(|known| known.id == spot.variety) {
        return Err(AppError::new(
            ErrorCode::NotFound,
            "That variety could not be found.",
        ));
    }
    let policy = &config.behavioral_shaping().policy_id;
    let put = |side: Side, step: u8, found: bool| {
        let place = Place {
            found,
            ..Place::at(step.min(side.top()))
        };
        let id = uuid::Uuid::new_v4().to_string();
        record::write(
            db,
            spot,
            side,
            Source::Choice(&id),
            (Cause::Chosen, 0, 0),
            place,
            policy,
        )
    };
    match steer {
        Steer::Follow => {
            db.execute(
                "DELETE FROM pacing_choices WHERE learner_id=?1 AND language_id=?2 AND variety_id=?3",
                params![spot.learner, spot.language, spot.variety],
            )?;
        }
        Steer::Stay { level } => {
            if chosen(db, spot)?.as_ref() == Some(level) {
                return Ok(());
            }
            put(Side::Understanding, step_of(level), true)?;
            put(Side::Speaking, asks_at(Asks::beside(level)), true)?;
            db.execute(
                "INSERT INTO pacing_choices(learner_id,language_id,variety_id,level) VALUES(?1,?2,?3,?4)
                 ON CONFLICT(learner_id,language_id,variety_id)
                 DO UPDATE SET level=?4,chosen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')",
                params![
                    spot.learner,
                    spot.language,
                    spot.variety,
                    difficulty::key(level)
                ],
            )?;
        }
        Steer::Place {
            side,
            step,
            finding,
        } => {
            if *step > side.top() {
                return Err(AppError::new(
                    ErrorCode::Validation,
                    "There is no such step.",
                ));
            }
            put(*side, *step, !finding.unwrap_or(false))?;
        }
    }
    Ok(())
}

/// Somebody has set the level in the settings of a conversation. In a village that is a level they have chosen,
/// and holds for everybody who speaks the same.
pub(crate) fn chosen_in_a_talk(
    db: &Connection,
    config: &Registry,
    conversation: &str,
    level: &Difficulty,
) -> Result<()> {
    let Some(held) = Held::in_a_village(db, conversation)? else {
        return Ok(());
    };
    let level = level.clone();
    steer(db, config, held.spot(), &Steer::Stay { level })
}

/// What has happened in a variety, the newest first: every talk with what its messages showed, and every step from
/// one level to another.
fn events(db: &Connection, spot: Spot<'_>) -> Result<Vec<PaceEvent>> {
    struct Had {
        talk: String,
        counts: [PaceCount; 2],
        at: String,
    }
    enum Known {
        Talk(usize),
        Step(PaceEvent),
    }
    let nth = |side: Side| usize::from(side == Side::Speaking);
    let (mut order, mut talks, mut steps) = (Vec::new(), Vec::<Had>::new(), [None::<u8>; 2]);
    for line in record::lines(db, spot, SHOWN_LINES)? {
        let side = nth(line.side);
        if !line.message {
            if let Some(from) = steps[side].filter(|from| *from != line.step) {
                order.push(Known::Step(PaceEvent::Step {
                    side: line.side,
                    from,
                    to: line.step,
                    chosen: line.chosen,
                    at: line.at,
                }));
            }
            steps[side] = Some(line.step);
            continue;
        }
        let (Some(talk), Some(shown)) = (line.talk, line.cause.shown()) else {
            continue;
        };
        let known = talks.iter().position(|had| had.talk == talk);
        let at = known.unwrap_or_else(|| {
            talks.push(Had {
                talk,
                counts: Default::default(),
                at: String::new(),
            });
            order.push(Known::Talk(talks.len() - 1));
            talks.len() - 1
        });
        let count = &mut talks[at].counts[side];
        match shown {
            Shown::Good => count.good += 1,
            Shown::Hard => count.hard += 1,
            Shown::Nothing => count.helped += 1,
        }
        talks[at].at = line.at;
    }
    let with = "SELECT n.display_name FROM conversations c JOIN village_npcs n ON n.contact_id=c.contact_id WHERE c.id=?1";
    order
        .into_iter()
        .rev()
        .map(|known| {
            Ok(match known {
                Known::Step(step) => step,
                Known::Talk(at) => {
                    let had = &talks[at];
                    PaceEvent::Talk {
                        with: db.query_row(with, [&had.talk], |r| r.get(0)).optional()?,
                        conversation_id: had.talk.clone(),
                        understanding: had.counts[0],
                        speaking: had.counts[1],
                        at: had.at.clone(),
                    }
                }
            })
        })
        .collect()
}

fn offer(
    db: &Connection,
    config: &Registry,
    spot: Spot<'_>,
    rule: &Numbers<'_>,
    understanding: Place,
    speaking: Place,
) -> Result<Option<PaceOffer>> {
    if let Some(last) = record::latest_talk(db, spot, Side::Understanding, rule.policy)? {
        if last.below > 0 && last.tally.went() == Went::Badly {
            let to = last.step.saturating_sub(last.below);
            if to < understanding.step {
                return Ok(Some(PaceOffer {
                    conversation_id: last.conversation_id,
                    side: Side::Understanding,
                    from: understanding.step,
                    to,
                    warmup: true,
                }));
            }
        } else if last.below == 0
            && last.tally.went() == Went::Badly
            && understanding.step == last.step
            && understanding.step > 0
        {
            return Ok(Some(PaceOffer {
                conversation_id: last.conversation_id,
                side: Side::Understanding,
                from: understanding.step,
                to: understanding.step - 1,
                warmup: false,
            }));
        }
    }
    let min_ready = config
        .behavioral_shaping()
        .difficulty
        .ready_speaking_offer_min_turns;
    if let Some(last) = record::latest_talk(db, spot, Side::Speaking, rule.policy)?
        && last.below == 0
        && speaking.step == last.step
        && speaking.step > 0
    {
        let strained = last.tally.went() == Went::Badly;
        let heavy_ready = last.tally.good == 0 && last.tally.ready_used >= min_ready;
        if strained || heavy_ready {
            return Ok(Some(PaceOffer {
                conversation_id: last.conversation_id,
                side: Side::Speaking,
                from: speaking.step,
                to: speaking.step - 1,
                warmup: false,
            }));
        }
    }
    Ok(None)
}

pub(super) fn view(db: &Connection, config: &Registry, spot: Spot<'_>) -> Result<PaceView> {
    let rule = rule(db, config, spot.learner, spot.language)?;
    let understanding_place = record::place(db, spot, Side::Understanding, &rule)?;
    let speaking_place = record::place(db, spot, Side::Speaking, &rule)?;
    let side = |side, place: Place| -> Result<PaceSide> {
        Ok(PaceSide {
            step: place.step,
            good_talks: place.well,
            enough: rule.enough.up,
            finding: record::guessed(db, spot, side, place, &rule)?,
        })
    };
    let chosen = chosen(db, spot)?;
    let offer = if chosen.is_none() {
        offer(db, config, spot, &rule, understanding_place, speaking_place)?
    } else {
        None
    };
    Ok(PaceView {
        language_id: spot.language.to_owned(),
        variety_id: spot.variety.to_owned(),
        follows: chosen.is_none(),
        chosen,
        understanding: side(Side::Understanding, understanding_place)?,
        speaking: side(Side::Speaking, speaking_place)?,
        offer,
    })
}

pub(super) fn report(
    db: &Connection,
    session: &str,
    config: &Registry,
    language: &str,
    variety: &str,
) -> Result<PaceReport> {
    let learner = store::learner_id(db)?;
    let spot = Spot {
        learner: &learner,
        language,
        variety,
    };
    let others: BTreeMap<u32, (String, String)> = db
        .prepare(
            "SELECT MAX(sequence),language_id,variety_id FROM pacing_moves
             WHERE learner_id=?1 AND NOT(language_id=?2 AND variety_id=?3)
             GROUP BY language_id,variety_id",
        )?
        .query_map(params![learner, language, variety], |r| {
            Ok((r.get(0)?, (r.get(1)?, r.get(2)?)))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let prompt = &config.conversation_prompt().visit;
    let preferences = villagers::preferences(db, &learner)?;
    Ok(PaceReport {
        session_id: session.to_owned(),
        pace: view(db, config, spot)?,
        events: events(db, spot)?,
        // The one used last comes first.
        others: others
            .values()
            .rev()
            .map(|(language, variety)| {
                let spot = Spot {
                    learner: &learner,
                    language,
                    variety,
                };
                view(db, config, spot)
            })
            .collect::<Result<_>>()?,
        numbers: config
            .behavioral_shaping()
            .difficulty
            .in_force(preferences.pacing.as_ref()),
        talk: LEVELS
            .iter()
            .map(|level| prompt.talk.at(level).to_owned())
            .collect(),
        ask: ASKS
            .into_iter()
            .map(|asks| prompt.ask.at(asks).to_owned())
            .collect(),
        judged: preferences.execution.assessment == ExecutionMode::Automatic,
    })
}
