//! Living SkellyNet Message Board mechanics:
//! - Thread headlines, provenance context, and HN/Reddit-style upvotes (NPC + learner)
//! - Storyteller steering (upvoted threads get reply priority & live-talk callbacks)
//! - Actionable World Leads (rescue calls & town rivalries that auto-resolve when visited)
//! - Deterministic NPC Author Profiles with `PersonLook`, coordinates, hops, hearts, and karma
//! - Unread / `NEW` tracking via durable `board_seen_state`.
use super::super::earnings;
use super::ledger;
use super::network::{SkellyNetSnapshot, haversine_km};
use super::{BoardSnapshot, BoardThreadView};
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use crate::world::PersonLook;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

pub const THREAD_UPVOTE_COINS: u32 = 2;
pub const REPLY_UPVOTE_COINS: u32 = 1;
pub const RESCUE_LEAD_COINS: u32 = 20;
pub const VISIT_LEAD_COINS: u32 = 15;

/// Super-limited pool of modest Tier-1 local items a villager may occasionally leave on the board.
/// Hard-capped at 1 active offer and 1 claimed item per calendar day.
pub const BOARD_GIFT_ITEM_IDS: &[&str] = &[
    "warm-loaf",
    "herbal-tea-tin",
    "painted-mug",
    "paper-lantern",
];

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClaimBoardGiftInput {
    pub thread_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ClaimBoardGiftResult {
    pub snapshot: BoardSnapshot,
    pub item_id: String,
    pub item_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BoardAuthorProfileView {
    pub npc_id: String,
    pub name: String,
    pub role: String,
    pub occupation: String,
    pub look: PersonLook,
    pub village_id: String,
    pub place_id: String,
    pub village_name: String,
    pub lat: f64,
    pub lon: f64,
    pub language_id: String,
    pub variety_id: String,
    pub hearts: u32,
    pub stuck: bool,
    pub hops: Option<u32>,
    pub distance_km: Option<u32>,
    pub post_count: u32,
    pub karma: u32,
    pub last_visited_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ToggleBoardVoteInput {
    /// `"thread"` or `"reply"`.
    pub target_kind: String,
    pub target_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ToggleBoardVoteResult {
    pub snapshot: BoardSnapshot,
    pub upvoted: bool,
    pub score: u32,
    pub coins_awarded: u32,
}

#[derive(Debug, Clone)]
pub struct StuckNeighborLead {
    pub village_id: String,
    pub place_id: String,
    pub village_name: String,
    pub language_id: String,
    pub npc_name: String,
    pub role: String,
    pub slot_id: String,
}

#[derive(Debug, Clone)]
pub struct ThreadMetaSeed {
    pub title: String,
    pub context_kind: String,
    pub context_label: String,
    pub npc_upvotes: u32,
    pub lead_kind: String,
    pub lead_village_id: Option<String>,
    pub lead_place_id: Option<String>,
    pub lead_npc_name: String,
    pub lead_reward_coins: u32,
}

pub fn read_last_seen_at(db: &Connection, learner: &str) -> Result<String> {
    Ok(db
        .query_row(
            "SELECT last_seen_at FROM board_seen_state WHERE learner_id=?1",
            [learner],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or_default())
}

pub fn mark_seen(db: &Connection, learner: &str) -> Result<String> {
    let now: String = db.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')", [], |r| {
        r.get(0)
    })?;
    db.execute(
        "INSERT INTO board_seen_state(learner_id, last_seen_at) VALUES(?1, ?2)
         ON CONFLICT(learner_id) DO UPDATE SET last_seen_at=excluded.last_seen_at",
        params![learner, now],
    )?;
    Ok(now)
}

pub fn seed_thread_meta(db: &Connection, thread_id: &str, seed: &ThreadMetaSeed) -> Result<()> {
    db.execute(
        "INSERT INTO board_thread_meta(
            thread_id, title, context_kind, context_label, npc_upvotes, learner_upvoted,
            lead_kind, lead_village_id, lead_place_id, lead_npc_name, lead_reward_coins,
            lead_resolved, last_activity_at
         )
         VALUES(?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8, ?9, ?10, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(thread_id) DO NOTHING",
        params![
            thread_id,
            seed.title,
            seed.context_kind,
            seed.context_label,
            seed.npc_upvotes,
            seed.lead_kind,
            seed.lead_village_id,
            seed.lead_place_id,
            seed.lead_npc_name,
            seed.lead_reward_coins,
        ],
    )?;
    Ok(())
}

pub fn seed_reply_vote(db: &Connection, reply_id: &str, npc_upvotes: u32) -> Result<()> {
    db.execute(
        "INSERT INTO board_reply_votes(reply_id, npc_upvotes, learner_upvoted)
         VALUES(?1, ?2, 0) ON CONFLICT(reply_id) DO NOTHING",
        params![reply_id, npc_upvotes],
    )?;
    Ok(())
}

pub fn touch_thread_activity(db: &Connection, thread_id: &str, bump_votes: u32) -> Result<()> {
    let now: String = db.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')", [], |r| {
        r.get(0)
    })?;
    db.execute(
        "INSERT INTO board_thread_meta(thread_id, npc_upvotes, last_activity_at)
         VALUES(?1, 1 + ?2, ?3)
         ON CONFLICT(thread_id) DO UPDATE SET
           npc_upvotes = npc_upvotes + ?2,
           last_activity_at = excluded.last_activity_at",
        params![thread_id, bump_votes, now],
    )?;
    Ok(())
}

/// Hydrates threads and nested replies with titles, provenance, upvote scores, leads,
/// `last_activity_at`, and `is_new` freshness flags. Returns total unread thread count.
pub fn hydrate_threads(
    db: &Connection,
    learner: &str,
    config: &Registry,
    last_seen_at: &str,
    threads: &mut [BoardThreadView],
) -> Result<u32> {
    if threads.is_empty() {
        return Ok(0);
    }

    #[allow(clippy::type_complexity)]
    let mut meta_by: BTreeMap<
        String,
        (
            String,
            String,
            String,
            u32,
            bool,
            String,
            Option<String>,
            Option<String>,
            String,
            u32,
            bool,
            String,
        ),
    > = BTreeMap::new();
    for row in db
        .prepare(
            "SELECT m.thread_id, m.title, m.context_kind, m.context_label,
                    m.npc_upvotes, m.learner_upvoted, m.lead_kind, m.lead_village_id,
                    m.lead_place_id, m.lead_npc_name, m.lead_reward_coins, m.lead_resolved,
                    m.last_activity_at
             FROM board_thread_meta m
             JOIN board_threads t ON t.id=m.thread_id
             WHERE t.learner_id=?1 AND t.archived=0",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                (
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, u32>(4)?,
                    r.get::<_, i64>(5)? != 0,
                    r.get::<_, String>(6)?,
                    r.get::<_, Option<String>>(7)?,
                    r.get::<_, Option<String>>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, u32>(10)?,
                    r.get::<_, i64>(11)? != 0,
                    r.get::<_, String>(12)?,
                ),
            ))
        })?
    {
        let (id, val) = row?;
        meta_by.insert(id, val);
    }

    let mut reply_votes: BTreeMap<String, (u32, bool)> = BTreeMap::new();
    for row in db
        .prepare(
            "SELECT rv.reply_id, rv.npc_upvotes, rv.learner_upvoted
             FROM board_reply_votes rv
             JOIN board_replies r ON r.id=rv.reply_id
             JOIN board_threads t ON t.id=r.thread_id
             WHERE t.learner_id=?1 AND t.archived=0",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                (r.get::<_, u32>(1)?, r.get::<_, i64>(2)? != 0),
            ))
        })?
    {
        let (id, val) = row?;
        reply_votes.insert(id, val);
    }

    let mut unread = 0u32;
    for thread in threads.iter_mut() {
        let mut latest = thread.created_at.clone();
        let mut any_new_reply = false;
        for reply in &mut thread.replies {
            if let Some(&(npc_v, l_v)) = reply_votes.get(&reply.id) {
                reply.score = npc_v + u32::from(l_v);
                reply.learner_upvoted = l_v;
            } else {
                reply.score = 1;
                reply.learner_upvoted = false;
            }
            let r_new = reply.author_kind != "learner"
                && (last_seen_at.is_empty() || reply.created_at.as_str() > last_seen_at);
            reply.is_new = r_new;
            if r_new {
                any_new_reply = true;
            }
            if reply.created_at > latest {
                latest = reply.created_at.clone();
            }
        }

        if let Some((
            title,
            context_kind,
            context_label,
            npc_upvotes,
            learner_upvoted,
            lead_kind,
            lead_village_id,
            lead_place_id,
            lead_npc_name,
            lead_reward_coins,
            lead_resolved,
            last_activity_at,
        )) = meta_by.remove(&thread.id)
        {
            thread.title = title;
            thread.context_kind = context_kind;
            thread.context_label = context_label;
            thread.score = npc_upvotes + u32::from(learner_upvoted);
            thread.learner_upvoted = learner_upvoted;
            thread.lead_kind = lead_kind;
            thread.lead_village_id = lead_village_id;
            thread.lead_place_id = lead_place_id;
            thread.lead_npc_name = lead_npc_name;
            if thread.lead_kind == "gift" && !thread.lead_npc_name.is_empty() {
                let item = config.village_templates().shop_item(&thread.lead_npc_name);
                thread.lead_item_id = Some(thread.lead_npc_name.clone());
                thread.lead_item_label = Some(
                    item.map(|i| i.label.clone())
                        .unwrap_or_else(|| thread.lead_npc_name.clone()),
                );
            }
            thread.lead_reward_coins = lead_reward_coins;
            thread.lead_resolved = lead_resolved;
            thread.last_activity_at = if last_activity_at > latest {
                last_activity_at
            } else {
                latest
            };
        } else {
            thread.score = 1 + u32::try_from(thread.replies.len()).unwrap_or(0);
            thread.learner_upvoted = false;
            thread.last_activity_at = latest;
        }

        let root_new = thread.author_kind != "learner"
            && (last_seen_at.is_empty() || thread.created_at.as_str() > last_seen_at);
        thread.is_new = root_new || any_new_reply;
        if thread.is_new {
            unread += 1;
        }
    }
    Ok(unread)
}

/// Auto-resolves actionable board leads when the learner has freed the trapped neighbor
/// or visited the referenced village after the thread was posted.
pub fn resolve_completed_leads(db: &Connection, learner: &str, config: &Registry) -> Result<u32> {
    let candidates: Vec<(String, String, String, String, u32, String)> = db
        .prepare(
            "SELECT t.id, m.lead_kind, COALESCE(m.lead_village_id, ''), m.lead_npc_name,
                    m.lead_reward_coins, t.created_at
             FROM board_thread_meta m
             JOIN board_threads t ON t.id=m.thread_id
             WHERE t.learner_id=?1 AND t.archived=0
               AND m.lead_kind<>'' AND m.lead_resolved=0",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut resolved_count = 0u32;
    for (thread_id, lead_kind, lead_village_id, lead_npc_name, reward_coins, created_at) in
        candidates
    {
        if lead_village_id.is_empty() {
            continue;
        }
        let satisfied = match lead_kind.as_str() {
            "rescue" => {
                // Satisfied once the named neighbor's building is freed (tier >= 1) or they have been visited.
                let still_stuck: bool = db.query_row(
                    "SELECT EXISTS(
                        SELECT 1 FROM village_npcs n
                        JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
                        WHERE n.village_id=?1 AND n.display_name=?2 AND b.tier=0
                    )",
                    params![lead_village_id, lead_npc_name],
                    |r| r.get(0),
                )?;
                let exists_npc: bool = db.query_row(
                    "SELECT EXISTS(SELECT 1 FROM village_npcs WHERE village_id=?1 AND display_name=?2)",
                    params![lead_village_id, lead_npc_name],
                    |r| r.get(0),
                )?;
                exists_npc && !still_stuck
            }
            "visit" | "rivalry" => {
                let last_visit: Option<String> = db
                    .query_row(
                        "SELECT last_visited_at FROM villages WHERE id=?1 AND learner_id=?2",
                        params![lead_village_id, learner],
                        |r| r.get(0),
                    )
                    .optional()?
                    .flatten();
                last_visit.is_some_and(|v| v > created_at)
            }
            _ => false,
        };
        if !satisfied {
            continue;
        }
        db.execute(
            "UPDATE board_thread_meta SET lead_resolved=1 WHERE thread_id=?1",
            [&thread_id],
        )?;
        if reward_coins > 0 {
            let _ = earnings::record(
                db,
                learner,
                config,
                earnings::Entry {
                    village: Some(&lead_village_id),
                    delta: i64::from(reward_coins),
                    reason: "favor_completed",
                    source_kind: "bonus_drop",
                    source: &format!("board_lead:{thread_id}"),
                    details: serde_json::json!({
                        "kind": "board_lead",
                        "threadId": thread_id,
                        "leadKind": lead_kind,
                    }),
                },
            )?;
        }
        let vname: String = db
            .query_row(
                "SELECT name FROM villages WHERE id=?1",
                [&lead_village_id],
                |r| r.get(0),
            )
            .unwrap_or_default();
        let _ = ledger::record_news(
            db,
            learner,
            ledger::NewsEntry {
                event_kind: "deed_done",
                village_id: Some(&lead_village_id),
                npc_id: None,
                language_id: None,
                summary_key: "board_lead_resolved",
                args: serde_json::json!({
                    "village": vname,
                    "npc": lead_npc_name,
                    "subject": "following up on a town board notice",
                }),
                salience: 4,
            },
        );
        resolved_count += 1;
    }
    Ok(resolved_count)
}

/// Toggles the learner's upvote on a thread or reply, awarding one-time curation coins
/// and recording trending heat when a thread crosses 5+ upvotes.
pub fn toggle_vote(
    db: &Connection,
    learner: &str,
    config: &Registry,
    input: &ToggleBoardVoteInput,
) -> Result<(bool, u32, u32)> {
    match input.target_kind.as_str() {
        "thread" => {
            struct VoteThreadRow {
                author_kind: String,
                author_npc_id: Option<String>,
                village_id: Option<String>,
                village_name: String,
                author_name: String,
            }
            let row = db
                .query_row(
                    "SELECT author_kind, author_npc_id, village_id, village_name, author_name
                     FROM board_threads WHERE id=?1 AND learner_id=?2 AND archived=0",
                    params![input.target_id, learner],
                    |r| {
                        Ok(VoteThreadRow {
                            author_kind: r.get(0)?,
                            author_npc_id: r.get(1)?,
                            village_id: r.get(2)?,
                            village_name: r.get(3)?,
                            author_name: r.get(4)?,
                        })
                    },
                )
                .optional()?;
            let Some(VoteThreadRow {
                author_kind,
                author_npc_id,
                village_id,
                village_name,
                author_name,
            }) = row
            else {
                return Err(AppError::new(
                    ErrorCode::NotFound,
                    "That board thread could not be found.",
                ));
            };
            let existing: Option<(u32, i64)> = db
                .query_row(
                    "SELECT npc_upvotes, learner_upvoted FROM board_thread_meta WHERE thread_id=?1",
                    [&input.target_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let (npc_v, was_up) = existing.unwrap_or((1, 0));
            let now_up = was_up == 0;
            db.execute(
                "INSERT INTO board_thread_meta(thread_id, npc_upvotes, learner_upvoted)
                 VALUES(?1, ?2, ?3)
                 ON CONFLICT(thread_id) DO UPDATE SET learner_upvoted=excluded.learner_upvoted",
                params![input.target_id, npc_v, i64::from(now_up)],
            )?;
            let score = npc_v + u32::from(now_up);
            let mut coins = 0u32;
            if now_up && author_kind == "npc" {
                let awarded = earnings::record(
                    db,
                    learner,
                    config,
                    earnings::Entry {
                        village: village_id.as_deref(),
                        delta: i64::from(THREAD_UPVOTE_COINS),
                        reason: "favor_completed",
                        source_kind: "bonus_drop",
                        source: &format!("board_vote_thread:{}", input.target_id),
                        details: serde_json::json!({
                            "kind": "board_vote",
                            "threadId": input.target_id,
                        }),
                    },
                )?;
                if awarded.is_some() {
                    coins = THREAD_UPVOTE_COINS;
                }
                if score >= 5 {
                    let _ = ledger::record_news(
                        db,
                        learner,
                        ledger::NewsEntry {
                            event_kind: "deed_done",
                            village_id: village_id.as_deref(),
                            npc_id: author_npc_id.as_deref(),
                            language_id: None,
                            summary_key: "board_thread_boosted",
                            args: serde_json::json!({
                                "village": village_name,
                                "npc": author_name,
                                "subject": "a popular notice on SkellyNet",
                            }),
                            salience: 2,
                        },
                    );
                }
            }
            Ok((now_up, score, coins))
        }
        "reply" => {
            let row: Option<(String, Option<String>)> = db
                .query_row(
                    "SELECT r.author_kind, r.village_id
                     FROM board_replies r JOIN board_threads t ON t.id=r.thread_id
                     WHERE r.id=?1 AND t.learner_id=?2 AND t.archived=0",
                    params![input.target_id, learner],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let Some((author_kind, village_id)) = row else {
                return Err(AppError::new(
                    ErrorCode::NotFound,
                    "That board reply could not be found.",
                ));
            };
            let existing: Option<(u32, i64)> = db
                .query_row(
                    "SELECT npc_upvotes, learner_upvoted FROM board_reply_votes WHERE reply_id=?1",
                    [&input.target_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let (npc_v, was_up) = existing.unwrap_or((1, 0));
            let now_up = was_up == 0;
            db.execute(
                "INSERT INTO board_reply_votes(reply_id, npc_upvotes, learner_upvoted)
                 VALUES(?1, ?2, ?3)
                 ON CONFLICT(reply_id) DO UPDATE SET learner_upvoted=excluded.learner_upvoted",
                params![input.target_id, npc_v, i64::from(now_up)],
            )?;
            let score = npc_v + u32::from(now_up);
            let mut coins = 0u32;
            if now_up && author_kind == "npc" {
                let awarded = earnings::record(
                    db,
                    learner,
                    config,
                    earnings::Entry {
                        village: village_id.as_deref(),
                        delta: i64::from(REPLY_UPVOTE_COINS),
                        reason: "favor_completed",
                        source_kind: "bonus_drop",
                        source: &format!("board_vote_reply:{}", input.target_id),
                        details: serde_json::json!({
                            "kind": "board_vote_reply",
                            "replyId": input.target_id,
                        }),
                    },
                )?;
                if awarded.is_some() {
                    coins = REPLY_UPVOTE_COINS;
                }
            }
            Ok((now_up, score, coins))
        }
        _ => Err(AppError::new(
            ErrorCode::Validation,
            "Vote targetKind must be 'thread' or 'reply'.",
        )),
    }
}

/// Builds deduplicated NPC author profiles (with pixel-art `PersonLook`, coordinates, hop distance,
/// bramble status, friendship hearts, and board karma) for hover/click dossier cards.
pub fn build_author_profiles(
    db: &Connection,
    learner: &str,
    config: &Registry,
    net: &SkellyNetSnapshot,
    threads: &[BoardThreadView],
) -> Result<Vec<BoardAuthorProfileView>> {
    let mut ids = BTreeSet::new();
    let mut post_counts: BTreeMap<String, u32> = BTreeMap::new();
    let mut karmas: BTreeMap<String, u32> = BTreeMap::new();

    for t in threads {
        if let Some(id) = &t.author_npc_id {
            ids.insert(id.clone());
            *post_counts.entry(id.clone()).or_default() += 1;
            *karmas.entry(id.clone()).or_default() += t.score;
        }
        for r in &t.replies {
            if let Some(id) = &r.author_npc_id {
                ids.insert(id.clone());
                *post_counts.entry(id.clone()).or_default() += 1;
                *karmas.entry(id.clone()).or_default() += r.score;
            }
        }
    }
    if ids.is_empty() {
        return Ok(Vec::new());
    }

    let node_by_vid: BTreeMap<&str, _> = net
        .nodes
        .iter()
        .map(|n| (n.village_id.as_str(), n))
        .collect();
    let active_node = net
        .active_village_id
        .as_deref()
        .and_then(|vid| node_by_vid.get(vid).copied());

    let per_heart = config
        .behavioral_shaping()
        .growth
        .friendship_xp_per_heart
        .max(1);
    let mut profiles = Vec::with_capacity(ids.len());
    let mut stmt = db.prepare(
        "SELECT n.id, n.template_npc_id, n.display_name, n.role, n.look_json,
                n.village_id, v.region_id, v.name, v.globe_lat, v.globe_lon,
                v.language_id, v.variety_id, n.friendship_xp, n.last_visited_at,
                COALESCE(b.tier, 1)
         FROM village_npcs n
         JOIN villages v ON v.id=n.village_id
         LEFT JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
         WHERE n.id=?1 AND v.learner_id=?2",
    )?;
    for npc_id in ids {
        let row = stmt
            .query_row(params![npc_id, learner], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, f64>(8)?,
                    r.get::<_, f64>(9)?,
                    r.get::<_, String>(10)?,
                    r.get::<_, String>(11)?,
                    r.get::<_, u32>(12)?,
                    r.get::<_, Option<String>>(13)?,
                    r.get::<_, i64>(14)?,
                ))
            })
            .optional()?;
        let Some((
            id,
            template_npc_id,
            name,
            role,
            look_raw,
            village_id,
            region_id,
            village_name,
            lat,
            lon,
            language_id,
            variety_id,
            friendship_xp,
            last_visited_at,
            building_tier,
        )) = row
        else {
            continue;
        };
        let resident = config.world_regions().resident(
            &region_id,
            &language_id,
            &variety_id,
            &template_npc_id,
        );
        let look = if !look_raw.is_empty() {
            serde_json::from_str::<PersonLook>(&look_raw).ok()
        } else {
            None
        }
        .or_else(|| resident.map(|p| p.look.clone()));
        let Some(look) = look else {
            continue;
        };
        let occupation = config
            .village_templates()
            .villagers
            .iter()
            .find(|v| v.id == template_npc_id)
            .map(|v| v.occupation.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| role.clone());
        let hearts = friendship_xp / per_heart;
        let node = node_by_vid.get(village_id.as_str()).copied();
        let place_id = node.map_or(region_id, |n| n.place_id.clone());
        let hops = node.and_then(|n| n.hops);
        let distance_km = active_node.map(|act| {
            if act.village_id == village_id {
                0
            } else {
                haversine_km(act.lat, act.lon, lat, lon).round().max(0.0) as u32
            }
        });
        profiles.push(BoardAuthorProfileView {
            post_count: *post_counts.get(&id).unwrap_or(&0),
            karma: *karmas.get(&id).unwrap_or(&0),
            npc_id: id,
            name,
            role,
            occupation,
            look,
            village_id,
            place_id,
            village_name,
            lat,
            lon,
            language_id,
            variety_id,
            hearts,
            stuck: building_tier == 0,
            hops,
            distance_km,
            last_visited_at,
        });
    }
    Ok(profiles)
}

/// Finds real neighbors still trapped in brambles (`building.tier == 0`) across the learner's
/// villages so the Storyteller can generate genuine actionable Rescue Leads on the board.
pub fn find_stuck_neighbors(
    db: &Connection,
    learner: &str,
    net: &SkellyNetSnapshot,
) -> Result<Vec<StuckNeighborLead>> {
    let place_by_vid: BTreeMap<&str, &str> = net
        .nodes
        .iter()
        .map(|n| (n.village_id.as_str(), n.place_id.as_str()))
        .collect();
    let rows = db
        .prepare(
            "SELECT n.village_id, v.region_id, v.name, v.language_id,
                    n.display_name, n.role, n.slot_id
             FROM village_npcs n
             JOIN villages v ON v.id=n.village_id
             JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
             WHERE v.learner_id=?1 AND v.archived=0 AND b.tier=0 AND n.role<>'guide'
             ORDER BY v.last_visited_at DESC, n.slot_id ASC LIMIT 12",
        )?
        .query_map([learner], |r| {
            let vid: String = r.get(0)?;
            let region_id: String = r.get(1)?;
            let place_id = place_by_vid
                .get(vid.as_str())
                .map(|s| (*s).to_owned())
                .unwrap_or(region_id);
            Ok(StuckNeighborLead {
                village_id: vid,
                place_id,
                village_name: r.get(2)?,
                language_id: r.get(3)?,
                npc_name: r.get(4)?,
                role: r.get(5)?,
                slot_id: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Returns whether the Storyteller may include a super-limited villager item drop in this wave:
/// strictly false if an unclaimed gift already exists on the board OR any gift was offered/claimed today.
pub fn can_offer_board_gift(db: &Connection, learner: &str, today: i64) -> Result<bool> {
    let has_open_gift: bool = db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM board_thread_meta m
            JOIN board_threads t ON t.id=m.thread_id
            WHERE t.learner_id=?1 AND t.archived=0 AND m.lead_kind='gift' AND m.lead_resolved=0
        )",
        [learner],
        |r| r.get(0),
    )?;
    if has_open_gift {
        return Ok(false);
    }
    let offered_today: bool = db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM board_thread_meta m
            JOIN board_threads t ON t.id=m.thread_id
            WHERE t.learner_id=?1 AND t.created_day=?2 AND m.lead_kind='gift'
        )",
        params![learner, today],
        |r| r.get(0),
    )?;
    if offered_today {
        return Ok(false);
    }
    let claimed_today: bool = db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM world_news_ledger
            WHERE learner_id=?1 AND event_kind='board_gift_claimed'
              AND CAST(json_extract(args_json,'$.day') AS INTEGER)=?2
        )",
        params![learner, today],
        |r| r.get(0),
    )?;
    Ok(!claimed_today)
}

/// Deterministically picks one modest Tier-1 local item for a villager board drop.
pub fn pick_gift_item(config: &Registry, day: i64, seed: usize) -> Option<(String, String)> {
    let allowed: Vec<(String, String)> = BOARD_GIFT_ITEM_IDS
        .iter()
        .filter_map(|id| {
            let item = config.village_templates().shop_item(id)?;
            Some((item.id.clone(), item.label.clone()))
        })
        .collect();
    if allowed.is_empty() {
        return None;
    }
    let idx = (usize::try_from(day.max(0)).unwrap_or(0) + seed) % allowed.len();
    Some(allowed[idx].clone())
}

/// Claims a villager's super-limited board gift into `village_inventory` (max 1 claimed per day).
pub fn claim_gift(
    db: &Connection,
    learner: &str,
    config: &Registry,
    today: i64,
    thread_id: &str,
) -> Result<(String, String)> {
    let row: Option<(String, Option<String>, String, String, String, i64)> = db
        .query_row(
            "SELECT m.lead_kind, m.lead_village_id, m.lead_npc_name, t.author_name, t.village_name, m.lead_resolved
             FROM board_thread_meta m
             JOIN board_threads t ON t.id=m.thread_id
             WHERE t.id=?1 AND t.learner_id=?2 AND t.archived=0",
            params![thread_id, learner],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .optional()?;
    let Some((lead_kind, village_id, item_id, author_name, village_name, resolved)) = row else {
        return Err(AppError::new(
            ErrorCode::NotFound,
            "That board notice could not be found.",
        ));
    };
    if lead_kind != "gift" {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That post does not include a gift to claim.",
        ));
    }
    if resolved != 0 {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "That gift has already been claimed.",
        ));
    }
    let claimed_today: bool = db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM world_news_ledger
            WHERE learner_id=?1 AND event_kind='board_gift_claimed'
              AND CAST(json_extract(args_json,'$.day') AS INTEGER)=?2
        )",
        params![learner, today],
        |r| r.get(0),
    )?;
    if claimed_today {
        return Err(AppError::new(
            ErrorCode::Validation,
            "You already claimed a neighbor gift from the board today.",
        ));
    }
    if !BOARD_GIFT_ITEM_IDS.contains(&item_id.as_str()) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That gift item is not available.",
        ));
    }
    let Some(shop_item) = config.village_templates().shop_item(&item_id) else {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That gift item is not available.",
        ));
    };

    db.execute(
        "UPDATE board_thread_meta SET lead_resolved=1 WHERE thread_id=?1",
        [thread_id],
    )?;
    db.execute(
        "INSERT INTO village_inventory(id,learner_id,village_id,item_id,quantity,purchase_mode,ledger_entry_id)
         VALUES(?1,?2,?3,?4,1,'gift',NULL)",
        params![uuid::Uuid::new_v4().to_string(), learner, village_id, item_id],
    )?;
    let _ = ledger::record_news(
        db,
        learner,
        ledger::NewsEntry {
            event_kind: "board_gift_claimed",
            village_id: village_id.as_deref(),
            npc_id: None,
            language_id: None,
            summary_key: "board_gift_claimed",
            args: serde_json::json!({
                "day": today,
                "village": village_name,
                "npc": author_name,
                "item": shop_item.label,
            }),
            salience: 3,
        },
    );
    Ok((shop_item.id.clone(), shop_item.label.clone()))
}

/// Computes organic neighbor upvotes for a newly generated post based on cluster size & hub rank.
pub fn initial_npc_upvotes(net: &SkellyNetSnapshot, village_id: &str, seed: usize) -> u32 {
    let node = net.nodes.iter().find(|n| n.village_id == village_id);
    let cluster_size = node
        .and_then(|n| net.clusters.iter().find(|c| c.id == n.cluster_id))
        .map_or(1, |c| c.village_ids.len());
    let rank_bonus = node.map_or(0, |n| n.rank.saturating_sub(1));
    let cluster_bonus = u32::try_from(cluster_size.saturating_sub(1).min(3)).unwrap_or(0);
    let jitter = u32::try_from(seed % 2).unwrap_or(0);
    (1 + rank_bonus + cluster_bonus + jitter).min(6)
}
