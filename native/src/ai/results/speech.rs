//! Local speech identity uses exact wire inputs and access scope, never presentation owners.
use super::*;
use crate::ai::{audio::SpeechInput, connections::access::ResolvedTarget};
use serde_json::json;

pub fn scope(target: &ResolvedTarget, install: &str) -> Result<String> {
    Ok(digest(&serde_json::to_vec(&json!([
        install,
        target.route,
        target.url,
        target.model,
        target.credential
    ]))?))
}
/// Raise this whenever the service starts to read a voice differently: what is kept on this
/// device under a name was read by whoever had it then.
const READERS: &str = "speech-local-v4";

pub fn request_key(scope: &str, input: &SpeechInput) -> Result<String> {
    Ok(digest(&serde_json::to_vec(&json!([
        READERS,
        scope,
        input.text,
        input.language,
        input.language_tag,
        input.voice
    ]))?))
}
