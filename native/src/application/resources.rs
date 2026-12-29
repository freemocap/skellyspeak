//! What the application takes: room, memory and time, written into the log now and then, so that nobody has to
//! guess where it goes. Names of categories and numbers, nothing of what is in them.
use super::*;
use crate::diagnostics::meter;
use crate::statistics::storage::{self, StorageKind};
use std::collections::BTreeMap;
use std::sync::PoisonError;
use std::time::Instant;

/// Not more often than this while something changes.
pub(super) const EVERY: Duration = Duration::from_secs(300);

#[derive(Default)]
pub(super) struct Resources(Mutex<Option<Seen>>);

struct Seen {
    at: Instant,
    changes: u64,
    bytes: BTreeMap<StorageKind, u64>,
}

impl Application {
    /// Whether enough time has passed and something has changed since.
    pub(super) fn resources_are_due(&self) -> bool {
        let seen = self
            .resources
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let Ok(version) = self.version() else {
            return false;
        };
        match &*seen {
            None => true,
            Some(seen) => seen.at.elapsed() >= EVERY && seen.changes != version.changes,
        }
    }

    pub(crate) fn note_resources(&self, why: &'static str) -> Result<()> {
        let changes = self.version()?.changes;
        let report = self.read(|store| storage::report(&store.connection))?;
        let bytes: BTreeMap<_, _> = report
            .shares
            .iter()
            .map(|share| (share.kind, share.bytes))
            .collect();
        let before = self
            .resources
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .replace(Seen {
                at: Instant::now(),
                changes,
                bytes: bytes.clone(),
            });
        let talks_told = self
            .conversation_told
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .len();
        // What is kept so that a talk is not put together from the beginning with every step.
        let kept = serde_json::json!({
            "lastTakeBytes": self.last_take.bytes(), "talksTold": talks_told,
            "talkViews": self.lock()?.graph_runtime.kept_views(),
        });
        let mut save = serde_json::Map::new();
        for share in &report.shares {
            let grown = before.as_ref().map(|seen| {
                share.bytes as i64 - seen.bytes.get(&share.kind).copied().unwrap_or(0) as i64
            });
            let name = serde_json::to_value(share.kind)?;
            save.insert(
                name.as_str().unwrap_or_default().into(),
                serde_json::json!({"bytes": share.bytes, "grown": grown, "items": share.items}),
            );
        }
        diagnostics::measured(
            "resources",
            serde_json::json!({
                "why": why, "save": save, "saveBytes": report.bytes, "logBytes": report.log_bytes,
                "practiceAudioBytes": report.practice_audio_bytes,
                "updateCopiesBytes": report.update_copies_bytes,
                "memoryBytes": memory(), "kept": kept, "busy": meter::take(),
            }),
        );
        Ok(())
    }
}

/// What the system says this process has in memory. The screen is another process on most systems.
#[cfg(any(target_os = "linux", target_os = "android"))]
fn memory() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))?;
    let kilobytes: u64 = line.split_whitespace().next()?.parse().ok()?;
    Some(kilobytes * 1024)
}

#[cfg(windows)]
fn memory() -> Option<u64> {
    #[repr(C)]
    #[derive(Default)]
    struct Counters {
        size: u32,
        page_faults: u32,
        sizes: [usize; 8],
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> isize;
        fn K32GetProcessMemoryInfo(process: isize, counters: *mut Counters, size: u32) -> i32;
    }
    let mut counters = Counters {
        size: std::mem::size_of::<Counters>() as u32,
        ..Default::default()
    };
    // SAFETY: the structure has the layout of PROCESS_MEMORY_COUNTERS and lives through the call.
    let known =
        unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters, counters.size) };
    // The peak comes first, then what is in memory now.
    (known != 0).then_some(counters.sizes[1] as u64)
}

#[cfg(not(any(target_os = "linux", target_os = "android", windows)))]
fn memory() -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_taken_is_noted_at_the_start_and_again_only_after_a_change() {
        let directory = tempfile::tempdir().unwrap();
        let state = Application::recording_fixture(&directory.path().join("workspace.sqlite3"));
        assert!(state.resources_are_due());
        state.note_resources("test").unwrap();
        assert!(!state.resources_are_due());
        if cfg!(any(windows, target_os = "linux", target_os = "android")) {
            assert!(memory().unwrap() > 1024 * 1024);
        }
    }
}
