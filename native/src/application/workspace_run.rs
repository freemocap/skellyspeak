//! Runs a graph of the workspace from beginning to end, for a part of the app that needs what comes of it and has nothing to
//! show meanwhile. Whoever asks owns the request; the engine keeps what was sent and what came back.
use super::*;
use crate::ai::graph::*;
use crate::ai::transport::graph_identity;
use crate::ai::workspace_graph::{Progress, error};
use crate::model::Result;
use std::future::Future;
use std::pin::Pin;

type Provider = Arc<
    dyn Fn(
            InvocationContext,
        )
            -> Pin<Box<dyn Future<Output = crate::ai::graph::Result<provider::Completion>> + Send>>
        + Send
        + Sync,
>;

/// How often it is looked whether something has gone on.
const LOOK: Duration = Duration::from_millis(10);

/// What the steps of a graph reach their models with.
pub(crate) fn provider(state: &Arc<Application>) -> Provider {
    let weak = Arc::downgrade(state);
    Arc::new(move |invocation| {
        let state = weak.upgrade();
        Box::pin(async move {
            let gone = || Fault {
                code: "workspace_owner_unavailable".into(),
                path: "owner".into(),
            };
            workspace_text::provide(state.ok_or_else(gone)?, invocation).await
        })
    })
}

/// Runs `graph` for a request, and returns what comes out of it. `kind` is what the statistics call it.
pub(crate) async fn finish(
    state: &Arc<Application>,
    request: generation::Request,
    graph: Executable,
    inputs: Values,
    context: serde_json::Value,
) -> Result<Values> {
    let nodes: Vec<String> = graph.artifact().definition.nodes.keys().cloned().collect();
    let kind = request.kind;
    let request = state.generations.insert(request)?;
    let _run = state.generations.claim_for(&request.id, kind)?;
    let outcome = run(state, &request, graph, inputs, context, &nodes).await;
    if outcome.is_err() {
        let mut guard = state.lock()?;
        if guard.learner_id()? == request.install_id {
            let store: &mut Store = &mut guard;
            store
                .workspace_graphs
                .cancel_run(&mut store.connection, &request.id)
                .map_err(error)?;
        }
    }
    outcome
}

async fn run(
    state: &Arc<Application>,
    request: &generation::Request,
    graph: Executable,
    inputs: Values,
    context: serde_json::Value,
    nodes: &[String],
) -> Result<Values> {
    let catalog = {
        let mut guard = state.lock()?;
        request.validate(&guard)?;
        let store: &mut Store = &mut guard;
        store
            .workspace_graphs
            .begin(
                &mut store.connection,
                &request.install_id,
                Arc::new(graph),
                &request.id,
                inputs,
                &request.id,
                request.kind,
                &context,
                |_, _| Ok(()),
            )
            .map_err(error)?
    };
    loop {
        let progress = step(state, request, &catalog)?;
        match progress {
            Progress::Waiting => tokio::time::sleep(LOOK).await,
            Progress::Invoke(invocation) => {
                let report = invocation
                    .execute(EvidenceLimits {
                        observations: 64,
                        bytes: 1024 * 1024,
                    })
                    .await;
                settle(state, request, &catalog, report)?;
            }
            Progress::Complete(values) => return Ok(values),
            Progress::Failed(cause) => return Err(failed(state, request, &catalog, nodes, cause)?),
            Progress::Unknown => {
                return Err(AppError::new(
                    ErrorCode::UnknownOutcome,
                    "Nobody knows what came of this request. It was not sent again.",
                ));
            }
            Progress::Cancelled => {
                return Err(AppError::new(ErrorCode::Conflict, "It was called off."));
            }
            Progress::Held => {
                return Err(AppError::new(
                    ErrorCode::AdmissionHeld,
                    "AI execution is paused.",
                ));
            }
        }
    }
}

/// The next thing that is to be done.
fn step(
    state: &Arc<Application>,
    request: &generation::Request,
    catalog: &str,
) -> Result<Progress> {
    let mut guard = state.lock()?;
    request.validate(&guard)?;
    let store: &mut Store = &mut guard;
    let mut domain = None;
    store
        .workspace_graphs
        .poll(
            &mut store.connection,
            catalog,
            &request.id,
            Capacity {
                local: usize::MAX,
                provider: admission::NETWORK_CAPACITY,
            },
            |db, event| {
                if matches!(event.intent, CommitIntent::Dispatch { .. }) {
                    graph_identity::bind_workspace(db, event).map_err(|cause| {
                        domain = Some(cause);
                        Fault {
                            code: "workspace_wire_identity_failed".into(),
                            path: "dispatch".into(),
                        }
                    })?;
                }
                Ok(())
            },
        )
        .map_err(|fault| domain.unwrap_or_else(|| error(fault)))
}

/// Keeps what came back, whatever it was.
fn settle(
    state: &Arc<Application>,
    request: &generation::Request,
    catalog: &str,
    report: InvocationReport,
) -> Result<()> {
    let mut guard = state.lock()?;
    if guard.learner_id()? != request.install_id {
        return Err(AppError::new(
            ErrorCode::SessionExpired,
            "Another workspace is open by now.",
        ));
    }
    let store: &mut Store = &mut guard;
    let seen = EvidenceSnapshot {
        identity: report.identity.clone(),
        observations: report.observations.clone(),
        evidence_failure: report.evidence_failure.clone(),
        provisional: report.provisional.clone(),
    };
    for event in [Event::Observe(seen), Event::SettleObserved(report)] {
        store
            .workspace_graphs
            .event(&mut store.connection, catalog, event, |_, _| Ok(()))
            .map_err(error)?;
    }
    Ok(())
}

/// What went wrong, as whoever answered has put it. A service that turns requests away is remembered for all of them.
fn failed(
    state: &Arc<Application>,
    request: &generation::Request,
    catalog: &str,
    nodes: &[String],
    cause: Fault,
) -> Result<AppError> {
    let mut store = state.lock()?;
    let evidence = nodes.iter().find_map(|node| {
        let graphs = &store.workspace_graphs;
        let (_, attempt, evidence) = graphs
            .result_record(&store.connection, catalog, &request.id, node)
            .ok()?;
        matches!(attempt.state, AttemptState::Failed(_)).then_some(evidence?)
    });
    let told = evidence.and_then(|evidence| {
        evidence.observations.into_iter().rev().find_map(|seen| {
            let code = serde_json::json!(seen.error_code?);
            let code = serde_json::from_value::<ErrorCode>(code).ok()?;
            let message = seen.redacted_reason?;
            let mut failure = AppError::new(code, message);
            if let Some(EvidenceValue::ClassifiedJson(transport)) = seen.additional.get("transport")
            {
                failure.refusal = transport
                    .get("refusal")
                    .and_then(|refusal| serde_json::from_value(refusal.clone()).ok());
            }
            Some(failure)
        })
    });
    let receipt = crate::ai::workspace_graph::receipt(&store.connection, &request.id)?;
    let failure = told
        .unwrap_or_else(|| error(cause))
        .with_diagnostics(serde_json::json!({ "sourceExecution": receipt }));
    let noted = generation::accept_completion(&mut store, request, &Err(failure.clone()));
    Ok(noted.err().unwrap_or(failure))
}
