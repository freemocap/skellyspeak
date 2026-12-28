use super::workspace_version::Version;
use super::*;

/// A fixed point observed by the authoritative scheduler, not a second ready queue.
#[derive(Default)]
pub(super) struct Idle(Option<(Version, bool)>);

impl Idle {
    /// Whether the last look found nothing to do.
    pub(super) fn is_idle(&self) -> bool {
        self.0.is_some()
    }

    pub(super) fn matches(&self, version: &Version, provider: bool) -> bool {
        self.0
            .as_ref()
            .is_some_and(|(seen, capacity)| seen == version && *capacity == provider)
    }

    pub(super) fn observe(
        &mut self,
        before: Version,
        after: Version,
        provider: bool,
        claimed: bool,
    ) {
        // A scan can adopt/cancel/advance without returning a claim. Such writes
        // can unlock work already visited in that scan: this is not yet idle.
        self.0 = (!claimed && before == after).then_some((after, provider));
    }

    pub(super) fn navigation_committed(&mut self, before: &Version, after: &Version) {
        if let Some((seen, _)) = &mut self.0
            && seen == before
        {
            *seen = after.clone();
        }
    }
}

pub(super) async fn scheduler(state: Arc<Application>, _app: tauri::AppHandle) {
    let client = match provider::client() {
        Ok(client) => client,
        Err(error) => {
            state.stop(error);
            return;
        }
    };
    let mut awakened = false;
    loop {
        let changed = state.scheduler_wake.notified();
        tokio::pin!(changed);
        changed.as_mut().enable();
        if let Err(error) = schedule_pending(&state, &client).await {
            state.stop(error);
            return;
        }
        look_after(&state, !awakened);
        if awakened {
            state.conversation_changed.notify_waiters();
        }
        awakened = tokio::select! {
            _ = changed => true,
            _ = tokio::time::sleep(Duration::from_secs(2)) => false,
        };
    }
}
/// What has to be done now and then, beside everything else. `quiet` when nothing has happened for a moment.
fn look_after(state: &Arc<Application>, quiet: bool) {
    let state = Arc::downgrade(state);
    let work = move || {
        let Some(state) = state.upgrade() else { return };
        let done = state.settle_log(quiet).and_then(|_| {
            if quiet && state.resources_are_due() {
                state.note_resources("while_running")?;
            }
            if quiet && state.is_quiet() {
                state.tidy_a_little()?;
            }
            Ok(())
        });
        if let Err(error) = done
            && state.available().is_ok()
        {
            crate::diagnostics::failures::report("housekeeping", &error);
        }
    };
    tauri::async_runtime::spawn_blocking(work);
}

/// A large workspace is looked through once somebody can use it. What does not hold together stops everything
/// before it gets worse, and says so.
pub(super) fn check_later(state: &Arc<Application>) {
    let state = Arc::downgrade(state);
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(8)).await;
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let Some(state) = state.upgrade() else { return };
            if let Err(error) = state.read(|store| store.check_whole())
                && state.available().is_ok()
            {
                state.stop(error);
            }
        })
        .await;
    });
}

pub(super) async fn schedule_pending(
    state: &Arc<Application>,
    client: &reqwest::Client,
) -> Result<()> {
    super::graph_execution::schedule(state, client).await
}

#[cfg(test)]
#[path = "tests/scheduler_idle.rs"]
mod tests;
