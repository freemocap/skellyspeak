//! An answer is told in the moment in which it has become a message, so that nobody has to look for it first.
use super::*;
use rusqlite::OptionalExtension;

/// The message that somebody in a talk waits for.
#[derive(Debug, Clone, PartialEq)]
pub struct Answered {
    pub conversation: String,
    pub turn: String,
    pub message: String,
    pub text: String,
    /// Its voice, if that was asked for together with it.
    pub speech: Option<String>,
}

pub type AnswerSink = Arc<dyn Fn(Answered) + Send + Sync>;

impl Runtime {
    /// One listener per workspace lifetime. Nothing depends on whether there is one.
    pub fn bind_answers(&self, sink: AnswerSink) {
        self.answers.get_or_init(|| sink);
    }

    /// Whether what a step has just brought is the answer in a talk.
    pub(super) fn tell_answer(
        &self,
        db: &Connection,
        engine: &str,
        run: &str,
        node: &str,
    ) -> Result<()> {
        let Some(sink) = self.answers.get() else {
            return Ok(());
        };
        let mut published = db.prepare_cached("SELECT m.conversation_id,m.turn_id,m.id,m.text FROM turn_execution_owners o JOIN conversation_graph_effects e ON e.turn_id=o.turn_id JOIN conversation_graph_publications p ON p.effect_id=e.id JOIN messages m ON m.id=p.message_id WHERE o.engine_id=?1 AND o.run_id=?2 AND e.node_key=?3 AND e.role IN ('persona_reply','persona_opening')")?;
        let answer = published.query_row([engine, run, node], |r| {
            Ok(Answered {
                conversation: r.get(0)?,
                turn: r.get(1)?,
                message: r.get(2)?,
                text: r.get(3)?,
                speech: None,
            })
        });
        if let Some(mut answer) = answer.optional()? {
            answer.speech = self.voice_asked_for(db, &answer.message)?;
            sink(answer);
        }
        Ok(())
    }

    fn voice_asked_for(&self, db: &Connection, message: &str) -> Result<Option<String>> {
        let Some(operation) = self.requested_speech(db, message)? else {
            return Ok(None);
        };
        let (engine, run, node) = playback::identity(db, &operation)?;
        let Some(engine) = self.engines.get(&engine) else {
            return Ok(None);
        };
        let view = engine.inspect(&run).map_err(error)?;
        let without = |node: &String| {
            matches!(
                view.nodes[node],
                Disposition::Unrequested | Disposition::Disabled
            )
        };
        let asked = !ancestors(&view, &node)?.iter().any(without);
        Ok(asked.then_some(operation))
    }
}
