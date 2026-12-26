//! Lines to answer a message with, asked for by somebody who picks or builds their answers. Asking twice
//! for the same is asking once; asking again after it went wrong writes new ones.
use super::*;
use crate::configuration::{LanguageContext, Registry};
use crate::language::source_graph::SourceText;
use crate::learning::coaching::answer_lines::{
    AnswerLines,
    asked::{Around, Asked, Moment, Said},
    graph,
};
use crate::model::Difficulty;
use rusqlite::OptionalExtension;

/// So many messages before the one that is answered.
const BEFORE: u32 = 6;

/// The partner's message that is answered, and what was captured with its turn.
struct Answered {
    turn: String,
    conversation: String,
    contact: String,
    sequence: i64,
    source: SourceText,
    language: LanguageContext,
    level: Difficulty,
}

fn unavailable() -> AppError {
    AppError::new(
        ErrorCode::Conflict,
        "There is nothing to answer in this message any more.",
    )
}

fn answered(db: &Connection, message: &str) -> Result<Answered> {
    type Row = (String, String, String, i64, String, String);
    let row: Option<Row> = db
        .query_row(
            "SELECT t.id,c.id,c.contact_id,m.sequence,m.text,t.context
             FROM messages m JOIN turns t ON t.id=m.turn_id
             JOIN conversations c ON c.id=m.conversation_id JOIN contacts p ON p.id=c.contact_id
             WHERE m.id=?1 AND m.role='assistant' AND c.archived=0 AND p.archived=0
               AND t.state NOT IN ('cancelled','invalidated')
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=t.id)
               AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=t.id
                            AND o.channel IN ('persona_reply','persona_opening'))",
            [message],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()?;
    let (turn, conversation, contact, sequence, text, context) = row.ok_or_else(unavailable)?;
    let captured: serde_json::Value = serde_json::from_str(&context)?;
    Ok(Answered {
        language: serde_json::from_value(captured["languageContext"].clone())?,
        level: serde_json::from_value(captured["practiceSettings"]["difficulty"].clone())?,
        source: SourceText {
            id: message.into(),
            text,
        },
        turn,
        conversation,
        contact,
        sequence,
    })
}

/// What was said before the message, oldest first.
fn before(db: &Connection, answered: &Answered) -> Result<Vec<Said>> {
    let mut said = db
        .prepare(
            "SELECT m.role,m.text FROM messages m
             WHERE m.conversation_id=?1 AND m.sequence<?2
               AND NOT EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=m.turn_id)
               AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=m.turn_id
                            AND o.channel IN ('persona_reply','persona_opening'))
             ORDER BY m.sequence DESC LIMIT ?3",
        )?
        .query_map(
            params![answered.conversation, answered.sequence, BEFORE],
            |r| {
                Ok(Said {
                    by_learner: r.get::<_, String>(0)? == "user",
                    text: r.get(1)?,
                })
            },
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    said.reverse();
    Ok(said)
}

/// Whom the learner writes messages to, where the two do not stand in front of each other.
fn correspondent(db: &Connection, contact: &str) -> Result<Around> {
    let details: String = db.query_row(
        "SELECT p.details FROM personas p JOIN contacts c ON c.persona_id=p.id WHERE c.id=?1",
        [contact],
        |r| r.get(0),
    )?;
    let details: crate::model::PersonaDetails = serde_json::from_str(&details)?;
    let who = [details.name, details.occupation, details.location];
    Ok(Around {
        who: who
            .into_iter()
            .filter(|part| !part.trim().is_empty())
            .collect::<Vec<_>>()
            .join(", "),
        ..Around::default()
    })
}

impl Runtime {
    pub fn resolve_answer_lines(
        &self,
        db: &Connection,
        config: &Registry,
        message: &str,
        lines: AnswerLines,
        again: bool,
    ) -> Result<HelpRequest> {
        let answered = answered(db, message)?;
        let operation = graph::operation(lines);
        let asked_for: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM graph_helper_requests WHERE message_id=?1 AND operation=?2)",
            params![message, serde_json::to_string(&operation)?],
            |r| r.get(0),
        )?;
        if asked_for {
            let request = self
                .resolve_help(db, message, &operation, false)?
                .ok_or_else(unavailable)?;
            let engine = self.engines.get(&request.engine).ok_or_else(unavailable)?;
            let view = engine.inspect(&request.run).map_err(error)?;
            let failed = matches!(
                view.nodes[&request.node],
                Disposition::Failed
                    | Disposition::Unknown
                    | Disposition::Blocked
                    | Disposition::Cancelled
            );
            // They are there or on their way, or nobody has asked for others.
            if !(again && failed) {
                return Ok(request);
            }
        }
        let around =
            crate::world::around::around(db, config, &answered.contact, &answered.conversation)?
                .map_or_else(|| correspondent(db, &answered.contact), Ok)?;
        let explanation = config.language(&answered.language.explanation_language_id)?;
        let about = Moment {
            language: &answered.language,
            explanation: &explanation.name,
            level: &answered.level,
            around: &around,
            before: &before(db, &answered)?,
            said: &answered.source.text,
        };
        let asked = Asked::new(&config.conversation_prompt().lines, lines, about);
        let target = crate::ai::connections::access::resolve(
            db,
            crate::ai::connections::access::Capability::Chat,
        )?;
        let install: String =
            db.query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))?;
        let inputs =
            graph::capture(lines, &answered.source, &asked, &target, &install).map_err(error)?;
        let steps = self
            .partner
            .helper(&operation)
            .ok_or_else(unavailable)?
            .artifact()
            .definition
            .nodes
            .len();
        super::super::admit_network_work(db, self, i64::try_from(steps).unwrap_or(i64::MAX))?;
        let run = uuid::Uuid::new_v4().to_string();
        Ok(HelpRequest {
            conversation: answered.conversation.clone(),
            operation: format!("graph-helper:{run}"),
            engine: String::new(),
            run: run.clone(),
            node: String::new(),
            source: answered.source.clone(),
            retry: false,
            fresh: Some(super::helper_requests::Fresh {
                run,
                turn: answered.turn,
                conversation: answered.conversation,
                source: answered.source,
                inputs,
                operation,
            }),
        })
    }
}
