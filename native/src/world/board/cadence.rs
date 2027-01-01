//! Lazy daily cadence, unlock checks, network tier caps, deterministic met-NPC selection,
//! difficulty-calibrated word budgets, and active feed window queries/pruning.
use super::super::{overland, pace};
use super::{BoardMediationView, BoardReplyView, BoardThreadView, games};
use crate::configuration::Registry;
use crate::learning::learner::pacing::record::Spot;
use crate::model::{Difficulty, Result};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};

/// Exact SQLite day boundary shared with `world::guests`.
pub(crate) const DAY_SQL: &str =
    "SELECT CAST(julianday(date('now','localtime','-4 hours')) - 2440587.5 AS INTEGER)";

pub const PAID_REFRESH_COST: u32 = 10;
pub const MAX_PAID_REFRESHES_PER_DAY: u32 = 5;
pub const MAX_LEARNER_POSTS_REWARDED_PER_DAY: u32 = 3;
pub const LEARNER_POST_COINS: u32 = 8;
pub const LEARNER_REPLY_COINS: u32 = 6;
pub const MEDIATION_COINS: u32 = 12;
pub const ACTIVE_THREAD_LIMIT: i64 = 60;

#[derive(Debug, Clone)]
pub struct BoardStateRow {
    pub unlocked_at: String,
    pub last_generated_day: i64,
    pub paid_refreshes_day: i64,
    pub paid_refreshes_count: u32,
    pub learner_posts_day: i64,
    pub learner_posts_count: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TierCaps {
    pub max_posts: usize,
    pub max_replies: usize,
    pub auto_mediations_per_pair: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WavePlan {
    pub waves: u32,
    pub post_count: usize,
    pub reply_count: usize,
    pub digest: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WordBudget {
    pub post_min: u32,
    pub post_max: u32,
    pub reply_min: u32,
    pub reply_max: u32,
}

#[derive(Debug, Clone)]
pub struct EligibleAuthor {
    pub npc_id: String,
    pub template_npc_id: String,
    pub name: String,
    pub role: String,
    pub occupation: String,
    pub personality_seed: String,
    pub village_id: String,
    pub region_id: String,
    pub village_name: String,
    pub language_id: String,
    pub variety_id: String,
    pub friendship_level: u32,
    pub last_visited_at: Option<String>,
    pub difficulty: Difficulty,
    pub budget: WordBudget,
    pub place_facts: Vec<String>,
    pub recent_talk: Vec<String>,
    /// What the brambles are called where they are from, as in the talks there.
    pub brambles: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetworkLanguage {
    pub language_id: String,
    pub variety_id: String,
    pub recording_conversation_id: Option<String>,
}

pub(crate) fn current_day(db: &Connection) -> Result<i64> {
    Ok(db.query_row(DAY_SQL, [], |r| r.get(0))?)
}

/// Permanently unlocks once any non-archived village has cleared its town square (`plaza` tier >= 1).
pub fn is_board_unlocked(db: &Connection, learner: &str) -> Result<bool> {
    let unlocked: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_state WHERE learner_id=?1)
             OR EXISTS(
                SELECT 1 FROM village_buildings b JOIN villages v ON v.id=b.village_id
                WHERE v.learner_id=?1 AND v.archived=0 AND b.archetype_id='plaza' AND b.tier>=1
             )",
        [learner],
        |r| r.get(0),
    )?;
    Ok(unlocked)
}

/// Network tier: 0 locked, 1 Village Notice Board, 2 Postman Relay (1+ translator), 3 Forum (moderator or plaza tier 2+).
pub fn network_tier(db: &Connection, learner: &str) -> Result<u32> {
    if !is_board_unlocked(db, learner)? {
        return Ok(0);
    }
    let has_tier3: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_translators WHERE learner_id=?1 AND tier>=2)
             OR EXISTS(
                SELECT 1 FROM village_buildings b JOIN villages v ON v.id=b.village_id
                WHERE v.learner_id=?1 AND v.archived=0 AND b.archetype_id='plaza' AND b.tier>=2
             )",
        [learner],
        |r| r.get(0),
    )?;
    if has_tier3 {
        return Ok(3);
    }
    let has_translator: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_translators WHERE learner_id=?1)",
        [learner],
        |r| r.get(0),
    )?;
    Ok(if has_translator { 2 } else { 1 })
}

pub fn tier_caps(tier: u32) -> TierCaps {
    match tier {
        0 => TierCaps {
            max_posts: 0,
            max_replies: 0,
            auto_mediations_per_pair: 0,
        },
        1 => TierCaps {
            max_posts: 3,
            max_replies: 4,
            auto_mediations_per_pair: 0,
        },
        2 => TierCaps {
            max_posts: 4,
            max_replies: 5,
            auto_mediations_per_pair: 1,
        },
        _ => TierCaps {
            max_posts: 4,
            max_replies: 6,
            auto_mediations_per_pair: 2,
        },
    }
}

pub fn tier_caps_with_heartbeat(tier: u32, heartbeat_level: u32) -> TierCaps {
    let base = tier_caps(tier);
    if tier == 0 {
        return base;
    }
    let boost = usize::try_from(heartbeat_level.saturating_sub(1).min(3)).unwrap_or(0);
    TierCaps {
        max_posts: (base.max_posts + boost / 2).min(6),
        max_replies: (base.max_replies + boost).min(8),
        auto_mediations_per_pair: base.auto_mediations_per_pair + usize::from(boost >= 2),
    }
}

/// Lazy daily catch-up strictly capped at `min(elapsed, 1)` wave (`+1` digest post if `elapsed >= 3`).
pub fn wave_plan(last_generated_day: i64, today: i64, tier: u32) -> WavePlan {
    wave_plan_with_heartbeat(last_generated_day, today, tier, 1)
}

pub fn wave_plan_with_heartbeat(
    last_generated_day: i64,
    today: i64,
    tier: u32,
    heartbeat_level: u32,
) -> WavePlan {
    let caps = tier_caps_with_heartbeat(tier, heartbeat_level);
    let elapsed = today.saturating_sub(last_generated_day).max(0);
    let waves = if tier == 0 || caps.max_posts == 0 {
        0
    } else {
        u32::try_from(elapsed.min(1)).unwrap_or(1)
    };
    if waves == 0 {
        return WavePlan {
            waves: 0,
            post_count: 0,
            reply_count: 0,
            digest: false,
        };
    }
    let digest = last_generated_day > 0 && elapsed >= 3;
    WavePlan {
        waves,
        post_count: caps.max_posts + usize::from(digest),
        reply_count: caps.max_replies,
        digest,
    }
}

/// Paid refresh ("Call the Postman"): 2 new threads + 3–5 lively replies on new & open threads.
pub fn paid_wave_plan(tier: u32) -> WavePlan {
    paid_wave_plan_with_heartbeat(tier, 1)
}

pub fn paid_wave_plan_with_heartbeat(tier: u32, heartbeat_level: u32) -> WavePlan {
    let boost = usize::from(heartbeat_level >= 2) + usize::from(heartbeat_level >= 4);
    WavePlan {
        waves: 1,
        post_count: 2 + usize::from(heartbeat_level >= 3),
        reply_count: (if tier >= 2 { 4 } else { 3 }) + boost,
        digest: false,
    }
}

pub fn word_budget(level: &Difficulty) -> WordBudget {
    match level {
        Difficulty::AbsoluteZero | Difficulty::Beginner => WordBudget {
            post_min: 8,
            post_max: 18,
            reply_min: 6,
            reply_max: 14,
        },
        Difficulty::Intermediate => WordBudget {
            post_min: 18,
            post_max: 35,
            reply_min: 8,
            reply_max: 20,
        },
        Difficulty::Advanced | Difficulty::Fluent => WordBudget {
            post_min: 25,
            post_max: 50,
            reply_min: 10,
            reply_max: 25,
        },
    }
}

pub fn read_state(db: &Connection, learner: &str) -> Result<Option<BoardStateRow>> {
    Ok(db
        .query_row(
            "SELECT unlocked_at,last_generated_day,paid_refreshes_day,paid_refreshes_count,
                    learner_posts_day,learner_posts_count
             FROM board_state WHERE learner_id=?1",
            [learner],
            |r| {
                Ok(BoardStateRow {
                    unlocked_at: r.get(0)?,
                    last_generated_day: r.get(1)?,
                    paid_refreshes_day: r.get(2)?,
                    paid_refreshes_count: r.get(3)?,
                    learner_posts_day: r.get(4)?,
                    learner_posts_count: r.get(5)?,
                })
            },
        )
        .optional()?)
}

pub fn paid_refreshes_used_today(state: Option<&BoardStateRow>, today: i64) -> u32 {
    state
        .filter(|s| s.paid_refreshes_day == today)
        .map_or(0, |s| s.paid_refreshes_count)
}

pub fn paid_refreshes_remaining(state: Option<&BoardStateRow>, today: i64) -> u32 {
    MAX_PAID_REFRESHES_PER_DAY.saturating_sub(paid_refreshes_used_today(state, today))
}

pub fn learner_posts_used_today(state: Option<&BoardStateRow>, today: i64) -> u32 {
    state
        .filter(|s| s.learner_posts_day == today)
        .map_or(0, |s| s.learner_posts_count)
}

pub fn learner_posts_remaining(state: Option<&BoardStateRow>, today: i64) -> u32 {
    MAX_LEARNER_POSTS_REWARDED_PER_DAY.saturating_sub(learner_posts_used_today(state, today))
}

/// Ensures `board_state` exists once unlocked (0 AI calls, no placeholder greeting stub).
pub fn ensure_unlocked_and_seeded(
    db: &Connection,
    learner: &str,
    _config: &Registry,
    _today: i64,
) -> Result<Option<BoardStateRow>> {
    if !is_board_unlocked(db, learner)? {
        return Ok(None);
    }
    if let Some(existing) = read_state(db, learner)? {
        return Ok(Some(existing));
    }
    db.execute(
        "INSERT INTO board_state(learner_id,unlocked_at,last_generated_day)
         VALUES(?1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),0) ON CONFLICT(learner_id) DO NOTHING",
        [learner],
    )?;
    read_state(db, learner)
}

/// Removes any legacy 1-word `welcome` stub so existing workspaces immediately pull a real wave.
pub fn prune_legacy_welcome_stubs(db: &Connection, learner: &str) -> Result<usize> {
    let removed = db.execute(
        "DELETE FROM board_threads
         WHERE learner_id=?1 AND topic_tag='welcome' AND author_kind='npc'
           AND length(trim(body)) < 25
           AND NOT EXISTS(SELECT 1 FROM board_replies r WHERE r.thread_id=board_threads.id)
           AND NOT EXISTS(SELECT 1 FROM board_mediations m WHERE m.thread_id=board_threads.id)",
        [learner],
    )?;
    if removed > 0 {
        let remaining: i64 = db.query_row(
            "SELECT COUNT(*) FROM board_threads WHERE learner_id=?1 AND archived=0",
            [learner],
            |r| r.get(0),
        )?;
        if remaining == 0 {
            db.execute(
                "UPDATE board_state SET last_generated_day=0 WHERE learner_id=?1",
                [learner],
            )?;
        }
    }
    Ok(removed)
}

fn clipped_line(text: &str, max_chars: usize) -> String {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.chars().count() <= max_chars {
        return clean;
    }
    let mut out: String = clean.chars().take(max_chars.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn dossier_facts_for(config: &Registry, region_id: &str, village_name: &str) -> Vec<String> {
    let dossier = config.dossier_for_place(region_id).or_else(|| {
        config.place_dossiers().dossiers.iter().find(|d| {
            d.name.eq_ignore_ascii_case(village_name)
                || d.own_name.eq_ignore_ascii_case(village_name)
        })
    });
    let Some(dossier) = dossier else {
        return Vec::new();
    };
    let mut out = Vec::new();
    if !dossier.landmark.famous.trim().is_empty() {
        out.push(format!(
            "{}: {}",
            dossier.landmark.name,
            clipped_line(&dossier.landmark.famous, 120)
        ));
    }
    for fact in dossier.facts.iter().take(2) {
        out.push(clipped_line(&fact.summary, 140));
    }
    out
}

fn recent_talk_lines(db: &Connection, npc_id: &str, npc_name: &str) -> Result<Vec<String>> {
    let rows = db
        .prepare(
            "SELECT m.role, m.text
             FROM messages m
             JOIN conversations c ON c.id=m.conversation_id
             WHERE (c.contact_id=(SELECT contact_id FROM village_npcs WHERE id=?1)
                    OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=?1))
               AND c.archived=0 AND m.role IN ('user','assistant')
               AND length(trim(m.text)) > 0
             ORDER BY m.created_at DESC, m.sequence DESC
             LIMIT 4",
        )?
        .query_map([npc_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut lines: Vec<String> = rows
        .into_iter()
        .rev()
        .map(|(role, text)| {
            let speaker = if role == "user" { "Skelly" } else { npc_name };
            format!("{speaker}: {}", clipped_line(&text, 130))
        })
        .collect();
    lines.truncate(4);
    Ok(lines)
}

/// Lists met NPCs across non-archived villages (at least one turn in any spoken language).
pub fn eligible_met_npcs(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<Vec<EligibleAuthor>> {
    let rows = db
        .prepare(
            "SELECT n.id,n.template_npc_id,n.display_name,n.role,n.personality_seed,
                    v.id,v.region_id,v.name,v.language_id,v.variety_id,n.friendship_level,n.last_visited_at
             FROM village_npcs n JOIN villages v ON v.id=n.village_id
             WHERE v.learner_id=?1 AND v.archived=0
               AND (n.contact_id IS NOT NULL OR EXISTS(SELECT 1 FROM village_npc_contacts nc WHERE nc.npc_id=n.id))
               AND EXISTS(
                 SELECT 1 FROM conversations c JOIN turns t ON t.conversation_id=c.id
                 WHERE c.contact_id=n.contact_id
                    OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=n.id)
               )
             ORDER BY n.rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?,
                r.get::<_, String>(3)?, r.get::<_, String>(4)?, r.get::<_, String>(5)?,
                r.get::<_, String>(6)?, r.get::<_, String>(7)?, r.get::<_, String>(8)?,
                r.get::<_, String>(9)?, r.get::<_, u32>(10)?,
                r.get::<_, Option<String>>(11)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut authors = Vec::with_capacity(rows.len());
    for (
        npc_id,
        tpl,
        name,
        role,
        seed,
        vid,
        region_id,
        vname,
        lang,
        var,
        hearts,
        last_visited_at,
    ) in rows
    {
        let spot = Spot {
            learner,
            language: &lang,
            variety: &var,
        };
        let difficulty = pace::now(db, config, spot, None)
            .map(|p| p.level)
            .unwrap_or(Difficulty::Beginner);
        let occupation = config
            .village_templates()
            .villagers
            .iter()
            .find(|v| v.id == tpl)
            .map(|v| v.occupation.clone())
            .unwrap_or_else(|| role.clone());
        let place_facts = dossier_facts_for(config, &region_id, &vname);
        let recent_talk = recent_talk_lines(db, &npc_id, &name)?;
        let brambles = config.phrasebook().thing(&lang, &var, "brambles");
        authors.push(EligibleAuthor {
            brambles: brambles.map(|name| name.text.clone()),
            npc_id,
            template_npc_id: tpl,
            name,
            role,
            occupation,
            personality_seed: seed,
            village_id: vid,
            region_id,
            village_name: vname,
            language_id: lang,
            variety_id: var,
            friendship_level: hearts,
            last_visited_at,
            budget: word_budget(&difficulty),
            difficulty,
            place_facts,
            recent_talk,
        });
    }
    Ok(authors)
}

/// Lists met NPCs plus cleared-building neighbors living in villages where the learner has
/// already met at least one resident, so even a newly visited town has a multi-voice board
/// where neighbors can gossip and reply to each other without leaking unvisited languages.
pub fn board_voice_npcs(
    db: &Connection,
    learner: &str,
    config: &Registry,
) -> Result<Vec<EligibleAuthor>> {
    let mut authors = eligible_met_npcs(db, learner, config)?;
    if authors.is_empty() {
        return Ok(authors);
    }
    let known_ids: BTreeSet<String> = authors.iter().map(|a| a.npc_id.clone()).collect();
    let met_villages: BTreeSet<String> = authors.iter().map(|a| a.village_id.clone()).collect();

    let extra_rows = db
        .prepare(
            "SELECT n.id,n.template_npc_id,n.display_name,n.role,n.personality_seed,
                    v.id,v.region_id,v.name,v.language_id,v.variety_id,n.friendship_level,n.last_visited_at
             FROM village_npcs n
             JOIN villages v ON v.id=n.village_id
             LEFT JOIN village_buildings b ON b.village_id=n.village_id AND b.slot_id=n.slot_id
             WHERE v.learner_id=?1 AND v.archived=0 AND n.role<>'guest'
               AND COALESCE(b.tier, 1) >= 1
             ORDER BY n.rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, u32>(10)?,
                r.get::<_, Option<String>>(11)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (
        npc_id,
        tpl,
        name,
        role,
        seed,
        vid,
        region_id,
        vname,
        lang,
        var,
        hearts,
        last_visited_at,
    ) in extra_rows
    {
        if known_ids.contains(&npc_id) || !met_villages.contains(&vid) {
            continue;
        }
        let spot = Spot {
            learner,
            language: &lang,
            variety: &var,
        };
        let difficulty = pace::now(db, config, spot, None)
            .map(|p| p.level)
            .unwrap_or(Difficulty::Beginner);
        let occupation = config
            .village_templates()
            .villagers
            .iter()
            .find(|v| v.id == tpl)
            .map(|v| v.occupation.clone())
            .unwrap_or_else(|| role.clone());
        let place_facts = dossier_facts_for(config, &region_id, &vname);
        let brambles = config.phrasebook().thing(&lang, &var, "brambles");
        authors.push(EligibleAuthor {
            brambles: brambles.map(|name| name.text.clone()),
            npc_id,
            template_npc_id: tpl,
            name,
            role,
            occupation,
            personality_seed: seed,
            village_id: vid,
            region_id,
            village_name: vname,
            language_id: lang,
            variety_id: var,
            friendship_level: hearts,
            last_visited_at,
            budget: word_budget(&difficulty),
            difficulty,
            place_facts,
            recent_talk: Vec::new(),
        });
    }
    Ok(authors)
}

/// Compact `< 1 ms` dossier of what Skelly has actually said, bought, gifted, ordered, and
/// explored recently so neighbors can compare notes about Skelly with real specificity.
pub fn skelly_dossier(db: &Connection, learner: &str, config: &Registry) -> Result<Vec<String>> {
    let mut lines = Vec::new();

    // Recent things Skelly actually said across met villagers (Moltbook-style "comparing notes about our human").
    let said_rows = db
        .prepare(&format!(
            "SELECT v.name, n.display_name, m.text
             FROM messages m
             JOIN conversations c ON c.id=m.conversation_id
             JOIN village_npcs n ON n.id={}
             JOIN villages v ON v.id=n.village_id
             WHERE v.learner_id=?1 AND v.archived=0 AND c.archived=0
               AND m.role='user' AND length(trim(m.text)) >= 4
             ORDER BY m.created_at DESC, m.sequence DESC
             LIMIT 10",
            super::super::NPC_OF_CONTACT
        ))?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut seen_npcs = BTreeSet::new();
    for (vname, npc_name, text) in said_rows {
        if lines.len() >= 5 {
            break;
        }
        if seen_npcs.insert(npc_name.clone()) || lines.len() < 3 {
            lines.push(format!(
                "In {vname}, Skelly told {npc_name}: \"{}\"",
                clipped_line(&text, 100)
            ));
        }
    }

    // Recent concrete deeds: purchases, gifts, cafe orders.
    let deed_rows = db
        .prepare(
            "SELECT d.kind, d.item_id, v.name, n.display_name
             FROM village_deeds d
             JOIN villages v ON v.id=d.village_id
             JOIN village_npcs n ON n.id=d.npc_id
             WHERE d.learner_id=?1 AND d.done_at IS NOT NULL
               AND d.kind IN ('purchase','gift','order')
             ORDER BY d.sequence DESC
             LIMIT 4",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (kind, item_id, vname, npc_name) in deed_rows {
        let item_label = config
            .village_templates()
            .shop_item(&item_id)
            .map(|i| i.label.as_str())
            .unwrap_or(&item_id);
        let line = match kind.as_str() {
            "gift" => format!("Skelly gave a {item_label} to {npc_name} in {vname}."),
            "purchase" => format!("Skelly bought a {item_label} from {npc_name} in {vname}."),
            "order" => format!("Skelly ordered {item_label} from {npc_name} in {vname}."),
            _ => continue,
        };
        lines.push(line);
    }

    if let Some(game_line) = games::latest(db, learner)? {
        lines.push(game_line);
    }

    // Travel footprint summary.
    let visited_towns: Vec<String> = db
        .prepare(
            "SELECT name FROM villages WHERE learner_id=?1 AND archived=0 AND last_visited_at IS NOT NULL
             ORDER BY last_visited_at DESC LIMIT 6",
        )?
        .query_map([learner], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if visited_towns.len() >= 2 {
        lines.push(format!(
            "Skelly has been traveling between: {}.",
            visited_towns.join(", ")
        ));
    }

    lines.truncate(10);
    Ok(lines)
}

/// Recent active thread titles/snippets so the LLM never repeats an already-posted topic or joke.
pub fn recent_board_topics(db: &Connection, learner: &str, limit: usize) -> Result<Vec<String>> {
    let rows = db
        .prepare(
            "SELECT COALESCE(NULLIF(trim(m.title), ''), t.body), t.topic_tag, t.author_name
             FROM board_threads t
             LEFT JOIN board_thread_meta m ON m.thread_id=t.id
             WHERE t.learner_id=?1 AND t.archived=0
             ORDER BY t.created_at DESC, t.rowid DESC
             LIMIT ?2",
        )?
        .query_map(params![learner, limit as i64], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows
        .into_iter()
        .map(|(text, tag, author)| format!("[{tag}] {author}: {}", clipped_line(&text, 90)))
        .collect())
}

/// Deterministic weighted selection prioritizing unreferenced news, met villagers, variety
/// (cooling down authors who just posted), hearts, recency, and language diversity.
pub fn select_wave_authors(
    db: &Connection,
    learner: &str,
    config: &Registry,
    day: i64,
    nonce: u32,
    count: usize,
) -> Result<Vec<EligibleAuthor>> {
    let candidates = board_voice_npcs(db, learner, config)?;
    if count == 0 || candidates.is_empty() {
        return Ok(Vec::new());
    }
    let recent_authors: BTreeSet<String> = db
        .prepare(
            "SELECT author_npc_id FROM board_threads
             WHERE learner_id=?1 AND archived=0 AND author_npc_id IS NOT NULL
             ORDER BY created_at DESC, rowid DESC LIMIT 4",
        )?
        .query_map([learner], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let news_npcs: BTreeSet<String> = db
        .prepare(
            "SELECT DISTINCT npc_id FROM world_news_ledger WHERE learner_id=?1 AND npc_id IS NOT NULL AND times_referenced=0
               AND (event_kind NOT IN (SELECT value FROM json_each(?2)) OR json_extract(args_json,'$.day')>=?3)",
        )?
        .query_map(params![learner, games::kinds(), games::fresh_from(db)?], |r| {
            r.get(0)
        })?
        .collect::<rusqlite::Result<_>>()?;

    let mut scored: Vec<(i64, EligibleAuthor)> = candidates
        .into_iter()
        .map(|a| {
            let mut h =
                overland::place_seed(&format!("board-wave:{learner}:{day}:{nonce}:{}", a.npc_id));
            h = (h ^ (h >> 16)).wrapping_mul(0x7feb_352d);
            let met_bonus = if !a.recent_talk.is_empty() || a.last_visited_at.is_some() {
                80
            } else {
                0
            };
            let cooldown_penalty = if recent_authors.contains(&a.npc_id) {
                -90
            } else {
                0
            };
            let score = if news_npcs.contains(&a.npc_id) {
                200
            } else {
                0
            } + met_bonus
                + cooldown_penalty
                + i64::from(a.friendship_level.min(20)) * 12
                + i64::from((h ^ (h >> 15)) % 120);
            (score, a)
        })
        .collect();
    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.npc_id.cmp(&b.1.npc_id)));

    let (mut picked, mut used, mut langs) = (
        Vec::with_capacity(count.min(scored.len())),
        BTreeSet::new(),
        BTreeSet::new(),
    );
    for (_, a) in &scored {
        if picked.len() >= count {
            break;
        }
        if langs.insert(a.language_id.clone()) && used.insert(a.npc_id.clone()) {
            picked.push(a.clone());
        }
    }
    for (_, a) in scored {
        if picked.len() >= count {
            break;
        }
        if used.insert(a.npc_id.clone()) {
            picked.push(a);
        }
    }
    Ok(picked)
}

/// Distinct languages where the learner has met at least one villager, paired with the most
/// recent unarchived conversation ID so the board composer can record voice in that language.
/// Falls back to the active village only when no villager has been met anywhere yet.
pub fn network_languages(db: &Connection, learner: &str) -> Result<Vec<NetworkLanguage>> {
    let met_rows = db
        .prepare(
            "SELECT v.language_id, v.variety_id, c.id
             FROM village_npcs n
             JOIN villages v ON v.id=n.village_id
             JOIN conversations c ON c.contact_id=n.contact_id AND c.archived=0
             JOIN contacts r ON r.id=c.contact_id AND r.archived=0
             WHERE v.learner_id=?1 AND v.archived=0 AND n.contact_id IS NOT NULL
               AND EXISTS(SELECT 1 FROM turns t WHERE t.conversation_id=c.id)
             ORDER BY c.last_used DESC, v.last_visited_at DESC, c.rowid DESC",
        )?
        .query_map([learner], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut by_lang: BTreeMap<String, NetworkLanguage> = BTreeMap::new();
    for (language_id, variety_id, conv_id) in met_rows {
        by_lang
            .entry(language_id.clone())
            .or_insert(NetworkLanguage {
                language_id,
                variety_id,
                recording_conversation_id: Some(conv_id),
            });
    }
    if !by_lang.is_empty() {
        return Ok(by_lang.into_values().collect());
    }

    let fallback: Option<(String, String)> = db
        .query_row(
            "SELECT v.language_id, v.variety_id
             FROM villages v
             LEFT JOIN behavioral_state b ON b.learner_id=v.learner_id AND b.active_village_id=v.id
             WHERE v.learner_id=?1 AND v.archived=0
             ORDER BY (b.active_village_id IS NOT NULL) DESC, v.last_visited_at DESC, v.created_at ASC
             LIMIT 1",
            [learner],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    Ok(fallback
        .into_iter()
        .map(|(language_id, variety_id)| NetworkLanguage {
            language_id,
            variety_id,
            recording_conversation_id: None,
        })
        .collect())
}

/// Reads the newest 60 active threads with nested replies and mediations (0 ms SQLite read).
pub fn read_active_threads(db: &Connection, learner: &str) -> Result<Vec<BoardThreadView>> {
    let mut threads = db
        .prepare(
            "SELECT id,author_kind,author_npc_id,author_name,village_id,village_name,
                    language_id,variety_id,topic_tag,body,created_day,created_at
             FROM board_threads WHERE learner_id=?1 AND archived=0
             ORDER BY created_at DESC, rowid DESC LIMIT ?2",
        )?
        .query_map(params![learner, ACTIVE_THREAD_LIMIT], |r| {
            let created_at: String = r.get(11)?;
            Ok(BoardThreadView {
                id: r.get(0)?,
                author_kind: r.get(1)?,
                author_npc_id: r.get(2)?,
                author_name: r.get(3)?,
                village_id: r.get(4)?,
                village_name: r.get(5)?,
                language_id: r.get(6)?,
                variety_id: r.get(7)?,
                topic_tag: r.get(8)?,
                title: String::new(),
                body: r.get(9)?,
                context_kind: String::new(),
                context_label: String::new(),
                score: 1,
                learner_upvoted: false,
                lead_kind: String::new(),
                lead_village_id: None,
                lead_place_id: None,
                lead_npc_name: String::new(),
                lead_item_id: None,
                lead_item_label: None,
                lead_reward_coins: 0,
                lead_resolved: false,
                created_day: r.get(10)?,
                last_activity_at: created_at.clone(),
                created_at,
                is_new: false,
                replies: Vec::new(),
                mediations: Vec::new(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if threads.is_empty() {
        return Ok(threads);
    }

    let mut replies_by: BTreeMap<String, Vec<BoardReplyView>> = BTreeMap::new();
    for reply in db
        .prepare(
            "SELECT r.id,r.thread_id,r.author_kind,r.author_npc_id,r.author_name,
                    r.village_id,r.village_name,r.language_id,r.variety_id,r.body,r.created_at,
                    l.parent_reply_id,COALESCE(l.stance, '')
             FROM board_replies r
             JOIN board_threads t ON t.id=r.thread_id
             LEFT JOIN board_reply_links l ON l.reply_id=r.id
             WHERE t.learner_id=?1 AND t.archived=0 ORDER BY r.created_at ASC, r.rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok(BoardReplyView {
                id: r.get(0)?,
                thread_id: r.get(1)?,
                parent_reply_id: r.get(11)?,
                stance: r.get(12)?,
                author_kind: r.get(2)?,
                author_npc_id: r.get(3)?,
                author_name: r.get(4)?,
                village_id: r.get(5)?,
                village_name: r.get(6)?,
                language_id: r.get(7)?,
                variety_id: r.get(8)?,
                body: r.get(9)?,
                score: 1,
                learner_upvoted: false,
                is_new: false,
                created_at: r.get(10)?,
            })
        })?
    {
        let reply = reply?;
        replies_by
            .entry(reply.thread_id.clone())
            .or_default()
            .push(reply);
    }

    let mut meds_by: BTreeMap<String, Vec<BoardMediationView>> = BTreeMap::new();
    for med in db
        .prepare(
            "SELECT m.id,m.thread_id,m.target_language_id,m.target_variety_id,m.mediated_by,
                    m.translator_npc_id,m.mediator_name,m.body,m.quality,m.created_at
             FROM board_mediations m JOIN board_threads t ON t.id=m.thread_id
             WHERE t.learner_id=?1 AND t.archived=0 ORDER BY m.created_at ASC, m.rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok(BoardMediationView {
                id: r.get(0)?,
                thread_id: r.get(1)?,
                target_language_id: r.get(2)?,
                target_variety_id: r.get(3)?,
                mediated_by: r.get(4)?,
                translator_npc_id: r.get(5)?,
                mediator_name: r.get(6)?,
                body: r.get(7)?,
                quality: r.get(8)?,
                created_at: r.get(9)?,
            })
        })?
    {
        let med = med?;
        meds_by.entry(med.thread_id.clone()).or_default().push(med);
    }

    for thread in &mut threads {
        if let Some(list) = replies_by.remove(&thread.id) {
            thread.replies = list;
        }
        if let Some(list) = meds_by.remove(&thread.id) {
            thread.mediations = list;
        }
    }
    Ok(threads)
}

/// Archives active threads beyond the newest 60 without deleting durable rows.
pub fn prune_archived_threads(db: &Connection, learner: &str) -> Result<()> {
    db.execute(
        "UPDATE board_threads SET archived=1
         WHERE learner_id=?1 AND archived=0 AND id NOT IN (
           SELECT id FROM board_threads WHERE learner_id=?1 AND archived=0
           ORDER BY created_at DESC, rowid DESC LIMIT ?2
         )",
        params![learner, ACTIVE_THREAD_LIMIT],
    )?;
    Ok(())
}
