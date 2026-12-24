//! What a welcome center teaches somebody who arrives knowing none of the language:
//! the first things to be able to say, and what the shop's goods are called.
use super::{Language, Registry, Result, error, identity::ReviewStatus, world::ShopItemArchetype};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookGroup {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookPhrase {
    pub id: String,
    pub group: String,
    /// Interface text; … marks where the learner's own word goes.
    pub meaning: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookLine {
    pub text: String,
    /// Present exactly when the variety that says it is shown with a romanization.
    #[serde(default)]
    pub romanized: Option<String>,
}

/// Something villagers say first to somebody who is only beginning.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookOpener {
    pub id: String,
    /// The villager role it belongs to; without one, it is for whoever has none of their own.
    #[serde(default)]
    pub role: Option<String>,
    /// Whether it is for somebody they have talked with before.
    #[serde(default)]
    pub again: bool,
    /// Interface text; {name} is the villager's own name, here and in the lines.
    pub meaning: String,
    /// The phrases that answer it, the likeliest first.
    pub answers: Vec<String>,
}

/// Lines by phrase id, names of goods by shop item id, and first lines by opener id.
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookVariety {
    /// Told after what is true of the whole language.
    #[serde(default)]
    pub notes: Vec<String>,
    #[serde(default)]
    pub lines: BTreeMap<String, PhrasebookLine>,
    #[serde(default)]
    pub goods: BTreeMap<String, PhrasebookLine>,
    #[serde(default)]
    pub openers: BTreeMap<String, PhrasebookLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookLanguage {
    pub review: ReviewStatus,
    /// What somebody who has never met the language should know first. Interface text.
    pub notes: Vec<String>,
    pub lines: BTreeMap<String, PhrasebookLine>,
    pub goods: BTreeMap<String, PhrasebookLine>,
    pub openers: BTreeMap<String, PhrasebookLine>,
    /// Only what a variety says differently.
    #[serde(default)]
    pub varieties: BTreeMap<String, PhrasebookVariety>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct Phrasebook {
    pub schema_version: u32,
    pub revision: String,
    /// The phrase a shop item's name completes when somebody asks for it.
    pub request: String,
    /// The phrase that makes somebody new welcome.
    pub welcome: String,
    /// The phrase villagers say as the learner leaves.
    pub farewell: String,
    /// The phrase villagers say when they are given something.
    pub thanks: String,
    pub groups: Vec<PhrasebookGroup>,
    pub phrases: Vec<PhrasebookPhrase>,
    pub openers: Vec<PhrasebookOpener>,
    pub languages: BTreeMap<String, PhrasebookLanguage>,
}

const FILE: &str = "world/phrasebook.yaml";

/// Every expected line is there, nothing else is, and each is shown the way its
/// variety is.
fn complete(
    path: &str,
    wanted: &BTreeSet<&str>,
    shared: &BTreeMap<String, PhrasebookLine>,
    own: Option<&BTreeMap<String, PhrasebookLine>>,
    romanized: bool,
) -> Result<()> {
    let said = shared.iter().chain(own.into_iter().flatten());
    if let Some((unknown, _)) = said.clone().find(|(id, _)| !wanted.contains(id.as_str())) {
        return Err(error(
            path,
            "unknown_line",
            format!("'{unknown}' is not something this phrasebook lists."),
        ));
    }
    let resolved: BTreeMap<&str, &PhrasebookLine> =
        said.map(|(id, line)| (id.as_str(), line)).collect();
    for id in wanted {
        let line = resolved
            .get(id)
            .filter(|line| !line.text.trim().is_empty())
            .ok_or_else(|| error(path, "missing_line", format!("Say how to put '{id}'.")))?;
        let shown = line
            .romanized
            .as_deref()
            .is_some_and(|text| !text.trim().is_empty());
        if shown != romanized || (!romanized && line.romanized.is_some()) {
            return Err(error(
                path,
                "line_romanization",
                format!("Romanize '{id}' exactly when this variety is shown with a romanization."),
            ));
        }
    }
    Ok(())
}

impl Phrasebook {
    /// What somebody in this role says first, `earlier` visits in. Theirs come before the
    /// ones for everybody, and those for later visits take turns.
    pub fn opener(
        &self,
        language: &str,
        variety: &str,
        role: &str,
        earlier: u32,
    ) -> Option<(&PhrasebookOpener, &PhrasebookLine)> {
        let spoken = self.languages.get(language)?;
        let fitting = |role: Option<&str>| {
            self.openers
                .iter()
                .filter(|opener| opener.again == (earlier > 0) && opener.role.as_deref() == role)
                .collect::<Vec<_>>()
        };
        let own = fitting(Some(role));
        let said = if own.is_empty() { fitting(None) } else { own };
        let turn = usize::try_from(earlier.saturating_sub(1)).ok()?;
        let opener = said.get(turn % said.len().max(1))?;
        let line = spoken
            .varieties
            .get(variety)
            .and_then(|own| own.openers.get(&opener.id))
            .or_else(|| spoken.openers.get(&opener.id))?;
        Some((opener, line))
    }

    /// Every phrase a newcomer is given, as this variety puts it, with what it means.
    /// Empty for a language nobody has written the first words of yet.
    pub fn sheet(&self, language: &str, variety: &str) -> Vec<(&str, &str)> {
        let Some(spoken) = self.languages.get(language) else {
            return vec![];
        };
        let own = spoken.varieties.get(variety);
        self.phrases
            .iter()
            .filter_map(|phrase| {
                let line = own
                    .and_then(|own| own.lines.get(&phrase.id))
                    .or_else(|| spoken.lines.get(&phrase.id))?;
                Some((line.text.as_str(), phrase.meaning.as_str()))
            })
            .collect()
    }

    /// Everybody has something to say first, to strangers and to people they know, and
    /// every phrase that answers it is one the learner has been given.
    fn validate_openers(&self, phrases: &BTreeSet<&str>) -> Result<()> {
        let mut ids = BTreeSet::new();
        for opener in &self.openers {
            if opener.meaning.trim().is_empty()
                || opener.answers.is_empty()
                || !ids.insert(opener.id.as_str())
                || opener
                    .answers
                    .iter()
                    .any(|answer| !phrases.contains(answer.as_str()))
            {
                return Err(error(
                    format!("{FILE}#openers.{}", opener.id),
                    "invalid_opener",
                    "First lines need distinct ids, a meaning and listed phrases that answer them.",
                ));
            }
        }
        for again in [false, true] {
            if !self
                .openers
                .iter()
                .any(|opener| opener.role.is_none() && opener.again == again)
            {
                return Err(error(
                    FILE,
                    "missing_opener",
                    "Write a first line for everybody, for a first meeting and for a later one.",
                ));
            }
        }
        Ok(())
    }

    pub fn validate(
        &self,
        languages: &[Language],
        open: &[String],
        goods: &[ShopItemArchetype],
    ) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(FILE, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(FILE, "empty_revision", "Expected non-empty text."));
        }
        let mut groups = BTreeSet::new();
        for group in &self.groups {
            if group.label.trim().is_empty() || !groups.insert(group.id.as_str()) {
                return Err(error(
                    format!("{FILE}#groups.{}", group.id),
                    "invalid_group",
                    "Groups need distinct ids and a label.",
                ));
            }
        }
        let mut phrases = BTreeSet::new();
        for phrase in &self.phrases {
            if phrase.meaning.trim().is_empty()
                || !groups.contains(phrase.group.as_str())
                || !phrases.insert(phrase.id.as_str())
            {
                return Err(error(
                    format!("{FILE}#phrases.{}", phrase.id),
                    "invalid_phrase",
                    "Phrases need distinct ids, a listed group and a meaning.",
                ));
            }
        }
        self.validate_openers(&phrases)?;
        for role in [&self.request, &self.welcome, &self.farewell, &self.thanks] {
            if !phrases.contains(role.as_str()) {
                return Err(error(
                    FILE,
                    "unknown_phrase",
                    format!("There is no phrase '{role}'."),
                ));
            }
        }
        if let Some(missing) = open.iter().find(|id| !self.languages.contains_key(*id)) {
            return Err(error(
                FILE,
                "missing_language",
                format!("'{missing}' is open to settle in, so it needs its first words."),
            ));
        }
        let items: BTreeSet<&str> = goods.iter().map(|item| item.id.as_str()).collect();
        let openers: BTreeSet<&str> = self.openers.iter().map(|o| o.id.as_str()).collect();
        for (id, spoken) in &self.languages {
            let path = format!("{FILE}#languages.{id}");
            let language = languages.iter().find(|l| l.id == *id).ok_or_else(|| {
                error(
                    &path,
                    "unknown_language",
                    format!("Unknown language '{id}'."),
                )
            })?;
            let mut notes = spoken
                .notes
                .iter()
                .chain(spoken.varieties.values().flat_map(|variety| &variety.notes));
            if spoken.notes.is_empty() || notes.any(|note| note.trim().is_empty()) {
                return Err(error(
                    &path,
                    "invalid_notes",
                    "Say what a newcomer should know about the language.",
                ));
            }
            if let Some(unknown) = spoken
                .varieties
                .keys()
                .find(|variety| !language.varieties.iter().any(|v| v.id == **variety))
            {
                return Err(error(
                    &path,
                    "unknown_variety",
                    format!("Variety '{unknown}' does not belong to '{id}'."),
                ));
            }
            for variety in &language.varieties {
                let own = spoken.varieties.get(&variety.id);
                let romanized = Registry::variety_romanization(language, variety).is_some();
                complete(
                    &format!("{path}.lines ({})", variety.id),
                    &phrases,
                    &spoken.lines,
                    own.map(|own| &own.lines),
                    romanized,
                )?;
                complete(
                    &format!("{path}.goods ({})", variety.id),
                    &items,
                    &spoken.goods,
                    own.map(|own| &own.goods),
                    romanized,
                )?;
                complete(
                    &format!("{path}.openers ({})", variety.id),
                    &openers,
                    &spoken.openers,
                    own.map(|own| &own.openers),
                    romanized,
                )?;
            }
        }
        Ok(())
    }
}
