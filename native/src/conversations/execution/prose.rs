//! Typed conversational prose boundary. The host supplies current authority,
//! provider admission, persisted wire identities and response/evidence handling.
//! This operation does not choose credentials, publish messages or retry requests.
use super::context;
use crate::ai::{
    connections::access::ResolvedTarget,
    graph::{self, *},
    transport::{graph_text, text_request::TextRequest},
};
use std::{collections::BTreeMap, future::Future, pin::Pin, sync::Arc};

/// Complete through the host's existing transport/batching boundary. The supplied
/// context carries the actual producer identity and its bounded evidence/preview
/// sinks. Before returning a Fault, the host must retain full domain diagnostics;
/// a Fault alone cannot represent a provider response. Observations must already
/// be classified/redacted. A return value is computation, not domain publication.
pub type Provider = Arc<
    dyn Fn(
            InvocationContext,
            Request,
        ) -> Pin<Box<dyn Future<Output = graph::Result<String>> + Send>>
        + Send
        + Sync,
>;

#[derive(Clone)]
pub struct Request {
    pub context: context::Captured,
    pub target: ResolvedTarget,
    pub install_id: String,
    pub temperature: f64,
}

/// Strict JSON schema for structured village Director replies (`learner_intent`, `plan`, `reply`).
pub(crate) fn director_schema() -> serde_json::Value {
    serde_json::json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["learner_intent", "plan", "reply"],
        "properties": {
            "learner_intent": { "type": "string" },
            "plan": { "type": "string" },
            "reply": { "type": "string" }
        }
    })
}

/// Whether this captured prompt requests the structured village Director JSON output.
pub(crate) fn uses_director_json(context: &context::Captured) -> bool {
    context.messages.first().is_some_and(|m| {
        m.role == "system"
            && m.content
                .contains(crate::conversations::visit_prompt::DIRECTOR_FORMAT_HEADER)
    })
}

/// Recovers the `"reply"` JSON string value even if a Director JSON payload was truncated or
/// slightly malformed after `"reply": "..."` began.
fn recover_director_reply_field(trimmed: &str) -> Option<String> {
    let key_pos = trimmed.find("\"reply\"")?;
    let after_key = &trimmed[key_pos + "\"reply\"".len()..];
    let colon_pos = after_key.find(':')?;
    let after_colon = after_key[colon_pos + 1..].trim_start();
    let body = after_colon.strip_prefix('"')?;
    let mut chars = body.chars();
    let mut out = String::new();
    while let Some(ch) = chars.next() {
        match ch {
            '"' => break,
            '\\' => match chars.next() {
                Some('"') => out.push('"'),
                Some('\\') => out.push('\\'),
                Some('/') => out.push('/'),
                Some('n') => out.push('\n'),
                Some('r') => out.push('\r'),
                Some('t') => out.push('\t'),
                Some('u') => {
                    let hex: String = chars.by_ref().take(4).collect();
                    if hex.len() == 4
                        && let Ok(code) = u32::from_str_radix(&hex, 16)
                        && let Some(decoded) = char::from_u32(code)
                    {
                        out.push(decoded);
                    }
                }
                Some(other) => out.push(other),
                None => break,
            },
            other => out.push(other),
        }
    }
    let reply = out.trim();
    (!reply.is_empty()).then(|| reply.to_owned())
}

/// Whether raw text looks like an unrecovered Director JSON wrapper (e.g., truncated inside
/// `"plan"` before `"reply"` began) so we never leak raw JSON metadata into a chat bubble.
fn looks_like_broken_director_json(raw: &str) -> bool {
    let trimmed = raw
        .trim()
        .strip_prefix("```json")
        .or_else(|| raw.trim().strip_prefix("```"))
        .unwrap_or(raw.trim())
        .trim_start();
    trimmed.starts_with('{')
        && (trimmed.contains("\"learner_intent\"") || trimmed.contains("\"plan\""))
}

/// Extracts `(reply, learner_intent, plan)` from a Director JSON completion, handling optional
/// Markdown code fences and truncated/malformed JSON recovery cleanly. Returns `None` for ordinary
/// plain prose completions (open chat, recorded village-talk replay tapes, or non-JSON fallbacks).
fn extract_director_json(raw: &str) -> Option<(String, Option<String>, Option<String>)> {
    let mut trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        let rest = rest.strip_prefix("json").unwrap_or(rest);
        trimmed = rest.trim().strip_suffix("```").unwrap_or(rest).trim();
    }
    if !trimmed.starts_with('{') {
        return None;
    }
    if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(trimmed)
        && let Some(reply) = parsed
            .get("reply")
            .and_then(serde_json::Value::as_str)
            .map(str::trim)
        && !reply.is_empty()
    {
        let intent = parsed
            .get("learner_intent")
            .and_then(serde_json::Value::as_str)
            .map(str::to_owned);
        let plan = parsed
            .get("plan")
            .and_then(serde_json::Value::as_str)
            .map(str::to_owned);
        return Some((reply.to_owned(), intent, plan));
    }
    let reply = recover_director_reply_field(trimmed)?;
    Some((reply, None, None))
}

pub(crate) fn prepare_reply(
    completion: &crate::ai::transport::provider::Completion,
    invocation: &InvocationContext,
) -> crate::model::Result<String> {
    use crate::model::{AppError, ErrorCode};
    if completion.finish_reason == "error" {
        return Err(AppError::new(
            ErrorCode::Provider,
            "The provider ended the response with an error.",
        ));
    }
    let mut text = completion.text.clone();
    let mut cleanup = serde_json::json!({});
    if let Some((reply, intent, plan)) = extract_director_json(&text) {
        cleanup["director_plan"] = serde_json::json!({
            "learner_intent": intent,
            "plan": plan,
        });
        text = reply;
    } else if looks_like_broken_director_json(&text) {
        return Err(AppError::new(
            ErrorCode::Provider,
            "The partner reply ended before finishing its spoken line.",
        ));
    }
    if completion.finish_reason == "stop"
        && let Some(clean) = crate::conversations::reply_contract::clean(&text)
    {
        cleanup["role_transcript_cleanup"] =
            serde_json::json!({"removed_bytes":text.len()-clean.len()});
        text = clean.to_owned();
    }
    let (clean, removed) = crate::ai::transport::provider::strip_prose_emojis(&text);
    if removed > 0 && !clean.is_empty() {
        text = clean;
        cleanup["prose_cleanup"] = serde_json::json!({"emoji_graphemes_removed":removed});
    }
    if cleanup.as_object().is_some_and(|m| !m.is_empty()) {
        invocation
            .observe(crate::ai::transport::graph_evidence::metadata(
                &cleanup,
                &[&completion.text],
            ))
            .map_err(super::graph_runtime::error)?;
    }
    crate::conversations::reply_contract::validate(&text)?;
    Ok(text)
}

impl Request {
    /// IDs must be the host's durably captured wire IDs for this producer. They
    /// are not native consumer attempt IDs, and must not be minted on replay.
    pub fn text_request(self, attempt: String, operation: String) -> TextRequest {
        TextRequest {
            decisions: None,
            temperature: self.temperature,
            credential: self.target.credential.clone().unwrap_or_default(),
            model: self.target.model.clone(),
            route: self.target.route,
            target: self.target,
            attempt,
            operation,
            install_id: self.install_id,
            messages: self.context.messages,
        }
    }
}

fn fault(path: &str) -> Fault {
    Fault {
        code: "conversation_prose_input_invalid".into(),
        path: path.into(),
    }
}

fn contract(name: &str) -> Contract {
    Contract::new(name, 1)
}

pub fn operation_contract() -> Contract {
    contract("conversation.generate-prose")
}
pub fn text_contract() -> Contract {
    contract("conversation.generated-text")
}

pub(super) fn inputs() -> Ports {
    let mut ports = graph_text::inputs();
    ports.insert(
        "context".into(),
        Port {
            contract: context::validated_contract(),
            optional: false,
        },
    );
    ports
}

pub(super) fn outputs() -> Ports {
    BTreeMap::from([(
        "text".into(),
        Port {
            contract: text_contract(),
            optional: false,
        },
    )])
}

pub(super) fn decode(values: &Values) -> graph::Result<Request> {
    let settings = graph_text::decode(values).map_err(|cause| fault(&cause.path))?;
    Ok(Request {
        context: serde_json::from_value(
            values
                .get("context")
                .ok_or_else(|| fault("context"))?
                .clone(),
        )
        .map_err(|_| fault("context"))?,
        target: settings.target,
        install_id: settings.install_id,
        temperature: settings.temperature,
    })
}

pub(super) fn capture(
    context: context::Captured,
    target: &ResolvedTarget,
    install_id: &str,
    captured_temperature: f64,
) -> graph::Result<Values> {
    let mut values = graph_text::capture(target, install_id, captured_temperature)
        .map_err(|cause| fault(&cause.path))?;
    values.insert(
        "context".into(),
        serde_json::to_value(context).map_err(|_| fault("context"))?,
    );
    decode(&values)?;
    Ok(values)
}

pub(super) fn register(registry: &mut Registry, provider: Provider) -> graph::Result<()> {
    graph_text::register_types(registry)?;
    registry.define_type(text_contract(), Shape::Text)?;
    registry.register(
        Operation {
            contract: operation_contract(),
            implementation: "conversations/execution/prose/1".into(),
            inputs: inputs(),
            outputs: outputs(),
            resource: Resource::Provider,
            reuse: Reuse::Fresh,
        },
        Arc::new(move |invocation, values| {
            let provider = provider.clone();
            Box::pin(async move {
                let request = decode(&values)?;
                let text = provider(invocation, request).await?;
                Ok(BTreeMap::from([("text".into(), serde_json::json!(text))]))
            })
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_director_json_unwraps_structured_replies_and_ignores_plain_prose() {
        let json = r#"{"learner_intent":"asked_how_to_say","plan":"Model the phrase in Icelandic.","reply":"Þú segir: Ert þú beinagrind? Ég er Sigrún."}"#;
        let (reply, intent, plan) = extract_director_json(json).unwrap();
        assert_eq!(reply, "Þú segir: Ert þú beinagrind? Ég er Sigrún.");
        assert_eq!(intent.as_deref(), Some("asked_how_to_say"));
        assert_eq!(plan.as_deref(), Some("Model the phrase in Icelandic."));

        let fenced = "```json\n{\"learner_intent\":\"joked\",\"plan\":\"Play along.\",\"reply\":\"Ég er ekki hrædd.\"}\n```";
        assert_eq!(
            extract_director_json(fenced).unwrap().0,
            "Ég er ekki hrædd."
        );

        assert!(extract_director_json("¡Buenos días! ¿Qué tal?").is_none());
        assert!(
            extract_director_json(r#"{"learner_intent":"joked","plan":"x","reply":"   "}"#)
                .is_none()
        );

        // Truncated Director JSON still recovers the spoken reply instead of leaking raw JSON.
        let truncated = r#"{"learner_intent":"steered_topic","plan":"React warmly.","reply":"¡Qué bien! Es un color muy original"#;
        assert_eq!(
            extract_director_json(truncated).unwrap().0,
            "¡Qué bien! Es un color muy original"
        );
        // Truncated before `"reply"` is detected as broken metadata and never leaked as prose.
        let broken_early = r#"{"learner_intent":"steered_topic","plan":"Still thinking"#;
        assert!(extract_director_json(broken_early).is_none());
        assert!(looks_like_broken_director_json(broken_early));
        assert!(!looks_like_broken_director_json("¡Buenos días! ¿Qué tal?"));
    }
}
