//! Town Message Board / Postman Network domain engine.
//!
//! Owns durable board snapshots, lazy daily wave planning & atomic adoption, paid postman
//! refreshes, original learner posts, cross-language mediation with a hard Rust monolingual
//! reply barrier, bilingual translator/moderator recruitment, and the compact world news ledger.
pub mod ai;
pub mod cadence;
mod gains;
pub(super) mod games;
pub mod ledger;
pub mod living;
pub mod network;
pub mod storyteller;
mod towns;
pub mod translators;
pub mod upgrades;

#[cfg(test)]
mod tests;

use super::{earnings, overland, store};
use crate::application::Application;
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Arc;
use ts_rs::TS;
use uuid::Uuid;

const MAX_LEARNER_BODY_CHARS: usize = 600;
const LEARNER_NAME: &str = "Skelly";

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardSnapshot {
    pub session_id: String,
    pub unlocked: bool,
    pub tier: u32,
    #[ts(type = "number")]
    pub coins: i64,
    pub paid_refreshes_remaining: u32,
    pub paid_refresh_cost: u32,
    pub learner_posts_remaining: u32,
    pub wave_pending: bool,
    pub last_seen_at: String,
    pub unread_count: u32,
    pub threads: Vec<BoardThreadView>,
    pub author_profiles: Vec<living::BoardAuthorProfileView>,
    pub translators: Vec<BoardTranslatorView>,
    pub hireable: Vec<BoardCandidateView>,
    pub clues: Vec<BoardPairClue>,
    pub bridges: Vec<BoardBridgeEdge>,
    pub languages: Vec<BoardLanguageOption>,
    pub network: network::SkellyNetSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardThreadView {
    pub id: String,
    pub author_kind: String,
    pub author_npc_id: Option<String>,
    pub author_name: String,
    pub village_id: Option<String>,
    pub village_name: String,
    pub language_id: String,
    pub variety_id: String,
    pub topic_tag: String,
    pub title: String,
    pub body: String,
    pub context_kind: String,
    pub context_label: String,
    pub score: u32,
    pub learner_upvoted: bool,
    pub lead_kind: String,
    pub lead_village_id: Option<String>,
    pub lead_place_id: Option<String>,
    pub lead_npc_name: String,
    pub lead_item_id: Option<String>,
    pub lead_item_label: Option<String>,
    pub lead_reward_coins: u32,
    pub lead_resolved: bool,
    #[ts(type = "number")]
    pub created_day: i64,
    pub created_at: String,
    pub last_activity_at: String,
    pub is_new: bool,
    pub replies: Vec<BoardReplyView>,
    pub mediations: Vec<BoardMediationView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardReplyView {
    pub id: String,
    pub thread_id: String,
    pub parent_reply_id: Option<String>,
    pub stance: String,
    pub author_kind: String,
    pub author_npc_id: Option<String>,
    pub author_name: String,
    pub village_id: Option<String>,
    pub village_name: String,
    pub language_id: String,
    pub variety_id: String,
    pub body: String,
    pub score: u32,
    pub learner_upvoted: bool,
    pub is_new: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardMediationView {
    pub id: String,
    pub thread_id: String,
    pub target_language_id: String,
    pub target_variety_id: String,
    pub mediated_by: String,
    pub translator_npc_id: Option<String>,
    pub mediator_name: String,
    pub body: String,
    pub quality: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardTranslatorView {
    pub id: String,
    pub npc_id: String,
    pub npc_name: String,
    pub village_id: String,
    pub village_name: String,
    pub lang_a: String,
    pub lang_b: String,
    pub tier: u32,
    pub upgrade_cost: u32,
    pub fee_per_translation: u32,
    pub translations_done: u32,
    pub paused_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardCandidateView {
    pub npc_id: String,
    pub npc_name: String,
    pub village_id: String,
    pub village_name: String,
    pub lang_a: String,
    pub lang_b: String,
    pub hire_cost: u32,
    pub is_guest: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardPairClue {
    pub lang_a: String,
    pub lang_b: String,
    pub example_city: Option<String>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub cafe_hint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardBridgeEdge {
    pub lang_a: String,
    pub lang_b: String,
    pub hops: u32,
    pub via_language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardLanguageOption {
    pub language_id: String,
    pub variety_id: String,
    pub recording_conversation_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TriggerBoardWaveInput {
    pub paid: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateBoardPostInput {
    pub language_id: String,
    pub variety_id: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MediateBoardThreadInput {
    pub thread_id: String,
    pub target_language_id: String,
    pub target_variety_id: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TranslatorMediateBoardThreadInput {
    pub thread_id: String,
    pub target_language_id: String,
    pub target_variety_id: String,
}

#[derive(Debug, Clone)]
pub struct PreparedTranslatorMediation {
    pub learner: String,
    pub fee_coins: u32,
    pub task: ai::AutoMediationTask,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoardNpcInput {
    pub npc_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReplyToBoardThreadInput {
    pub thread_id: String,
    pub parent_reply_id: Option<String>,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeleteBoardThreadInput {
    pub thread_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeleteBoardReplyInput {
    pub reply_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SkellyNetNodeInput {
    pub village_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SkellyNetCableInput {
    pub village_a: String,
    pub village_b: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardReplyResult {
    pub snapshot: BoardSnapshot,
    pub reply_id: String,
    pub coins_awarded: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardPostResult {
    pub snapshot: BoardSnapshot,
    pub thread_id: String,
    pub coins_awarded: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardMediationResult {
    pub accepted: bool,
    pub quality: String,
    pub hint: Option<String>,
    pub coins_awarded: u32,
    pub snapshot: BoardSnapshot,
}

#[derive(Debug, Clone)]
pub struct PreparedWave {
    pub learner: String,
    pub day: i64,
    pub paid: bool,
    pub news_ids: Vec<String>,
    pub ctx: ai::WavePromptContext,
}

#[derive(Debug, Clone)]
pub struct PreparedLearnerReplies {
    pub learner: String,
    pub ctx: ai::LearnerReplyContext,
}

#[derive(Debug, Clone)]
pub struct PreparedMediation {
    pub learner: String,
    pub ctx: ai::MediationCheckContext,
}

fn refuse(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::Validation, message)
}

fn validate_language_variety(config: &Registry, language_id: &str, variety_id: &str) -> Result<()> {
    let lang = config.language(language_id)?;
    if !lang.varieties.iter().any(|v| v.id == variety_id) {
        return Err(refuse(format!(
            "Variety '{variety_id}' does not belong to language '{language_id}'."
        )));
    }
    Ok(())
}

fn validate_learner_body(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(refuse("Write a short message before posting."));
    }
    if trimmed.contains('\0') {
        return Err(refuse("Message contains an invalid character."));
    }
    if trimmed.chars().count() > MAX_LEARNER_BODY_CHARS {
        return Err(refuse(format!(
            "Board messages can be at most {MAX_LEARNER_BODY_CHARS} characters."
        )));
    }
    Ok(trimmed.to_owned())
}

/// Ensures board unlock + cleans legacy stub posts inside a transaction, then returns the 0 ms snapshot.
pub fn open_board(db: &Connection, session_id: &str, config: &Registry) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    let today = cadence::current_day(db)?;
    cadence::ensure_unlocked_and_seeded(db, &learner, config, today)?;
    cadence::prune_legacy_welcome_stubs(db, &learner)?;
    let _ = living::resolve_completed_leads(db, &learner, config)?;
    read_board_snapshot(db, session_id, config)
}

/// Pure 0 ms read of persisted Town Message Board state (zero AI calls, no DB writes).
pub fn read_board_snapshot(
    db: &Connection,
    session_id: &str,
    config: &Registry,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    let today = cadence::current_day(db)?;
    let unlocked = cadence::is_board_unlocked(db, &learner)?;
    let tier = cadence::network_tier(db, &learner)?;
    let coins = earnings::balance(db, &learner)?;
    let state = cadence::read_state(db, &learner)?;
    let lang_pairs = cadence::network_languages(db, &learner)?;
    let met_languages: Vec<String> = lang_pairs.iter().map(|l| l.language_id.clone()).collect();
    let languages = lang_pairs
        .into_iter()
        .map(|item| BoardLanguageOption {
            language_id: item.language_id,
            variety_id: item.variety_id,
            recording_conversation_id: item.recording_conversation_id,
        })
        .collect();

    let net = network::for_screen(db, &learner, config)?;
    if !unlocked {
        return Ok(BoardSnapshot {
            session_id: session_id.to_owned(),
            unlocked: false,
            tier: 0,
            coins,
            paid_refreshes_remaining: cadence::MAX_PAID_REFRESHES_PER_DAY,
            paid_refresh_cost: cadence::PAID_REFRESH_COST,
            learner_posts_remaining: cadence::MAX_LEARNER_POSTS_REWARDED_PER_DAY,
            wave_pending: false,
            last_seen_at: String::new(),
            unread_count: 0,
            threads: Vec::new(),
            author_profiles: Vec::new(),
            translators: Vec::new(),
            hireable: Vec::new(),
            clues: Vec::new(),
            bridges: Vec::new(),
            languages,
            network: net,
        });
    }

    let translators_list = translators::list_translators(db, &learner)?;
    let bridges = translators::compute_bridges(&translators_list);
    let hireable = translators::list_hireable_candidates(db, &learner, config, &met_languages)?;
    let clues = translators::compute_clues(config, &met_languages, &bridges);
    let mut threads = cadence::read_active_threads(db, &learner)?;
    let last_seen_at = living::read_last_seen_at(db, &learner)?;
    let unread_count = living::hydrate_threads(db, &learner, config, &last_seen_at, &mut threads)?;
    let author_profiles = living::build_author_profiles(db, &learner, config, &net, &threads)?;
    let last_day = state.as_ref().map_or(0, |s| s.last_generated_day);
    let wave_pending = !cadence::eligible_met_npcs(db, &learner, config)?.is_empty()
        && cadence::wave_plan_with_heartbeat(last_day, today, tier, net.heartbeat_level).waves > 0;

    Ok(BoardSnapshot {
        session_id: session_id.to_owned(),
        unlocked: true,
        tier,
        coins,
        paid_refreshes_remaining: cadence::paid_refreshes_remaining(state.as_ref(), today),
        paid_refresh_cost: cadence::PAID_REFRESH_COST,
        learner_posts_remaining: cadence::learner_posts_remaining(state.as_ref(), today),
        wave_pending,
        last_seen_at,
        unread_count,
        threads,
        author_profiles,
        translators: translators_list,
        hireable,
        clues,
        bridges,
        languages,
        network: net,
    })
}

/// Validates and captures typed prompt context for a daily or paid wave without debiting coins.
pub fn prepare_board_wave(
    db: &Connection,
    config: &Registry,
    input: &TriggerBoardWaveInput,
) -> Result<Option<PreparedWave>> {
    let learner = store::learner_id(db)?;
    let today = cadence::current_day(db)?;
    let Some(state) = cadence::ensure_unlocked_and_seeded(db, &learner, config, today)? else {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    };
    let tier = cadence::network_tier(db, &learner)?;
    let net = network::compute_network(db, &learner, config)?;

    let (plan, nonce) = if input.paid {
        let used = cadence::paid_refreshes_used_today(Some(&state), today);
        if used >= cadence::MAX_PAID_REFRESHES_PER_DAY {
            return Err(refuse(format!(
                "The postman has already made {} extra deliveries today.",
                cadence::MAX_PAID_REFRESHES_PER_DAY
            )));
        }
        let balance = earnings::balance(db, &learner)?;
        if balance < i64::from(cadence::PAID_REFRESH_COST) {
            return Err(refuse(format!(
                "Not enough coins: need {}, currently have {balance}.",
                cadence::PAID_REFRESH_COST
            )));
        }
        (
            cadence::paid_wave_plan_with_heartbeat(tier, net.heartbeat_level),
            used + 1,
        )
    } else {
        let plan = cadence::wave_plan_with_heartbeat(
            state.last_generated_day,
            today,
            tier,
            net.heartbeat_level,
        );
        if plan.waves == 0 {
            return Ok(None);
        }
        (plan, 0)
    };

    let authors =
        cadence::select_wave_authors(db, &learner, config, today, nonce, plan.post_count)?;
    let reply_authors = cadence::board_voice_npcs(db, &learner, config)?;
    if authors.is_empty() && reply_authors.is_empty() {
        return Err(refuse(
            "Meet at least one villager in conversation before calling the postman.",
        ));
    }
    let mut active_threads = cadence::read_active_threads(db, &learner)?;
    let last_seen_at = living::read_last_seen_at(db, &learner)?;
    let _ = living::hydrate_threads(db, &learner, config, &last_seen_at, &mut active_threads)?;
    let stuck_leads = living::find_stuck_neighbors(db, &learner, &net)?;
    let open_threads = active_threads
        .iter()
        .take(10)
        .map(|t| ai::OpenThreadPrompt {
            thread_id: t.id.clone(),
            author_name: t.author_name.clone(),
            language_id: t.language_id.clone(),
            variety_id: t.variety_id.clone(),
            body: t.body.clone(),
            mediations: t
                .mediations
                .iter()
                .map(|m| (m.target_language_id.clone(), m.body.clone()))
                .collect(),
            reply_ids: t.replies.iter().map(|r| r.id.clone()).collect(),
            recent_replies: t
                .replies
                .iter()
                .rev()
                .take(4)
                .rev()
                .map(|r| (r.id.clone(), r.author_name.clone(), r.body.clone()))
                .collect(),
        })
        .collect();
    let (news_ids, news_lines): (Vec<String>, Vec<String>) =
        ledger::top_news_for_board(db, &learner, 4)?
            .into_iter()
            .unzip();
    let skelly_dossier = cadence::skelly_dossier(db, &learner, config)?;
    let recent_board_topics = cadence::recent_board_topics(db, &learner, 12)?;
    let auto_mediations = translators::select_auto_mediations(
        db,
        &learner,
        tier,
        net.heartbeat_level,
        &active_threads,
    )?;
    let games = games::to_write_about(db, &learner, plan.post_count)?;
    let gift_offer = if living::can_offer_board_gift(db, &learner, today)? {
        living::pick_gift_item(config, today, active_threads.len() + nonce as usize)
    } else {
        None
    };
    let story = storyteller::plan_wave(
        &net,
        &authors,
        &reply_authors,
        &active_threads,
        &news_lines,
        &skelly_dossier,
        &stuck_leads,
        &games,
        gift_offer,
        plan.reply_count,
        today,
    );
    let written = story.sparks.iter().filter_map(|spark| spark.story.as_ref());
    let news_ids = news_ids
        .into_iter()
        .chain(written.map(|story| story.news_id.clone()))
        .collect();

    Ok(Some(PreparedWave {
        learner,
        day: today,
        paid: input.paid,
        news_ids,
        ctx: ai::WavePromptContext {
            authors,
            reply_authors,
            open_threads,
            news_lines,
            skelly_dossier,
            recent_board_topics,
            post_count: plan.post_count,
            reply_count: plan.reply_count,
            auto_mediations,
            sparks: story.sparks,
            reply_arcs: story.reply_arcs,
        },
    }))
}

/// Atomically adopts a generated wave inside the caller's transaction (debiting paid refreshes ONLY here).
pub fn adopt_board_wave(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    prepared: &PreparedWave,
    generated: &ai::GeneratedWave,
) -> Result<BoardSnapshot> {
    let state = cadence::read_state(db, &prepared.learner)?
        .ok_or_else(|| refuse("Board is not unlocked."))?;
    if prepared.paid {
        let used = cadence::paid_refreshes_used_today(Some(&state), prepared.day);
        if used >= cadence::MAX_PAID_REFRESHES_PER_DAY {
            return Err(refuse(format!(
                "The postman has already made {} extra deliveries today.",
                cadence::MAX_PAID_REFRESHES_PER_DAY
            )));
        }
        let balance = earnings::balance(db, &prepared.learner)?;
        if balance < i64::from(cadence::PAID_REFRESH_COST) {
            return Err(refuse(format!(
                "Not enough coins: need {}, currently have {balance}.",
                cadence::PAID_REFRESH_COST
            )));
        }
        earnings::record(
            db,
            &prepared.learner,
            config,
            earnings::Entry {
                village: None,
                delta: -i64::from(cadence::PAID_REFRESH_COST),
                reason: "shop_purchase",
                source_kind: "transaction",
                source: &format!("board_refresh:{}:{}", prepared.day, Uuid::new_v4()),
                details: serde_json::json!({ "kind": "board_refresh", "day": prepared.day }),
            },
        )?;
        db.execute(
            "UPDATE board_state SET paid_refreshes_day=?1, paid_refreshes_count=?2 WHERE learner_id=?3",
            params![prepared.day, used + 1, prepared.learner],
        )?;
    } else {
        db.execute(
            "UPDATE board_state SET last_generated_day=?1 WHERE learner_id=?2",
            params![prepared.day, prepared.learner],
        )?;
    }

    for med in &generated.auto_mediations {
        let already: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM board_mediations WHERE thread_id=?1 AND target_language_id=?2)",
            params![med.thread_id, med.target_language_id],
            |r| r.get(0),
        )?;
        if already {
            continue;
        }
        if !translators::charge_auto_mediation_fee(
            db,
            &prepared.learner,
            config,
            &med.translator_npc_id,
            &med.thread_id,
            &med.target_language_id,
        )? {
            continue;
        }
        db.execute(
            "INSERT INTO board_mediations(id,thread_id,target_language_id,target_variety_id,
                mediated_by,translator_npc_id,mediator_name,body,quality)
             VALUES(?1,?2,?3,?4,'translator',?5,?6,?7,'full') ON CONFLICT(thread_id,target_language_id) DO NOTHING",
            params![Uuid::new_v4().to_string(), med.thread_id, med.target_language_id, med.target_variety_id,
                    med.translator_npc_id, med.translator_name, med.body],
        )?;
    }

    let author_map: BTreeMap<&str, &cadence::EligibleAuthor> = prepared
        .ctx
        .authors
        .iter()
        .chain(prepared.ctx.reply_authors.iter())
        .map(|a| (a.npc_id.as_str(), a))
        .collect();
    let net = network::compute_network(db, &prepared.learner, config)?;
    let spark_by_author: BTreeMap<&str, &storyteller::SparkDirective> = prepared
        .ctx
        .sparks
        .iter()
        .map(|s| (s.author_npc_id.as_str(), s))
        .collect();
    let mut new_thread_ids: Vec<String> = Vec::with_capacity(generated.posts.len());
    for (post_idx, post) in generated.posts.iter().enumerate() {
        let Some(a) = author_map.get(post.author_npc_id.as_str()) else {
            new_thread_ids.push(String::new());
            continue;
        };
        let thread_id = Uuid::new_v4().to_string();
        db.execute(
            "INSERT INTO board_threads(id,learner_id,author_kind,author_npc_id,author_name,
                village_id,village_name,language_id,variety_id,topic_tag,body,created_day)
             VALUES(?1,?2,'npc',?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                thread_id,
                prepared.learner,
                a.npc_id,
                a.name,
                a.village_id,
                a.village_name,
                a.language_id,
                a.variety_id,
                post.topic_tag,
                post.body,
                prepared.day
            ],
        )?;
        let spark = spark_by_author.get(a.npc_id.as_str()).copied();
        let meta = living::ThreadMetaSeed {
            title: post.title.clone(),
            context_kind: spark.map(|s| s.context_kind.clone()).unwrap_or_default(),
            context_label: spark.map(|s| s.context_label.clone()).unwrap_or_default(),
            npc_upvotes: living::initial_npc_upvotes(&net, &a.village_id, post_idx),
            lead_kind: spark.map(|s| s.lead_kind.clone()).unwrap_or_default(),
            lead_village_id: spark.and_then(|s| s.lead_village_id.clone()),
            lead_place_id: spark.and_then(|s| s.lead_place_id.clone()),
            lead_npc_name: spark.map(|s| s.lead_npc_name.clone()).unwrap_or_default(),
            lead_reward_coins: spark.map_or(0, |s| s.lead_reward_coins),
        };
        living::seed_thread_meta(db, &thread_id, &meta)?;
        new_thread_ids.push(thread_id);
    }
    insert_npc_replies(db, &author_map, &generated.replies, &new_thread_ids)?;
    ledger::mark_referenced(db, &prepared.news_ids)?;
    cadence::prune_archived_threads(db, &prepared.learner)?;
    read_board_snapshot(db, session_id, config)
}

fn insert_npc_replies(
    db: &Connection,
    authors: &BTreeMap<&str, &cadence::EligibleAuthor>,
    replies: &[ai::GeneratedReply],
    new_thread_ids: &[String],
) -> Result<()> {
    let mut inserted_ids: Vec<Option<String>> = Vec::with_capacity(replies.len());
    for reply in replies {
        let resolved_thread_id: &str = if let Some(idx) = reply
            .thread_id
            .strip_prefix("new:")
            .and_then(|n| n.parse::<usize>().ok())
        {
            match new_thread_ids.get(idx).map(String::as_str) {
                Some(id) if !id.is_empty() => id,
                _ => {
                    inserted_ids.push(None);
                    continue;
                }
            }
        } else {
            reply.thread_id.as_str()
        };
        let Some(a) = authors.get(reply.author_npc_id.as_str()) else {
            inserted_ids.push(None);
            continue;
        };
        if !translators::can_npc_reply_to_thread(db, resolved_thread_id, &a.language_id)? {
            inserted_ids.push(None);
            continue;
        }
        let resolved_parent: Option<String> = match reply.parent_reply_id.as_deref() {
            Some(pid) if pid.starts_with("new_reply:") => pid
                .strip_prefix("new_reply:")
                .and_then(|n| n.parse::<usize>().ok())
                .and_then(|idx| inserted_ids.get(idx).and_then(|opt| opt.clone())),
            other => other.map(str::to_owned),
        };
        let reply_id = Uuid::new_v4().to_string();
        db.execute(
            "INSERT INTO board_replies(id,thread_id,author_kind,author_npc_id,author_name,
                village_id,village_name,language_id,variety_id,body)
             VALUES(?1,?2,'npc',?3,?4,?5,?6,?7,?8,?9)",
            params![
                reply_id,
                resolved_thread_id,
                a.npc_id,
                a.name,
                a.village_id,
                a.village_name,
                a.language_id,
                a.variety_id,
                reply.body
            ],
        )?;
        if resolved_parent.is_some() || !reply.stance.is_empty() {
            db.execute(
                "INSERT INTO board_reply_links(reply_id, parent_reply_id, stance)
                 VALUES(?1, ?2, ?3) ON CONFLICT(reply_id) DO NOTHING",
                params![reply_id, resolved_parent, reply.stance],
            )?;
        }
        living::seed_reply_vote(db, &reply_id, 1)?;
        living::touch_thread_activity(db, resolved_thread_id, 1)?;
        inserted_ids.push(Some(reply_id));
    }
    Ok(())
}

/// What neighbors know of who answer something that Skelly has written: what Skelly has been doing lately, and other news.
fn news_for_repliers(db: &Connection, learner: &str) -> Result<Vec<String>> {
    let played = games::latest(db, learner)?;
    let news = ledger::top_news_for_board(db, learner, 3)?;
    let news = news.into_iter().map(|(_, line)| line);
    Ok(played.into_iter().chain(news).take(3).collect())
}

/// Persists an original Skelly post immediately, awards +8 coins (up to 3/day), logs `learner_posted`,
/// and prepares 1–2 eligible met-NPC replies.
pub fn create_board_post(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: CreateBoardPostInput,
) -> Result<(BoardPostResult, Option<PreparedLearnerReplies>)> {
    let learner = store::learner_id(db)?;
    let today = cadence::current_day(db)?;
    let Some(state) = cadence::ensure_unlocked_and_seeded(db, &learner, config, today)? else {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    };
    validate_language_variety(config, &input.language_id, &input.variety_id)?;
    let body = validate_learner_body(&input.body)?;

    let active: Option<(String, String)> = db
        .query_row(
            "SELECT v.id,v.name FROM behavioral_state b JOIN villages v ON v.id=b.active_village_id
             WHERE b.learner_id=?1 AND v.archived=0",
            [&learner],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (village_id, village_name) = active.map_or((None, String::new()), |(id, n)| (Some(id), n));

    let thread_id = Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO board_threads(id,learner_id,author_kind,author_npc_id,author_name,
            village_id,village_name,language_id,variety_id,topic_tag,body,created_day)
         VALUES(?1,?2,'learner',NULL,?3,?4,?5,?6,?7,'learner',?8,?9)",
        params![
            thread_id,
            learner,
            LEARNER_NAME,
            village_id,
            village_name,
            input.language_id,
            input.variety_id,
            body,
            today
        ],
    )?;
    living::seed_thread_meta(
        db,
        &thread_id,
        &living::ThreadMetaSeed {
            title: String::new(),
            context_kind: "learner".to_owned(),
            context_label: village_name.clone(),
            npc_upvotes: 1,
            lead_kind: String::new(),
            lead_village_id: None,
            lead_place_id: None,
            lead_npc_name: String::new(),
            lead_reward_coins: 0,
        },
    )?;

    let used_today = cadence::learner_posts_used_today(Some(&state), today);
    let coins_awarded = if used_today < cadence::MAX_LEARNER_POSTS_REWARDED_PER_DAY {
        db.execute(
            "UPDATE board_state SET learner_posts_day=?1, learner_posts_count=?2 WHERE learner_id=?3",
            params![today, used_today + 1, learner],
        )?;
        let awarded = earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: village_id.as_deref(),
                delta: i64::from(cadence::LEARNER_POST_COINS),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("board_post:{thread_id}"),
                details: serde_json::json!({ "kind": "board_post", "threadId": thread_id }),
            },
        )?;
        if awarded.is_some() {
            cadence::LEARNER_POST_COINS
        } else {
            0
        }
    } else {
        0
    };

    ledger::record_news(
        db,
        &learner,
        ledger::NewsEntry {
            event_kind: "learner_posted",
            village_id: village_id.as_deref(),
            npc_id: None,
            language_id: Some(&input.language_id),
            summary_key: "learner_posted",
            args: serde_json::json!({ "village": village_name, "excerpt": body }),
            salience: 3,
        },
    )?;
    cadence::prune_archived_threads(db, &learner)?;

    let prepared_replies = if used_today < cadence::MAX_LEARNER_POSTS_REWARDED_PER_DAY {
        let mut eligible = Vec::new();
        for a in cadence::board_voice_npcs(db, &learner, config)? {
            if translators::can_npc_reply_to_thread(db, &thread_id, &a.language_id)? {
                eligible.push(a);
            }
        }
        (!eligible.is_empty())
            .then(|| -> Result<PreparedLearnerReplies> {
                let news_lines = news_for_repliers(db, &learner)?;
                let skelly_dossier = cadence::skelly_dossier(db, &learner, config)?;
                Ok(PreparedLearnerReplies {
                    learner: learner.clone(),
                    ctx: ai::LearnerReplyContext {
                        thread_id: thread_id.clone(),
                        parent_reply_id: None,
                        language_id: input.language_id,
                        variety_id: input.variety_id,
                        learner_body: body,
                        thread_context: None,
                        eligible_authors: eligible,
                        news_lines,
                        skelly_dossier,
                        max_replies: 2,
                    },
                })
            })
            .transpose()?
    } else {
        None
    };

    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok((
        BoardPostResult {
            snapshot,
            thread_id,
            coins_awarded,
        },
        prepared_replies,
    ))
}

pub fn adopt_learner_post_replies(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    prepared: &PreparedLearnerReplies,
    replies: &[ai::GeneratedReply],
) -> Result<BoardSnapshot> {
    let authors: BTreeMap<&str, &cadence::EligibleAuthor> = prepared
        .ctx
        .eligible_authors
        .iter()
        .map(|a| (a.npc_id.as_str(), a))
        .collect();
    let bounded: Vec<ai::GeneratedReply> = replies
        .iter()
        .take(prepared.ctx.max_replies)
        .cloned()
        .collect();
    insert_npc_replies(db, &authors, &bounded, &[])?;
    read_board_snapshot(db, session_id, config)
}

pub fn prepare_mediation(
    db: &Connection,
    config: &Registry,
    input: &MediateBoardThreadInput,
) -> Result<PreparedMediation> {
    let learner = store::learner_id(db)?;
    let today = cadence::current_day(db)?;
    if cadence::ensure_unlocked_and_seeded(db, &learner, config, today)?.is_none() {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    }
    validate_language_variety(config, &input.target_language_id, &input.target_variety_id)?;
    let learner_body = validate_learner_body(&input.body)?;

    let (source_language_id, source_body): (String, String) = db
        .query_row(
            "SELECT language_id,body FROM board_threads WHERE id=?1 AND learner_id=?2",
            params![input.thread_id, learner],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::new(ErrorCode::NotFound, "That board thread could not be found.")
        })?;
    if source_language_id == input.target_language_id {
        return Err(refuse(
            "Choose a different language than the original post to mediate it.",
        ));
    }
    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_mediations WHERE thread_id=?1 AND target_language_id=?2)",
        params![input.thread_id, input.target_language_id],
        |r| r.get(0),
    )?;
    if exists {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "This post has already been bridged into that language.",
        ));
    }
    Ok(PreparedMediation {
        learner,
        ctx: ai::MediationCheckContext {
            thread_id: input.thread_id.clone(),
            source_language_id,
            source_body,
            target_language_id: input.target_language_id.clone(),
            target_variety_id: input.target_variety_id.clone(),
            learner_body,
        },
    })
}

pub fn adopt_mediation(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    prepared: &PreparedMediation,
    verdict: &ai::MediationVerdict,
) -> Result<(BoardMediationResult, Option<PreparedLearnerReplies>)> {
    if verdict.quality == ai::MediationQuality::Missed {
        let snapshot = read_board_snapshot(db, session_id, config)?;
        return Ok((
            BoardMediationResult {
                accepted: false,
                quality: verdict.quality.as_str().to_owned(),
                hint: verdict.hint.clone(),
                coins_awarded: 0,
                snapshot,
            },
            None,
        ));
    }
    let inserted = db.execute(
        "INSERT INTO board_mediations(id,thread_id,target_language_id,target_variety_id,
            mediated_by,translator_npc_id,mediator_name,body,quality)
         VALUES(?1,?2,?3,?4,'learner',NULL,?5,?6,?7) ON CONFLICT(thread_id,target_language_id) DO NOTHING",
        params![Uuid::new_v4().to_string(), prepared.ctx.thread_id, prepared.ctx.target_language_id,
                prepared.ctx.target_variety_id, LEARNER_NAME, prepared.ctx.learner_body, verdict.quality.as_str()],
    )?;
    if inserted == 0 {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "This post has already been bridged into that language.",
        ));
    }

    let awarded = earnings::record(
        db,
        &prepared.learner,
        config,
        earnings::Entry {
            village: None,
            delta: i64::from(cadence::MEDIATION_COINS),
            reason: "favor_completed",
            source_kind: "bonus_drop",
            source: &format!(
                "board_mediation:{}:{}",
                prepared.ctx.thread_id, prepared.ctx.target_language_id
            ),
            details: serde_json::json!({
                "kind": "board_mediation", "threadId": prepared.ctx.thread_id,
                "targetLanguageId": prepared.ctx.target_language_id, "quality": verdict.quality.as_str(),
            }),
        },
    )?;
    let coins_awarded = if awarded.is_some() {
        cadence::MEDIATION_COINS
    } else {
        0
    };
    let target_name = config
        .language(&prepared.ctx.target_language_id)
        .map(|l| l.name)
        .unwrap_or_else(|_| prepared.ctx.target_language_id.clone());
    ledger::record_news(
        db,
        &prepared.learner,
        ledger::NewsEntry {
            event_kind: "post_mediated",
            village_id: None,
            npc_id: None,
            language_id: Some(&prepared.ctx.target_language_id),
            summary_key: "post_mediated",
            args: serde_json::json!({ "targetLanguage": target_name, "threadId": prepared.ctx.thread_id }),
            salience: 3,
        },
    )?;

    let eligible: Vec<_> = cadence::board_voice_npcs(db, &prepared.learner, config)?
        .into_iter()
        .filter(|a| a.language_id == prepared.ctx.target_language_id)
        .collect();
    let follow_up = (!eligible.is_empty())
        .then(|| -> Result<PreparedLearnerReplies> {
            let skelly_dossier = cadence::skelly_dossier(db, &prepared.learner, config)?;
            Ok(PreparedLearnerReplies {
                learner: prepared.learner.clone(),
                ctx: ai::LearnerReplyContext {
                    thread_id: prepared.ctx.thread_id.clone(),
                    parent_reply_id: None,
                    language_id: prepared.ctx.target_language_id.clone(),
                    variety_id: prepared.ctx.target_variety_id.clone(),
                    learner_body: prepared.ctx.learner_body.clone(),
                    thread_context: Some(format!(
                        "A translated post from another language: {}",
                        prepared.ctx.source_body
                    )),
                    eligible_authors: eligible,
                    news_lines: Vec::new(),
                    skelly_dossier,
                    max_replies: 1,
                },
            })
        })
        .transpose()?;
    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok((
        BoardMediationResult {
            accepted: true,
            quality: verdict.quality.as_str().to_owned(),
            hint: None,
            coins_awarded,
            snapshot,
        },
        follow_up,
    ))
}

pub fn hire_translator(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: BoardNpcInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    if cadence::ensure_unlocked_and_seeded(db, &learner, config, cadence::current_day(db)?)?
        .is_none()
    {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    }
    let met: Vec<String> = cadence::network_languages(db, &learner)?
        .into_iter()
        .map(|l| l.language_id)
        .collect();
    translators::hire(db, &learner, config, &met, &input.npc_id)?;
    read_board_snapshot(db, session_id, config)
}

pub fn upgrade_translator(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: BoardNpcInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    if cadence::ensure_unlocked_and_seeded(db, &learner, config, cadence::current_day(db)?)?
        .is_none()
    {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    }
    translators::upgrade(db, &learner, config, &input.npc_id)?;
    read_board_snapshot(db, session_id, config)
}

/// Persists a direct voice/type reply by Skelly inside an existing thread (root or specific parent reply),
/// awards +6 coins (sharing the daily learner reward cap), and queues 1 targeted villager follow-up.
pub fn reply_to_board_thread(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: ReplyToBoardThreadInput,
) -> Result<(BoardReplyResult, Option<PreparedLearnerReplies>)> {
    let learner = store::learner_id(db)?;
    let today = cadence::current_day(db)?;
    let Some(state) = cadence::ensure_unlocked_and_seeded(db, &learner, config, today)? else {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    };
    let body = validate_learner_body(&input.body)?;

    let (thread_lang, thread_var, thread_author, thread_body): (String, String, String, String) = db
        .query_row(
            "SELECT language_id, variety_id, author_name, body FROM board_threads WHERE id=?1 AND learner_id=?2 AND archived=0",
            params![input.thread_id, learner],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::new(ErrorCode::NotFound, "That board thread could not be found.")
        })?;

    let parent_reply_id = if let Some(pid) = input
        .parent_reply_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let valid: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM board_replies WHERE id=?1 AND thread_id=?2)",
            params![pid, input.thread_id],
            |r| r.get(0),
        )?;
        if !valid {
            return Err(refuse("That reply does not belong to this thread."));
        }
        Some(pid.to_owned())
    } else {
        None
    };

    let active: Option<(String, String)> = db
        .query_row(
            "SELECT v.id,v.name FROM behavioral_state b JOIN villages v ON v.id=b.active_village_id
             WHERE b.learner_id=?1 AND v.archived=0",
            [&learner],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (village_id, village_name) = active.map_or((None, String::new()), |(id, n)| (Some(id), n));

    let reply_id = Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO board_replies(id,thread_id,author_kind,author_npc_id,author_name,
            village_id,village_name,language_id,variety_id,body)
         VALUES(?1,?2,'learner',NULL,?3,?4,?5,?6,?7,?8)",
        params![
            reply_id,
            input.thread_id,
            LEARNER_NAME,
            village_id,
            village_name,
            thread_lang,
            thread_var,
            body
        ],
    )?;
    db.execute(
        "INSERT INTO board_reply_links(reply_id, parent_reply_id, stance)
         VALUES(?1, ?2, 'learner_reply')",
        params![reply_id, parent_reply_id],
    )?;
    living::seed_reply_vote(db, &reply_id, 1)?;
    living::touch_thread_activity(db, &input.thread_id, 1)?;

    let used_today = cadence::learner_posts_used_today(Some(&state), today);
    let coins_awarded = if used_today < cadence::MAX_LEARNER_POSTS_REWARDED_PER_DAY {
        db.execute(
            "UPDATE board_state SET learner_posts_day=?1, learner_posts_count=?2 WHERE learner_id=?3",
            params![today, used_today + 1, learner],
        )?;
        let awarded = earnings::record(
            db,
            &learner,
            config,
            earnings::Entry {
                village: village_id.as_deref(),
                delta: i64::from(cadence::LEARNER_REPLY_COINS),
                reason: "favor_completed",
                source_kind: "bonus_drop",
                source: &format!("board_reply:{reply_id}"),
                details: serde_json::json!({ "kind": "board_reply", "threadId": input.thread_id, "replyId": reply_id }),
            },
        )?;
        if awarded.is_some() {
            cadence::LEARNER_REPLY_COINS
        } else {
            0
        }
    } else {
        0
    };

    ledger::record_news(
        db,
        &learner,
        ledger::NewsEntry {
            event_kind: "learner_replied",
            village_id: village_id.as_deref(),
            npc_id: None,
            language_id: Some(&thread_lang),
            summary_key: "learner_posted",
            args: serde_json::json!({ "village": village_name, "excerpt": body }),
            salience: 3,
        },
    )?;

    let mut eligible = Vec::new();
    for a in cadence::board_voice_npcs(db, &learner, config)? {
        if translators::can_npc_reply_to_thread(db, &input.thread_id, &a.language_id)? {
            eligible.push(a);
        }
    }
    let prepared_replies = (!eligible.is_empty())
        .then(|| -> Result<PreparedLearnerReplies> {
            let news_lines = news_for_repliers(db, &learner)?;
            let skelly_dossier = cadence::skelly_dossier(db, &learner, config)?;
            Ok(PreparedLearnerReplies {
                learner: learner.clone(),
                ctx: ai::LearnerReplyContext {
                    thread_id: input.thread_id.clone(),
                    parent_reply_id: Some(reply_id.clone()),
                    language_id: thread_lang,
                    variety_id: thread_var,
                    learner_body: body,
                    thread_context: Some(format!("{thread_author} posted: {thread_body}")),
                    eligible_authors: eligible,
                    news_lines,
                    skelly_dossier,
                    max_replies: 2,
                },
            })
        })
        .transpose()?;

    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok((
        BoardReplyResult {
            snapshot,
            reply_id,
            coins_awarded,
        },
        prepared_replies,
    ))
}

pub fn read_skellynet_snapshot(
    db: &Connection,
    config: &Registry,
) -> Result<network::SkellyNetSnapshot> {
    let learner = store::learner_id(db)?;
    network::for_screen(db, &learner, config)
}

pub fn upgrade_skellynet_node(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: SkellyNetNodeInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    upgrades::upgrade_node(db, &learner, config, &input.village_id)?;
    // The town holds more land now. What lies in there comes into sight just as when a town is freed.
    overland::settle(db, &learner, config)?;
    read_board_snapshot(db, session_id, config)
}

pub fn lay_skellynet_cable(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: SkellyNetCableInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    upgrades::lay_cable(db, &learner, config, &input.village_a, &input.village_b)?;
    read_board_snapshot(db, session_id, config)
}

pub fn upgrade_skellynet_heartbeat(
    db: &Connection,
    session_id: &str,
    config: &Registry,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    upgrades::upgrade_heartbeat(db, &learner, config)?;
    read_board_snapshot(db, session_id, config)
}

pub(crate) async fn reply_to_board_thread_async(
    app: Arc<Application>,
    session_id: String,
    input: ReplyToBoardThreadInput,
) -> Result<BoardReplyResult> {
    let (result, prepared) = run_tx(&app, &session_id, |tx, sid, cfg| {
        reply_to_board_thread(tx, sid, cfg, input)
    })?;
    if let Some(prepared) = prepared {
        spawn_follow_up_replies(app, session_id, prepared);
    }
    Ok(result)
}

fn run_tx<T>(
    app: &Application,
    session_id: &str,
    work: impl FnOnce(&Connection, &str, &Registry) -> Result<T>,
) -> Result<T> {
    let mut workspace = app.lock()?;
    if workspace.session_id != session_id {
        return Err(AppError::new(
            ErrorCode::SessionExpired,
            "The workspace session changed.",
        ));
    }
    let store: &mut crate::storage::store::Store = &mut workspace;
    let tx = store.connection.transaction()?;
    let out = work(&tx, &store.session_id, &store.config)?;
    tx.commit()?;
    Ok(out)
}

pub(crate) async fn trigger_board_wave_async(
    app: Arc<Application>,
    session_id: String,
    input: TriggerBoardWaveInput,
) -> Result<BoardSnapshot> {
    let Some(prepared) = run_tx(&app, &session_id, |tx, _, cfg| {
        prepare_board_wave(tx, cfg, &input)
    })?
    else {
        return run_tx(&app, &session_id, read_board_snapshot);
    };
    let generated = ai::generate_wave(&app, &prepared.ctx).await?;
    let snapshot = run_tx(&app, &session_id, |tx, sid, cfg| {
        adopt_board_wave(tx, sid, cfg, &prepared, &generated)
    })?;
    app.announce("board-updated", &snapshot);
    Ok(snapshot)
}

pub(crate) async fn create_board_post_async(
    app: Arc<Application>,
    session_id: String,
    input: CreateBoardPostInput,
) -> Result<BoardPostResult> {
    let (result, prepared) = run_tx(&app, &session_id, |tx, sid, cfg| {
        create_board_post(tx, sid, cfg, input)
    })?;
    if let Some(prepared) = prepared {
        spawn_follow_up_replies(app, session_id, prepared);
    }
    Ok(result)
}

pub(crate) async fn mediate_board_thread_async(
    app: Arc<Application>,
    session_id: String,
    input: MediateBoardThreadInput,
) -> Result<BoardMediationResult> {
    let prepared = run_tx(&app, &session_id, |tx, _, cfg| {
        prepare_mediation(tx, cfg, &input)
    })?;
    let verdict = ai::check_mediation(&app, &prepared.ctx).await?;
    let (result, follow_up) = run_tx(&app, &session_id, |tx, sid, cfg| {
        adopt_mediation(tx, sid, cfg, &prepared, &verdict)
    })?;
    if let Some(prepared) = follow_up {
        spawn_follow_up_replies(app, session_id, prepared);
    }
    Ok(result)
}

fn spawn_follow_up_replies(
    app: Arc<Application>,
    session_id: String,
    prepared: PreparedLearnerReplies,
) {
    tauri::async_runtime::spawn(async move {
        let Ok(replies) = ai::generate_learner_replies(&app, &prepared.ctx).await else {
            return;
        };
        if replies.is_empty() {
            return;
        }
        if let Ok(snap) = run_tx(&app, &session_id, |tx, sid, cfg| {
            adopt_learner_post_replies(tx, sid, cfg, &prepared, &replies)
        }) {
            app.announce("board-updated", &snap);
        }
    });
}

pub fn toggle_board_vote(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: &living::ToggleBoardVoteInput,
) -> Result<living::ToggleBoardVoteResult> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    let (upvoted, score, coins_awarded) = living::toggle_vote(db, &learner, config, input)?;
    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok(living::ToggleBoardVoteResult {
        snapshot,
        upvoted,
        score,
        coins_awarded,
    })
}

/// Prepares an on-demand translation by a hired bilingual translator without debiting coins yet.
pub fn prepare_translator_mediation(
    db: &Connection,
    config: &Registry,
    input: &TranslatorMediateBoardThreadInput,
) -> Result<PreparedTranslatorMediation> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    let today = cadence::current_day(db)?;
    if cadence::ensure_unlocked_and_seeded(db, &learner, config, today)?.is_none() {
        return Err(refuse(
            "Clear the brambles on a town square to unlock the notice board.",
        ));
    }
    validate_language_variety(config, &input.target_language_id, &input.target_variety_id)?;

    let (source_language_id, source_body): (String, String) = db
        .query_row(
            "SELECT language_id,body FROM board_threads WHERE id=?1 AND learner_id=?2 AND archived=0",
            params![input.thread_id, learner],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::new(ErrorCode::NotFound, "That board thread could not be found.")
        })?;
    if source_language_id == input.target_language_id {
        return Err(refuse(
            "Choose a different language than the original post to bridge it.",
        ));
    }
    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_mediations WHERE thread_id=?1 AND target_language_id=?2)",
        params![input.thread_id, input.target_language_id],
        |r| r.get(0),
    )?;
    if exists {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "This post has already been bridged into that language.",
        ));
    }
    let Some(translator) = translators::find_translator_for_pair(
        db,
        &learner,
        &source_language_id,
        &input.target_language_id,
    )?
    else {
        return Err(refuse(
            "Hire a translator for that language pair first, or bridge it yourself.",
        ));
    };
    let balance = earnings::balance(db, &learner)?;
    if balance < i64::from(translator.fee_per_translation) {
        return Err(refuse(format!(
            "Not enough coins: need {}, currently have {balance}.",
            translator.fee_per_translation
        )));
    }
    Ok(PreparedTranslatorMediation {
        learner,
        fee_coins: translator.fee_per_translation,
        task: ai::AutoMediationTask {
            thread_id: input.thread_id.clone(),
            source_language_id,
            source_body,
            target_language_id: input.target_language_id.clone(),
            target_variety_id: input.target_variety_id.clone(),
            translator_npc_id: translator.npc_id,
            translator_name: translator.npc_name,
        },
    })
}

/// Atomically debits the translator's fee, persists their mediation, and schedules an immediate
/// cross-language villager reply in the target language.
pub fn adopt_translator_mediation(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    prepared: &PreparedTranslatorMediation,
    med: &ai::GeneratedAutoMediation,
) -> Result<(BoardSnapshot, Option<PreparedLearnerReplies>)> {
    let already: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_mediations WHERE thread_id=?1 AND target_language_id=?2)",
        params![med.thread_id, med.target_language_id],
        |r| r.get(0),
    )?;
    if already {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "This post has already been bridged into that language.",
        ));
    }
    if !translators::charge_auto_mediation_fee(
        db,
        &prepared.learner,
        config,
        &med.translator_npc_id,
        &med.thread_id,
        &med.target_language_id,
    )? {
        return Err(refuse(format!(
            "Not enough coins for {}'s translation fee ({}).",
            med.translator_name, prepared.fee_coins
        )));
    }
    db.execute(
        "INSERT INTO board_mediations(id,thread_id,target_language_id,target_variety_id,
            mediated_by,translator_npc_id,mediator_name,body,quality)
         VALUES(?1,?2,?3,?4,'translator',?5,?6,?7,'full') ON CONFLICT(thread_id,target_language_id) DO NOTHING",
        params![
            Uuid::new_v4().to_string(),
            med.thread_id,
            med.target_language_id,
            med.target_variety_id,
            med.translator_npc_id,
            med.translator_name,
            med.body
        ],
    )?;
    living::touch_thread_activity(db, &med.thread_id, 1)?;

    let eligible: Vec<_> = cadence::board_voice_npcs(db, &prepared.learner, config)?
        .into_iter()
        .filter(|a| a.language_id == med.target_language_id)
        .collect();
    let follow_up = (!eligible.is_empty())
        .then(|| -> Result<PreparedLearnerReplies> {
            let skelly_dossier = cadence::skelly_dossier(db, &prepared.learner, config)?;
            Ok(PreparedLearnerReplies {
                learner: prepared.learner.clone(),
                ctx: ai::LearnerReplyContext {
                    thread_id: med.thread_id.clone(),
                    parent_reply_id: None,
                    language_id: med.target_language_id.clone(),
                    variety_id: med.target_variety_id.clone(),
                    learner_body: med.body.clone(),
                    thread_context: Some(format!(
                        "{} translated this post from another town: {}",
                        med.translator_name, prepared.task.source_body
                    )),
                    eligible_authors: eligible,
                    news_lines: Vec::new(),
                    skelly_dossier,
                    max_replies: 1,
                },
            })
        })
        .transpose()?;

    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok((snapshot, follow_up))
}

pub(crate) async fn translator_mediate_thread_async(
    app: Arc<Application>,
    session_id: String,
    input: TranslatorMediateBoardThreadInput,
) -> Result<BoardSnapshot> {
    let prepared = run_tx(&app, &session_id, |tx, _, cfg| {
        prepare_translator_mediation(tx, cfg, &input)
    })?;
    let med = ai::run_translator_mediation(&app, &prepared.task).await?;
    let (snapshot, follow_up) = run_tx(&app, &session_id, |tx, sid, cfg| {
        adopt_translator_mediation(tx, sid, cfg, &prepared, &med)
    })?;
    app.announce("board-updated", &snapshot);
    if let Some(prepared_reply) = follow_up {
        spawn_follow_up_replies(app, session_id, prepared_reply);
    }
    Ok(snapshot)
}

pub fn claim_board_gift(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: &living::ClaimBoardGiftInput,
) -> Result<living::ClaimBoardGiftResult> {
    let learner = store::learner_id(db)?;
    earnings::settle(db, &learner, config)?;
    let today = cadence::current_day(db)?;
    let (item_id, item_label) = living::claim_gift(db, &learner, config, today, &input.thread_id)?;
    let snapshot = read_board_snapshot(db, session_id, config)?;
    Ok(living::ClaimBoardGiftResult {
        snapshot,
        item_id,
        item_label,
    })
}

pub fn mark_board_seen(
    db: &Connection,
    session_id: &str,
    config: &Registry,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    let _ = living::mark_seen(db, &learner)?;
    read_board_snapshot(db, session_id, config)
}

pub fn delete_board_thread(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: &DeleteBoardThreadInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    let thread_id = input.thread_id.trim();
    if !thread_id.is_empty() {
        db.execute(
            "DELETE FROM board_threads WHERE id=?1 AND learner_id=?2",
            params![thread_id, learner],
        )?;
    }
    read_board_snapshot(db, session_id, config)
}

pub fn delete_board_reply(
    db: &Connection,
    session_id: &str,
    config: &Registry,
    input: &DeleteBoardReplyInput,
) -> Result<BoardSnapshot> {
    let learner = store::learner_id(db)?;
    let reply_id = input.reply_id.trim();
    if !reply_id.is_empty() {
        let existing: Option<Option<String>> = db
            .query_row(
                "SELECT l.parent_reply_id
                 FROM board_replies r
                 JOIN board_threads t ON t.id=r.thread_id
                 LEFT JOIN board_reply_links l ON l.reply_id=r.id
                 WHERE r.id=?1 AND t.learner_id=?2",
                params![reply_id, learner],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(grandparent) = existing {
            db.execute(
                "UPDATE board_reply_links SET parent_reply_id=?1 WHERE parent_reply_id=?2",
                params![grandparent, reply_id],
            )?;
            db.execute("DELETE FROM board_replies WHERE id=?1", params![reply_id])?;
        }
    }
    read_board_snapshot(db, session_id, config)
}
