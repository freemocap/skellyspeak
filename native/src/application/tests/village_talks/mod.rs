//! Whole talks, played through the whole application: a learner's lines, typed or spoken, go in as they do
//! from the screen, and everything the AI answered to them comes from a recording over a real connection. What the
//! village is like afterwards is written down by hand. The talks stand in tools/test-fixtures/village-talks, with
//! how to record them again.
use super::*;
use std::path::{Path, PathBuf};

mod save;
mod server;
mod stage;

fn talks() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../tools/test-fixtures/village-talks")
}

/// Talks that stay on this computer. Nothing in here is ever checked in.
fn own_talks() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../.local/village-talks/talks")
}

async fn play(name: &str) {
    let path = talks().join("talks").join(format!("{name}.yaml"));
    stage::play(&path, server::Mode::Replay).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_morning_in_the_cafe() {
    play("cafe-morning").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_present_from_the_shop() {
    play("shop-present").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn somebody_stuck_who_has_to_be_talked_out() {
    play("diego-stuck").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn the_cafe_in_arabic() {
    play("cafe-arabic").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn something_for_the_square_said_aloud() {
    play("square-aloud").await;
}

/// Talks that are nobody else’s business: what somebody has really said, taken from their own save. They are
/// played where they are, if there are any; see the README.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "only on a computer with talks of its own"]
async fn talks_of_ones_own() {
    let mut paths: Vec<_> = std::fs::read_dir(own_talks())
        .expect("there are talks in .local/village-talks/talks")
        .map(|entry| entry.unwrap().path())
        .filter(|path| path.extension().is_some_and(|kind| kind == "yaml"))
        .collect();
    paths.sort();
    let mut playing = tokio::task::JoinSet::new();
    for path in paths {
        playing.spawn(async move {
            stage::play(&path, server::Mode::Replay).await;
            println!("{}", path.display());
        });
    }
    while let Some(played) = playing.join_next().await {
        played.unwrap();
    }
}

/// Has the talks named by SKELLY_TALKS (paths, or names among the ones here, with commas between them) with
/// a real AI, and writes down everything it answers. What is recorded already is used again, so that only
/// what is missing is asked; to begin anew, delete the recording. With SKELLY_TRUST, whatever comes of it is
/// written into the talk as what should; read it before anything goes by it.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "asks the local server, which costs a few cents"]
async fn records_talks() {
    let names = std::env::var("SKELLY_TALKS").expect("the talks to record");
    let mode = match std::env::var_os("SKELLY_TRUST") {
        Some(_) => server::Mode::Trust,
        None => server::Mode::Record,
    };
    for name in names.split(',') {
        let path = Path::new(name);
        let path = if path.extension().is_some() {
            path.to_owned()
        } else {
            talks().join("talks").join(format!("{name}.yaml"))
        };
        println!("== {name}");
        stage::play(&path, mode).await;
    }
}

/// Takes every talk with a villager out of the save that SKELLY_SAVE names, and puts them where one's own talks
/// are. The save is only read.
#[test]
#[ignore = "reads a save"]
fn takes_talks_out_of_a_save() {
    let from = std::env::var("SKELLY_SAVE").expect("the save to read");
    save::take(Path::new(&from), &own_talks());
}
