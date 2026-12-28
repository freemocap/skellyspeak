use super::super::{context, partner_graph};
use super::*;

pub enum Admission {
    Coach,
    Partner(context::Kind),
}

impl Runtime {
    /// Consumes the command transaction only after its finalized inputs and
    /// action receipt have been staged. Native Begin is its single commit.
    pub fn admit(&mut self, tx: Transaction<'_>, turn: &str, admission: Admission) -> Result<()> {
        let (conversation,raw,install):(String,String,String)=tx.query_row(
            "SELECT t.conversation_id,t.context,m.id FROM turns t CROSS JOIN learner m WHERE t.id=?1",
            [turn],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
        let captured: serde_json::Value = serde_json::from_str(&raw)?;
        let (graph, inputs, policy, channel) = match admission {
            Admission::Coach => (
                self.graph.clone(),
                coach_graph::capture(
                    serde_json::from_value(captured["messages"].clone())?,
                    serde_json::from_value(captured["sourceIds"].clone())?,
                    &serde_json::from_value(captured["target"].clone())?,
                    &install,
                )
                .map_err(error)?,
                BTreeMap::new(),
                "coach",
            ),
            Admission::Partner(kind) => {
                let learner = if kind.is_reply() {
                    Some(tx.query_row(
                        "SELECT id,text FROM messages WHERE turn_id=?1 AND role='user'",
                        [turn],
                        |r| {
                            Ok(crate::language::source_graph::SourceText {
                                id: r.get(0)?,
                                text: r.get(1)?,
                            })
                        },
                    )?)
                } else {
                    None
                };
                let graph = match kind {
                    context::Kind::Reply => &self.partner.reply,
                    context::Kind::HeardReply => &self.partner.heard_reply,
                    context::Kind::WrittenOpening => &self.partner.written_opening,
                    context::Kind::Opening | context::Kind::SeededOpening => &self.partner.opening,
                }
                .clone();
                let inputs = partner_graph::captured_turn::inputs(
                    kind,
                    &captured,
                    learner,
                    uuid::Uuid::new_v4().to_string(),
                    install,
                )
                .map_err(error)?;
                let policy =
                    partner_graph::captured_turn::policy(kind, &captured).map_err(error)?;
                (
                    graph,
                    inputs,
                    policy,
                    if kind.is_reply() {
                        "persona_reply"
                    } else {
                        "persona_opening"
                    },
                )
            }
        };
        super::super::admit_network_work(&tx, self, budget::initial(graph.artifact(), &policy)?)?;
        let begin = Event::Begin {
            run: turn.into(),
            artifact: graph.identity().into(),
            inputs,
            scope: format!("{channel}-turn:{turn}"),
            policy,
        };
        let catalog = if channel == "coach" {
            self.catalog.clone()
        } else {
            graph_store::catalog_id([graph.identity()]).map_err(error)?
        };
        let (existing, partition) = self.place(&tx, &conversation, &catalog)?;
        let mut domain_error = None;
        let callback = |db: &Connection, request: &CommitRequest<'_>| {
            let staged = (|| -> Result<()> {
                let CommitIntent::Begin { authority, .. } = &request.intent else {
                    return Err(AppError::new(
                        ErrorCode::Internal,
                        "Expected graph admission.",
                    ));
                };
                db.execute(
                    "INSERT INTO turn_execution_owners VALUES(?1,'graph',?5,?2,?3,?4)",
                    params![
                        turn,
                        request.next.stamp().engine,
                        authority.run,
                        authority.artifact,
                        channel
                    ],
                )?;
                graph_publication::declare_reply(
                    db,
                    request,
                    coach_graph::REPLY,
                    coach_graph::TEXT,
                )?;
                Ok(())
            })();
            staged.map_err(|cause| {
                domain_error = Some(cause);
                Fault {
                    code: "graph_admission_rejected".into(),
                    path: "owner".into(),
                }
            })
        };
        let mut adapter =
            TransactionStore::new(tx, partition.clone(), limits().checkpoint.bytes, callback);
        let result = if let Some(id) = existing {
            self.engines
                .get_mut(&id)
                .ok_or_else(|| Fault {
                    code: "graph_engine_unavailable".into(),
                    path: "engine".into(),
                })
                .and_then(|engine| engine.apply(begin, &mut adapter))
                .map(|_| ())
        } else {
            DurableEngine::create_with_run([graph], limits(), begin, &mut adapter).map(|engine| {
                self.install(partition, engine);
            })
        };
        drop(adapter);
        result.map_err(|fault| domain_error.unwrap_or_else(|| error(fault)))
    }

    pub fn recover(&mut self, db: &mut Connection) -> Result<()> {
        let partitions = db
            .prepare("SELECT conversation_id,catalog FROM graph_engines ORDER BY rowid")?
            .query_map([], |r| {
                Ok(Partition {
                    owner: crate::ai::graph_store::Owner::Conversation(r.get(0)?),
                    catalog: r.get(1)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for (partition, engine) in self.replay_side_by_side(db, partitions)? {
            let conversation = partition.owner.key().to_owned();
            let callback = |db: &Connection, _: &CommitRequest<'_>| {
                db.execute("UPDATE turns SET paused=1 WHERE id IN (SELECT turn_id FROM turn_execution_owners WHERE executor='graph' AND engine_id IN (SELECT id FROM graph_engines WHERE conversation_id=?1 AND catalog=?2))",params![conversation, partition.catalog])
                    .map(|_|()).map_err(|_|Fault{code:"graph_recovery_failed".into(),path:"owner".into()})
            };
            let mut adapter = TransactionStore::new(
                db.transaction()?,
                partition.clone(),
                limits().checkpoint.bytes,
                callback,
            );
            let engine = engine.settled(&mut adapter).map_err(error)?;
            drop(adapter);
            let runs = db
                .prepare("SELECT run_id FROM graph_conversation_runs WHERE engine_id=?1")?
                .query_map([&engine.stamp().engine], |r| r.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            for run in runs {
                if status::partner(db, &engine, &run)? {
                    continue;
                }
                let view = engine.inspect(&run).map_err(error)?;
                let state = if view
                    .nodes
                    .values()
                    .any(|s| matches!(s, Disposition::Unknown))
                {
                    Some("unknown")
                } else if view
                    .nodes
                    .values()
                    .any(|s| matches!(s, Disposition::Failed))
                {
                    Some("failed")
                } else {
                    None
                };
                if let Some(state) = state {
                    db.execute("UPDATE turns SET state=?2 WHERE id=?1 AND state IN ('pending','assisting')",params![run,state])?;
                }
            }
            self.install(partition, engine);
        }
        Ok(())
    }

    /// Every engine is replayed from its beginning and compared with its records. One after the other that took
    /// longer than everything else at the start together, and none of them has to do with another.
    fn replay_side_by_side(
        &self,
        db: &Connection,
        partitions: Vec<Partition>,
    ) -> Result<Vec<(Partition, DurableEngine)>> {
        let hands = std::thread::available_parallelism()
            .map_or(2, |count| count.get())
            .clamp(1, 8);
        // As many as there are hands wait in memory, and no more.
        let (give, take) = std::sync::mpsc::sync_channel::<(
            usize,
            Vec<Arc<Executable>>,
            graph_store::DetachedEngine,
        )>(hands);
        let take = std::sync::Mutex::new(take);
        let failed = std::sync::atomic::AtomicBool::new(false);
        let mut replayed = std::thread::scope(|scope| -> Result<Vec<(usize, DurableEngine)>> {
            let workers: Vec<_> = (0..hands)
                .map(|_| {
                    scope.spawn(|| -> Result<Vec<(usize, DurableEngine)>> {
                        let mut done = Vec::new();
                        loop {
                            let next = take
                                .lock()
                                .unwrap_or_else(|poison| poison.into_inner())
                                .recv();
                            let Ok((index, graphs, mut stored)) = next else {
                                return Ok(done);
                            };
                            if failed.load(std::sync::atomic::Ordering::Relaxed) {
                                continue;
                            }
                            let engine =
                                stored
                                    .checkpoint(limits().checkpoint)
                                    .and_then(|checkpoint| {
                                        DurableEngine::replayed(
                                            checkpoint,
                                            graphs,
                                            limits(),
                                            &mut stored,
                                        )
                                    });
                            match engine {
                                Ok(engine) => done.push((index, engine)),
                                Err(fault) => {
                                    // The others go on taking, so that nobody waits to give.
                                    failed.store(true, std::sync::atomic::Ordering::Relaxed);
                                    while take
                                        .lock()
                                        .unwrap_or_else(|poison| poison.into_inner())
                                        .recv()
                                        .is_ok()
                                    {}
                                    return Err(error(fault));
                                }
                            }
                        }
                    })
                })
                .collect();
            let read = (|| -> Result<()> {
                let tx = db.unchecked_transaction()?;
                for (index, partition) in partitions.iter().enumerate() {
                    // Retained inspection does not require executable capabilities.
                    let Some(graphs) = self.graphs(&partition.catalog).cloned() else {
                        continue;
                    };
                    let stored = graph_store::DetachedHistory::capture(
                        &tx,
                        partition,
                        limits().checkpoint.bytes,
                        limits().history,
                    )
                    .and_then(|history| history.with_records(&tx, partition))
                    .map_err(error)?;
                    if give.send((index, graphs, stored)).is_err() {
                        break;
                    }
                }
                Ok(())
            })();
            drop(give);
            let mut done = Vec::new();
            for worker in workers {
                let part = worker.join().map_err(|_| {
                    AppError::new(ErrorCode::Internal, "Graph recovery stopped unexpectedly.")
                })?;
                done.extend(part?);
            }
            read?;
            Ok(done)
        })?;
        replayed.sort_by_key(|(index, _)| *index);
        let mut partitions: Vec<_> = partitions.into_iter().map(Some).collect();
        Ok(replayed
            .into_iter()
            .filter_map(|(index, engine)| Some((partitions[index].take()?, engine)))
            .collect())
    }
}
