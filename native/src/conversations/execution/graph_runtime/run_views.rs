//! What is shown of a run. It goes by the state of its engine alone: it is put together once for every state, and
//! whoever reads the rest of a talk can take it along to a connection of their own.
use super::message_view::SourceStatus;
use super::*;
use crate::language::source_graph::SourceText;
use std::cell::RefCell;

/// So many are kept in memory. A talk of a hundred messages has fewer.
const KEPT: usize = 512;

pub struct RunView {
    pub graph: InspectionSnapshot,
    /// Whether this process has the engine that goes on with it.
    pub executes: bool,
    pub response: Option<serde_json::Value>,
    pub preview: Option<AttemptPreview>,
    pub(super) statuses: Vec<(SourceText, SourceStatus)>,
}

/// By engine and run.
pub type RunViews = BTreeMap<String, BTreeMap<String, Arc<RunView>>>;

type Dated = BTreeMap<String, (Stamp, Arc<RunView>)>;

/// What was put together so far, and for which state of its engine.
#[derive(Default)]
pub(super) struct Known(RefCell<BTreeMap<String, Dated>>);

/// Runs whose engines nobody has running here. Their history is gone through beside the workspace.
pub struct DetachedViews {
    pub source: crate::ai::inspection::PreparedHistory,
    pub runs: Vec<String>,
}

impl RunView {
    /// Of a run that is only looked at.
    pub fn of_history(graph: InspectionSnapshot) -> Arc<Self> {
        Arc::new(Self {
            graph,
            executes: false,
            response: None,
            preview: None,
            statuses: Vec::new(),
        })
    }

    /// Every answer to it is in, so that nothing but its own graph can change what is shown.
    fn is_settled(&self) -> bool {
        self.graph.attempts.values().flatten().all(|attempt| {
            matches!(
                attempt.state,
                AttemptState::Adopted | AttemptState::Available | AttemptState::Failed(_)
            )
        })
    }
}

/// The same but for the state of the engine that it was read at.
fn same(one: &InspectionSnapshot, other: &InspectionSnapshot) -> bool {
    one.artifact_id == other.artifact_id
        && one.nodes == other.nodes
        && one.attempts == other.attempts
        && one.activation == other.activation
        && one.reasons == other.reasons
        && (one.paused, one.active, one.step_available)
            == (other.paused, other.active, other.step_available)
        && one.stepping == other.stepping
}

impl Runtime {
    /// Nothing, if no engine here has it and nobody has brought it along. A run that has not changed keeps what is
    /// known of it, and with it the revision that it changed with last, however far its engine has gone on.
    pub(super) fn run_view(
        &self,
        db: &Connection,
        engine: &str,
        run: &str,
    ) -> Result<Option<Arc<RunView>>> {
        if let Some(view) = self.brought_view(engine, run) {
            return Ok(Some(view));
        }
        let Some(host) = self.engines.get(engine) else {
            return Ok(None);
        };
        let before = {
            let known = self.known_views.0.borrow();
            known.get(engine).and_then(|runs| runs.get(run)).cloned()
        };
        if let Some((stamp, view)) = &before
            && stamp == host.stamp()
        {
            return Ok(Some(view.clone()));
        }
        let export = ExportLimits {
            bytes: 4 * 1024 * 1024,
            attempts: 4096,
        };
        let graph = host.inspection_snapshot(run, export).map_err(error)?;
        let view = match before {
            Some((_, view)) if view.is_settled() && same(&view.graph, &graph) => view,
            _ => {
                let (response, preview) = self.reply_evidence(db, host, engine, run)?;
                Arc::new(RunView {
                    statuses: self.run_statuses(db, host, engine, run)?,
                    graph,
                    executes: true,
                    response,
                    preview,
                })
            }
        };
        let mut known = self.known_views.0.borrow_mut();
        if known.values().map(BTreeMap::len).sum::<usize>() >= KEPT {
            known.clear();
        }
        known
            .entry(engine.into())
            .or_default()
            .insert(run.into(), (host.stamp().clone(), view.clone()));
        Ok(Some(view))
    }

    /// Of everything that belongs to a page of a talk. Nobody else's is kept any longer.
    pub fn views_shown(
        &self,
        db: &Connection,
        conversation: &str,
        before: Option<i32>,
    ) -> Result<RunViews> {
        // The same turns that a page has: those of its messages, and the last ones of all.
        let mut query = db.prepare_cached(
            "WITH shown AS (
               SELECT turn_id FROM (SELECT turn_id FROM messages m WHERE conversation_id=?1 AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=m.turn_id AND o.channel IN ('persona_reply','persona_opening')) AND sequence<?2 ORDER BY sequence DESC LIMIT 100)
               UNION SELECT id FROM (SELECT id FROM turns WHERE conversation_id=?1 ORDER BY rowid DESC LIMIT 50))
             SELECT DISTINCT r.engine_id,r.run_id FROM graph_conversation_runs r WHERE r.turn_id IN (SELECT turn_id FROM shown)",
        )?;
        let mut views = RunViews::new();
        for item in query.query_map(params![conversation, before.unwrap_or(i32::MAX)], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })? {
            let (engine, run) = item?;
            if let Some(view) = self.run_view(db, &engine, &run)? {
                views.entry(engine).or_default().insert(run, view);
            }
        }
        let mut known = self.known_views.0.borrow_mut();
        known.retain(|engine, _| views.contains_key(engine));
        Ok(views)
    }

    /// How many there are in memory.
    pub fn kept_views(&self) -> usize {
        self.known_views
            .0
            .borrow()
            .values()
            .map(BTreeMap::len)
            .sum()
    }

    pub fn detached_views(
        &self,
        db: &Connection,
        conversation: &str,
    ) -> Result<Vec<DetachedViews>> {
        let mut groups = BTreeMap::<String, Vec<String>>::new();
        let mut query=db.prepare("SELECT DISTINCT r.engine_id,r.run_id FROM graph_conversation_runs r JOIN turns t ON t.id=r.turn_id WHERE t.conversation_id=?1 ORDER BY r.engine_id,r.run_id")?;
        for item in query.query_map([conversation], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })? {
            let (engine, run) = item?;
            if !self.engines.contains_key(&engine) {
                groups.entry(engine).or_default().push(run);
            }
        }
        groups
            .into_iter()
            .map(|(engine, runs)| {
                Ok(DetachedViews {
                    source: crate::ai::inspection::prepare(db, &engine, &runs[0])?,
                    runs,
                })
            })
            .collect()
    }

    /// For one read. False, if one of these engines has gone on since.
    pub fn bring_views(
        &mut self,
        db: &Connection,
        stamps: &[Stamp],
        views: RunViews,
    ) -> Result<bool> {
        self.brought.clear();
        for expected in stamps {
            use rusqlite::OptionalExtension;
            let actual: Option<String> = db
                .query_row(
                    "SELECT stamp FROM graph_engines WHERE id=?1",
                    [&expected.engine],
                    |r| r.get(0),
                )
                .optional()?;
            if actual
                .map(|s| serde_json::from_str::<Stamp>(&s))
                .transpose()?
                .as_ref()
                != Some(expected)
            {
                return Ok(false);
            }
        }
        self.brought = views;
        Ok(true)
    }

    pub fn clear_views(&mut self) {
        self.brought.clear();
    }

    pub(super) fn brought_view(&self, engine: &str, run: &str) -> Option<Arc<RunView>> {
        self.brought.get(engine)?.get(run).cloned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        model::{Action, Command},
        storage::store::Store,
    };

    fn execute(store: &mut Store, action: Action) {
        store
            .execute(Command {
                session_id: store.session_id.clone(),
                action_id: uuid::Uuid::new_v4().to_string(),
                action,
            })
            .unwrap();
    }

    fn asked(store: &mut Store, text: &str) -> String {
        let conversation = store.snapshot().unwrap().conversations[0].clone();
        let action = Action::SendMessage {
            conversation_id: conversation.id.clone(),
            text: text.into(),
            expected_revision: conversation.revision,
            input: Default::default(),
        };
        execute(store, action);
        conversation.id
    }

    fn talk() -> (tempfile::TempDir, Store, String) {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(&dir.path().join("db")).unwrap();
        store.prepare_chat().unwrap();
        store
            .set_hosted_connection(1, Some("fixture-credential"), "fixture@example.invalid")
            .unwrap();
        let conversation = asked(&mut store, "Retained source");
        (dir, store, conversation)
    }

    #[test]
    fn detached_product_views_match_retained_history_and_reject_changed_stamps() {
        let (_dir, mut store, conversation) = talk();
        // Simulate an older artifact that has no runnable host in this process.
        store.graph_runtime = Runtime::new().unwrap();
        let expected =
            serde_json::to_value(store.conversation_snapshot(&conversation, None).unwrap())
                .unwrap();
        let sources = store
            .graph_runtime
            .detached_views(&store.connection, &conversation)
            .unwrap();
        assert!(!sources.is_empty());
        let mut stamps = Vec::new();
        let mut views = RunViews::new();
        for source in sources {
            let stamp = source.source.source.stamp().clone();
            let graphs = source.source.current_snapshots(&source.runs).unwrap();
            let graphs = graphs.into_iter();
            views.insert(
                stamp.engine.clone(),
                graphs
                    .map(|(run, graph)| (run, RunView::of_history(graph)))
                    .collect(),
            );
            stamps.push(stamp);
        }
        assert!(
            store
                .graph_runtime
                .bring_views(&store.connection, &stamps, views.clone())
                .unwrap()
        );
        assert_eq!(
            serde_json::to_value(store.conversation_snapshot(&conversation, None).unwrap())
                .unwrap(),
            expected
        );
        store.connection.execute("UPDATE graph_engines SET stamp=json_set(stamp,'$.revision',json_extract(stamp,'$.revision')+1)",[]).unwrap();
        assert!(
            !store
                .graph_runtime
                .bring_views(&store.connection, &stamps, views)
                .unwrap()
        );
        assert!(store.graph_runtime.brought.is_empty());
    }

    #[test]
    fn a_view_is_put_together_once_and_only_a_run_that_changes_gets_a_new_one() {
        let (_dir, mut store, conversation) = talk();
        let read = |store: &Store| {
            let views = store
                .graph_runtime
                .views_shown(&store.connection, &conversation, None)
                .unwrap();
            views.into_values().flatten().collect::<BTreeMap<_, _>>()
        };
        let first = read(&store);
        assert_eq!(first.len(), 1);
        for (run, view) in read(&store) {
            assert!(Arc::ptr_eq(&view, &first[&run]));
        }
        let turn = first.keys().next().unwrap().clone();
        let cancel = Action::ControlTurn {
            turn_id: turn,
            control: crate::model::TurnControl::Cancel,
        };
        execute(&mut store, cancel);
        let running = first;
        let first = read(&store);
        for (run, view) in &first {
            assert!(!Arc::ptr_eq(view, &running[run]));
        }
        asked(&mut store, "Another one");
        let second = read(&store);
        assert_eq!(second.len(), 2);
        assert_eq!(store.graph_runtime.kept_views(), 2);
        let engine = second.values().next().unwrap().graph.engine.clone();
        let now = store.graph_runtime.engines[&engine].stamp().revision;
        for (run, view) in &second {
            // The engine has gone on for both. What was known of the first is as it was.
            let kept = first.get(run).is_some_and(|known| Arc::ptr_eq(known, view));
            assert_eq!(kept, first.contains_key(run));
            assert_eq!(view.graph.revision == now.to_string(), !kept);
        }
    }
}
