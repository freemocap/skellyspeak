//! The project's own local server, for the tests that are run by hand to record what a real AI
//! answers. The token of its session is read as the app reads it, and stays in here.
use super::*;
use crate::ai::transport::provider::Completion;
use crate::ai::transport::{grouped, provider, text_request::TextRequest};
use crate::model::ConnectionRoute;

pub(crate) const BASE: &str = "http://127.0.0.1:8765/v1";
/// Groups that are under way at the same time.
const SIDE_BY_SIDE: usize = 4;

pub(crate) fn token() -> Zeroizing<String> {
    read_token(
        &std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../server/.local-server/session-token.txt"),
    )
    .expect("the local server is running")
}

fn question(payload: &serde_json::Value) -> TextRequest {
    let (attempt, operation) = crate::ai::identity::new_execution_ids();
    let model = payload["model"].as_str().expect("a model").to_owned();
    TextRequest {
        decisions: Some(crate::ai::decisions::Payload {
            body: payload.clone(),
            versions: &[],
        }),
        temperature: 0.0,
        target: access::ResolvedTarget {
            audio_resolution: None,
            route: ConnectionRoute::Custom,
            revision: 1,
            url: format!("{BASE}/operations"),
            model: model.clone(),
            credential: None,
        },
        attempt,
        operation,
        credential: String::new(),
        model,
        route: ConnectionRoute::Custom,
        install_id: "recording".into(),
        messages: Vec::new(),
    }
}

/// The answers to all of these decision requests, in their order.
pub(crate) async fn decide(payloads: &[serde_json::Value]) -> Vec<Result<Completion>> {
    let client = provider::client().unwrap();
    let key = Arc::new(token());
    let lanes = Arc::new(tokio::sync::Semaphore::new(SIDE_BY_SIDE));
    let asked: Vec<_> = payloads
        .chunks(grouped::MAX_ITEMS)
        .map(|group| {
            let requests: Vec<_> = group.iter().map(question).collect();
            let (client, key, lanes) = (client.clone(), key.clone(), lanes.clone());
            tokio::spawn(async move {
                let _lane = lanes.acquire_owned().await.unwrap();
                let mut answers: Vec<_> = requests.iter().map(|_| None).collect();
                let sent = grouped::request(&client, &key, &requests, |at, answer| {
                    answers[at] = Some(answer);
                    Ok(())
                })
                .await;
                let missing = sent.err().unwrap_or_else(|| {
                    AppError::new(
                        ErrorCode::UnknownOutcome,
                        "There was no answer to this one.",
                    )
                });
                answers
                    .into_iter()
                    .map(|answer| answer.unwrap_or_else(|| Err(missing.clone())))
                    .collect::<Vec<_>>()
            })
        })
        .collect();
    let mut answers = Vec::new();
    for group in asked {
        answers.extend(group.await.unwrap());
    }
    answers
}

/// For trying out how to put a question: asks whatever stands in the file named by
/// SKELLY_QUESTIONS, and writes the answers next to it.
#[tokio::test]
#[ignore = "asks the local server, which costs a little"]
async fn answers_the_questions_of_a_file() {
    let path = std::env::var("SKELLY_QUESTIONS").expect("the file with the questions");
    let payloads: Vec<serde_json::Value> =
        serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
    let answers: Vec<_> = decide(&payloads)
        .await
        .into_iter()
        .map(|answer| match answer {
            Ok(completion) => serde_json::json!({
                "answers": serde_json::from_str::<serde_json::Value>(&completion.text).unwrap(),
                "model": completion.actual_model,
                "input": completion.input_tokens,
                "usage": completion.diagnostics.as_ref().map(|all| all["usage"].clone()),
            }),
            Err(error) => serde_json::json!({
                "error": error.message, "diagnostics": error.diagnostics,
            }),
        })
        .collect();
    std::fs::write(
        format!("{path}.answers.json"),
        serde_json::to_vec_pretty(&answers).unwrap(),
    )
    .unwrap();
}

/// Has a line spoken, for a recording that belongs to nobody: SKELLY_SPEAK is “file|what it says”, with a
/// line break between one and the next. The files are as small as a recognizer needs them.
#[tokio::test]
#[ignore = "asks the local server, which costs a little"]
async fn has_lines_spoken() {
    use base64::Engine;
    let lines = std::env::var("SKELLY_SPEAK").expect("the lines to speak");
    let client = provider::client().unwrap();
    for line in lines.lines().filter(|line| !line.trim().is_empty()) {
        let (file, text) = line.split_once('|').expect("a file and a text");
        let request = serde_json::json!({
            "model": "eleven_v4_turbo", "text": text, "language_code": null
        });
        let answer = client
            .post(format!("{BASE}/audio/speech"))
            .bearer_auth(token().as_str())
            .json(&request)
            .send()
            .await
            .unwrap();
        let status = answer.status();
        let came = answer.text().await.unwrap();
        assert!(
            status.is_success(),
            "{status}: {}",
            &came[..came.len().min(400)]
        );
        let mut pcm = Vec::new();
        for event in came.lines() {
            let event: serde_json::Value = serde_json::from_str(event).unwrap();
            if let Some(audio) = event["response"]["audio_base64"].as_str() {
                pcm.extend(
                    base64::engine::general_purpose::STANDARD
                        .decode(audio)
                        .unwrap(),
                );
            }
        }
        let loud: Vec<f32> = pcm
            .as_chunks::<2>()
            .0
            .iter()
            .map(|two| f32::from(i16::from_le_bytes(*two)))
            .collect();
        // From 24,000 samples a second to 16,000: two for every three.
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: 16_000,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut wav = hound::WavWriter::create(file, spec).unwrap();
        for three in loud.as_chunks::<3>().0 {
            for sample in [
                (2.0 * three[0] + three[1]) / 3.0,
                (three[1] + 2.0 * three[2]) / 3.0,
            ] {
                wav.write_sample(sample as i16).unwrap();
            }
        }
        wav.finalize().unwrap();
        println!("{file}: {:.1} s", loud.len() as f32 / 24_000.0);
    }
}
