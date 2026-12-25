//! Takes talks out of a save. The app keeps every request to the AI, every answer, and what the learner has said
//! aloud, so that whatever somebody has played can be played again.
use super::server::{Answer, Tape, about, events};
use super::stage::{After, Line, Talk};
use super::*;
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

struct Save {
    db: Connection,
}

/// One talk, as it stands in the save.
struct Found {
    conversation: String,
    region: String,
    villager: String,
    begun: String,
    settings: Value,
}

impl Save {
    fn all<T>(
        &self,
        read: &str,
        with: &[&dyn rusqlite::ToSql],
        row: impl FnMut(&rusqlite::Row<'_>) -> rusqlite::Result<T>,
    ) -> Vec<T> {
        let mut rows = self.db.prepare(read).unwrap();
        let rows = rows.query_map(with, row).unwrap();
        rows.collect::<rusqlite::Result<_>>().unwrap()
    }

    fn has(&self, table: &str) -> bool {
        let known = "SELECT 1 FROM sqlite_master WHERE name=?1";
        !self.all(known, &[&table], |_| Ok(())).is_empty()
    }

    /// What was kept of a request or an answer.
    fn content(&self, record: &str) -> Vec<u8> {
        let read = "SELECT b.payload FROM ai_content_chunks c JOIN inference_blobs b ON b.digest=c.blob_digest
                    WHERE c.record_id=?1 ORDER BY c.sequence";
        let chunks: Vec<Vec<u8>> = self.all(read, &[&record], |r| r.get(0));
        chunks.concat()
    }

    /// What the learner has said aloud, and what was understood. Both belong to the same sound.
    fn recording(&self, id: &str) -> Option<(Vec<u8>, Value)> {
        let read = "SELECT said.id,heard.id FROM ai_content_records said
                    JOIN ai_content_records sent ON sent.digest=said.digest AND sent.kind='transcription.audio'
                    JOIN ai_content_records heard ON heard.workspace_engine=sent.workspace_engine AND heard.execution_id=sent.execution_id
                      AND heard.kind='transcription.multipart-fields.response' AND heard.state='complete'
                    WHERE said.recording_id=?1 AND said.kind='recording.audio' AND said.availability='retained'";
        let found: Vec<(String, String)> = self.all(read, &[&id], |r| Ok((r.get(0)?, r.get(1)?)));
        let (said, heard) = found.first()?;
        let heard = serde_json::from_slice(&self.content(heard)).unwrap();
        Some((self.content(said), heard))
    }

    fn talks(&self) -> Vec<Found> {
        let read = "SELECT c.id,v.region_id,n.template_npc_id,(SELECT MIN(created_at) FROM messages WHERE conversation_id=c.id),s.settings
                    FROM conversations c JOIN village_npcs n ON n.contact_id=c.contact_id JOIN villages v ON v.id=n.village_id
                    JOIN conversation_settings s ON s.conversation_id=c.id
                    WHERE EXISTS(SELECT 1 FROM messages WHERE conversation_id=c.id AND role='user') ORDER BY 4";
        self.all(read, &[], |r| {
            let settings: String = r.get(4)?;
            Ok(Found {
                conversation: r.get(0)?,
                region: r.get(1)?,
                villager: r.get(2)?,
                begun: r.get(3)?,
                settings: serde_json::from_str(&settings).unwrap(),
            })
        })
    }

    /// The village as it was when they began to talk, as far as can be told.
    fn talk(&self, found: &Found) -> Talk {
        let at: [&dyn rusqlite::ToSql; 2] = [&found.conversation, &found.begun];
        let village = "(SELECT n.village_id FROM conversations c JOIN village_npcs n ON n.contact_id=c.contact_id WHERE c.id=?1)";
        // A place without thorns has always been open, or since the last of them let go.
        let free = format!(
            "SELECT b.archetype_id FROM village_buildings b WHERE b.village_id={village} AND b.tier>0 AND b.archetype_id<>'welcome'
             AND COALESCE((SELECT MAX(d.created_at) FROM village_dewdrops d WHERE d.village_id=b.village_id AND d.slot_id=b.slot_id),b.updated_at)<?2
             ORDER BY 1"
        );
        // What they had then is what is left of it, and what they have given away since; except for what they
        // have bought and given away since.
        let since = |kind: &str| match self.has("village_deeds") {
            true => format!(
                "(SELECT COUNT(*) FROM village_deeds d WHERE d.village_id={village} AND d.kind='{kind}' AND d.item_id=i.id AND d.done_at>=?2)"
            ),
            false => "0".to_owned(),
        };
        let left = |when: &str| {
            format!(
                "(SELECT COUNT(*) FROM village_inventory v WHERE v.village_id={village} AND v.item_id=i.id AND v.acquired_at{when}?2)"
            )
        };
        let bag = format!(
            "SELECT i.id,{}+MAX(0,{}-({}-{})) FROM (SELECT value id FROM json_each(?3)) i",
            left("<"),
            since("gift"),
            since("purchase"),
            left(">="),
        );
        let coins = format!(
            "SELECT COALESCE(SUM(delta),0) FROM currency_ledger WHERE created_at<?2 AND {village} IS NOT NULL"
        );
        let decided = format!(
            "SELECT wish_id,option_id FROM village_wishes WHERE village_id={village} AND created_at<?2"
        );
        let inside = self.has("village_visits")
            && !self
                .all(
                    "SELECT 1 FROM village_visits WHERE conversation_id=?1 AND indoors=1",
                    &at[..1],
                    |_| Ok(()),
                )
                .is_empty();
        Talk {
            about: format!("Somebody’s own talk, of {}.", &found.begun[..10]),
            region: found.region.clone(),
            with: found.villager.clone(),
            inside,
            level: serde_json::from_value(found.settings["difficulty"].clone()).unwrap(),
            free: self.all(&free, &at, |r| r.get(0)),
            bag: self
                .all(&bag, &[at[0], at[1], &goods()], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
                })
                .into_iter()
                .flat_map(|(item, count)| std::iter::repeat_n(item, count as usize))
                .collect(),
            coins: self.all(&coins, &at, |r| r.get(0))[0],
            decided: self
                .all(&decided, &at, |r| Ok((r.get(0)?, r.get(1)?)))
                .into_iter()
                .collect(),
            lines: vec![],
            after: After::default(),
        }
    }
}

/// Everything there is to have in a village, as a list in JSON.
fn goods() -> String {
    let config = crate::configuration::Registry::bundled().unwrap();
    let goods = config.village_templates().shop_items.iter();
    json!(goods.map(|good| &good.id).collect::<Vec<_>>()).to_string()
}

/// Seconds since 1970, of a moment as the workspace writes it.
fn seconds(moment: &str) -> i64 {
    let db = Connection::open_in_memory().unwrap();
    let read = "SELECT CAST(strftime('%s',?1) AS INTEGER)";
    db.query_row(read, [moment], |r| r.get(0)).unwrap()
}

/// Writes every talk with a villager from this save into a folder. The save is only read.
pub(super) fn take(save: &Path, into: &Path) {
    let db = Connection::open_with_flags(save, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
    let save = Save { db };
    std::fs::create_dir_all(into).unwrap();
    for found in save.talks() {
        let begun = found.begun[..16].replace([':', 'T'], "-");
        let name = format!("{begun}-{}", found.villager);
        let path = into.join(format!("{name}.yaml"));
        // It may have been read and corrected since.
        if path.exists() {
            println!("{name}: is here already");
            continue;
        }
        let mut talk = save.talk(&found);
        let mut answers = Vec::new();
        // The turns in their order; whoever spoke first has one of their own.
        let turns: Vec<(String, bool, Option<String>, Value)> = save.all(
            "SELECT t.created_at,EXISTS(SELECT 1 FROM turns child WHERE child.replaces_turn_id=t.id),
                    (SELECT text FROM messages WHERE turn_id=t.id AND role='user'),COALESCE(json_extract(t.context,'$.input'),'null')
             FROM turns t WHERE t.conversation_id=?1
             AND EXISTS(SELECT 1 FROM turn_execution_owners o WHERE o.turn_id=t.id AND o.channel IN ('persona_reply','persona_opening')) ORDER BY t.rowid",
            &[&found.conversation],
            |r| {
                let input: String = r.get(3)?;
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, serde_json::from_str(&input).unwrap()))
            },
        );
        let mut next = usize::from(turns.first().is_some_and(|(_, _, said, _)| said.is_some()));
        let mut begins = Vec::new();
        for (at, taken_back, said, input) in &turns {
            // What was taken back is not said again, and whatever was answered to it belongs to nothing.
            if *taken_back {
                begins.push((seconds(at), None));
                continue;
            }
            let nth = next;
            next += 1;
            begins.push((seconds(at), Some(nth)));
            let Some(text) = said else { continue };
            let mut line = Line {
                say: Some(text.clone()),
                ..Line::default()
            };
            let recording = input["recording_ids"][0].as_str();
            let heard = recording.and_then(|id| save.recording(id));
            if let Some((audio, answer)) = heard {
                let understood = answer["response"]["text"].as_str().unwrap_or_default();
                // Somebody can have changed it before it was sent; then it is as good as typed.
                if understood.trim() == text {
                    let voice = format!("{name}-{nth}.wav");
                    std::fs::write(into.join(&voice), audio).unwrap();
                    line.say = None;
                    line.voice = Some(voice);
                    line.understood = Some(text.clone());
                    answers.push(Answer {
                        turn: nth,
                        operation: "audio.transcription".into(),
                        about: String::new(),
                        events: vec![answer],
                    });
                }
            }
            talk.lines.push(line);
        }
        let asked: Vec<(String, String, String, String)> = save.all(
            "SELECT i.operation_contract,i.attempt_id,q.id,a.id FROM graph_transport_identities i
             JOIN graph_engines e ON e.id=i.engine_id
             JOIN ai_content_records q ON q.conversation_engine=i.engine_id AND q.execution_id=i.execution_id AND q.kind='text.request' AND q.state='complete'
             JOIN ai_content_records a ON a.conversation_engine=i.engine_id AND a.execution_id=i.execution_id AND a.kind='text.response' AND a.state='complete'
             WHERE e.conversation_id=?1 ORDER BY i.attempt_id",
            &[&found.conversation],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        );
        for (contract, attempt, request, answer) in asked {
            // An attempt is named after the second in which it was made.
            let at: i64 = attempt.split('-').next().unwrap().parse().unwrap();
            let turn = begins.iter().rev().find(|(begun, _)| *begun <= at);
            let Some((_, Some(turn))) = turn else {
                continue;
            };
            let sent: Value = serde_json::from_slice(&save.content(&request)).unwrap();
            let came = String::from_utf8(save.content(&answer)).unwrap();
            answers.push(Answer {
                turn: *turn,
                operation: super::server::name_of(&contract),
                about: about(&sent["items"][0]["request"]),
                events: events(&came),
            });
        }
        let tape = Tape {
            protocol: json!({
                "protocol": "skellyspeak", "version": 1, "operations_versions": [3],
                "decisions": {"version": 1, "models": crate::ai::decisions::MODELS},
                "audio": {"version": 3, "routing": {"version": 1, "available_models": ["whisper-large-v3"], "accepts_custom_transcription_models": true}},
            }),
            answers,
        };
        println!(
            "{name}: {} lines, {} answers",
            talk.lines.len(),
            tape.answers.len()
        );
        talk.write(&path);
        tape.write(&path.with_extension("recorded.json"));
    }
}
