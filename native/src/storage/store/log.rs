//! How the workspace is written. A change is appended to a log beside the file, which takes a fraction of the time
//! that rewriting the file in place took, and whoever only reads never waits for whoever writes. Between times the
//! log is brought into the file, on a connection of its own, so that nobody waits for the disk.
use super::*;
use rusqlite::OpenFlags;

/// The log is brought in once it has this many bytes, or once nothing has happened for a while.
const LONG: u64 = 4 * 1024 * 1024;

/// While something is going on, not more often than this. The disk has enough to do then.
const PAUSE: std::time::Duration = std::time::Duration::from_secs(5);

/// If nobody has brought it in by then, the next change does. In pages of 4 KB.
const TOO_LONG: i32 = 16 * 1024;

pub(super) fn remember_more(connection: &Connection) -> Result<()> {
    // In KB. The default is 2 MB, for a file of 100 MB and more.
    connection.pragma_update(None, "cache_size", -16 * 1024)?;
    connection.pragma_update(None, "temp_store", "MEMORY")?;
    connection.set_prepared_statement_cache_capacity(192);
    Ok(())
}

pub(super) fn write_ahead(connection: &Connection) -> Result<()> {
    let mode: String =
        connection.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get(0))?;
    if mode != "wal" {
        // A file system without shared memory. Everything works the way it did, only slower.
        return Ok(());
    }
    // Nothing is lost when the app is closed or crashes. If the power fails, what has been written since the
    // log was last brought in can be missing; that is a few seconds.
    connection.pragma_update(None, "synchronous", "NORMAL")?;
    connection.pragma_update(None, "wal_autocheckpoint", TOO_LONG)?;
    connection.pragma_update(None, "journal_size_limit", LONG as i64)?;
    Ok(())
}

/// Brings the log into the file, without keeping anybody from reading or writing.
pub(crate) struct Settler {
    path: std::path::PathBuf,
    connection: Option<Connection>,
    settled: u64,
    at: std::time::Instant,
}

impl Settler {
    pub(crate) fn of(store: &Store) -> Option<Self> {
        Some(Self {
            path: store.connection.path()?.into(),
            connection: None,
            settled: 0,
            at: std::time::Instant::now(),
        })
    }

    fn length(&self) -> u64 {
        let mut log = self.path.as_os_str().to_owned();
        log.push("-wal");
        std::fs::metadata(log).map_or(0, |file| file.len())
    }

    /// `quiet` when nothing is going on. Returns whether there was anything to do.
    pub(crate) fn settle(&mut self, changes: u64, quiet: bool) -> Result<bool> {
        let pressing = || self.at.elapsed() >= PAUSE && self.length() >= LONG;
        if changes == self.settled || !(quiet || pressing()) {
            return Ok(false);
        }
        if self.connection.is_none() {
            let connection =
                Connection::open_with_flags(&self.path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
            connection.busy_timeout(std::time::Duration::from_millis(50))?;
            connection.pragma_update(None, "synchronous", "NORMAL")?;
            self.connection = Some(connection);
        }
        let connection = self.connection.as_ref().expect("opened above");
        connection.query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |_| Ok(()))?;
        self.settled = changes;
        self.at = std::time::Instant::now();
        Ok(true)
    }
}

impl Store {
    /// Looks through every page and every reference of a workspace that was too large to do that at the start.
    pub(crate) fn check_whole(&self) -> Result<()> {
        validate_database(&self.connection)
    }

    /// The same workspace for whoever only reads. It sees what had been written when it began to read.
    pub(crate) fn reader(&self) -> Result<Self> {
        let path = self
            .connection
            .path()
            .ok_or_else(|| AppError::new(ErrorCode::Storage, "The workspace has no file."))?;
        let connection = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        connection.busy_timeout(std::time::Duration::from_secs(3))?;
        connection.pragma_update(None, "cache_size", -4 * 1024)?;
        connection.pragma_update(None, "temp_store", "MEMORY")?;
        connection.set_prepared_statement_cache_capacity(64);
        Ok(Self {
            workspace_graphs: Default::default(),
            graph_runtime: crate::conversations::execution::graph_runtime::Runtime::new()?,
            config: self.config.clone(),
            connection,
            session_id: self.session_id.clone(),
            audio_analysis: self.audio_analysis.clone(),
            credential_writes: Default::default(),
            credential_index: self.credential_index.clone(),
            drill_audio: self.drill_audio.clone(),
            ownership: self.ownership.clone(),
            unchecked: false,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reader_sees_what_has_been_written_and_never_waits_for_a_change() {
        let directory = tempfile::tempdir().unwrap();
        let mut store = Store::open(&directory.path().join(WORKSPACE_FILE)).unwrap();
        let mode: String = store
            .connection
            .pragma_query_value(None, "journal_mode", |r| r.get(0))
            .unwrap();
        assert_eq!(mode, "wal");
        let reader = store.reader().unwrap();
        let before = reader.snapshot().unwrap().revision;
        let change = store.connection.transaction().unwrap();
        change
            .execute("UPDATE metadata SET revision=revision+1", [])
            .unwrap();
        assert_eq!(reader.snapshot().unwrap().revision, before);
        change.commit().unwrap();
        assert_eq!(reader.snapshot().unwrap().revision, before + 1);
        let refused = reader
            .connection
            .execute("UPDATE metadata SET revision=0", []);
        assert!(refused.is_err());
    }

    #[test]
    fn the_log_is_brought_in_when_nothing_is_going_on_and_nothing_is_lost() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(WORKSPACE_FILE);
        let store = Store::open(&path).unwrap();
        let mut settler = Settler::of(&store).unwrap();
        store
            .connection
            .execute("UPDATE metadata SET revision=41", [])
            .unwrap();
        let changes = store.connection.total_changes();
        assert!(!settler.settle(changes, false).unwrap());
        assert!(settler.settle(changes, true).unwrap());
        assert!(!settler.settle(changes, true).unwrap());
        drop(settler);
        drop(store);
        assert!(
            !path
                .with_file_name(format!("{WORKSPACE_FILE}-wal"))
                .exists()
        );
        let store = Store::open(&path).unwrap();
        assert_eq!(store.snapshot().unwrap().revision, 41);
    }
}
