//! What the application is busy with, counted while it runs: who asks for the workspace, how long they wait for it
//! and how long they keep it, and how often the screen asks for what. Only names from this source and numbers.
use std::{
    collections::BTreeMap,
    panic::Location,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

/// How long things took, in steps that double from 1/8 ms on. Small, and exact enough for a median.
#[derive(Clone, Default)]
pub(crate) struct Spread {
    steps: [u32; 20],
    longest_micros: u64,
    total_micros: u64,
}

impl Spread {
    pub(crate) fn add(&mut self, took: Duration) {
        let micros = took.as_micros().min(u128::from(u64::MAX)) as u64;
        let step = (64 - (micros / 125).leading_zeros() as usize).min(self.steps.len() - 1);
        self.steps[step] += 1;
        self.longest_micros = self.longest_micros.max(micros);
        self.total_micros += micros;
    }

    fn count(&self) -> u32 {
        self.steps.iter().sum()
    }

    /// The middle of the step that the median lies in, in microseconds.
    fn median_micros(&self) -> u64 {
        let half = self.count().div_ceil(2);
        let mut seen = 0;
        for (step, count) in self.steps.iter().enumerate() {
            seen += count;
            if seen >= half && half > 0 {
                let upper = 125_u64 << step;
                return (upper * 3 / 4).min(self.longest_micros);
            }
        }
        0
    }
}

#[derive(Clone, Default)]
struct Visits {
    waited: Spread,
    kept: Spread,
}

#[derive(Clone, Default)]
struct Counted {
    since: Option<Instant>,
    visits: BTreeMap<(&'static str, u32), Visits>,
    commands: BTreeMap<String, Spread>,
    asked: BTreeMap<String, u32>,
}

static COUNTED: Mutex<Counted> = Mutex::new(Counted {
    since: None,
    visits: BTreeMap::new(),
    commands: BTreeMap::new(),
    asked: BTreeMap::new(),
});

fn counted() -> std::sync::MutexGuard<'static, Counted> {
    COUNTED.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Somebody waits for the workspace.
pub(crate) struct Waiting {
    site: &'static Location<'static>,
    began: Instant,
}

impl Waiting {
    #[track_caller]
    pub(crate) fn begin() -> Self {
        Self {
            site: Location::caller(),
            began: Instant::now(),
        }
    }

    pub(crate) fn over(self) -> Held {
        let now = Instant::now();
        Held {
            site: self.site,
            waited: now - self.began,
            since: now,
        }
    }
}

/// Somebody has the workspace for themselves.
pub(crate) struct Held {
    site: &'static Location<'static>,
    waited: Duration,
    since: Instant,
}

impl Held {
    /// Called once the workspace is free again, so that counting keeps nobody waiting.
    pub(crate) fn released(&self) {
        let kept = self.since.elapsed();
        let mut counted = counted();
        let visits = counted
            .visits
            .entry((self.site.file(), self.site.line()))
            .or_default();
        visits.waited.add(self.waited);
        visits.kept.add(kept);
    }
}

/// The screen has asked for something.
pub(crate) fn asked(command: &str) {
    let mut counted = counted();
    match counted.asked.get_mut(command) {
        Some(count) => *count += 1,
        None => {
            counted.asked.insert(command.to_owned(), 1);
        }
    }
}

/// How long the screen waited for an answer.
pub(crate) fn answered(command: String, took: Duration) {
    counted().commands.entry(command).or_default().add(took);
}

fn millis(micros: u64) -> f64 {
    (micros as f64 / 100.0).round() / 10.0
}

fn told(spread: &Spread) -> serde_json::Value {
    serde_json::json!({
        "times": spread.count(), "medianMs": millis(spread.median_micros()),
        "longestMs": millis(spread.longest_micros), "togetherMs": millis(spread.total_micros),
    })
}

/// Everything counted since the last time, and begins anew.
pub(crate) fn take() -> serde_json::Value {
    let taken = std::mem::replace(
        &mut *counted(),
        Counted {
            since: Some(Instant::now()),
            ..Default::default()
        },
    );
    report(taken)
}

/// What the application has been busy with since the last record of it: who has kept the workspace for how long and who has
/// waited, and how long the screen waits for what.
#[tauri::command(async)]
pub(crate) fn get_busy_report() -> serde_json::Value {
    let counted = counted().clone();
    report(counted)
}

/// The busiest first.
fn report(taken: Counted) -> serde_json::Value {
    const MOST: usize = 24;
    let mut visits: Vec<_> = taken.visits.into_iter().collect();
    visits.sort_by_key(|(_, visit)| {
        std::cmp::Reverse(visit.waited.total_micros + visit.kept.total_micros)
    });
    let visits: Vec<_> = visits
        .iter()
        .take(MOST)
        .map(|((file, line), visit)| {
            let file = file.replace('\\', "/");
            let file = file.rsplit("src/").next().unwrap_or(&file);
            serde_json::json!({
                "at": format!("{file}:{line}"), "waited": told(&visit.waited), "kept": told(&visit.kept),
            })
        })
        .collect();
    let mut commands: Vec<_> = taken.commands.into_iter().collect();
    commands.sort_by_key(|(_, spread)| std::cmp::Reverse(spread.total_micros));
    let commands: BTreeMap<_, _> = commands
        .iter()
        .take(MOST)
        .map(|(command, spread)| (command.clone(), told(spread)))
        .collect();
    serde_json::json!({
        "seconds": taken.since.map(|since| since.elapsed().as_secs()),
        "workspace": visits, "commands": commands, "asked": taken.asked,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_median_and_the_longest_come_out_of_the_steps() {
        let mut spread = Spread::default();
        for micros in [100, 900, 1_000, 1_100, 40_000] {
            spread.add(Duration::from_micros(micros));
        }
        assert_eq!(spread.count(), 5);
        assert!((500..=2_000).contains(&spread.median_micros()));
        assert_eq!(spread.longest_micros, 40_000);
        assert_eq!(Spread::default().median_micros(), 0);
        spread.add(Duration::from_secs(3_600));
        assert_eq!(told(&spread)["longestMs"], 3_600_000.0);
    }
}
