//! Merging partners, contacts, conversations, turns, messages, and received notes.
//!
//! Handles concurrent continuations of the same conversation by deterministically
//! forking the later branch into a new conversation ID derived from `(talk_id, first_turn_id)`,
//! ensuring commutativity and idempotence regardless of join order.
use super::towns::IdMap;
use crate::model::Result;
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// Deterministic fork conversation ID derived from the parent conversation and
/// the first turn of the diverging branch. Every device computes the same ID.
pub(crate) fn fork_conversation_id(parent_conv_id: &str, first_turn_id: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"skellyspeak-fork-v1:");
    hasher.update(parent_conv_id.as_bytes());
    hasher.update(b":");
    hasher.update(first_turn_id.as_bytes());
    let digest = hasher.finalize();
    format!(
        "fork-{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        digest[0],
        digest[1],
        digest[2],
        digest[3],
        digest[4],
        digest[5],
        digest[6],
        digest[7],
        digest[8],
        digest[9],
        digest[10],
        digest[11],
        digest[12],
        digest[13],
        digest[14],
        digest[15]
    )
}

#[derive(Clone)]
struct TurnRow {
    id: String,
    replaces_turn_id: Option<String>,
    refusal_hold: Option<String>,
    state: String,
    paused: i64,
    profile_revision: i64,
    credential_id: String,
    route: String,
    model: String,
    context: String,
    created_at: String,
    owner_channel: String,
    origin_device: String,
}

#[derive(Clone)]
struct MessageRow {
    id: String,
    turn_id: String,
    sequence: i64,
    role: String,
    text: String,
    created_at: String,
}

/// Merges `personas`, `contacts`, `conversations`, `turns`, `messages`, `received_turns`,
/// `received_notes`, and talk-scoped village rows. Returns `(rows_changed, new_talks_added)`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn merge_talks(
    dst: &Connection,
    src: &Connection,
    learner_id: &str,
    from_device: &str,
    local_changes: &BTreeMap<String, i64>,
    their_changes: &BTreeMap<String, i64>,
    deleted: &BTreeMap<(String, String), i64>,
    map: &IdMap,
) -> Result<(u32, u32)> {
    let mut rows = 0u32;
    let mut new_talks = 0u32;

    // 1. Personas
    {
        let mut stmt = src.prepare("SELECT id, language_id, revision, details FROM personas")?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
            ))
        })? {
            let (their_id, lang, rev, details) = row?;
            let pid = map.persona(&their_id).to_owned();
            if deleted.contains_key(&("partner".into(), pid.clone())) {
                continue;
            }
            let exists: bool = dst.query_row(
                "SELECT EXISTS(SELECT 1 FROM personas WHERE id=?1)",
                [&pid],
                |r| r.get(0),
            )?;
            if exists {
                let key = format!("partner/{pid}");
                if their_changes.get(&key).copied().unwrap_or(0)
                    > local_changes.get(&key).copied().unwrap_or(0)
                {
                    dst.execute(
                        "UPDATE personas SET details=?2, revision=MAX(revision,?3) WHERE id=?1",
                        params![pid, details, rev],
                    )?;
                    rows += 1;
                }
            } else {
                dst.execute(
                    "INSERT INTO personas(id, learner_id, language_id, revision, details) VALUES(?1,?2,?3,?4,?5)",
                    params![pid, learner_id, lang, rev, details],
                )?;
                rows += 1;
            }
        }
    }

    // 2. Contacts
    {
        let mut stmt = src.prepare("SELECT id, persona_id, archived, revision FROM contacts")?;
        for row in stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
            ))
        })? {
            let (their_id, their_pid, archived, rev) = row?;
            let cid = map.contact(&their_id).to_owned();
            let pid = map.persona(&their_pid).to_owned();
            if deleted.contains_key(&("partner".into(), pid.clone())) {
                continue;
            }
            let exists: bool = dst.query_row(
                "SELECT EXISTS(SELECT 1 FROM contacts WHERE id=?1)",
                [&cid],
                |r| r.get(0),
            )?;
            if exists {
                let key = format!("contact/{cid}");
                if their_changes.get(&key).copied().unwrap_or(0)
                    > local_changes.get(&key).copied().unwrap_or(0)
                {
                    dst.execute(
                        "UPDATE contacts SET archived=?2, revision=MAX(revision,?3) WHERE id=?1",
                        params![cid, archived, rev],
                    )?;
                    rows += 1;
                }
            } else {
                let initial_archived = if map.put_away_contacts.contains(&their_id) {
                    1
                } else {
                    archived
                };
                // Persona uniqueness on contacts: if another contact already owns `pid`, skip insert.
                let persona_taken: bool = dst.query_row(
                    "SELECT EXISTS(SELECT 1 FROM contacts WHERE persona_id=?1)",
                    [&pid],
                    |r| r.get(0),
                )?;
                if !persona_taken {
                    dst.execute(
                        "INSERT INTO contacts(id, learner_id, persona_id, archived, revision) VALUES(?1,?2,?3,?4,?5)",
                        params![cid, learner_id, pid, initial_archived, rev],
                    )?;
                    rows += 1;
                }
            }
        }
    }

    // 3. Conversations, settings, openings, turns, messages, notes
    let mut conv_stmt = src.prepare(
        "SELECT id, contact_id, language_id, title, archived, revision, created_at, last_used FROM conversations",
    )?;
    let incoming_convs = conv_stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, i64>(7)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for (conv_id, their_contact_id, lang, title, archived, rev, created_at, last_used) in
        incoming_convs
    {
        let contact_id = map.contact(&their_contact_id).to_owned();
        let contact_exists: bool = dst.query_row(
            "SELECT EXISTS(SELECT 1 FROM contacts WHERE id=?1)",
            [&contact_id],
            |r| r.get(0),
        )?;
        if !contact_exists {
            continue;
        }

        let their_turns = load_turns(src, &conv_id, from_device)?;
        let their_msgs = load_messages(src, &conv_id)?;

        // If this talk is in deleted_items, skip it unless incoming has a turn newer than deleted_ms.
        if let Some(&del_ms) = deleted.get(&("talk".into(), conv_id.clone())) {
            let newest_their_ms = their_turns
                .iter()
                .map(|t| iso_to_ms(&t.created_at))
                .max()
                .unwrap_or(0);
            if newest_their_ms <= del_ms {
                continue;
            }
        }

        // If all incoming turns already exist in OTHER conversations locally (already forked), skip taking over.
        if !their_turns.is_empty() {
            let mut all_elsewhere = true;
            for t in &their_turns {
                let loc: Option<String> = dst
                    .query_row(
                        "SELECT conversation_id FROM turns WHERE id=?1",
                        [&t.id],
                        |r| r.get(0),
                    )
                    .optional()?;
                if loc.is_none() || loc.as_deref() == Some(conv_id.as_str()) {
                    all_elsewhere = false;
                    break;
                }
            }
            if all_elsewhere {
                continue;
            }
        }

        let local_exists: bool = dst.query_row(
            "SELECT EXISTS(SELECT 1 FROM conversations WHERE id=?1)",
            [&conv_id],
            |r| r.get(0),
        )?;

        let their_settings: Option<(i64, String)> = src
            .query_row(
                "SELECT revision, settings FROM conversation_settings WHERE conversation_id=?1",
                [&conv_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;

        if !local_exists {
            dst.execute(
                "INSERT INTO conversations(id, contact_id, language_id, title, archived, revision, created_at, last_used) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![conv_id, contact_id, lang, title, archived, rev, created_at, last_used],
            )?;
            if let Some((srev, sjson)) = &their_settings {
                dst.execute(
                    "INSERT OR IGNORE INTO conversation_settings(conversation_id, revision, settings) VALUES(?1,?2,?3)",
                    params![conv_id, srev, sjson],
                )?;
            }
            rows += 1;
            new_talks += 1;
            rows +=
                insert_turns_and_messages(dst, src, &conv_id, &their_turns, &their_msgs, deleted)?;
            copy_opening(dst, src, &conv_id)?;
            continue;
        }

        // Conversation exists locally: merge metadata.
        let talk_key = format!("talk/{conv_id}");
        if their_changes.get(&talk_key).copied().unwrap_or(0)
            > local_changes.get(&talk_key).copied().unwrap_or(0)
        {
            dst.execute(
                "UPDATE conversations SET title=?2, archived=?3, last_used=MAX(last_used,?4), revision=MAX(revision,?5) WHERE id=?1",
                params![conv_id, title, archived, last_used, rev],
            )?;
            rows += 1;
        } else {
            dst.execute(
                "UPDATE conversations SET last_used=MAX(last_used,?2) WHERE id=?1",
                params![conv_id, last_used],
            )?;
        }

        if let Some((srev, sjson)) = &their_settings {
            let skey = format!("talk-settings/{conv_id}");
            let has_local: bool = dst.query_row(
                "SELECT EXISTS(SELECT 1 FROM conversation_settings WHERE conversation_id=?1)",
                [&conv_id],
                |r| r.get(0),
            )?;
            if !has_local {
                dst.execute(
                    "INSERT INTO conversation_settings(conversation_id, revision, settings) VALUES(?1,?2,?3)",
                    params![conv_id, srev, sjson],
                )?;
                rows += 1;
            } else if their_changes.get(&skey).copied().unwrap_or(0)
                > local_changes.get(&skey).copied().unwrap_or(0)
            {
                dst.execute(
                    "UPDATE conversation_settings SET settings=?2, revision=MAX(revision,?3) WHERE conversation_id=?1",
                    params![conv_id, sjson, srev],
                )?;
                rows += 1;
            }
        }

        // Check turns for divergence vs straight append.
        let local_turns = load_turns(dst, &conv_id, "")?;
        let local_ids: BTreeSet<String> = local_turns.iter().map(|t| t.id.clone()).collect();
        let their_ids: BTreeSet<String> = their_turns.iter().map(|t| t.id.clone()).collect();

        // Update received turns that originated from `from_device` (coach notes arriving later).
        for t in &their_turns {
            if local_ids.contains(&t.id) {
                let owner_dev: Option<String> = dst
                    .query_row(
                        "SELECT device FROM received_turns WHERE turn_id=?1",
                        [&t.id],
                        |r| r.get(0),
                    )
                    .optional()?;
                if owner_dev.as_deref() == Some(from_device) {
                    rows += merge_received_notes_for_turn(dst, src, &t.id)?;
                }
            }
        }

        let only_local: Vec<&TurnRow> = local_turns
            .iter()
            .filter(|t| !their_ids.contains(&t.id))
            .collect();
        let only_theirs: Vec<TurnRow> = their_turns
            .iter()
            .filter(|t| {
                !local_ids.contains(&t.id) && !deleted.contains_key(&("turn".into(), t.id.clone()))
            })
            .cloned()
            .collect();

        if only_theirs.is_empty() {
            copy_opening(dst, src, &conv_id)?;
            continue;
        }

        // Determine if both sides independently continued or rewrote the same talk.
        let local_replaces: BTreeSet<&str> = local_turns
            .iter()
            .filter_map(|t| t.replaces_turn_id.as_deref())
            .collect();
        let rewrite_clash = only_theirs.iter().any(|t| {
            t.replaces_turn_id
                .as_deref()
                .is_some_and(|rep| local_replaces.contains(rep))
        });
        let both_continued = !only_local.is_empty() && !only_theirs.is_empty();

        if both_continued || rewrite_clash {
            let local_first = only_local
                .iter()
                .min_by(|a, b| (&a.created_at, &a.id).cmp(&(&b.created_at, &b.id)))
                .map(|t| (t.created_at.clone(), t.id.clone()));
            let their_first = only_theirs
                .iter()
                .min_by(|a, b| (&a.created_at, &a.id).cmp(&(&b.created_at, &b.id)))
                .map(|t| (t.created_at.clone(), t.id.clone()))
                .unwrap();

            let their_is_later = match &local_first {
                Some(lf) => &their_first > lf,
                None => true,
            };

            if their_is_later {
                let fork_id = fork_conversation_id(&conv_id, &their_first.1);
                let forked_turns = detach_replaces_for_fork(&only_theirs);
                let created = ensure_fork_conversation(
                    dst,
                    &conv_id,
                    &fork_id,
                    &contact_id,
                    &lang,
                    &title,
                    their_settings.as_ref(),
                )?;
                if created {
                    new_talks += 1;
                }
                rows += insert_turns_and_messages(
                    dst,
                    src,
                    &fork_id,
                    &forked_turns,
                    &their_msgs,
                    deleted,
                )?;
            } else {
                // Local branch is strictly later: move local-only turns into deterministic fork,
                // then append earlier incoming turns onto the parent conversation.
                let lf = local_first.unwrap();
                let fork_id = fork_conversation_id(&conv_id, &lf.1);
                let created = ensure_fork_conversation(
                    dst,
                    &conv_id,
                    &fork_id,
                    &contact_id,
                    &lang,
                    &title,
                    their_settings.as_ref(),
                )?;
                if created {
                    new_talks += 1;
                }
                let local_only_ids: BTreeSet<String> =
                    only_local.iter().map(|t| t.id.clone()).collect();
                move_local_turns_to_fork(dst, &conv_id, &fork_id, &local_only_ids)?;
                rows += insert_turns_and_messages(
                    dst,
                    src,
                    &conv_id,
                    &only_theirs,
                    &their_msgs,
                    deleted,
                )?;
            }
        } else {
            rows +=
                insert_turns_and_messages(dst, src, &conv_id, &only_theirs, &their_msgs, deleted)?;
        }
        copy_opening(dst, src, &conv_id)?;
    }

    // 4. Apply deletions from merged deleted_items (respecting newer turns for talks).
    for ((kind, id), &del_ms) in deleted {
        match kind.as_str() {
            "talk" => {
                let newest_ms: i64 = dst
                    .query_row(
                        "SELECT COALESCE(MAX(created_at), '') FROM turns WHERE conversation_id=?1",
                        [id],
                        |r| r.get::<_, String>(0),
                    )
                    .map(|s| iso_to_ms(&s))
                    .unwrap_or(0);
                if newest_ms <= del_ms {
                    let n = dst.execute("DELETE FROM conversations WHERE id=?1", [id])?;
                    rows += n as u32;
                }
            }
            "turn" => {
                let n = dst.execute("DELETE FROM turns WHERE id=?1", [id])?;
                rows += n as u32;
            }
            "partner" => {
                let has_talks: bool = dst
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM conversations c JOIN contacts k ON k.id=c.contact_id WHERE k.persona_id=?1)",
                        [id],
                        |r| r.get(0),
                    )
                    .unwrap_or(false);
                if !has_talks {
                    let n = dst.execute("DELETE FROM personas WHERE id=?1", [id])?;
                    rows += n as u32;
                }
            }
            "card" => {
                let n = dst.execute("DELETE FROM drill_items WHERE id=?1", [id])?;
                rows += n as u32;
            }
            "take" => {
                let n = dst.execute("DELETE FROM drill_attempts WHERE id=?1", [id])?;
                rows += n as u32;
            }
            "topic" => {
                let n = dst.execute("DELETE FROM saved_topics WHERE id=?1", [id])?;
                rows += n as u32;
            }
            "bag" => {
                let n = dst.execute("DELETE FROM village_inventory WHERE id=?1", [id])?;
                rows += n as u32;
            }
            _ => {}
        }
    }

    Ok((rows, new_talks))
}

fn load_turns(db: &Connection, conv_id: &str, default_device: &str) -> Result<Vec<TurnRow>> {
    let mut stmt = db.prepare(
        "SELECT t.id, t.replaces_turn_id, t.refusal_hold, t.state, t.paused, t.profile_revision, t.credential_id, t.route, t.model, t.context, t.created_at, COALESCE(o.channel, 'persona_reply'), COALESCE(rt.device, ?2)
         FROM turns t
         LEFT JOIN turn_execution_owners o ON o.turn_id = t.id
         LEFT JOIN received_turns rt ON rt.turn_id = t.id
         WHERE t.conversation_id=?1
         ORDER BY t.rowid",
    )?;
    let rows = stmt
        .query_map(params![conv_id, default_device], |r| {
            Ok(TurnRow {
                id: r.get(0)?,
                replaces_turn_id: r.get(1)?,
                refusal_hold: r.get(2)?,
                state: r.get(3)?,
                paused: r.get(4)?,
                profile_revision: r.get(5)?,
                credential_id: r.get(6)?,
                route: r.get(7)?,
                model: r.get(8)?,
                context: r.get(9)?,
                created_at: r.get(10)?,
                owner_channel: r.get(11)?,
                origin_device: r.get(12)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn load_messages(db: &Connection, conv_id: &str) -> Result<Vec<MessageRow>> {
    let mut stmt = db.prepare(
        "SELECT id, turn_id, sequence, role, text, created_at FROM messages WHERE conversation_id=?1 ORDER BY sequence, rowid",
    )?;
    let rows = stmt
        .query_map([conv_id], |r| {
            Ok(MessageRow {
                id: r.get(0)?,
                turn_id: r.get(1)?,
                sequence: r.get(2)?,
                role: r.get(3)?,
                text: r.get(4)?,
                created_at: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn detach_replaces_for_fork(turns: &[TurnRow]) -> Vec<TurnRow> {
    let in_branch: BTreeSet<&str> = turns.iter().map(|t| t.id.as_str()).collect();
    turns
        .iter()
        .map(|t| {
            let mut copy = t.clone();
            if copy
                .replaces_turn_id
                .as_deref()
                .is_some_and(|rep| !in_branch.contains(rep))
            {
                copy.replaces_turn_id = None;
            }
            copy
        })
        .collect()
}

fn ensure_fork_conversation(
    dst: &Connection,
    parent_id: &str,
    fork_id: &str,
    contact_id: &str,
    lang: &str,
    title: &str,
    settings: Option<&(i64, String)>,
) -> Result<bool> {
    let exists: bool = dst.query_row(
        "SELECT EXISTS(SELECT 1 FROM conversations WHERE id=?1)",
        [fork_id],
        |r| r.get(0),
    )?;
    if exists {
        return Ok(false);
    }
    let (created_at, last_used): (String, i64) = dst.query_row(
        "SELECT created_at, last_used FROM conversations WHERE id=?1",
        [parent_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    dst.execute(
        "INSERT INTO conversations(id, contact_id, language_id, title, archived, revision, created_at, last_used) VALUES(?1,?2,?3,?4,0,1,?5,?6)",
        params![fork_id, contact_id, lang, title, created_at, last_used],
    )?;
    if let Some((rev, json)) = settings {
        dst.execute(
            "INSERT OR IGNORE INTO conversation_settings(conversation_id, revision, settings) VALUES(?1,?2,?3)",
            params![fork_id, rev, json],
        )?;
    } else {
        dst.execute(
            "INSERT OR IGNORE INTO conversation_settings(conversation_id, revision, settings) SELECT ?1, revision, settings FROM conversation_settings WHERE conversation_id=?2",
            params![fork_id, parent_id],
        )?;
    }
    Ok(true)
}

fn move_local_turns_to_fork(
    dst: &Connection,
    from_conv: &str,
    to_conv: &str,
    turn_ids: &BTreeSet<String>,
) -> Result<()> {
    if turn_ids.is_empty() {
        return Ok(());
    }
    let turns = load_turns(dst, from_conv, "")?;
    let msgs = load_messages(dst, from_conv)?;
    let moving: Vec<TurnRow> = turns
        .into_iter()
        .filter(|t| turn_ids.contains(&t.id))
        .collect();
    let detached = detach_replaces_for_fork(&moving);

    // Save any received_turns / received_notes for moving turns before deleting from parent.
    let mut saved_notes = Vec::new();
    for t in &detached {
        let mut stmt = dst.prepare(
            "SELECT id, turn_id, message_id, kind, result, decision FROM received_notes WHERE turn_id=?1",
        )?;
        for row in stmt.query_map([&t.id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
            ))
        })? {
            saved_notes.push(row?);
        }
    }

    for t in detached.iter().rev() {
        dst.execute("DELETE FROM turns WHERE id=?1", [&t.id])?;
    }

    let mut next_seq: i64 = dst.query_row(
        "SELECT COALESCE(MAX(sequence), 0) + 1 FROM messages WHERE conversation_id=?1",
        [to_conv],
        |r| r.get(0),
    )?;
    for t in &detached {
        let state = if t.state == "pending" {
            "succeeded"
        } else {
            t.state.as_str()
        };
        dst.execute(
            "INSERT INTO turns(id, replaces_turn_id, refusal_hold, conversation_id, state, paused, profile_revision, credential_id, route, model, context, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                t.id, t.replaces_turn_id, t.refusal_hold, to_conv, state, t.paused,
                t.profile_revision, t.credential_id, t.route, t.model, t.context, t.created_at
            ],
        )?;
        dst.execute(
            "INSERT OR IGNORE INTO turn_execution_owners(turn_id, executor, channel, engine_id, run_id, artifact_id) VALUES(?1,'legacy',?2,NULL,NULL,NULL)",
            params![t.id, t.owner_channel],
        )?;
        if t.origin_device.len() == 36 {
            dst.execute(
                "INSERT OR IGNORE INTO received_turns(turn_id, device) VALUES(?1,?2)",
                params![t.id, t.origin_device],
            )?;
        }
        for m in msgs.iter().filter(|m| m.turn_id == t.id) {
            dst.execute(
                "INSERT OR IGNORE INTO messages(id, conversation_id, turn_id, sequence, role, text, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![m.id, to_conv, m.turn_id, next_seq, m.role, m.text, m.created_at],
            )?;
            next_seq += 1;
        }
    }
    for (id, tid, mid, kind, result, decision) in saved_notes {
        dst.execute(
            "INSERT OR IGNORE INTO received_notes(id, turn_id, message_id, kind, result, decision) VALUES(?1,?2,?3,?4,?5,?6)",
            params![id, tid, mid, kind, result, decision],
        )?;
    }
    Ok(())
}

fn insert_turns_and_messages(
    dst: &Connection,
    src: &Connection,
    conv_id: &str,
    turns: &[TurnRow],
    msgs: &[MessageRow],
    deleted: &BTreeMap<(String, String), i64>,
) -> Result<u32> {
    let mut rows = 0u32;
    let mut next_seq: i64 = dst.query_row(
        "SELECT COALESCE(MAX(sequence), 0) + 1 FROM messages WHERE conversation_id=?1",
        [conv_id],
        |r| r.get(0),
    )?;
    let has_pending: bool = dst.query_row(
        "SELECT EXISTS(SELECT 1 FROM turns WHERE conversation_id=?1 AND state='pending')",
        [conv_id],
        |r| r.get(0),
    )?;
    let mut pending_taken = has_pending;

    for t in turns {
        if deleted.contains_key(&("turn".into(), t.id.clone())) {
            continue;
        }
        let exists: bool = dst.query_row(
            "SELECT EXISTS(SELECT 1 FROM turns WHERE id=?1)",
            [&t.id],
            |r| r.get(0),
        )?;
        if exists {
            continue;
        }
        // Only retain replaces_turn_id if target turn is in this same conversation and not already replaced.
        let rep = match &t.replaces_turn_id {
            Some(r) => {
                let ok: bool = dst.query_row(
                    "SELECT EXISTS(SELECT 1 FROM turns WHERE id=?1 AND conversation_id=?2) AND NOT EXISTS(SELECT 1 FROM turns WHERE replaces_turn_id=?1)",
                    params![r, conv_id],
                    |row| row.get(0),
                )?;
                if ok { Some(r.clone()) } else { None }
            }
            None => None,
        };
        let state = if t.state == "pending" && pending_taken {
            "succeeded"
        } else {
            if t.state == "pending" {
                pending_taken = true;
            }
            t.state.as_str()
        };
        dst.execute(
            "INSERT INTO turns(id, replaces_turn_id, refusal_hold, conversation_id, state, paused, profile_revision, credential_id, route, model, context, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,'',?8,?9,?10,?11)",
            params![
                t.id, rep, t.refusal_hold, conv_id, state, t.paused, t.profile_revision,
                t.route, t.model, t.context, t.created_at
            ],
        )?;
        dst.execute(
            "INSERT OR IGNORE INTO turn_execution_owners(turn_id, executor, channel, engine_id, run_id, artifact_id) VALUES(?1,'legacy',?2,NULL,NULL,NULL)",
            params![t.id, t.owner_channel],
        )?;
        if t.origin_device.len() == 36 {
            dst.execute(
                "INSERT OR IGNORE INTO received_turns(turn_id, device) VALUES(?1,?2)",
                params![t.id, t.origin_device],
            )?;
        }
        rows += 1;

        for m in msgs.iter().filter(|m| m.turn_id == t.id) {
            let seq = if !dst.query_row::<bool, _, _>(
                "SELECT EXISTS(SELECT 1 FROM messages WHERE conversation_id=?1 AND sequence=?2)",
                params![conv_id, m.sequence],
                |r| r.get(0),
            )? {
                m.sequence
            } else {
                let s = next_seq;
                next_seq += 1;
                s
            };
            next_seq = next_seq.max(seq + 1);
            dst.execute(
                "INSERT OR IGNORE INTO messages(id, conversation_id, turn_id, sequence, role, text, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![m.id, conv_id, m.turn_id, seq, m.role, m.text, m.created_at],
            )?;
            rows += 1;
        }
        rows += merge_received_notes_for_turn(dst, src, &t.id)?;
    }
    Ok(rows)
}

fn merge_received_notes_for_turn(dst: &Connection, src: &Connection, turn_id: &str) -> Result<u32> {
    let mut rows = 0u32;
    let mut stmt = src.prepare(
        "SELECT id, turn_id, message_id, kind, result, decision FROM received_notes WHERE turn_id=?1",
    )?;
    for row in stmt.query_map([turn_id], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, Option<String>>(5)?,
        ))
    })? {
        let (id, tid, mid, kind, result, decision) = row?;
        let msg_exists: bool = dst.query_row(
            "SELECT EXISTS(SELECT 1 FROM messages WHERE id=?1)",
            [&mid],
            |r| r.get(0),
        )?;
        if !msg_exists {
            continue;
        }
        let existing: Option<(String, Option<String>)> = dst
            .query_row(
                "SELECT id, decision FROM received_notes WHERE turn_id=?1 AND kind=?2",
                params![tid, kind],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match existing {
            None => {
                dst.execute(
                    "INSERT OR IGNORE INTO received_notes(id, turn_id, message_id, kind, result, decision) VALUES(?1,?2,?3,?4,?5,?6)",
                    params![id, tid, mid, kind, result, decision],
                )?;
                rows += 1;
            }
            Some((eid, None)) if decision.is_some() => {
                dst.execute(
                    "UPDATE received_notes SET decision=?2 WHERE id=?1",
                    params![eid, decision],
                )?;
                rows += 1;
            }
            _ => {}
        }
    }
    Ok(rows)
}

fn copy_opening(dst: &Connection, src: &Connection, conv_id: &str) -> Result<()> {
    let row: Option<(String, Option<String>, String)> = src
        .query_row(
            "SELECT opening, turn_id, created_at FROM conversation_openings WHERE conversation_id=?1",
            [conv_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    if let Some((opening, turn_id, created_at)) = row {
        let valid_turn = match turn_id {
            Some(tid) => {
                let ok: bool = dst.query_row(
                    "SELECT EXISTS(SELECT 1 FROM turns WHERE id=?1)",
                    [&tid],
                    |r| r.get(0),
                )?;
                if ok { Some(tid) } else { None }
            }
            None => None,
        };
        dst.execute(
            "INSERT OR IGNORE INTO conversation_openings(conversation_id, opening, turn_id, created_at) VALUES(?1,?2,?3,?4)",
            params![conv_id, opening, valid_turn, created_at],
        )?;
    }
    Ok(())
}

/// Parses an ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:MM:SS(.mmm)?Z`) into Unix milliseconds.
pub(crate) fn iso_to_ms(iso: &str) -> i64 {
    if iso.len() < 19 {
        return 0;
    }
    let y: i64 = iso[0..4].parse().unwrap_or(1970);
    let m: u32 = iso[5..7].parse().unwrap_or(1);
    let d: u32 = iso[8..10].parse().unwrap_or(1);
    let hh: i64 = iso[11..13].parse().unwrap_or(0);
    let mm: i64 = iso[14..16].parse().unwrap_or(0);
    let ss: i64 = iso[17..19].parse().unwrap_or(0);
    let ms: i64 = if iso.len() > 20 && &iso[19..20] == "." {
        let frac: String = iso[20..]
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        let padded = format!("{frac:0<3}");
        padded[..3].parse().unwrap_or(0)
    } else {
        0
    };
    let y_adj = y - if m <= 2 { 1 } else { 0 };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let mu = m as u64;
    let doy = (153 * (if mu > 2 { mu - 3 } else { mu + 9 }) + 2) / 5 + d as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe as i64 - 719_468;
    ((days * 86_400 + hh * 3600 + mm * 60 + ss) * 1000) + ms
}
