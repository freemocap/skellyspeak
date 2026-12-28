//! Workspace-lifetime reuse of read-only learner display projections.
use super::{workspace_version::Version, *};
use crate::learning::{effort, learner::progression};
use serde::Serialize;

#[derive(Default)]
pub(super) struct Cache {
    version: Option<Version>,
    values: super::response_cache::Cache,
}
impl Cache {
    fn observe(&mut self, version: &Version) {
        if self.version.as_ref() != Some(version) {
            self.values = Default::default();
            self.version = Some(version.clone());
        }
    }

    pub(super) fn navigation_committed(&mut self, before: &Version, after: &Version) {
        if self.version.as_ref() == Some(before) {
            self.version = Some(after.clone());
        }
    }
}

#[derive(Serialize)]
enum Selection<'a> {
    Evidence(&'a str),
    Totals,
    Effort(&'a str, Option<&'a str>),
}

impl Application {
    // Selection and result type are paired only by the three entry points below.
    // Execution and credit publication continue to use authoritative store reads.
    fn learning_read<T: Serialize>(
        &self,
        selection: Selection<'_>,
        read: impl FnOnce(&Store) -> Result<T>,
    ) -> Result<Encoded> {
        let key = serde_json::to_string(&selection)?;
        // Asking which change was the last does not wait for whoever is writing.
        let version = self.version()?;
        let cached = {
            let mut cache = self.learning_reads.lock().map_err(|_| internal())?;
            cache.observe(&version);
            cache.values.get(&key)
        };
        if let Some(bytes) = cached {
            return Encoded::known(&bytes);
        }
        let bytes = self.read(|store| Ok(serde_json::to_vec(&read(store)?)?))?;
        let encoded = Encoded::known(&bytes)?;
        // Whatever was written meanwhile may be in it already, which is no harm. An older state than this
        // version cannot be.
        if self.version()? == version {
            let mut cache = self.learning_reads.lock().map_err(|_| internal())?;
            cache.observe(&version);
            cache.values.insert(key, bytes);
        }
        Ok(encoded)
    }

    pub(crate) fn read_skill_evidence(&self, target: &str) -> Result<Encoded> {
        // Messages that are still being looked at are known where that happens. If one of them was finished in
        // between, the two do not go together, and everything is read there.
        let asked = std::cell::Cell::new(false);
        let version = self.version()?;
        let evidence = self.learning_read(Selection::Evidence(target), |store| {
            progression::snapshot_with(store, target, &|turn, source| {
                asked.set(true);
                let running = self.lock()?;
                running
                    .graph_runtime
                    .source_status(&running.connection, turn, source)
            })
        })?;
        if asked.get() && self.version()? != version {
            let store = self.lock()?;
            let evidence = progression::snapshot(&store, target)?;
            drop(store);
            return Encoded::known(&serde_json::to_vec(&evidence)?);
        }
        Ok(evidence)
    }

    pub(crate) fn read_language_totals(&self) -> Result<Encoded> {
        self.learning_read(Selection::Totals, progression::language_totals)
    }

    pub(crate) fn read_effort_progress(
        &self,
        target: &str,
        conversation: Option<&str>,
    ) -> Result<Encoded> {
        self.learning_read(Selection::Effort(target, conversation), |store| {
            store.config.language(target)?;
            effort::read_scoped(&store.connection, target, conversation)
        })
    }
}

/// An answer the way the screen gets it. It is written out once and not taken apart again on the way.
pub(crate) struct Encoded(String);

impl Encoded {
    fn known(bytes: &[u8]) -> Result<Self> {
        String::from_utf8(bytes.to_vec())
            .map(Self)
            .map_err(|_| internal())
    }
    pub(crate) fn response(self) -> tauri::ipc::Response {
        tauri::ipc::Response::new(self.0)
    }
    #[cfg(test)]
    pub(crate) fn decode<T: serde::de::DeserializeOwned>(&self) -> T {
        serde_json::from_str(&self.0).unwrap()
    }
}

#[cfg(test)]
#[path = "tests/learning_reads.rs"]
mod tests;
