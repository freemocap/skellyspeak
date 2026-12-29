//! As on a phone: the page records, and the core has all of it by the time somebody has finished speaking.
use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use tauri::Manager;

#[tokio::test]
async fn what_the_page_sent_while_it_was_heard_is_what_was_said() {
    let (url, ready, release, worker) = server(reply());
    let (_dir, app, _, input) = setup(&url);
    let owner = {
        let mut store = app.lock().unwrap();
        store.prepare_chat().unwrap();
        RecordingOwner::Conversation(store.snapshot().unwrap().conversations[0].id.clone())
    };
    let page = tauri::test::mock_app();
    page.manage(app.clone());

    let started = start_page_capture(&app, owner).unwrap();
    assert!(started.browser_capture);
    let id = started.recording_id;
    let push = |sequence: usize, pcm: &[u8]| {
        let pcm = STANDARD.encode(pcm);
        mic_push(page.state(), id.clone(), sequence as u32, 8000, pcm)
    };
    let pieces: Vec<_> = input.wav[44..].chunks(3000).collect();
    for (sequence, pcm) in pieces.iter().enumerate() {
        push(sequence, pcm).await.unwrap();
    }
    let live = mic_spectrogram(page.state(), id.clone(), None).await;
    let live = live.unwrap().unwrap();
    assert!(!live.data.bins.is_empty());
    assert!((live.end_seconds - 1.0).abs() < 1e-9);

    let gate = async {
        ready.await.unwrap();
        release.send(()).unwrap();
    };
    let stopped = mic_transcribe(page.state(), id.clone(), Some(40));
    let (take, ()) = tokio::join!(stopped, gate);
    let take = take.unwrap();
    assert_eq!(
        (take.recording_id.as_str(), take.text.as_str()),
        (&*id, "Hola")
    );
    assert!(carries(&worker.join().unwrap(), &input.wav));
    assert!(push(pieces.len(), pieces[0]).await.is_err());

    // What there is to see in it comes for whoever asks, and all of it.
    let seen = last_take::inspect(&app, &id).await.unwrap();
    assert_eq!(STANDARD.decode(&seen.audio_base64).unwrap(), input.wav);
    assert_eq!(seen.inspection.word_timing.words[0].word, "Hola");
    assert!(last_take::inspect(&app, "another").await.is_err());
}
