//! Bilingual translator & moderator recruitment, hard monolingual reply guard, 2-hop relay BFS,
//! dynamic `tongues.yaml` overlap clues + café travelers, and overflow auto-mediation scheduling.
use super::super::{earnings, guests, visits};
use super::{
    BoardBridgeEdge, BoardCandidateView, BoardPairClue, BoardThreadView, BoardTranslatorView, ai,
    cadence, ledger,
};
use crate::configuration::Registry;
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;

pub const TRANSLATOR_HIRE_COST: u32 = 90;
pub const MODERATOR_UPGRADE_COST: u32 = 140;

/// Dynamically maps a `tongues.yaml` code (`es`, `yue`, `ar`, etc.) to a configured language ID
/// via `external_tags.language_tag` (zero hardcoded language lists).
pub(crate) fn tongue_code_to_language_id<'a>(config: &'a Registry, code: &str) -> Option<&'a str> {
    let needle = code.trim().to_ascii_lowercase();
    if needle.is_empty() {
        return None;
    }
    config.languages.iter().find_map(|lang| {
        let tag = lang.external_tags.get("language_tag")?;
        let primary = tag.split('-').next()?.to_ascii_lowercase();
        (primary == needle || tag.eq_ignore_ascii_case(&needle)).then_some(lang.id.as_str())
    })
}

/// Normalizes any unordered language pair to canonical `(min, max)` order.
pub fn canonical_pair(a: &str, b: &str) -> (String, String) {
    if a <= b {
        (a.to_owned(), b.to_owned())
    } else {
        (b.to_owned(), a.to_owned())
    }
}

/// Hard monolingual barrier enforced in Rust:
/// An NPC speaking `npc_language_id` may ONLY reply to `thread_id` if `thread.language_id == npc_language_id`
/// OR an accepted mediation row exists in `board_mediations` for `(thread_id, npc_language_id)`.
pub fn can_npc_reply_to_thread(
    db: &Connection,
    thread_id: &str,
    npc_language_id: &str,
) -> Result<bool> {
    let thread_lang: Option<String> = db
        .query_row(
            "SELECT language_id FROM board_threads WHERE id=?1",
            [thread_id],
            |r| r.get(0),
        )
        .optional()?;
    let Some(thread_lang) = thread_lang else {
        return Ok(false);
    };
    if thread_lang == npc_language_id {
        return Ok(true);
    }
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_mediations WHERE thread_id=?1 AND target_language_id=?2)",
        params![thread_id, npc_language_id],
        |r| r.get(0),
    )?)
}

pub fn list_translators(db: &Connection, learner: &str) -> Result<Vec<BoardTranslatorView>> {
    let rows = db
        .prepare(
            "SELECT t.id,t.npc_id,t.npc_name,t.village_id,t.village_name,t.lang_a,t.lang_b,t.tier,
                    COALESCE(o.translations_done, 0), o.paused_reason
             FROM board_translators t
             LEFT JOIN skellynet_translator_ops o ON o.translator_id=t.id
             WHERE t.learner_id=?1 ORDER BY t.hired_at ASC, t.rowid ASC",
        )?
        .query_map([learner], |r| {
            let tier: u32 = r.get(7)?;
            Ok(BoardTranslatorView {
                id: r.get(0)?,
                npc_id: r.get(1)?,
                npc_name: r.get(2)?,
                village_id: r.get(3)?,
                village_name: r.get(4)?,
                lang_a: r.get(5)?,
                lang_b: r.get(6)?,
                tier,
                upgrade_cost: if tier < 2 { MODERATOR_UPGRADE_COST } else { 0 },
                fee_per_translation: super::upgrades::translator_fee_for_tier(tier),
                translations_done: r.get(8)?,
                paused_reason: r.get(9)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Charges the translator's per-translation operating fee before persisting an automated mediation.
/// Returns `Ok(true)` if paid (or fee is 0), or `Ok(false)` and marks `paused_reason='low_coins'`
/// gracefully without debt or error when the learner's coin balance is below the fee.
pub fn charge_auto_mediation_fee(
    db: &Connection,
    learner: &str,
    config: &Registry,
    translator_npc_id: &str,
    thread_id: &str,
    target_language_id: &str,
) -> Result<bool> {
    let row: Option<(String, u32)> = db
        .query_row(
            "SELECT id, tier FROM board_translators WHERE learner_id=?1 AND npc_id=?2",
            params![learner, translator_npc_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((translator_id, tier)) = row else {
        return Ok(true);
    };
    let fee = super::upgrades::translator_fee_for_tier(tier);
    let balance = earnings::balance(db, learner)?;
    if fee > 0 && balance < i64::from(fee) {
        db.execute(
            "INSERT INTO skellynet_translator_ops(translator_id, translations_done, paused_reason, updated_at)
             VALUES(?1, 0, 'low_coins', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
             ON CONFLICT(translator_id) DO UPDATE SET
               paused_reason='low_coins', updated_at=excluded.updated_at",
            [&translator_id],
        )?;
        return Ok(false);
    }
    if fee > 0 {
        earnings::record(
            db,
            learner,
            config,
            earnings::Entry {
                village: None,
                delta: -i64::from(fee),
                reason: "shop_purchase",
                source_kind: "transaction",
                source: &format!("translator_fee:{translator_id}:{thread_id}:{target_language_id}"),
                details: serde_json::json!({
                    "kind": "translator_fee",
                    "translatorId": translator_id,
                    "threadId": thread_id,
                    "targetLanguageId": target_language_id
                }),
            },
        )?;
    }
    db.execute(
        "INSERT INTO skellynet_translator_ops(translator_id, translations_done, paused_reason, updated_at)
         VALUES(?1, 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(translator_id) DO UPDATE SET
           translations_done=translations_done + 1, paused_reason=NULL, updated_at=excluded.updated_at",
        [&translator_id],
    )?;
    Ok(true)
}

/// Computes direct (1-hop) and relay (2-hop) language bridges across all hired translators.
pub fn compute_bridges(translators: &[BoardTranslatorView]) -> Vec<BoardBridgeEdge> {
    let mut adj: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut edges: BTreeMap<(String, String), BoardBridgeEdge> = BTreeMap::new();

    for t in translators {
        if t.lang_a == t.lang_b {
            continue;
        }
        adj.entry(t.lang_a.clone())
            .or_default()
            .insert(t.lang_b.clone());
        adj.entry(t.lang_b.clone())
            .or_default()
            .insert(t.lang_a.clone());
        let pair = canonical_pair(&t.lang_a, &t.lang_b);
        edges.insert(
            pair.clone(),
            BoardBridgeEdge {
                lang_a: pair.0,
                lang_b: pair.1,
                hops: 1,
                via_language: None,
            },
        );
    }

    for (mid, neighbors) in &adj {
        let list: Vec<&String> = neighbors.iter().collect();
        for i in 0..list.len() {
            for j in (i + 1)..list.len() {
                let pair = canonical_pair(list[i], list[j]);
                if pair.0 == pair.1 {
                    continue;
                }
                edges
                    .entry(pair.clone())
                    .or_insert_with(|| BoardBridgeEdge {
                        lang_a: pair.0,
                        lang_b: pair.1,
                        hops: 2,
                        via_language: Some(mid.clone()),
                    });
            }
        }
    }
    edges.into_values().collect()
}

pub fn is_pair_bridged(bridges: &[BoardBridgeEdge], lang_a: &str, lang_b: &str) -> bool {
    if lang_a == lang_b {
        return true;
    }
    let pair = canonical_pair(lang_a, lang_b);
    bridges
        .iter()
        .any(|e| e.lang_a == pair.0 && e.lang_b == pair.1)
}

/// Computes real overlap-city clues from `cities.yaml`/`places.yaml` via `Tongues::heard_at` for
/// unbridged language pairs, falling back to `cafe_hint: true` for non-adjacent pairs.
pub fn compute_clues(
    config: &Registry,
    met_languages: &[String],
    bridges: &[BoardBridgeEdge],
) -> Vec<BoardPairClue> {
    let unique: Vec<String> = met_languages
        .iter()
        .cloned()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    let tongues = config.tongues();
    let mut clues = Vec::new();
    for i in 0..unique.len() {
        for j in (i + 1)..unique.len() {
            let (lang_a, lang_b) = canonical_pair(&unique[i], &unique[j]);
            if is_pair_bridged(bridges, &lang_a, &lang_b) {
                continue;
            }
            match find_overlap_city(config, tongues, &lang_a, &lang_b) {
                Some((city, lat, lon)) => clues.push(BoardPairClue {
                    lang_a,
                    lang_b,
                    example_city: Some(city),
                    lat: Some(lat),
                    lon: Some(lon),
                    cafe_hint: false,
                }),
                None => clues.push(BoardPairClue {
                    lang_a,
                    lang_b,
                    example_city: None,
                    lat: None,
                    lon: None,
                    cafe_hint: true,
                }),
            }
        }
    }
    clues
}

fn place_speaks_both(
    config: &Registry,
    tongues: &crate::configuration::tongues::Tongues,
    lat: f64,
    lon: f64,
    lang_a: &str,
    lang_b: &str,
) -> bool {
    let (mut has_a, mut has_b) = (false, false);
    for t in tongues.heard_at(lat, lon) {
        if let Some(id) = tongue_code_to_language_id(config, &t.code) {
            if id == lang_a {
                has_a = true;
            } else if id == lang_b {
                has_b = true;
            }
        }
    }
    has_a && has_b
}

fn find_overlap_city(
    config: &Registry,
    tongues: &crate::configuration::tongues::Tongues,
    lang_a: &str,
    lang_b: &str,
) -> Option<(String, f64, f64)> {
    for c in &config.cities().cities {
        if place_speaks_both(config, tongues, c.lat, c.lon, lang_a, lang_b) {
            return Some((c.name.clone(), c.lat, c.lon));
        }
    }
    for p in &config.written_places().places {
        if place_speaks_both(config, tongues, p.lat, p.lon, lang_a, lang_b) {
            return Some((p.name.clone(), p.lat, p.lon));
        }
    }
    None
}

struct NpcCandidateRow {
    npc_id: String,
    template_npc_id: String,
    role: String,
    display_name: String,
    village_id: String,
    village_name: String,
    village_language: String,
    globe_lat: f64,
    globe_lon: f64,
    friendship_xp: u32,
}

fn bilingual_pair_for_npc(
    config: &Registry,
    npc: &NpcCandidateRow,
    met_languages: &BTreeSet<String>,
    bridged_pairs: &BTreeSet<(String, String)>,
    hearts: u32,
) -> Option<(String, String, bool)> {
    if npc.role == guests::GUEST {
        let region_id = npc
            .template_npc_id
            .strip_prefix(guests::GUEST)?
            .strip_prefix(':')?
            .split_once(':')?
            .0;
        let region = config.world_regions().region(region_id)?;
        if region.default_language != npc.village_language {
            let (a, b) = canonical_pair(&npc.village_language, &region.default_language);
            return Some((a, b, true));
        }
        return None;
    }
    let heard: Vec<&str> = config
        .tongues()
        .heard_at(npc.globe_lat, npc.globe_lon)
        .into_iter()
        .filter_map(|t| tongue_code_to_language_id(config, &t.code))
        .filter(|lang| *lang != npc.village_language)
        .collect();
    if !heard.is_empty() {
        let other = heard
            .iter()
            .copied()
            .find(|l| met_languages.contains(*l))
            .unwrap_or(heard[0]);
        let (a, b) = canonical_pair(&npc.village_language, other);
        return Some((a, b, false));
    }
    // Close friends (2+ hearts) in a multi-language world can also be recruited to relay between
    // their town's language and another unbridged met language, so non-adjacent language pairs
    // (e.g. Spanish + Japanese) always have an achievable translator path.
    if hearts >= 2 && met_languages.len() >= 2 {
        let other = met_languages
            .iter()
            .find(|l| {
                **l != npc.village_language
                    && !bridged_pairs.contains(&canonical_pair(&npc.village_language, l))
            })
            .or_else(|| met_languages.iter().find(|l| **l != npc.village_language))?;
        let (a, b) = canonical_pair(&npc.village_language, other);
        return Some((a, b, false));
    }
    None
}

fn has_completed_visit(
    db: &Connection,
    learner: &str,
    config: &Registry,
    npc_id: &str,
    role: &str,
) -> Result<bool> {
    let paid: bool = db.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM conversations c JOIN currency_ledger l
              ON l.learner_id=?1 AND l.source_kind='bonus_drop' AND l.source_id='visit:'||c.id
            WHERE c.contact_id=(SELECT contact_id FROM village_npcs WHERE id=?2)
               OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=?2)
        )",
        params![learner, npc_id],
        |r| r.get(0),
    )?;
    if paid {
        return Ok(true);
    }
    let convs = db
        .prepare(&format!(
            "SELECT c.id,(SELECT COUNT(*) FROM turns t WHERE t.conversation_id=c.id AND {})
             FROM conversations c
             WHERE c.contact_id=(SELECT contact_id FROM village_npcs WHERE id=?1)
                OR c.contact_id IN (SELECT nc.contact_id FROM village_npc_contacts nc WHERE nc.npc_id=?1)",
            visits::ANSWERED
        ))?
        .query_map([npc_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (conv_id, replies) in convs {
        if replies > 0 && visits::finished(db, config, &conv_id, role, replies)? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Lists bilingual villagers (overlap zone), café guests, and close friends (2+ hearts when 2+
/// languages are met) with >=1 completed visit not yet hired.
pub fn list_hireable_candidates(
    db: &Connection,
    learner: &str,
    config: &Registry,
    met_languages: &[String],
) -> Result<Vec<BoardCandidateView>> {
    let met_set: BTreeSet<String> = met_languages.iter().cloned().collect();
    let hired = list_translators(db, learner)?;
    let bridged_pairs: BTreeSet<(String, String)> = compute_bridges(&hired)
        .into_iter()
        .map(|b| canonical_pair(&b.lang_a, &b.lang_b))
        .collect();
    let per_heart = config
        .behavioral_shaping()
        .growth
        .friendship_xp_per_heart
        .max(1);
    let rows = db
        .prepare(
            "SELECT n.id,n.template_npc_id,n.role,n.display_name,
                    v.id,v.name,v.language_id,v.globe_lat,v.globe_lon,n.friendship_xp
             FROM village_npcs n JOIN villages v ON v.id=n.village_id
             WHERE v.learner_id=?1 AND v.archived=0
               AND (n.contact_id IS NOT NULL OR EXISTS(SELECT 1 FROM village_npc_contacts nc WHERE nc.npc_id=n.id))
               AND NOT EXISTS(SELECT 1 FROM board_translators t WHERE t.learner_id=?1 AND t.npc_id=n.id)
             ORDER BY n.rowid ASC",
        )?
        .query_map([learner], |r| {
            Ok(NpcCandidateRow {
                npc_id: r.get(0)?, template_npc_id: r.get(1)?, role: r.get(2)?,
                display_name: r.get(3)?, village_id: r.get(4)?,
                village_name: r.get(5)?, village_language: r.get(6)?,
                globe_lat: r.get(7)?, globe_lon: r.get(8)?, friendship_xp: r.get(9)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut out = Vec::new();
    for row in rows {
        let hearts = row.friendship_xp / per_heart;
        let Some((lang_a, lang_b, is_guest)) =
            bilingual_pair_for_npc(config, &row, &met_set, &bridged_pairs, hearts)
        else {
            continue;
        };
        if has_completed_visit(db, learner, config, &row.npc_id, &row.role)? {
            out.push(BoardCandidateView {
                npc_id: row.npc_id,
                npc_name: row.display_name,
                village_id: row.village_id,
                village_name: row.village_name,
                lang_a,
                lang_b,
                hire_cost: TRANSLATOR_HIRE_COST,
                is_guest,
            });
        }
    }
    Ok(out)
}

/// Finds a hired translator who can bridge `(lang_a, lang_b)` directly (1-hop) or via a 2-hop
/// relay, preferring Moderators (cheaper fee) and direct pairs first.
pub fn find_translator_for_pair(
    db: &Connection,
    learner: &str,
    lang_a: &str,
    lang_b: &str,
) -> Result<Option<BoardTranslatorView>> {
    let hired = list_translators(db, learner)?;
    let pair = canonical_pair(lang_a, lang_b);
    let mut direct: Vec<BoardTranslatorView> = hired
        .iter()
        .filter(|t| canonical_pair(&t.lang_a, &t.lang_b) == pair)
        .cloned()
        .collect();
    direct.sort_by(|a, b| b.tier.cmp(&a.tier).then_with(|| a.id.cmp(&b.id)));
    if let Some(best) = direct.into_iter().next() {
        return Ok(Some(best));
    }
    let bridges = compute_bridges(&hired);
    let via = bridges
        .iter()
        .find(|b| b.lang_a == pair.0 && b.lang_b == pair.1)
        .and_then(|b| b.via_language.as_deref());
    let Some(mid) = via else {
        return Ok(None);
    };
    let target_pair = canonical_pair(mid, lang_b);
    let mut relay: Vec<BoardTranslatorView> = hired
        .into_iter()
        .filter(|t| canonical_pair(&t.lang_a, &t.lang_b) == target_pair)
        .collect();
    relay.sort_by(|a, b| b.tier.cmp(&a.tier).then_with(|| a.id.cmp(&b.id)));
    Ok(relay.into_iter().next())
}

/// Schedules overflow auto-mediations for hired Tier 2/3 translators while keeping the newest
/// thread open for manual Skelly mediation first. A stronger heartbeat lets each carry one more.
pub fn select_auto_mediations(
    db: &Connection,
    learner: &str,
    tier: u32,
    heartbeat_level: u32,
    threads: &[BoardThreadView],
) -> Result<Vec<ai::AutoMediationTask>> {
    let per_pair =
        cadence::tier_caps_with_heartbeat(tier, heartbeat_level).auto_mediations_per_pair;
    if per_pair == 0 || threads.len() < 2 {
        return Ok(Vec::new());
    }
    let hired = list_translators(db, learner)?;
    let varieties: BTreeMap<String, String> = cadence::network_languages(db, learner)?
        .into_iter()
        .map(|l| (l.language_id, l.variety_id))
        .collect();
    let (mut tasks, mut seen) = (Vec::new(), BTreeSet::new());

    for translator in &hired {
        let mut count = 0usize;
        for thread in threads.iter().skip(1) {
            if count >= per_pair {
                break;
            }
            let target_lang = if thread.language_id == translator.lang_a {
                &translator.lang_b
            } else if thread.language_id == translator.lang_b {
                &translator.lang_a
            } else {
                continue;
            };
            if thread
                .mediations
                .iter()
                .any(|m| m.target_language_id == *target_lang)
            {
                continue;
            }
            let Some(target_variety) = varieties.get(target_lang) else {
                continue;
            };
            if !seen.insert((thread.id.clone(), target_lang.clone())) {
                continue;
            }
            tasks.push(ai::AutoMediationTask {
                thread_id: thread.id.clone(),
                source_language_id: thread.language_id.clone(),
                source_body: thread.body.clone(),
                target_language_id: target_lang.clone(),
                target_variety_id: target_variety.clone(),
                translator_npc_id: translator.npc_id.clone(),
                translator_name: translator.npc_name.clone(),
            });
            count += 1;
        }
    }
    Ok(tasks)
}

/// Hires an eligible bilingual NPC as a Tier 1 Translator for 90 coins.
pub fn hire(
    db: &Connection,
    learner: &str,
    config: &Registry,
    met_languages: &[String],
    npc_id: &str,
) -> Result<BoardTranslatorView> {
    let trimmed = npc_id.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Choose a bilingual villager or café traveler to hire.",
        ));
    }
    let already: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM board_translators WHERE learner_id=?1 AND npc_id=?2)",
        params![learner, trimmed],
        |r| r.get(0),
    )?;
    if already {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "That translator is already part of your relay.",
        ));
    }
    let candidate = list_hireable_candidates(db, learner, config, met_languages)?
        .into_iter()
        .find(|c| c.npc_id == trimmed)
        .ok_or_else(|| AppError::new(
            ErrorCode::Validation,
            "Complete a conversation with a bilingual villager or café traveler before hiring them.",
        ))?;

    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(TRANSLATOR_HIRE_COST) {
        return Err(AppError::new(
            ErrorCode::Validation,
            format!("Not enough coins: need {TRANSLATOR_HIRE_COST}, currently have {balance}."),
        ));
    }
    earnings::record(
        db,
        learner,
        config,
        earnings::Entry {
            village: Some(&candidate.village_id),
            delta: -i64::from(TRANSLATOR_HIRE_COST),
            reason: "building_upgrade",
            source_kind: "upgrade",
            source: &format!("board_translator_hire:{}", candidate.npc_id),
            details: serde_json::json!({
                "kind": "board_translator_hire", "npcId": candidate.npc_id,
                "langA": candidate.lang_a, "langB": candidate.lang_b,
            }),
        },
    )?
    .ok_or_else(|| {
        AppError::new(
            ErrorCode::Conflict,
            "That translator hire was already recorded.",
        )
    })?;

    let id = Uuid::new_v4().to_string();
    db.execute(
        "INSERT INTO board_translators(id,learner_id,npc_id,npc_name,village_id,village_name,lang_a,lang_b,tier)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,1)",
        params![
            id, learner, candidate.npc_id, candidate.npc_name,
            candidate.village_id, candidate.village_name, candidate.lang_a, candidate.lang_b,
        ],
    )?;
    ledger::record_news(
        db,
        learner,
        ledger::NewsEntry {
            event_kind: "moderator_hired",
            village_id: Some(&candidate.village_id),
            npc_id: Some(&candidate.npc_id),
            language_id: Some(&candidate.lang_a),
            summary_key: "translator_hired",
            args: serde_json::json!({
                "npc": candidate.npc_name, "village": candidate.village_name,
                "langA": candidate.lang_a, "langB": candidate.lang_b,
            }),
            salience: 3,
        },
    )?;

    Ok(BoardTranslatorView {
        id,
        npc_id: candidate.npc_id,
        npc_name: candidate.npc_name,
        village_id: candidate.village_id,
        village_name: candidate.village_name,
        lang_a: candidate.lang_a,
        lang_b: candidate.lang_b,
        tier: 1,
        upgrade_cost: MODERATOR_UPGRADE_COST,
        fee_per_translation: super::upgrades::translator_fee_for_tier(1),
        translations_done: 0,
        paused_reason: None,
    })
}

/// Upgrades a hired Tier 1 Translator to a Tier 2 Moderator for 140 coins.
pub fn upgrade(
    db: &Connection,
    learner: &str,
    config: &Registry,
    npc_id: &str,
) -> Result<BoardTranslatorView> {
    let trimmed = npc_id.trim();
    let existing = list_translators(db, learner)?
        .into_iter()
        .find(|t| t.npc_id == trimmed);
    let Some(mut translator) = existing else {
        return Err(AppError::new(
            ErrorCode::NotFound,
            "That translator could not be found.",
        ));
    };
    if translator.tier >= 2 {
        return Err(AppError::new(
            ErrorCode::Validation,
            "That translator is already a Moderator.",
        ));
    }
    let balance = earnings::balance(db, learner)?;
    if balance < i64::from(MODERATOR_UPGRADE_COST) {
        return Err(AppError::new(
            ErrorCode::Validation,
            format!("Not enough coins: need {MODERATOR_UPGRADE_COST}, currently have {balance}."),
        ));
    }
    earnings::record(
        db,
        learner,
        config,
        earnings::Entry {
            village: Some(&translator.village_id),
            delta: -i64::from(MODERATOR_UPGRADE_COST),
            reason: "building_upgrade",
            source_kind: "upgrade",
            source: &format!("board_translator_upgrade:{}", translator.npc_id),
            details: serde_json::json!({
                "kind": "board_translator_upgrade", "npcId": translator.npc_id, "fromTier": 1, "toTier": 2,
            }),
        },
    )?
    .ok_or_else(|| AppError::new(ErrorCode::Conflict, "That translator upgrade was already recorded."))?;

    db.execute(
        "UPDATE board_translators SET tier=2, upgraded_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE learner_id=?1 AND npc_id=?2",
        params![learner, trimmed],
    )?;
    ledger::record_news(
        db,
        learner,
        ledger::NewsEntry {
            event_kind: "moderator_hired",
            village_id: Some(&translator.village_id),
            npc_id: Some(&translator.npc_id),
            language_id: Some(&translator.lang_a),
            summary_key: "moderator_upgraded",
            args: serde_json::json!({
                "npc": translator.npc_name, "village": translator.village_name,
                "langA": translator.lang_a, "langB": translator.lang_b,
            }),
            salience: 4,
        },
    )?;

    translator.tier = 2;
    translator.upgrade_cost = 0;
    translator.fee_per_translation = super::upgrades::translator_fee_for_tier(2);
    Ok(translator)
}
