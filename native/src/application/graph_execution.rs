//! Host capabilities for executable conversation graphs. Native claim/settlement
//! owns scheduling facts; this adapter owns permits, secrets and asynchronous I/O.
use super::turn_timing::Stage;
use super::*;
use crate::ai::{
    graph,
    transport::{graph_evidence, graph_request},
};
use execution::{graph_runtime, prose};

fn fault() -> graph::Fault {
    graph::Fault {
        code: "conversation_provider_failed".into(),
        path: "provider".into(),
    }
}

/// What was allowed to be sent in the moment in which its step was taken, for whoever sends it. The workspace is
/// not asked a second time in between, which could mean waiting for somebody else.
#[derive(Default)]
pub(super) struct HandedOver(
    Mutex<
        Vec<(
            graph::InvocationIdentity,
            execution::graph_text_request::Prepared,
        )>,
    >,
);

impl HandedOver {
    /// More than could ever be on their way at the same time.
    const MOST: usize = 64;

    fn give(
        &self,
        identity: graph::InvocationIdentity,
        prepared: execution::graph_text_request::Prepared,
    ) {
        let mut waiting = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        if waiting.len() == Self::MOST {
            waiting.remove(0);
        }
        waiting.push((identity, prepared));
    }

    fn take(
        &self,
        identity: &graph::InvocationIdentity,
    ) -> Option<execution::graph_text_request::Prepared> {
        let mut waiting = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        let index = waiting.iter().position(|(known, _)| known == identity)?;
        Some(waiting.remove(index).1)
    }
}

async fn provide(
    state: Arc<Application>,
    client: reqwest::Client,
    invocation: graph::InvocationContext,
    captured: prose::Request,
) -> graph::Result<String> {
    let completion = provide_text(state, client, invocation.clone()).await?;
    prose::prepare_reply(&completion, &invocation).map_err(|cause| {
        let mut private: Vec<&str> = captured
            .context
            .messages
            .iter()
            .map(|m| m.content.as_str())
            .collect();
        private.push(&completion.text);
        invocation
            .observe(graph_evidence::failure(
                &cause,
                &captured.target.model,
                &private,
            ))
            .err()
            .unwrap_or_else(fault)
    })
}

async fn provide_text(
    state: Arc<Application>,
    client: reqwest::Client,
    invocation: graph::InvocationContext,
) -> graph::Result<provider::Completion> {
    let mut key = Zeroizing::new(String::new());
    let mut model = None;
    let mut private_content = Vec::new();
    let result: Result<provider::Completion> = async {
        let authorize = || {
            let store = state.lock()?;
            store
                .graph_runtime
                .authorize_text(&store.connection, invocation.identity())
        };
        let mut prepared = match state.handed_over.take(invocation.identity()) {
            Some(prepared) => prepared,
            None => authorize()?,
        };
        model = Some(prepared.request.model.clone());
        private_content.extend(prepared.request.messages.iter().map(|m| m.content.clone()));
        if let Some(credential) = &prepared.request.target.credential {
            if let Some(cached) = credentials::read_cached(credential)? {
                key = cached;
            } else {
                key = read_secret(credential.clone()).await?;
                authorize()?;
            }
        }
        let server =
            if let Some(cached) = state.servers.cached_protocol(&prepared.request.target.url) {
                cached
            } else {
                let negotiated = state
                    .servers
                    .protocol(&client, &key, &prepared.request)
                    .await?;
                authorize()?;
                negotiated
            };
        prepared.request.settle(&server.decisions);
        model = Some(prepared.request.model.clone());
        let output = prepared.output();
        let stream_preview = matches!(output, provider::RequestOutput::Prose);
        let delta_notify = stream_preview.then(|| Arc::new(tokio::sync::Notify::new()));
        let request = &prepared.request;
        let reached = |stage| state.timings.reached(invocation.identity(), stage);
        reached(Stage::FirstRequest);
        let transport = graph_request::execute_with_delta_notify(
            &client,
            &key,
            request,
            output,
            &invocation,
            server.deltas,
            delta_notify.clone(),
        );
        let transport = crate::ai::content::capture::scope(
            state.content_writer(invocation.identity())?,
            transport,
        );
        tokio::pin!(transport);
        // Only prose replies stream visible provisional text to the learner.
        // Flush the first delta immediately and coalesce subsequent deltas to
        // an 80 ms cadence so streaming feels instant without store lock spam.
        let outcome = if let Some(notify) = delta_notify {
            let mut retained = None;
            let mut last_flush: Option<std::time::Instant> = None;
            let mut dirty = false;
            loop {
                if dirty && last_flush.is_none_or(|at| at.elapsed() >= PROVISIONAL_FLUSH_INTERVAL) {
                    dirty = false;
                    let snapshot = invocation.snapshot().map_err(graph_runtime::error)?;
                    if retained.as_ref() != Some(&snapshot) {
                        let mut guard = state.lock()?;
                        let store: &mut Store = &mut guard;
                        store
                            .graph_runtime
                            .observe(&mut store.connection, snapshot.clone())?;
                        retained = Some(snapshot);
                        drop(guard);
                        state.conversation_changed.notify_waiters();
                    }
                    last_flush = Some(std::time::Instant::now());
                }
                let remaining = if dirty {
                    last_flush
                        .map(|at| PROVISIONAL_FLUSH_INTERVAL.saturating_sub(at.elapsed()))
                        .unwrap_or(Duration::ZERO)
                } else {
                    Duration::ZERO
                };
                tokio::select! {
                    outcome = &mut transport => break outcome,
                    _ = notify.notified(), if !dirty => {
                        if last_flush.is_none() {
                            reached(Stage::FirstWords);
                        }
                        dirty = true;
                    }
                    _ = tokio::time::sleep(remaining), if dirty => {}
                }
            }
        } else {
            transport.await
        };
        // A decision is no answer that anybody reads; both streaming prose replies and structured
        // village Director replies complete the partner answer.
        let is_reply = invocation.identity().operation
            == crate::conversations::execution::prose::operation_contract();
        if (stream_preview || is_reply) && request.decisions.is_none() {
            reached(Stage::Answered);
        }
        if outcome.capture_failure.is_some() {
            return Err(AppError::new(
                ErrorCode::Storage,
                "Provider evidence could not be captured.",
            ));
        }
        // A confirmed item remains useful even if the enclosing stream failed;
        // graph_request has already retained both observations in arrival order.
        let completion = match outcome.item {
            Some(item) => item?,
            None => {
                outcome.transport?;
                return Err(AppError::new(
                    ErrorCode::UnknownOutcome,
                    "Provider returned no confirmed result. No automatic retry was made.",
                ));
            }
        };
        invocation
            .provisional_text(&completion.text)
            .map_err(graph_runtime::error)?;
        Ok(completion)
    }
    .await;
    result.map_err(|error| {
        state.servers.forget();
        let mut private: Vec<&str> = private_content.iter().map(String::as_str).collect();
        private.push(&key);
        // Includes failures before HTTP; no requested model is invented if the
        // producer could not be read/authorized in the first place.
        let mut evidence =
            graph_evidence::failure(&error, model.as_deref().unwrap_or_default(), &private);
        evidence.requested_model = model;
        invocation.observe(evidence).err().unwrap_or_else(fault)
    })
}

const SCHEDULE_BATCH_YIELD: usize = 16;
const PROVISIONAL_FLUSH_INTERVAL: Duration = Duration::from_millis(80);

fn finish_claim(
    state: &Arc<Application>,
    session: &str,
    conversation: &str,
    run: &str,
    report: graph::InvocationReport,
) {
    let result = state.lock().and_then(|mut guard| {
        let store: &mut Store = &mut guard;
        if store.session_id != session {
            return Ok(());
        }
        if !store.connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM conversations WHERE id=?1)",
            [conversation],
            |r| r.get::<_, bool>(0),
        )? {
            return Ok(()); // The learner deleted the owning conversation.
        }
        store
            .graph_runtime
            .finish(&mut store.connection, conversation, run, report.clone())
    });
    if let Err(error) = result {
        state
            .graph_reports
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
            .push(report);
        state.stop(error);
    }
}

pub(super) async fn schedule(state: &Arc<Application>, client: &reqwest::Client) -> Result<()> {
    // Drain ready work without a node-count quota. Claim ready siblings together
    // so parallel branches of one turn launch without lock-contention stagger,
    // executing fast local hops directly so downstream provider work launches immediately.
    while schedule_batch(state, client).await? {
        tokio::task::yield_now().await;
    }
    Ok(())
}

async fn schedule_batch(state: &Arc<Application>, client: &reqwest::Client) -> Result<bool> {
    let mut local_ready = Vec::new();
    let mut provider_ready = Vec::new();
    let mut more = false;
    {
        let mut guard = state.lock()?;
        let store: &mut Store = &mut guard;
        let mut permit = state.admission.try_chat();
        let before = super::workspace_version::Version::of(store);
        if state
            .scheduler_idle
            .lock()
            .map_err(|_| internal())?
            .matches(&before, permit.is_some())
        {
            return Ok(false);
        }
        super::graph_speech::bind(state, store, client);
        let text_state = Arc::downgrade(state);
        let evidence_state = Arc::downgrade(state);
        let text_client = client.clone();
        store.graph_runtime.partner.bind(
            Arc::new(move |context| {
                let state = text_state.upgrade();
                let client = text_client.clone();
                Box::pin(
                    async move { provide_text(state.ok_or_else(fault)?, client, context).await },
                )
            }),
            Arc::new(move |context, source| {
                let state = evidence_state.upgrade();
                Box::pin(async move {
                    let result = (|| -> Result<_> {
                        let state = state.ok_or_else(|| {
                            AppError::new(ErrorCode::Conflict, "Workspace is unavailable.")
                        })?;
                        let store = state.lock()?;
                        store.graph_runtime.available_evidence(
                            &store.connection,
                            context.identity(),
                            &source,
                        )
                    })();
                    result.map_err(|cause| {
                        context
                            .observe(graph_evidence::failure(&cause, "local", &[&source.text]))
                            .err()
                            .unwrap_or_else(fault)
                    })
                })
            }),
        );
        let weak = Arc::downgrade(state);
        let client = client.clone();
        store
            .graph_runtime
            .bind_provider(Arc::new(move |context, request| {
                let state = weak.upgrade();
                let client = client.clone();
                Box::pin(async move {
                    provide(state.ok_or_else(fault)?, client, context, request).await
                })
            }));
        let session = store.session_id.clone();
        super::speech_reads::tell_answers(state, store);
        loop {
            let pass_before = super::workspace_version::Version::of(store);
            let claim = store.graph_runtime.next(
                &mut store.connection,
                permit.is_some(),
                &store.config,
                &store.session_id,
            )?;
            let Some(claim) = claim else {
                if local_ready.is_empty() && provider_ready.is_empty() {
                    state
                        .scheduler_idle
                        .lock()
                        .map_err(|_| internal())?
                        .observe(
                            pass_before,
                            super::workspace_version::Version::of(store),
                            permit.is_some(),
                            false,
                        );
                }
                break;
            };
            if claim.resource == graph::Resource::Local {
                local_ready.push((claim, session.clone()));
            } else {
                if let Some(identity) = claim.invocation.identity() {
                    state.timings.belongs(identity.clone(), &claim.run);
                    if let Ok(prepared) = store
                        .graph_runtime
                        .authorize_text(&store.connection, &identity)
                    {
                        state.handed_over.give(identity, prepared);
                    }
                }
                // Somebody waits to read or to hear this. It is on its way before anything else is looked at.
                let urgent = claim.urgent;
                provider_ready.push((claim, permit.take(), session.clone()));
                if urgent {
                    more = true;
                    break;
                }
            }
            if local_ready.len() + provider_ready.len() >= SCHEDULE_BATCH_YIELD {
                more = true;
                break;
            }
            if permit.is_none() {
                permit = state.admission.try_chat();
            }
        }
    }
    // Launch provider tasks first so network I/O begins immediately.
    for (claim, permit, session) in provider_ready {
        let state = state.clone();
        tauri::async_runtime::spawn(async move {
            let graph_runtime::Claim {
                conversation,
                run,
                invocation,
                ..
            } = claim;
            let report = invocation
                .execute_with_provisional(
                    graph::EvidenceLimits {
                        observations: 64,
                        bytes: 512 * 1024,
                    },
                    graph::ProvisionalLimits { bytes: 512 * 1024 },
                )
                .await;
            finish_claim(&state, &session, &conversation, &run, report);
            drop(permit);
            state.scheduler_wake.notify_waiters();
            state.conversation_changed.notify_waiters();
        });
    }
    // Execute fast local hops inline (outside the store lock) so downstream
    // nodes such as `reply` after `context` and `speech/synthesize` after
    // `reply_source` + `speech/lookup` unlock in the same scheduler pass.
    let ran_local = !local_ready.is_empty();
    for (claim, session) in local_ready {
        let graph_runtime::Claim {
            conversation,
            run,
            invocation,
            ..
        } = claim;
        let report = invocation
            .execute_with_provisional(
                graph::EvidenceLimits {
                    observations: 64,
                    bytes: 512 * 1024,
                },
                graph::ProvisionalLimits { bytes: 512 * 1024 },
            )
            .await;
        finish_claim(state, &session, &conversation, &run, report);
    }
    if ran_local {
        state.conversation_changed.notify_waiters();
    }
    Ok(more || ran_local)
}

#[cfg(test)]
#[path = "tests/native_partner.rs"]
mod tests;
