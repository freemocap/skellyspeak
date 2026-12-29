//! Deterministic prompt builders, strict JSON schemas & response parsers, live provider dispatch
//! via `ai::transport::provider`, and safe offline fallback generation for the Town Message Board.
use super::cadence::EligibleAuthor;
use super::storyteller::{ReplyDirective, SparkDirective};
use crate::ai::connections::access::{self, Capability, ResolvedTarget};
use crate::ai::connections::configuration as ai_config;
use crate::ai::transport::provider::{self, PromptMessage, RequestOutput};
use crate::ai::transport::text_request::TextRequest;
use crate::application::Application;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::sync::Arc;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct OpenThreadPrompt {
    pub thread_id: String,
    pub author_name: String,
    pub language_id: String,
    pub variety_id: String,
    pub body: String,
    pub mediations: Vec<(String, String)>,
    pub reply_ids: Vec<String>,
    pub recent_replies: Vec<(String, String, String)>,
}

#[derive(Debug, Clone)]
pub struct AutoMediationTask {
    pub thread_id: String,
    pub source_language_id: String,
    pub source_body: String,
    pub target_language_id: String,
    pub target_variety_id: String,
    pub translator_npc_id: String,
    pub translator_name: String,
}

#[derive(Debug, Clone)]
pub struct WavePromptContext {
    pub authors: Vec<EligibleAuthor>,
    pub reply_authors: Vec<EligibleAuthor>,
    pub open_threads: Vec<OpenThreadPrompt>,
    pub news_lines: Vec<String>,
    pub post_count: usize,
    pub reply_count: usize,
    pub auto_mediations: Vec<AutoMediationTask>,
    pub sparks: Vec<SparkDirective>,
    pub reply_arcs: Vec<ReplyDirective>,
}

#[derive(Debug, Clone)]
pub struct LearnerReplyContext {
    pub thread_id: String,
    pub parent_reply_id: Option<String>,
    pub language_id: String,
    pub variety_id: String,
    pub learner_body: String,
    pub eligible_authors: Vec<EligibleAuthor>,
    pub news_lines: Vec<String>,
    pub max_replies: usize,
}

#[derive(Debug, Clone)]
pub struct MediationCheckContext {
    pub thread_id: String,
    pub source_language_id: String,
    pub source_body: String,
    pub target_language_id: String,
    pub target_variety_id: String,
    pub learner_body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedPost {
    pub author_npc_id: String,
    #[serde(default)]
    pub title: String,
    pub topic_tag: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedReply {
    pub thread_id: String,
    #[serde(default)]
    pub parent_reply_id: Option<String>,
    #[serde(default)]
    pub stance: String,
    pub author_npc_id: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedAutoMediation {
    pub thread_id: String,
    pub target_language_id: String,
    pub target_variety_id: String,
    pub translator_npc_id: String,
    pub translator_name: String,
    pub body: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedWave {
    pub posts: Vec<GeneratedPost>,
    pub replies: Vec<GeneratedReply>,
    #[serde(default)]
    pub auto_mediations: Vec<GeneratedAutoMediation>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediationQuality {
    Full,
    Partial,
    Missed,
}

impl MediationQuality {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Partial => "partial",
            Self::Missed => "missed",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediationVerdict {
    pub quality: MediationQuality,
    #[serde(default)]
    pub hint: Option<String>,
}

pub struct LiveTarget {
    pub target: ResolvedTarget,
    pub model: String,
    pub install_id: String,
}

pub fn capture_live_target(db: &Connection, use_fast_model: bool) -> Result<Option<LiveTarget>> {
    let conn = ai_config::config(db)?;
    if !conn.configured || conn.paused {
        return Ok(None);
    }
    let Ok(target) = access::resolve(db, Capability::Chat) else {
        return Ok(None);
    };
    let install_id = db
        .query_row("SELECT id FROM learner WHERE singleton=1", [], |r| r.get(0))
        .unwrap_or_else(|_| Uuid::new_v4().to_string());
    let model = if use_fast_model {
        conn.fast_model
    } else {
        conn.standard_model
    };
    Ok(Some(LiveTarget {
        target,
        model,
        install_id,
    }))
}

pub(crate) fn build_text_request(
    live: &LiveTarget,
    messages: Vec<PromptMessage>,
    temperature: f64,
) -> TextRequest {
    let mut target = live.target.clone();
    target.model.clone_from(&live.model);
    let (attempt, operation) = crate::ai::identity::new_execution_ids();
    TextRequest {
        decisions: None,
        temperature,
        target,
        attempt,
        operation,
        credential: live.target.credential.clone().unwrap_or_default(),
        model: live.model.clone(),
        route: live.target.route,
        install_id: live.install_id.clone(),
        messages,
    }
}

async fn dispatch_structured(
    live: &LiveTarget,
    schema_name: &str,
    schema: &Value,
    messages: Vec<PromptMessage>,
    temperature: f64,
    max_output_tokens: i32,
) -> Result<String> {
    let secret = match &live.target.credential {
        Some(id) if !id.is_empty() => crate::application::read_secret(id.clone()).await?,
        _ => zeroize::Zeroizing::new(String::new()),
    };
    let request = build_text_request(live, messages, temperature);
    let output = RequestOutput::JsonSchema {
        max_output_tokens,
        name: schema_name,
        schema,
    };
    let client = provider::client()?;
    Ok(
        provider::complete_with_output(&client, secret.as_str(), &request, output)
            .await?
            .text,
    )
}

fn msg(role: &str, content: impl Into<String>) -> PromptMessage {
    PromptMessage {
        role: role.to_owned(),
        content: content.into(),
    }
}

fn clean_body(raw: &str, max_chars: usize) -> Option<String> {
    let (stripped, _) = provider::strip_prose_emojis(raw);
    let compact = stripped.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = compact.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return None;
    }
    if trimmed.chars().count() <= max_chars {
        Some(trimmed.to_owned())
    } else {
        Some(trimmed.chars().take(max_chars).collect())
    }
}

fn sanitize_tag(raw: &str) -> String {
    let tag: String = raw
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
        .take(24)
        .collect();
    if tag.is_empty() {
        "news".to_owned()
    } else {
        tag
    }
}

pub fn wave_output_schema() -> Value {
    json!({
        "type": "object", "additionalProperties": false, "required": ["posts", "replies"],
        "properties": {
            "posts": {
                "type": "array",
                "items": {
                    "type": "object", "additionalProperties": false,
                    "required": ["authorNpcId", "title", "topicTag", "body"],
                    "properties": {
                        "authorNpcId": { "type": "string" },
                        "title": { "type": "string" },
                        "topicTag": { "type": "string" },
                        "body": { "type": "string" }
                    }
                }
            },
            "replies": {
                "type": "array",
                "items": {
                    "type": "object", "additionalProperties": false,
                    "required": ["threadId", "parentReplyId", "stance", "authorNpcId", "body"],
                    "properties": {
                        "threadId": { "type": "string" },
                        "parentReplyId": { "type": "string" },
                        "stance": { "type": "string" },
                        "authorNpcId": { "type": "string" },
                        "body": { "type": "string" }
                    }
                }
            }
        }
    })
}

pub fn build_wave_messages(ctx: &WavePromptContext) -> Vec<PromptMessage> {
    let post_authors: Vec<Value> = ctx
        .authors
        .iter()
        .map(|a| {
            json!({
                "npcId": a.npc_id,
                "name": a.name,
                "village": a.village_name,
                "occupation": a.occupation,
                "manner": a.personality_seed,
                "language": a.language_id,
                "variety": a.variety_id,
                "wordBudget": format!("{}-{} words", a.budget.post_min, a.budget.post_max),
                "placeFacts": a.place_facts,
                "recentTalkWithSkelly": a.recent_talk,
                "brambles": a.brambles,
            })
        })
        .collect();
    let reply_authors: Vec<Value> = ctx
        .reply_authors
        .iter()
        .map(|a| {
            json!({
                "npcId": a.npc_id,
                "name": a.name,
                "village": a.village_name,
                "occupation": a.occupation,
                "language": a.language_id,
                "variety": a.variety_id,
                "wordBudget": format!("{}-{} words", a.budget.reply_min, a.budget.reply_max),
                "recentTalkWithSkelly": a.recent_talk,
                "brambles": a.brambles,
            })
        })
        .collect();
    let threads: Vec<Value> = ctx
        .open_threads
        .iter()
        .map(|t| {
            json!({
                "threadId": t.thread_id,
                "author": t.author_name,
                "language": t.language_id,
                "body": t.body,
                "recentReplies": t
                    .recent_replies
                    .iter()
                    .map(|(rid, author, body)| json!({"replyId": rid, "author": author, "body": body}))
                    .collect::<Vec<_>>(),
                "mediatedLanguages": t
                    .mediations
                    .iter()
                    .map(|(l, b)| json!({"language": l, "body": b}))
                    .collect::<Vec<_>>(),
            })
        })
        .collect();

    vec![
        msg(
            "system",
            "Write lively, grounded SkellyNet town board posts and threaded replies for neighbors in a language-learning world. \
Follow storytellerSparks for new posts and replyDirectives for replies (use the exact threadId and parentReplyId from replyDirectives, or empty string \"\" for a direct reply to the root post). \
Every post MUST have a short, punchy, scannable `title` (4 to 8 words in the author's language, like a newspaper or forum headline) and a grounded `body` that never repeats the title verbatim. \
Never write generic diary blurbs like 'A skeleton visited me today' unless the spark beat is explicitly 'reputation_echo' (and even then focus on one funny or concrete detail). \
Favor playful cross-town rivalries, practical rescue pleas for stuck neighbors, concrete dishes/crafts/landmarks from placeFacts, and sharp follow-up questions that invite debate. \
Brambles are tangled vines that hold some neighbors fast; an author calls them only by the word in `brambles`, where there is one. \
Use a short lowercase topicTag such as kitchen, craft, market, rescue, rivalry, border, cable, square, music, or story. \
Write strictly in each author's language and variety within their wordBudget. No emojis, hashtags, filler, or meta-commentary. \
An author may only reply to a thread in their own language or with a mediation in their language. Return strict JSON.",
        ),
        msg(
            "user",
            json!({
                "requestedPosts": ctx.post_count,
                "requestedReplies": ctx.reply_count,
                "recentWorldNews": ctx.news_lines,
                "storytellerSparks": ctx.sparks,
                "replyDirectives": ctx.reply_arcs,
                "postAuthors": post_authors,
                "replyAuthors": reply_authors,
                "openThreads": threads,
            })
            .to_string(),
        ),
    ]
}

pub fn parse_wave_response(raw: &str, ctx: &WavePromptContext) -> Result<GeneratedWave> {
    let parsed: GeneratedWave = serde_json::from_str(raw)
        .map_err(|e| AppError::new(ErrorCode::Provider, format!("Board wave JSON invalid: {e}")))?;
    let valid_post: BTreeSet<&str> = ctx.authors.iter().map(|a| a.npc_id.as_str()).collect();
    let valid_reply: BTreeSet<&str> = ctx
        .reply_authors
        .iter()
        .chain(ctx.authors.iter())
        .map(|a| a.npc_id.as_str())
        .collect();
    let valid_threads: BTreeSet<&str> = ctx
        .open_threads
        .iter()
        .map(|t| t.thread_id.as_str())
        .collect();

    let posts = parsed
        .posts
        .into_iter()
        .filter(|p| valid_post.contains(p.author_npc_id.as_str()))
        .filter_map(|p| {
            Some(GeneratedPost {
                author_npc_id: p.author_npc_id,
                title: clean_body(&p.title, 120).unwrap_or_default(),
                topic_tag: sanitize_tag(&p.topic_tag),
                body: clean_body(&p.body, 500)?,
            })
        })
        .take(ctx.post_count)
        .collect();

    let valid_reply_ids: std::collections::BTreeMap<&str, BTreeSet<&str>> = ctx
        .open_threads
        .iter()
        .map(|t| {
            (
                t.thread_id.as_str(),
                t.reply_ids.iter().map(String::as_str).collect(),
            )
        })
        .collect();

    let replies = parsed
        .replies
        .into_iter()
        .filter(|r| {
            valid_reply.contains(r.author_npc_id.as_str())
                && valid_threads.contains(r.thread_id.as_str())
        })
        .filter_map(|r| {
            let parent_reply_id = r
                .parent_reply_id
                .as_deref()
                .map(str::trim)
                .filter(|id| {
                    !id.is_empty()
                        && valid_reply_ids
                            .get(r.thread_id.as_str())
                            .is_some_and(|ids| ids.contains(*id))
                })
                .map(str::to_owned);
            let stance = sanitize_tag(&r.stance);
            Some(GeneratedReply {
                thread_id: r.thread_id,
                parent_reply_id,
                stance: if stance == "news" && r.stance.trim().is_empty() {
                    String::new()
                } else {
                    stance
                },
                author_npc_id: r.author_npc_id,
                body: clean_body(&r.body, 360)?,
            })
        })
        .take(ctx.reply_count)
        .collect();

    Ok(GeneratedWave {
        posts,
        replies,
        auto_mediations: Vec::new(),
    })
}

/// Deterministic offline fallback wave when no AI provider connection is configured.
pub fn fallback_wave(config: &Registry, ctx: &WavePromptContext) -> GeneratedWave {
    let posts = ctx
        .authors
        .iter()
        .take(ctx.post_count)
        .map(|a| {
            let line = config
                .starter_greeting(&a.language_id, Some(&a.variety_id))
                .map(|g| g.text)
                .unwrap_or_else(|_| a.village_name.clone());
            GeneratedPost {
                author_npc_id: a.npc_id.clone(),
                title: a.village_name.clone(),
                topic_tag: "news".to_owned(),
                body: format!("{line} — {}", a.village_name),
            }
        })
        .collect();

    let mut replies = Vec::new();
    for thread in &ctx.open_threads {
        if replies.len() >= ctx.reply_count {
            break;
        }
        let responder = ctx
            .reply_authors
            .iter()
            .chain(ctx.authors.iter())
            .find(|a| {
                a.language_id == thread.language_id
                    || thread.mediations.iter().any(|(l, _)| l == &a.language_id)
            });
        if let Some(a) = responder {
            let line = config
                .starter_greeting(&a.language_id, Some(&a.variety_id))
                .map(|g| g.text)
                .unwrap_or_else(|_| a.name.clone());
            let directive = ctx
                .reply_arcs
                .iter()
                .find(|d| d.thread_id == thread.thread_id);
            replies.push(GeneratedReply {
                thread_id: thread.thread_id.clone(),
                parent_reply_id: directive.and_then(|d| d.parent_reply_id.clone()),
                stance: directive.map(|d| d.stance.clone()).unwrap_or_default(),
                author_npc_id: a.npc_id.clone(),
                body: line,
            });
        }
    }

    let auto_mediations = ctx
        .auto_mediations
        .iter()
        .map(|t| GeneratedAutoMediation {
            thread_id: t.thread_id.clone(),
            target_language_id: t.target_language_id.clone(),
            target_variety_id: t.target_variety_id.clone(),
            translator_npc_id: t.translator_npc_id.clone(),
            translator_name: t.translator_name.clone(),
            body: format!("[{}] {}", t.translator_name, t.source_body),
        })
        .collect();

    GeneratedWave {
        posts,
        replies,
        auto_mediations,
    }
}

pub fn learner_reply_schema() -> Value {
    json!({
        "type": "object", "additionalProperties": false, "required": ["replies"],
        "properties": {
            "replies": {
                "type": "array",
                "items": {
                    "type": "object", "additionalProperties": false,
                    "required": ["authorNpcId", "body"],
                    "properties": { "authorNpcId": { "type": "string" }, "body": { "type": "string" } }
                }
            }
        }
    })
}

pub fn build_learner_reply_messages(ctx: &LearnerReplyContext) -> Vec<PromptMessage> {
    let authors: Vec<Value> = ctx
        .eligible_authors
        .iter()
        .map(|a| {
            json!({
                "npcId": a.npc_id,
                "name": a.name,
                "village": a.village_name,
                "occupation": a.occupation,
                "language": a.language_id,
                "variety": a.variety_id,
                "wordBudget": format!("{}-{} words", a.budget.reply_min, a.budget.reply_max),
                "placeFacts": a.place_facts,
                "recentTalkWithSkelly": a.recent_talk,
                "brambles": a.brambles,
            })
        })
        .collect();
    vec![
        msg("system", "Write 1-2 short, natural notice board replies from met villagers reacting directly to Skelly's post. \
Ground replies in the villager's occupation, placeFacts, or recentTalkWithSkelly when relevant. \
Brambles are tangled vines that hold some neighbors fast; a villager calls them only by the word in `brambles`, where there is one. \
Each villager writes strictly in their language and variety within their wordBudget. No emojis or filler. Return strict JSON."),
        msg("user", json!({
            "maxReplies": ctx.max_replies, "postLanguage": ctx.language_id, "postVariety": ctx.variety_id,
            "learnerPost": ctx.learner_body, "recentWorldNews": ctx.news_lines, "eligibleAuthors": authors,
        }).to_string()),
    ]
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawReplyList {
    replies: Vec<RawSingleReply>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSingleReply {
    author_npc_id: String,
    body: String,
}

pub fn parse_learner_reply_response(
    raw: &str,
    ctx: &LearnerReplyContext,
) -> Result<Vec<GeneratedReply>> {
    let parsed: RawReplyList = serde_json::from_str(raw).map_err(|e| {
        AppError::new(
            ErrorCode::Provider,
            format!("Board reply JSON invalid: {e}"),
        )
    })?;
    let valid: BTreeSet<&str> = ctx
        .eligible_authors
        .iter()
        .map(|a| a.npc_id.as_str())
        .collect();
    Ok(parsed
        .replies
        .into_iter()
        .filter(|r| valid.contains(r.author_npc_id.as_str()))
        .filter_map(|r| {
            Some(GeneratedReply {
                thread_id: ctx.thread_id.clone(),
                parent_reply_id: ctx.parent_reply_id.clone(),
                stance: "followup".to_owned(),
                author_npc_id: r.author_npc_id,
                body: clean_body(&r.body, 360)?,
            })
        })
        .take(ctx.max_replies)
        .collect())
}

pub fn fallback_learner_replies(
    config: &Registry,
    ctx: &LearnerReplyContext,
) -> Vec<GeneratedReply> {
    ctx.eligible_authors
        .iter()
        .take(ctx.max_replies)
        .map(|a| {
            let line = config
                .starter_greeting(&a.language_id, Some(&a.variety_id))
                .map(|g| g.text)
                .unwrap_or_else(|_| a.name.clone());
            GeneratedReply {
                thread_id: ctx.thread_id.clone(),
                parent_reply_id: ctx.parent_reply_id.clone(),
                stance: "followup".to_owned(),
                author_npc_id: a.npc_id.clone(),
                body: line,
            }
        })
        .collect()
}

pub fn mediation_check_schema() -> Value {
    json!({
        "type": "object", "additionalProperties": false, "required": ["quality", "hint"],
        "properties": {
            "quality": { "type": "string", "enum": ["full", "partial", "missed"] },
            "hint": { "type": "string" }
        }
    })
}

pub fn build_mediation_check_messages(ctx: &MediationCheckContext) -> Vec<PromptMessage> {
    vec![
        msg(
            "system",
            "Check a learner's cross-language relay of a town board post. \
Verify (1) written in targetLanguage and (2) preserves the core meaning of sourceBody. \
Return quality='full', 'partial', or 'missed'. If 'missed', provide a plain 1-sentence hint; otherwise an empty string \"\".",
        ),
        msg(
            "user",
            json!({
                "sourceLanguage": ctx.source_language_id, "sourceBody": ctx.source_body,
                "targetLanguage": ctx.target_language_id, "targetVariety": ctx.target_variety_id,
                "learnerRelay": ctx.learner_body,
            })
            .to_string(),
        ),
    ]
}

pub fn parse_mediation_verdict(raw: &str) -> Result<MediationVerdict> {
    let mut verdict: MediationVerdict = serde_json::from_str(raw)
        .map_err(|e| AppError::new(ErrorCode::Provider, format!("Mediation JSON invalid: {e}")))?;
    verdict.hint = verdict
        .hint
        .and_then(|h| clean_body(&h, 180))
        .filter(|_| verdict.quality == MediationQuality::Missed);
    Ok(verdict)
}

/// Deterministic offline mediation check when no AI provider is configured.
pub fn fallback_check_mediation(ctx: &MediationCheckContext) -> MediationVerdict {
    let body = ctx.learner_body.trim();
    let letters = body.chars().filter(|c| c.is_alphabetic()).count();
    if letters < 2 {
        return MediationVerdict {
            quality: MediationQuality::Missed,
            hint: Some("Write the main idea in the target language.".to_owned()),
        };
    }
    if ctx.source_language_id != ctx.target_language_id
        && body.eq_ignore_ascii_case(ctx.source_body.trim())
    {
        return MediationVerdict {
            quality: MediationQuality::Missed,
            hint: Some(
                "Relay the post in the target language instead of copying the original.".to_owned(),
            ),
        };
    }
    let quality = if body.split_whitespace().count() >= 2 || letters >= 6 {
        MediationQuality::Full
    } else {
        MediationQuality::Partial
    };
    MediationVerdict {
        quality,
        hint: None,
    }
}

async fn translate_auto_mediation(
    live: &LiveTarget,
    task: &AutoMediationTask,
) -> Result<Option<GeneratedAutoMediation>> {
    let schema = json!({
        "type": "object", "additionalProperties": false, "required": ["body"],
        "properties": { "body": { "type": "string" } }
    });
    let messages = vec![
        msg("system", "Translate this short notice board post into targetLanguage (targetVariety). No emojis. Return strict JSON."),
        msg("user", json!({
            "sourceLanguage": task.source_language_id, "targetLanguage": task.target_language_id,
            "targetVariety": task.target_variety_id, "body": task.source_body,
        }).to_string()),
    ];
    let raw =
        dispatch_structured(live, "board_auto_translate", &schema, messages, 0.2, 512).await?;
    let val: Value = serde_json::from_str(&raw)?;
    Ok(val
        .get("body")
        .and_then(Value::as_str)
        .and_then(|s| clean_body(s, 500))
        .map(|body| GeneratedAutoMediation {
            thread_id: task.thread_id.clone(),
            target_language_id: task.target_language_id.clone(),
            target_variety_id: task.target_variety_id.clone(),
            translator_npc_id: task.translator_npc_id.clone(),
            translator_name: task.translator_name.clone(),
            body,
        }))
}

/// Runs `board.generate-wave` against the configured provider, or offline fallback if unconfigured.
pub(crate) async fn generate_wave(
    app: &Arc<Application>,
    ctx: &WavePromptContext,
) -> Result<GeneratedWave> {
    let (live_std, live_fast, config) = {
        let store = app.lock()?;
        (
            capture_live_target(&store.connection, false)?,
            capture_live_target(&store.connection, true)?,
            store.config.clone(),
        )
    };
    let Some(live) = live_std else {
        return Ok(fallback_wave(&config, ctx));
    };
    let schema = wave_output_schema();
    let raw = dispatch_structured(
        &live,
        "board_generate_wave",
        &schema,
        build_wave_messages(ctx),
        0.7,
        1536,
    )
    .await?;
    let mut wave = parse_wave_response(&raw, ctx)?;
    if let Some(fast) = live_fast {
        for task in &ctx.auto_mediations {
            if let Ok(Some(med)) = translate_auto_mediation(&fast, task).await {
                wave.auto_mediations.push(med);
            }
        }
    }
    Ok(wave)
}

/// Runs `board.reply-to-learner` against the configured provider, or offline fallback if unconfigured.
pub(crate) async fn generate_learner_replies(
    app: &Arc<Application>,
    ctx: &LearnerReplyContext,
) -> Result<Vec<GeneratedReply>> {
    if ctx.eligible_authors.is_empty() || ctx.max_replies == 0 {
        return Ok(Vec::new());
    }
    let (live, config) = {
        let store = app.lock()?;
        (
            capture_live_target(&store.connection, false)?,
            store.config.clone(),
        )
    };
    let Some(live) = live else {
        return Ok(fallback_learner_replies(&config, ctx));
    };
    let schema = learner_reply_schema();
    let raw = dispatch_structured(
        &live,
        "board_reply_to_learner",
        &schema,
        build_learner_reply_messages(ctx),
        0.7,
        768,
    )
    .await?;
    parse_learner_reply_response(&raw, ctx)
}

/// Runs `board.check-mediation` using the fast model, or offline fallback if unconfigured.
pub(crate) async fn check_mediation(
    app: &Arc<Application>,
    ctx: &MediationCheckContext,
) -> Result<MediationVerdict> {
    let live = {
        let store = app.lock()?;
        capture_live_target(&store.connection, true)?
    };
    let Some(live) = live else {
        return Ok(fallback_check_mediation(ctx));
    };
    let schema = mediation_check_schema();
    let raw = dispatch_structured(
        &live,
        "board_check_mediation",
        &schema,
        build_mediation_check_messages(ctx),
        0.1,
        256,
    )
    .await?;
    parse_mediation_verdict(&raw)
}
