//! Committed conversation display hydration and workspace-lifetime reuse.
use super::*;
mod cache;
mod changes;
use super::workspace_version::Version;
use crate::conversations::execution::graph_runtime::{RunView, RunViews};
pub(super) use cache::Cache;
use cache::Prepared;
pub(super) use changes::Told;
pub use changes::{ListUpdate, TalkUpdate};

impl Application {
    pub(super) fn execute_command(&self, command: Command) -> Result<Receipt> {
        let navigation = matches!(command.action, model::Action::OpenConversation { .. });
        let sync_preferences = matches!(command.action, model::Action::UpdateLearner { .. });
        let began = std::time::Instant::now();
        let message = message(&command.action);
        let mut store = self.lock()?;
        let before = Version::of(&store);
        let receipt = store.execute(command)?;
        if sync_preferences {
            self.sync_app_settings_from(&store);
        }
        if let Some((conversation, recordings)) = message {
            self.timings
                .begin(&receipt.entity_id, &conversation, &recordings, began);
        }
        if navigation {
            self.learning_reads
                .lock()
                .map_err(|_| internal())?
                .navigation_committed(&before, &Version::of(&store));
            self.scheduler_idle
                .lock()
                .map_err(|_| internal())?
                .navigation_committed(&before, &Version::of(&store));
            self.conversation_reads
                .lock()
                .map_err(|_| internal())?
                .navigation_committed(&before, &Version::of(&store), receipt.revision);
        }
        Ok(receipt)
    }
}

impl Application {
    pub(super) fn tell_what_changed(
        &self,
        conversation: &str,
        before: Option<i32>,
        known: &str,
        talk: &Prepared,
    ) -> Result<String> {
        let page = format!("{conversation}/{before:?}");
        let mut told = self.conversation_told.lock().map_err(|_| internal())?;
        Ok(told.update(&page, known, &talk.parts, talk.revision))
    }
}

/// The talk and the recordings of a message that somebody waits for an answer to.
fn message(action: &model::Action) -> Option<(String, Vec<String>)> {
    let (conversation, input) = match action {
        model::Action::SendMessage {
            conversation_id,
            input,
            ..
        }
        | model::Action::ReviseTurn {
            conversation_id,
            input,
            ..
        } => (conversation_id, Some(input)),
        model::Action::StartConversation {
            conversation_id,
            input,
            ..
        } => (conversation_id, input.as_ref()),
        _ => return None,
    };
    let recordings = input.and_then(|input| input.recording_ids.clone());
    Some((conversation.clone(), recordings.unwrap_or_default()))
}

pub(super) async fn read_conversation_since(
    state: Arc<Application>,
    conversation: String,
    before: Option<i32>,
    revision: i32,
    force: bool,
) -> Result<Option<Arc<Prepared>>> {
    tauri::async_runtime::spawn_blocking(move || {
        for _ in 0..3 {
            let sources = {
                let store = state.lock()?;
                if let Some(cached) = state
                    .conversation_reads
                    .lock()
                    .map_err(|_| internal())?
                    .get(&Version::of(&store), &conversation, before)
                {
                    let known = !force && cached.revision == revision;
                    return Ok(if known { None } else { Some(cached) });
                }
                if !force && shown_revision(&store)? == revision {
                    return Ok(None);
                }
                store
                    .graph_runtime
                    .detached_views(&store.connection, &conversation)?
            };
            let mut stamps = Vec::new();
            let mut history = RunViews::new();
            for source in sources {
                let stamp = source.source.source.stamp().clone();
                let key = serde_json::to_string(&(
                    "conversation_read",
                    source.source.cache_identity()?,
                    &source.runs,
                ))?;
                let graphs =
                    state.inspect_cached(key, || source.source.current_snapshots(&source.runs))?;
                let views = graphs.into_iter();
                let views = views.map(|(run, graph)| (run, RunView::of_history(graph)));
                history.insert(stamp.engine.clone(), views.collect());
                stamps.push(stamp);
            }
            // What the running engines know is taken along. All the rest is read beside them, so that
            // nobody waits for a talk to be put together, however long it has become.
            let found = state.read_beside(
                |store| {
                    if !force && shown_revision(store)? == revision {
                        return Ok(None);
                    }
                    let db = &store.connection;
                    let mut views = store.graph_runtime.views_shown(db, &conversation, before)?;
                    views.append(&mut history);
                    Ok(Some((views, Version::of(store))))
                },
                |reader, (views, version)| {
                    if !reader
                        .graph_runtime
                        .bring_views(&reader.connection, &stamps, views)?
                    {
                        return Ok(None);
                    }
                    let talk = talk_of(reader, &conversation, before);
                    reader.graph_runtime.clear_views();
                    Ok(Some((talk?, version)))
                },
            )?;
            let Some(found) = found else { return Ok(None) };
            let Some(((mut snapshot, receipts), version)) = found else {
                continue;
            };
            snapshot.content_revision = version.changes.to_string();
            #[cfg(test)]
            compare(&state, &version, &conversation, before, &snapshot)?;
            for (id, engine, run, execution, source) in receipts {
                let key = serde_json::to_string(&(
                    "recording_receipt",
                    source.cache_identity()?,
                    &run,
                    &execution,
                ))?;
                let receipt = state.inspect_cached(key, || {
                    let execution = execution.map(|v| serde_json::from_str(&v)).transpose()?;
                    source.workspace_receipt(&engine, &run, execution)
                })?;
                if let Some(receipt) = receipt {
                    let mut recordings = snapshot.transcription_attempts.iter_mut();
                    let recording = recordings.find(|r| r.id == id).ok_or_else(internal)?;
                    let diagnostics = &mut recording.diagnostics;
                    diagnostics.get_or_insert_with(|| serde_json::json!({}))["sourceExecution"] =
                        receipt;
                }
            }
            let prepared = Prepared::new(&snapshot)?;
            // Receipt rendering and JSON encoding happen outside the store lock.
            // A concurrent write may make this response old, but it must never
            // install an old result as the next reader's current working set.
            remember(&state, &version, conversation, before, prepared.clone())?;
            return Ok(Some(prepared));
        }
        Err(AppError::new(
            ErrorCode::Conflict,
            "Conversation changed during inspection. Refresh the view.",
        ))
    })
    .await
    .map_err(|cause| {
        crate::diagnostics::failures::join(&cause, "conversation_read_worker", internal())
    })?
}

/// A talk as somebody sees it who opens it now.
#[cfg(test)]
pub(crate) async fn shown(
    state: Arc<Application>,
    conversation: String,
) -> Result<serde_json::Value> {
    let talk = read_conversation_since(state, conversation, None, -1, true).await?;
    Ok(serde_json::from_str(&talk.unwrap().whole())?)
}

fn shown_revision(store: &Store) -> Result<i32> {
    let read = "SELECT revision FROM metadata";
    Ok(store.connection.query_row(read, [], |r| r.get(0))?)
}

/// A recording, and the run that has understood it.
type Understood = (
    String,
    String,
    String,
    Option<String>,
    crate::ai::inspection::PreparedHistory,
);

fn talk_of(
    store: &Store,
    conversation: &str,
    before: Option<i32>,
) -> Result<(model::ConversationSnapshot, Vec<Understood>)> {
    use rusqlite::OptionalExtension;
    let db = &store.connection;
    let snapshot = store.conversation_snapshot_receipts(conversation, before, false)?;
    let mut receipts = Vec::new();
    for recording in &snapshot.transcription_attempts {
        let source: Option<(String, String, Option<String>)> = db.prepare_cached("SELECT r.engine_id,r.run_id,a.execution_id FROM workspace_graph_consumers c JOIN workspace_graph_runs r ON r.run_id=c.run_id LEFT JOIN native_graph_audio_receipts a ON a.id=c.stream_id WHERE c.consumer_id=?1")?.query_row([&recording.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?;
        if let Some((engine, run, execution)) = source {
            let source = crate::ai::inspection::prepare(db, &engine, &run)?;
            receipts.push((recording.id.clone(), engine, run, execution, source));
        }
    }
    Ok((snapshot, receipts))
}

/// What is read beside the engines is what they say themselves.
#[cfg(test)]
fn compare(
    state: &Application,
    version: &Version,
    conversation: &str,
    before: Option<i32>,
    found: &model::ConversationSnapshot,
) -> Result<()> {
    let store = state.lock()?;
    if crate::ai::graph::COMPARED.load(std::sync::atomic::Ordering::Relaxed)
        && Version::of(&store) == *version
    {
        let own = store.conversation_snapshot_receipts(conversation, before, false)?;
        assert_eq!(serde_json::to_value(&own)?, serde_json::to_value(found)?);
    }
    Ok(())
}

fn remember(
    state: &Application,
    version: &Version,
    conversation: String,
    before: Option<i32>,
    prepared: Arc<Prepared>,
) -> Result<()> {
    let store = state.lock()?;
    if Version::of(&store) == *version {
        state
            .conversation_reads
            .lock()
            .map_err(|_| internal())?
            .insert(version, conversation, before, prepared);
    }
    Ok(())
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod contention_tests {
    use super::*;

    #[tokio::test(flavor = "current_thread")]
    async fn waiting_conversation_read_does_not_block_async_progress() {
        let directory = tempfile::tempdir().unwrap();
        let state = Application::recording_fixture(&directory.path().join("workspace.sqlite3"));
        let owner = state.clone();
        let (locked, ready) = std::sync::mpsc::channel();
        let (release, released) = std::sync::mpsc::channel();
        let holder = std::thread::spawn(move || {
            let _guard = owner.lock().unwrap();
            locked.send(()).unwrap();
            released.recv_timeout(Duration::from_secs(2)).is_ok()
        });
        ready.recv().unwrap();
        let read = tokio::spawn(read_conversation_since(
            state,
            "missing".into(),
            None,
            -1,
            true,
        ));
        tokio::time::sleep(Duration::from_millis(10)).await;
        let _ = release.send(());
        assert!(
            holder.join().unwrap(),
            "store wait blocked the async worker until the failsafe expired"
        );
        assert!(read.await.unwrap().is_err());
    }
}
