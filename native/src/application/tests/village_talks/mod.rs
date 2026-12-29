//! Whole talks, played through the whole application: a learner's lines, typed or spoken, go in as they do
//! from the screen, and everything the AI answered to them comes from a recording over a real connection. What the
//! village is like afterwards is written down by hand. The talks stand in tools/test-fixtures/village-talks, with
//! how to record them again.
use super::*;
use std::path::{Path, PathBuf};

mod built;
mod listening;
mod pace;
mod save;
mod server;
mod stage;
mod voices;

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

/// Without a word aloud and without writing one: every line is picked or built, out of what the AI has written
/// for the moment.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_quiet_visit_to_the_cafe() {
    play("cafe-quiet").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_quiet_visit_in_arabic() {
    play("square-quiet-arabic").await;
}

/// Whatever has been played comes out of the save the way it was, and can be played again. The first line was
/// taken back and sent once more, and the bread has been given away since.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_talk_comes_out_of_a_save_as_it_was() {
    let here = tempfile::tempdir().unwrap();
    let path = here.path().join("short.yaml");
    let known = talks().join("talks/cafe-morning.yaml");
    std::fs::copy(
        known.with_extension("recorded.json"),
        path.with_extension("recorded.json"),
    )
    .unwrap();
    let mut played = stage::Talk::read(&known);
    played.lines.truncate(3);
    played.after = Default::default();
    played.write(&path);
    let save = stage::perform(&path, server::Mode::Replay, Some(1)).await;

    let into = here.path().join("taken");
    save::take(&save.path().join(stage::SAVE), &into);
    let files = std::fs::read_dir(&into).unwrap();
    let mut files = files.map(|entry| entry.unwrap().path());
    let taken = files.find(|path| path.extension().is_some_and(|kind| kind == "yaml"));
    let path = taken.unwrap();
    let mut taken = stage::Talk::read(&path);
    let words =
        |talk: &stage::Talk| -> Vec<_> { talk.lines.iter().map(|line| line.say.clone()).collect() };
    assert_eq!(words(&taken), words(&played));
    let answers = server::Tape::read(&path.with_extension("recorded.json"));
    let answers = answers.unwrap().answers.into_iter();
    let heard = answers.filter(|answer| answer.operation == "conversation.hear-message");
    assert_eq!(
        heard.map(|answer| answer.turn).collect::<Vec<_>>(),
        [1, 2, 3]
    );
    // What came of it is for whoever reads the talk to say.
    taken.about = played.about.clone();
    taken.lines = played.lines.clone();
    taken.write(&path);
    played.free.sort();
    assert_eq!(
        serde_json::to_value(&taken).unwrap(),
        serde_json::to_value(&played).unwrap()
    );
    stage::play(&path, server::Mode::Replay).await;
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
    // A program reads 32 keys at the same time at most, and every app here wants five for one message.
    let seats = Arc::new(tokio::sync::Semaphore::new(6));
    let mut playing = tokio::task::JoinSet::new();
    for path in paths {
        let seats = seats.clone();
        playing.spawn(async move {
            let _seat = seats.acquire().await.unwrap();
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
