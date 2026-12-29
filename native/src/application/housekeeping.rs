//! What has to be done now and then, beside everything else: the log is brought into the file, what the application takes
//! is noted, and old records are packed. Each part is done by itself, so that one that does not work keeps none of the
//! others from being done.
use super::*;
use std::collections::BTreeMap;
use std::sync::PoisonError;
use std::time::Instant;

/// When each part went wrong last. It rests as long as the report on what is taken does: often enough for whoever reads
/// the log, and not so often that the log is full of it.
#[derive(Default)]
pub(super) struct Failed(Mutex<BTreeMap<&'static str, Instant>>);

type Part = fn(&Application, bool) -> Result<bool>;

/// Each says whether there was anything to do.
const PARTS: [(&str, Part); 3] = [
    ("housekeeping_log", Application::settle_log),
    ("housekeeping_resources", |state, quiet| {
        let due = quiet && state.resources_are_due();
        if due {
            state.note_resources("while_running")?;
        }
        Ok(due)
    }),
    ("housekeeping_tidy", |state, quiet| {
        if quiet && state.is_quiet() {
            state.tidy_a_little()
        } else {
            Ok(false)
        }
    }),
];

/// `quiet` when nothing has happened for a moment.
pub(super) fn look_after(state: &Arc<Application>, quiet: bool) {
    let state = Arc::downgrade(state);
    let work = move || {
        let Some(state) = state.upgrade() else { return };
        state.timings.tell_what_is_over();
        for (part, error) in state.keep_house(quiet) {
            if state.available().is_ok() {
                crate::diagnostics::failures::report(part, &error);
            }
        }
    };
    tauri::async_runtime::spawn_blocking(work);
}

impl Application {
    /// Does whatever is due, and returns what went wrong.
    fn keep_house(&self, quiet: bool) -> Vec<(&'static str, AppError)> {
        let failed = || {
            let failed = self.housekeeping.0.lock();
            failed.unwrap_or_else(PoisonError::into_inner)
        };
        let mut wrong = Vec::new();
        for (part, work) in PARTS {
            let rests = failed()
                .get(part)
                .is_some_and(|at| at.elapsed() < resources::EVERY);
            if rests {
                continue;
            }
            if let Err(error) = work(self, quiet) {
                failed().insert(part, Instant::now());
                wrong.push((part, error));
            }
        }
        wrong
    }

    /// Another workspace is open now, and nothing has gone wrong with it yet.
    pub(super) fn start_housekeeping_anew(&self) {
        let failed = self.housekeeping.0.lock();
        failed.unwrap_or_else(PoisonError::into_inner).clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_part_that_does_not_work_rests_and_the_others_are_done_all_the_same() {
        let directory = tempfile::tempdir().unwrap();
        let state = Application::recording_fixture(&directory.path().join("workspace.sqlite3"));
        let sql = |sql: &str| {
            let store = state.lock().unwrap();
            store.connection.execute_batch(sql).unwrap();
        };
        // The report does not know where this belongs, and there is something that is still to be packed.
        sql(&format!(
            "PRAGMA foreign_keys=OFF; CREATE TABLE nobody_knows(what);
             INSERT INTO graph_records VALUES('engine','1',CAST('{{\"events\":[{}]}}' AS BLOB));",
            vec!["1"; 400].join(",")
        ));
        let packed = || -> bool {
            let store = state.lock().unwrap();
            let sql = "SELECT substr(payload,1,1)=X'78' FROM graph_records";
            store.connection.query_row(sql, [], |r| r.get(0)).unwrap()
        };
        assert!(!packed());
        let wrong = state.keep_house(true);
        let [("housekeeping_resources", error)] = &wrong[..] else {
            panic!("only the report goes wrong: {wrong:?}");
        };
        let details = error.diagnostics.as_ref().unwrap();
        assert_eq!(details["tables"], serde_json::json!(["nobody_knows"]));

        // It is not tried again with every round, and everything else goes on.
        for _ in 0..20 {
            assert!(state.keep_house(true).is_empty());
        }
        assert!(packed());

        // After a while it is, as long as it does not work.
        let later = || {
            let mut failed = state.housekeeping.0.lock().unwrap();
            for at in failed.values_mut() {
                *at = at.checked_sub(resources::EVERY).unwrap();
            }
        };
        later();
        assert_eq!(state.keep_house(true).len(), 1);
        assert!(state.keep_house(true).is_empty());
        later();
        sql("DROP TABLE nobody_knows;");
        assert!(state.resources_are_due());
        assert!(state.keep_house(true).is_empty());
        assert!(!state.resources_are_due());
    }
}
