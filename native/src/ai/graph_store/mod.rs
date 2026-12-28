//! SQLite persistence for native graphs. Owners provide authority/publication;
//! this module never decides readiness or constructs a second operation model.
use super::graph::*;
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use sha2::{Digest, Sha256};

mod detached;
pub(crate) mod packed;
mod reads;
pub use detached::{DetachedEngine, DetachedHistory};
#[cfg(test)]
mod tests;
pub use reads::{BorrowedReadStore, ReadStore};

#[derive(Clone)]
pub struct Partition {
    pub owner: Owner,
    pub catalog: String,
}

/// Product ownership selects storage, never execution semantics or topology.
#[derive(Clone)]
pub enum Owner {
    Conversation(String),
    Workspace(String),
}
impl Owner {
    pub fn key(&self) -> &str {
        match self {
            Self::Conversation(id) | Self::Workspace(id) => id,
        }
    }
}
impl Partition {
    /// Whether an engine with these artifacts belongs under this key.
    fn holds<'a>(&self, artifacts: impl IntoIterator<Item = &'a str>) -> Result<bool> {
        Ok(artifacts_of(&catalog_id(artifacts)?) == artifacts_of(&self.catalog))
    }
    fn engines(&self) -> &'static str {
        match self.owner {
            Owner::Conversation(_) => "graph_engines",
            Owner::Workspace(_) => "workspace_graph_engines",
        }
    }
    fn records(&self) -> &'static str {
        match self.owner {
            Owner::Conversation(_) => "graph_records",
            Owner::Workspace(_) => "workspace_graph_records",
        }
    }
    fn archives(&self) -> &'static str {
        match self.owner {
            Owner::Conversation(_) => "graph_archives",
            Owner::Workspace(_) => "workspace_graph_archives",
        }
    }
    fn owner_column(&self) -> &'static str {
        match self.owner {
            Owner::Conversation(_) => "conversation_id",
            Owner::Workspace(_) => "workspace_id",
        }
    }
}

/// How much may have happened in an engine before its history is put away. Every step writes down
/// everything since then, so this decides how long a step takes in a long conversation; a message with all its
/// help is about 200 KB. The limits of a checkpoint are far above that, for what a single step can bring.
const HISTORY_BYTES: usize = 256 * 1024;
const HISTORY_EVENTS: usize = 1024;

/// Whether it is time to put the history of this engine away.
pub fn history_is_due(engine: &DurableEngine) -> bool {
    let (bytes, events) = engine.checkpoint_usage();
    bytes > HISTORY_BYTES || events > HISTORY_EVENTS
}

/// What an engine knows of its runs is written down with every step, and it knows more with each of them. So from this
/// size on a new engine takes the next run, and begins with nothing to carry along.
const FULL_BYTES: usize = 160 * 1024;

pub fn is_full(engine: &DurableEngine) -> bool {
    engine.checkpoint_usage().0 > FULL_BYTES
}

/// How much of a key says which artifacts an engine holds. The rest is the end of their digest for the first engine, and
/// counts the ones after it.
const ARTIFACTS: usize = 56;

pub fn artifacts_of(key: &str) -> &str {
    key.get(..ARTIFACTS).unwrap_or(key)
}

/// The engine that was begun last for an owner and these artifacts, and its key.
pub fn newest(db: &Connection, owner: &Owner, catalog: &str) -> Result<Option<(String, String)>> {
    let partition = Partition {
        owner: owner.clone(),
        catalog: catalog.into(),
    };
    db.prepare_cached(&format!(
        "SELECT id,catalog FROM {} WHERE {}=?1 AND substr(catalog,1,{ARTIFACTS})=?2 ORDER BY rowid DESC LIMIT 1",
        partition.engines(),
        partition.owner_column()
    ))
    .map_err(|e| sql(e, "newest"))?
    .query_row(params![owner.key(), artifacts_of(catalog)], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })
    .optional()
    .map_err(|e| sql(e, "newest"))
}

/// The key for the engine that comes after all there are.
pub fn following(db: &Connection, owner: &Owner, catalog: &str) -> Result<String> {
    let partition = Partition {
        owner: owner.clone(),
        catalog: catalog.into(),
    };
    let known = |sql_text: &str, key: &str| -> Result<i64> {
        db.prepare_cached(&format!(
            "SELECT count(*) FROM {} WHERE {}=?1 AND {sql_text}=?2",
            partition.engines(),
            partition.owner_column()
        ))
        .map_err(|e| sql(e, "following"))?
        .query_row(params![owner.key(), key], |r| r.get(0))
        .map_err(|e| sql(e, "following"))
    };
    let artifacts = artifacts_of(catalog);
    let mut number = known(&format!("substr(catalog,1,{ARTIFACTS})"), artifacts)?;
    loop {
        let key = format!("{artifacts}{number:08x}");
        if known("catalog", &key)? == 0 {
            return Ok(key);
        }
        number += 1;
    }
}

/// Exact sorted artifact set, independent of registration order or app version.
pub fn catalog_id<'a>(artifacts: impl IntoIterator<Item = &'a str>) -> Result<String> {
    let mut ids: Vec<_> = artifacts.into_iter().collect();
    ids.sort_unstable();
    if ids.windows(2).any(|pair| pair[0] == pair[1]) {
        return Err(fault("duplicate_artifact", "catalog"));
    }
    let bytes = serde_json::to_vec(&ids).map_err(|_| fault("serialization", "catalog"))?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

/// Owns the command's real transaction. The owner callback checks current
/// authority and stages domain publication/revision in that transaction. It must
/// not commit, dispatch, perform external effects or acknowledge success itself.
/// Discard this adapter after an error, including pre-commit graph validation.
/// The caller holds workspace serialization through commit and host replacement.
/// The borrowed native request supplies the exact engine identity, including
/// first admission before that engine's row has been inserted.
pub struct TransactionStore<'a, F> {
    tx: Option<Transaction<'a>>,
    partition: Partition,
    record_bytes: usize,
    owner: F,
}

impl<'a, F> TransactionStore<'a, F> {
    pub fn new(tx: Transaction<'a>, partition: Partition, record_bytes: usize, owner: F) -> Self {
        Self {
            tx: Some(tx),
            partition,
            record_bytes,
            owner,
        }
    }

    fn db(&self) -> Result<&Connection> {
        self.tx
            .as_deref()
            .ok_or_else(|| fault("transaction_closed", "graph_store"))
    }
}

impl<F> RecordStore for TransactionStore<'_, F> {
    fn record_count(&mut self, expected: &Stamp) -> Result<usize> {
        reads::count(self.db()?, &self.partition, expected)
    }
    fn read_record(
        &mut self,
        expected: &Stamp,
        key: &RecordKey,
        max_bytes: usize,
    ) -> Result<Vec<u8>> {
        reads::record(self.db()?, &self.partition, expected, key, max_bytes)
    }
}
impl<F> HistoryStore for TransactionStore<'_, F> {
    fn read_archive(&mut self, expected: &Stamp, max_bytes: usize) -> Result<Vec<u8>> {
        reads::archive(self.db()?, &self.partition, expected, max_bytes)
    }
}

impl<F> CommitStore for TransactionStore<'_, F>
where
    F: FnMut(&Connection, &CommitRequest<'_>) -> Result<()>,
{
    fn commit(&mut self, request: CommitRequest<'_>) -> std::result::Result<(), CommitFailure> {
        let tx = self
            .tx
            .take()
            .ok_or_else(|| CommitFailure::Rejected(fault("transaction_closed", "graph_store")))?;
        let staged = (|| {
            let foreign_keys: bool = tx
                .pragma_query_value(None, "foreign_keys", |r| r.get(0))
                .map_err(|e| sql(e, "foreign_keys"))?;
            if !foreign_keys {
                return Err(fault("graph_storage_foreign_keys_required", "transaction"));
            }
            if !self.partition.holds(request.next.artifact_ids())? {
                return Err(fault("artifact_mismatch", "catalog"));
            }
            match request.expected {
                Some(expected) => {
                    reads::check_stamp(&tx, &self.partition, expected)?;
                    if request.next.stamp().engine != expected.engine {
                        return Err(fault("checkpoint_identity", "engine"));
                    }
                }
                None => {
                    if reads::stamp(&tx, &self.partition)?.is_some() {
                        return Err(fault("record_stamp", "create"));
                    }
                }
            }
            (self.owner)(&tx, &request)?;
            let stamp = encode(request.next.stamp(), "stamp")?;
            if request.expected.is_none() {
                tx.execute(
                    &format!(
                        "INSERT INTO {}(id,{},catalog,stamp,checkpoint) VALUES(?1,?2,?3,?4,?5)",
                        self.partition.engines(),
                        self.partition.owner_column()
                    ),
                    params![
                        request.next.stamp().engine,
                        self.partition.owner.key(),
                        self.partition.catalog,
                        stamp,
                        request.next.bytes()
                    ],
                )
                .map_err(|e| sql(e, "create"))?;
            } else {
                let changed = tx.execute(&format!("UPDATE {} SET stamp=?1,checkpoint=?2 WHERE id=?3 AND {}=?4 AND catalog=?5", self.partition.engines(), self.partition.owner_column()),
                    params![stamp, request.next.bytes(), request.next.stamp().engine, self.partition.owner.key(), self.partition.catalog])
                    .map_err(|e| sql(e, "checkpoint"))?;
                if changed != 1 {
                    return Err(fault("record_stamp", "checkpoint"));
                }
            }
            if let CommitIntent::Compact { archive } = request.intent {
                if request.expected != Some(archive.stamp())
                    || request.next.archive_parent() != Some(archive.stamp())
                {
                    return Err(fault("history_mismatch", "archive_parent"));
                }
                retain_archive(&tx, &self.partition, archive)?;
            }
            for row in request.records.iter() {
                let key = encode(row.key(), "record_key")?;
                let payload = packed::pack(&row.bytes(self.record_bytes)?);
                tx.execute(&format!("INSERT INTO {}(engine_id,key,payload) VALUES(?1,?2,?3) ON CONFLICT(engine_id,key) DO UPDATE SET payload=excluded.payload", self.partition.records()),
                    params![request.next.stamp().engine, key, payload]).map_err(|e| sql(e, "record_write"))?;
            }
            Ok(())
        })();
        if let Err(cause) = staged {
            return match tx.rollback() {
                Ok(()) => Err(CommitFailure::Rejected(cause)),
                Err(e) => Err(CommitFailure::Indeterminate(sql(e, "rollback"))),
            };
        }
        tx.commit()
            .map_err(|e| CommitFailure::Indeterminate(sql(e, "commit")))
    }
}

fn retain_archive(db: &Connection, partition: &Partition, archive: &Checkpoint) -> Result<()> {
    let stamp = encode(archive.stamp(), "archive_stamp")?;
    let existing: Option<String> = db
        .query_row(
            &format!(
                "SELECT stamp FROM {} WHERE engine_id=?1 AND checksum=?2",
                partition.archives()
            ),
            params![archive.stamp().engine, archive.stamp().checksum],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| sql(e, "archive_stamp"))?;
    if let Some(existing) = existing {
        let body = reads::blob(
            db,
            partition.archives(),
            "payload",
            "engine_id=?1 AND checksum=?2",
            &[&archive.stamp().engine, &archive.stamp().checksum],
            archive.bytes().len(),
        )?;
        if existing != stamp || body != archive.bytes() {
            return Err(fault("history_mismatch", "archive"));
        }
    } else {
        db.execute(
            &format!("INSERT INTO {} VALUES(?1,?2,?3,?4)", partition.archives()),
            params![
                archive.stamp().engine,
                archive.stamp().checksum,
                stamp,
                packed::pack(archive.bytes())
            ],
        )
        .map_err(|e| sql(e, "archive_write"))?;
    }
    Ok(())
}

fn encode(value: &impl serde::Serialize, path: &str) -> Result<String> {
    serde_json::to_string(value).map_err(|_| fault("serialization", path))
}
fn fault(code: &str, path: &str) -> Fault {
    Fault {
        code: code.into(),
        path: path.into(),
    }
}
pub(crate) fn sql(error: rusqlite::Error, stage: &str) -> Fault {
    // Retain bounded SQLite codes, never SQL text, source values or raw errors.
    let code = match error.sqlite_error() {
        Some(e) => format!(
            "graph_storage_sqlite_{}_{}",
            e.extended_code & 0xff,
            e.extended_code
        ),
        None => match error {
            rusqlite::Error::QueryReturnedNoRows => "graph_storage_missing_row".into(),
            rusqlite::Error::InvalidColumnType(index, _, actual) => {
                format!("graph_storage_column_type_{index}_{actual:?}")
            }
            rusqlite::Error::IntegralValueOutOfRange(index, _) => {
                format!("graph_storage_integer_range_{index}")
            }
            _ => "graph_storage_decode_details_omitted".into(),
        },
    };
    Fault {
        code,
        path: stage.into(),
    }
}
