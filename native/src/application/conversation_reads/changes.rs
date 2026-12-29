//! A talk in the parts that it is sent in. Whoever has been told of it before is sent the parts that are new or
//! other than they were. What somebody knows has a name, which every answer gives and the next question says again.
use crate::model::{AppError, ErrorCode, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::sync::Arc;
use ts_rs::TS;

/// The lists of a talk, and what their entries go by.
const LISTS: [(&str, &str); 5] = [
    ("messages", "id"),
    ("turns", "id"),
    ("coachMessages", "id"),
    ("transcriptionAttempts", "id"),
    ("revisionSuffixCounts", "turnId"),
];
/// Stands in a turn for the graph that it runs: the definition is the same for thousands of turns, and is sent once.
const DEFINED: &str = r#""artifact":"in definitions""#;

/// A talk as it is now, or what has changed in it since whoever asks was told of it last.
#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TalkUpdate {
    /// What whoever asks knows from now on.
    pub known: String,
    /// What this goes on from. Without it, this is all there is.
    pub since: Option<String>,
    pub revision: i32,
    /// Whatever is no list, as far as it is new or other than it was.
    #[ts(type = "Partial<ConversationSnapshot>")]
    pub fields: serde_json::Map<String, Value>,
    /// Fields that are not there any more.
    pub gone: Vec<String>,
    /// Each list that is new or other than it was, by its name.
    #[ts(type = "{ [list in string]: ListUpdate }")]
    pub lists: BTreeMap<String, ListUpdate>,
    /// The graphs that these turns run and nobody has been told of yet, by their identity.
    #[ts(
        type = "{ [artifact in string]: import('./graph-contracts').InspectionSnapshot['artifact'] }"
    )]
    pub definitions: BTreeMap<String, Value>,
}
#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListUpdate {
    /// What is in it now, in its order.
    pub order: Vec<String>,
    /// The entries that are new or other than they were.
    #[ts(type = "{ [entry in string]: unknown }")]
    pub changed: BTreeMap<String, Value>,
}

struct Part {
    json: Box<str>,
    print: u64,
}
impl Part {
    fn of(value: &Value) -> Result<Self> {
        let json = serde_json::to_string(value)?;
        let mut print = DefaultHasher::new();
        json.hash(&mut print);
        Ok(Self {
            json: json.into(),
            print: print.finish(),
        })
    }
}

#[derive(Default)]
pub(super) struct Parts {
    fields: BTreeMap<String, Part>,
    lists: BTreeMap<&'static str, Vec<(String, Part)>>,
    definitions: BTreeMap<String, Box<str>>,
}

/// What somebody has been told: which parts, and as what.
#[derive(Clone, Default)]
struct Known {
    fields: BTreeMap<String, u64>,
    lists: BTreeMap<&'static str, Vec<(String, u64)>>,
    definitions: BTreeSet<String>,
}

fn unreadable() -> AppError {
    AppError::new(ErrorCode::Internal, "A conversation has an unknown shape.")
}

impl Parts {
    /// The revision is no part: opening a talk moves it on and changes nothing that is shown.
    pub fn of(talk: &impl Serialize) -> Result<Self> {
        let Value::Object(mut talk) = serde_json::to_value(talk)? else {
            return Err(unreadable());
        };
        talk.remove("revision");
        let mut parts = Self::default();
        for (list, key) in LISTS {
            let Some(Value::Array(entries)) = talk.remove(list) else {
                return Err(unreadable());
            };
            let mut found = Vec::with_capacity(entries.len());
            for mut entry in entries {
                if let Some(graph) = entry.get_mut("nativeGraph").and_then(Value::as_object_mut) {
                    let id = graph["artifact_id"].as_str().ok_or_else(unreadable)?;
                    if !parts.definitions.contains_key(id) {
                        let definition = serde_json::to_string(&graph["artifact"])?;
                        parts.definitions.insert(id.into(), definition.into());
                    }
                    graph["artifact"] = "in definitions".into();
                }
                let id = entry[key].as_str().ok_or_else(unreadable)?.to_owned();
                found.push((id, Part::of(&entry)?));
            }
            parts.lists.insert(list, found);
        }
        for (name, value) in &talk {
            parts.fields.insert(name.clone(), Part::of(value)?);
        }
        Ok(parts)
    }

    pub fn bytes(&self) -> usize {
        let fields = self.fields.iter().map(|(k, v)| k.len() + v.json.len());
        let entries = self.lists.values().flatten();
        let entries = entries.map(|(id, part)| id.len() + part.json.len());
        let definitions = self.definitions.iter().map(|(k, v)| k.len() + v.len());
        fields.chain(entries).chain(definitions).sum()
    }

    /// All of it, as the talk itself.
    pub fn whole(&self, revision: i32) -> String {
        let mut all = format!("{{\"revision\":{revision}");
        for (name, part) in &self.fields {
            push(&mut all, name, &part.json);
        }
        for (name, entries) in &self.lists {
            let mut list = String::from("[");
            for (nth, (_, part)) in entries.iter().enumerate() {
                if nth > 0 {
                    list.push(',');
                }
                match part.json.find(DEFINED) {
                    Some(at) => {
                        let (before, after) = part.json.split_at(at);
                        let id = serde_json::from_str::<Value>(&part.json).ok();
                        let id = id.and_then(|entry| {
                            Some(entry["nativeGraph"]["artifact_id"].as_str()?.to_owned())
                        });
                        let definition = id.and_then(|id| self.definitions.get(&id));
                        list.push_str(before);
                        list.push_str("\"artifact\":");
                        list.push_str(definition.map_or("null", |definition| definition));
                        list.push_str(&after[DEFINED.len()..]);
                    }
                    None => list.push_str(&part.json),
                }
            }
            list.push(']');
            push(&mut all, name, &list);
        }
        all.push('}');
        all
    }

    fn known(&self) -> Known {
        let prints = |entries: &Vec<(String, Part)>| {
            let entries = entries.iter();
            entries.map(|(id, part)| (id.clone(), part.print)).collect()
        };
        Known {
            fields: self
                .fields
                .iter()
                .map(|(name, part)| (name.clone(), part.print))
                .collect(),
            lists: self
                .lists
                .iter()
                .map(|(name, entries)| (*name, prints(entries)))
                .collect(),
            definitions: self.definitions.keys().cloned().collect(),
        }
    }

    fn since(&self, before: Option<(&str, &Known)>, name: &str, revision: i32) -> String {
        let nothing = Known::default();
        let (since, before) = before.map_or((None, &nothing), |(name, known)| (Some(name), known));
        let quoted = |text: &str| Value::from(text).to_string();
        let mut fields = String::new();
        for (name, part) in &self.fields {
            if before.fields.get(name) != Some(&part.print) {
                push(&mut fields, name, &part.json);
            }
        }
        let gone: Vec<_> = before
            .fields
            .keys()
            .filter(|name| !self.fields.contains_key(*name))
            .collect();
        let mut lists = String::new();
        for (name, entries) in &self.lists {
            let known = before
                .lists
                .get(name)
                .map(Vec::as_slice)
                .unwrap_or_default();
            let same = since.is_some()
                && known.len() == entries.len()
                && known
                    .iter()
                    .zip(entries)
                    .all(|((id, print), (now, part))| id == now && *print == part.print);
            if same {
                continue;
            }
            let known: BTreeMap<_, _> = known.iter().map(|(id, print)| (id, print)).collect();
            let order: Vec<_> = entries.iter().map(|(id, _)| id).collect();
            let mut changed = String::new();
            for (id, part) in entries {
                if known.get(id) != Some(&&part.print) {
                    push(&mut changed, id, &part.json);
                }
            }
            let order = serde_json::json!(order);
            push(
                &mut lists,
                name,
                &format!("{{\"order\":{order},\"changed\":{{{}}}}}", inner(&changed)),
            );
        }
        let mut definitions = String::new();
        for (id, definition) in &self.definitions {
            if !before.definitions.contains(id) {
                push(&mut definitions, id, definition);
            }
        }
        format!(
            "{{\"known\":{},\"since\":{},\"revision\":{revision},\"fields\":{{{}}},\"gone\":{},\"lists\":{{{}}},\"definitions\":{{{}}}}}",
            quoted(name),
            since.map_or("null".into(), quoted),
            inner(&fields),
            serde_json::json!(gone),
            inner(&lists),
            inner(&definitions),
        )
    }
}

fn push(object: &mut String, name: &str, json: &str) {
    object.push(',');
    object.push_str(&Value::from(name).to_string());
    object.push(':');
    object.push_str(json);
}
fn inner(members: &str) -> &str {
    members.strip_prefix(',').unwrap_or_default()
}

/// What the last answers have told, so that the next ones can go on from there. Names of parts and numbers, and
/// nothing of what is in them.
#[derive(Default)]
pub(in crate::application) struct Told(VecDeque<(String, String, Known)>);

impl Told {
    /// Every window has a few of them, while its questions overtake one another.
    const KEPT: usize = 24;

    /// What has changed since `since`, or everything if nobody knows any more what that was.
    pub(super) fn update(
        &mut self,
        talk: &str,
        since: &str,
        parts: &Arc<Parts>,
        revision: i32,
    ) -> String {
        let name = uuid::Uuid::new_v4().to_string();
        let before = self
            .0
            .iter()
            .find(|(known, of, _)| known == since && of == talk);
        let update = parts.since(
            before.map(|(known, _, told)| (known.as_str(), told)),
            &name,
            revision,
        );
        let mut known = parts.known();
        if let Some((_, _, told)) = before {
            known.definitions.extend(told.definitions.iter().cloned());
        }
        while self.0.len() >= Self::KEPT {
            self.0.pop_front();
        }
        self.0.push_back((name, talk.into(), known));
        update
    }

    pub(in crate::application) fn len(&self) -> usize {
        self.0.len()
    }
}

#[cfg(test)]
#[path = "changes_tests.rs"]
mod tests;
