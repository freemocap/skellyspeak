//! Whoever only looks at the workspace has a connection of their own, beside whatever is being written, and sees
//! everything that had been written when they began.
use super::*;
use std::sync::{PoisonError, RwLock};

/// As many are kept as look at the same time now and then.
const KEPT: usize = 3;

#[derive(Default)]
pub(super) struct Readers {
    idle: Mutex<Vec<Store>>,
    settler: Mutex<Option<crate::storage::store::log::Settler>>,
    tidy: Mutex<crate::ai::results::tidy::Tidy>,
    /// Held by whoever reads. Before the workspace is deleted everybody has to be gone.
    open: RwLock<()>,
}

impl Application {
    #[track_caller]
    pub(crate) fn read<T>(&self, work: impl FnOnce(&Store) -> Result<T>) -> Result<T> {
        let _open = self
            .readers
            .open
            .read()
            .unwrap_or_else(PoisonError::into_inner);
        self.available()?;
        let idle = || {
            self.readers
                .idle
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
        };
        let known = idle().pop();
        let store = match known {
            Some(store) => store,
            None => self.lock()?.reader()?,
        };
        store.connection.execute_batch("BEGIN")?;
        let result = work(&store);
        if store.connection.execute_batch("COMMIT").is_ok() {
            let mut idle = idle();
            if idle.len() < KEPT {
                idle.push(store);
            }
        }
        result
    }

    /// First somebody has the workspace to themselves, as shortly as they can. Whatever takes longer is read
    /// afterwards beside whoever writes, and is of the very same moment. Nothing, if the first look says so.
    #[track_caller]
    pub(crate) fn read_beside<A, T>(
        &self,
        first: impl FnOnce(&Store) -> Result<Option<A>>,
        then: impl FnOnce(&mut Store, A) -> Result<T>,
    ) -> Result<Option<T>> {
        let _open = self
            .readers
            .open
            .read()
            .unwrap_or_else(PoisonError::into_inner);
        self.available()?;
        let idle = || {
            self.readers
                .idle
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
        };
        let known = idle().pop();
        let mut reader = match known {
            Some(reader) => reader,
            None => self.lock()?.reader()?,
        };
        let found = {
            let store = self.lock()?;
            let found = first(&store)?;
            if found.is_some() {
                // What it sees from here on is settled with the first thing that it reads.
                reader.connection.execute_batch("BEGIN")?;
                let settle = "SELECT revision FROM metadata";
                let _: i32 = reader.connection.query_row(settle, [], |r| r.get(0))?;
            }
            found
        };
        let result = found.map(|found| then(&mut reader, found));
        if reader.connection.is_autocommit() || reader.connection.execute_batch("COMMIT").is_ok() {
            let mut idle = idle();
            if idle.len() < KEPT {
                idle.push(reader);
            }
        }
        result.transpose()
    }

    /// Whoever would read next.
    #[cfg(test)]
    pub(super) fn with_reader(&self, work: impl FnOnce(&Store)) {
        let mut idle = self.readers.idle.lock().unwrap();
        if idle.is_empty() {
            idle.push(self.lock().unwrap().reader().unwrap());
        }
        idle.truncate(1);
        work(&idle[0]);
    }

    /// Waits until nobody reads any more, and closes every connection there is for it. Whoever comes later is
    /// turned away, because the workspace is not available then.
    pub(crate) fn close_readers(&self) {
        let _open = self
            .readers
            .open
            .write()
            .unwrap_or_else(PoisonError::into_inner);
        self.readers
            .idle
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clear();
        *self
            .readers
            .settler
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = None;
    }

    /// Holds exclusive access across readers and the write store so the active
    /// workspace can be swapped or closed without racing any concurrent read.
    pub(crate) fn with_readers_closed<T>(
        &self,
        work: impl FnOnce(&mut Option<Store>) -> Result<T>,
    ) -> Result<T> {
        let _open = self
            .readers
            .open
            .write()
            .unwrap_or_else(PoisonError::into_inner);
        self.readers
            .idle
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clear();
        *self
            .readers
            .settler
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = None;
        let mut stores = self
            .store
            .lock()
            .map_err(|_| crate::diagnostics::failures::poisoned(internal()))?;
        work(&mut stores)
    }

    /// One step of tidying up. Returns whether there is more of it.
    pub(super) fn tidy_a_little(&self) -> Result<bool> {
        let Ok(mut tidy) = self.readers.tidy.try_lock() else {
            return Ok(false);
        };
        tidy.step(&self.lock()?.connection)
    }

    /// What has been written goes from the log into the file. Nobody waits for that, and whoever is busy with
    /// it already is enough.
    pub(super) fn settle_log(&self, quiet: bool) -> Result<bool> {
        let _open = self
            .readers
            .open
            .read()
            .unwrap_or_else(PoisonError::into_inner);
        let changes = self.version()?.changes;
        let Ok(mut settler) = self.readers.settler.try_lock() else {
            return Ok(false);
        };
        if settler.is_none() {
            *settler = crate::storage::store::log::Settler::of(&*self.lock()?);
        }
        match settler.as_mut() {
            Some(settler) => settler.settle(changes, quiet),
            None => Ok(false),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whoever_reads_does_not_wait_for_whoever_writes_and_is_gone_before_a_reset() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(store::WORKSPACE_FILE);
        let state = Application::recording_fixture(&path);
        let revision = |store: &Store| Ok(store.snapshot()?.revision);
        let before = state.read(revision).unwrap();
        {
            let mut writes = state.lock().unwrap();
            let change = writes.connection.transaction().unwrap();
            change
                .execute("UPDATE metadata SET revision=revision+1", [])
                .unwrap();
            // The change is not finished, and somebody holds the workspace.
            assert_eq!(state.read(revision).unwrap(), before);
            change.commit().unwrap();
        }
        assert_eq!(state.read(revision).unwrap(), before + 1);
        state.stop(internal());
        state.close_readers();
        assert!(state.read(revision).is_err());
        drop(state);
        std::fs::remove_file(&path).unwrap();
    }
}
