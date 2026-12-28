use super::*;
use crate::storage::store::Store;
use serde_json::json;

fn echo() -> Arc<Executable> {
    let text = Contract::new("test/text", 1);
    let operation = Contract::new("test/echo", 1);
    let mut registry = Registry::default();
    registry.define_type(text.clone(), Shape::Text).unwrap();
    let ports = Ports::from([(
        "text".into(),
        Port {
            contract: text,
            optional: false,
        },
    )]);
    registry
        .register(
            Operation {
                contract: operation.clone(),
                implementation: "test/echo/1".into(),
                inputs: ports.clone(),
                outputs: ports.clone(),
                resource: Resource::Provider,
                reuse: Reuse::Exact,
            },
            Arc::new(|_, values| Box::pin(async move { Ok(values) })),
        )
        .unwrap();
    let contract = Contract::new("test/said", 1);
    Arc::new(single_operation(registry, contract, operation, ports.clone(), ports).unwrap())
}

/// Says something, as a recording does: `earlier` is the one that it is the same as.
async fn say(
    store: &mut Store,
    graph: &Arc<Executable>,
    run: &str,
    text: &str,
    earlier: &str,
) -> String {
    let learner = store.learner_id().unwrap();
    let (db, graphs) = (&mut store.connection, &mut store.workspace_graphs);
    let inputs = Values::from([("text".into(), json!(text))]);
    let nobody = |_: &Connection, _: &CommitRequest<'_>| Ok(());
    let catalog = graphs
        .begin(
            db,
            &learner,
            graph.clone(),
            run,
            inputs,
            earlier,
            "test",
            &json!({}),
            nobody,
        )
        .unwrap();
    let capacity = Capacity {
        local: 1,
        provider: 1,
    };
    loop {
        match graphs.poll(db, &catalog, run, capacity, nobody).unwrap() {
            Progress::Invoke(invocation) => {
                let limits = EvidenceLimits {
                    observations: 64,
                    bytes: 1024 * 1024,
                };
                let report = invocation.execute(limits).await;
                graphs
                    .event(db, &catalog, Event::SettleObserved(report), nobody)
                    .unwrap();
            }
            Progress::Complete(values) => {
                assert_eq!(values["text"], json!(text));
                return catalog;
            }
            // What is known already is taken over in the next round.
            Progress::Waiting => {}
            _ => panic!("{run} did not go through"),
        }
    }
}

fn engines(store: &Store) -> Vec<(i64, i64)> {
    store
        .connection
        .prepare("SELECT length(checkpoint),(SELECT count(*) FROM workspace_graph_runs WHERE engine_id=e.id) FROM workspace_graph_engines e ORDER BY rowid")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

/// An engine writes down what it knows with every step, and it knows more after each recording. With one for all of them
/// the four hundredth took three times as long as the first, and after 4,096 nobody could have said anything any more.
#[tokio::test]
async fn speaking_goes_on_and_stays_as_quick_after_many_recordings() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("workspace.sqlite3");
    let mut store = Store::open(&path).unwrap();
    let graph = echo();
    let runs: usize = std::env::var("RUNS").map_or(150, |runs| runs.parse().unwrap());
    let said = |number: usize| format!("take-{number} {}", "What somebody has said. ".repeat(60));
    let mut began = std::time::Instant::now();
    for number in 0..runs {
        let run = format!("take-{number}");
        say(&mut store, &graph, &run, &said(number), &run).await;
        if (number + 1) % 100 == 0 {
            println!("{} runs: {:?} for each", number + 1, began.elapsed() / 100);
            began = std::time::Instant::now();
        }
    }
    let before = engines(&store);
    println!("{} engines: {before:?}", before.len());
    assert!(before.len() > 2, "{before:?}");
    assert!(
        before.iter().all(|(bytes, _)| *bytes < 200 * 1024),
        "{before:?}"
    );
    assert_eq!(
        before.iter().map(|(_, runs)| runs).sum::<i64>(),
        runs as i64
    );
    // After a new start whatever was said before is still known, by the engine that has it, and is not asked for again.
    drop(store);
    let mut store = Store::open(&path).unwrap();
    let first = say(&mut store, &graph, "again", &said(3), "take-3").await;
    let (_, attempt, _) = store
        .workspace_graphs
        .result_record(&store.connection, &first, "again", "operation")
        .unwrap();
    assert_ne!(attempt.acquisition, Acquisition::Produced);
    let last = say(&mut store, &graph, "new", "Something else.", "new").await;
    assert_ne!(first, last);
    let after = engines(&store);
    assert_eq!(after.len(), before.len());
    assert_eq!(after[0].1, before[0].1 + 1);
}
