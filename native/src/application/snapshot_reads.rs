//! The overview of the workspace, which every part of the screen asks for after every change.
use super::{workspace_version::Version, *};

/// The last one, as it was sent.
#[derive(Default)]
pub(super) struct Cache(Option<(Version, Arc<str>)>);

impl Application {
    pub(super) fn read_snapshot(&self) -> Result<Arc<str>> {
        let version = self.version()?;
        if let Some((known, snapshot)) = &self.snapshots.lock().map_err(|_| internal())?.0
            && *known == version
        {
            return Ok(snapshot.clone());
        }
        let snapshot: Arc<str> =
            self.read(|store| Ok(serde_json::to_string(&store.snapshot()?)?.into()))?;
        // Whatever has been written meanwhile may be in it already, which is no harm: it is read again then.
        if self.version()? == version {
            self.snapshots.lock().map_err(|_| internal())?.0 = Some((version, snapshot.clone()));
        }
        Ok(snapshot)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_overview_is_read_once_for_each_change() {
        let directory = tempfile::tempdir().unwrap();
        let state = Application::recording_fixture(&directory.path().join("workspace.sqlite3"));
        let first = state.read_snapshot().unwrap();
        assert!(Arc::ptr_eq(&first, &state.read_snapshot().unwrap()));
        let whole = serde_json::to_string(&state.lock().unwrap().snapshot().unwrap()).unwrap();
        assert_eq!(*first, *whole);
        state
            .lock()
            .unwrap()
            .connection
            .execute("UPDATE metadata SET revision=revision+1", [])
            .unwrap();
        let next = state.read_snapshot().unwrap();
        let next: serde_json::Value = serde_json::from_str(&next).unwrap();
        let first: serde_json::Value = serde_json::from_str(&first).unwrap();
        assert_eq!(
            next["revision"].as_i64().unwrap(),
            first["revision"].as_i64().unwrap() + 1
        );
    }
}
