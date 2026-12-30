//! What a welcome center teaches somebody who arrives knowing none of the language:
//! the first things to be able to say, and what the shop's goods are called.
use super::{
    Language, Registry, Result, error, first_words::words, identity::ReviewStatus,
    world::ShopItemArchetype,
};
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

/// Something that stands in people's rooms.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookThing {
    pub id: String,
    /// Interface text.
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

/// Something a villager says first to somebody who is only beginning.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookOpener {
    /// The scene of the stories that begins with it.
    pub id: String,
    /// What it means, for whoever writes or reviews it.
    pub meaning: String,
}

/// Lines by phrase id, names of goods by shop item id and of things by theirs, and first lines by
/// opener id.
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
    pub asked: BTreeMap<String, PhrasebookLine>,
    #[serde(default)]
    pub things: BTreeMap<String, PhrasebookLine>,
    #[serde(default)]
    pub openers: BTreeMap<String, PhrasebookLine>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookLanguage {
    pub review: ReviewStatus,
    /// What somebody who has never met the language should know first. Interface text.
    pub notes: Vec<String>,
    /// How people in the villages say “you”, where there is more than one way. The lines below do, and so does the AI.
    #[serde(default)]
    pub address: Option<String>,
    pub lines: BTreeMap<String, PhrasebookLine>,
    pub goods: BTreeMap<String, PhrasebookLine>,
    /// The goods whose name changes where somebody asks for them, as in “Poproszę konewkę”.
    #[serde(default)]
    pub asked: BTreeMap<String, PhrasebookLine>,
    pub things: BTreeMap<String, PhrasebookLine>,
    pub openers: BTreeMap<String, PhrasebookLine>,
    /// Only what a variety says differently.
    #[serde(default)]
    pub varieties: BTreeMap<String, PhrasebookVariety>,
}

/// The phrases a learner is offered where a talk has come to something other than its story.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct PhrasebookSuggestions {
    /// To take leave.
    pub leaving: Vec<String>,
    /// To take something at the price that was just said, or not.
    pub buying: Vec<String>,
    /// To say whether something is for whoever has just asked.
    pub giving: Vec<String>,
}

impl PhrasebookSuggestions {
    fn all(&self) -> impl Iterator<Item = &String> {
        self.leaving.iter().chain(&self.buying).chain(&self.giving)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, TS)]
#[serde(deny_unknown_fields)]
pub struct Phrasebook {
    pub schema_version: u32,
    pub revision: String,
    /// The phrases a shop item's name completes when somebody asks for it and hands it over.
    pub request: String,
    pub offer: String,
    /// The phrase that makes somebody new welcome.
    pub welcome: String,
    /// The phrase villagers say as the learner leaves.
    pub farewell: String,
    pub suggestions: PhrasebookSuggestions,
    pub groups: Vec<PhrasebookGroup>,
    pub phrases: Vec<PhrasebookPhrase>,
    pub things: Vec<PhrasebookThing>,
    pub openers: Vec<PhrasebookOpener>,
    pub languages: BTreeMap<String, PhrasebookLanguage>,
}

const FILE: &str = "world/phrasebook.yaml";
/// A phrase with so many words is a sentence, and belongs to whoever says it.
const SENTENCE: usize = 3;
/// What only answers something, such as “yes”. Nobody names it for somebody to choose.
const ANSWERING: &str = "answering";

/// Whether these words stand in the line one after the other. “A cup” is there where “the cup” is.
fn names(line: &[String], phrase: &str) -> bool {
    let phrase = words(phrase);
    let article = |word: &String| matches!(word.as_str(), "a" | "an" | "the");
    let phrase = match phrase.split_first() {
        Some((first, rest)) if article(first) => rest,
        _ => &phrase,
    };
    !phrase.is_empty() && line.windows(phrase.len()).any(|part| part == phrase)
}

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
    /// The line a scene begins with, as this variety puts it, if one was written.
    pub fn opener(&self, language: &str, variety: &str, scene: &str) -> Option<&PhrasebookLine> {
        let spoken = self.languages.get(language)?;
        spoken
            .varieties
            .get(variety)
            .and_then(|own| own.openers.get(scene))
            .or_else(|| spoken.openers.get(scene))
    }

    /// How people in the villages say “you”, where there is more than one way.
    pub fn address(&self, language: &str) -> Option<&str> {
        self.languages.get(language)?.address.as_deref()
    }

    /// What a thing is called where this variety is spoken.
    pub fn thing(&self, language: &str, variety: &str, id: &str) -> Option<&PhrasebookLine> {
        let spoken = self.languages.get(language)?;
        let own = spoken.varieties.get(variety);
        own.and_then(|own| own.things.get(id))
            .or_else(|| spoken.things.get(id))
    }

    /// Every way in which this phrase is given to a learner here: as this variety and as the whole
    /// language put it, in either writing.
    pub fn ways(&self, language: &str, variety: &str, phrase: &str) -> Vec<&str> {
        let Some(spoken) = self.languages.get(language) else {
            return vec![];
        };
        let own = spoken.varieties.get(variety);
        own.and_then(|own| own.lines.get(phrase))
            .into_iter()
            .chain(spoken.lines.get(phrase))
            .flat_map(|line| [Some(line.text.as_str()), line.romanized.as_deref()])
            .flatten()
            .collect()
    }

    /// What something from the shop is called here. Nothing for a language nobody has written the
    /// first words of.
    pub fn name(&self, language: &str, variety: &str, item: &str) -> Option<&str> {
        let spoken = self.languages.get(language)?;
        let own = spoken.varieties.get(variety);
        own.and_then(|own| own.goods.get(item))
            .or_else(|| spoken.goods.get(item))
            .map(|line| line.text.as_str())
    }

    /// A phrase as this variety puts it. Nothing for a language nobody has written the first
    /// words of yet.
    pub fn line(&self, language: &str, variety: &str, phrase: &str) -> Option<&str> {
        let spoken = self.languages.get(language)?;
        let own = spoken.varieties.get(variety);
        own.and_then(|own| own.lines.get(phrase))
            .or_else(|| spoken.lines.get(phrase))
            .map(|line| line.text.as_str())
    }

    /// How something is read that came with the language, where that is written down.
    pub fn romanized(&self, language: &str, variety: &str, text: &str) -> Option<&str> {
        let spoken = self.languages.get(language)?;
        let own = spoken.varieties.get(variety).into_iter();
        own.flat_map(|own| [&own.lines, &own.things, &own.goods])
            .chain([&spoken.lines, &spoken.things, &spoken.goods])
            .flat_map(BTreeMap::values)
            .find(|line| line.text == text)?
            .romanized
            .as_deref()
    }

    /// How people here put what a plain English line names: which of the `answers` it gives somebody to choose from, and
    /// every whole sentence that is a phrase of its own. What else could be answered is left out. A small model that
    /// reads “I’ll help you” beside “Can you help me?” offers its own help.
    pub fn named<'b>(
        &'b self,
        language: &str,
        variety: &str,
        line: &str,
        answers: &[String],
    ) -> Vec<(&'b str, &'b str)> {
        let line = words(line);
        self.phrases
            .iter()
            .filter(|phrase| phrase.group != ANSWERING && !phrase.meaning.contains('…'))
            .filter(|phrase| {
                answers.contains(&phrase.id) || words(&phrase.meaning).len() >= SENTENCE
            })
            .filter(|phrase| names(&line, &phrase.meaning))
            .filter_map(|phrase| {
                let text = self.line(language, variety, &phrase.id)?;
                Some((phrase.meaning.as_str(), text))
            })
            .collect()
    }

    fn validate_openers(&self) -> Result<()> {
        let mut ids = BTreeSet::new();
        for opener in &self.openers {
            if opener.meaning.trim().is_empty() || !ids.insert(opener.id.as_str()) {
                return Err(error(
                    format!("{FILE}#openers.{}", opener.id),
                    "invalid_opener",
                    "First lines need distinct ids and a meaning.",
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
        let mut things = BTreeSet::new();
        for thing in &self.things {
            if thing.meaning.trim().is_empty() || !things.insert(thing.id.as_str()) {
                return Err(error(
                    format!("{FILE}#things.{}", thing.id),
                    "invalid_thing",
                    "Things need distinct ids and a meaning.",
                ));
            }
        }
        self.validate_openers()?;
        for role in [&self.request, &self.offer, &self.welcome, &self.farewell]
            .into_iter()
            .chain(self.suggestions.all())
        {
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
            if spoken
                .address
                .as_ref()
                .is_some_and(|word| word.trim().is_empty())
            {
                return Err(error(
                    &path,
                    "invalid_address",
                    "Say how people say “you”, or leave it out where there is only one way.",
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
                let mut asked = spoken.asked.iter();
                let mut own_asked = own.iter().flat_map(|own| &own.asked);
                let wrong = |(item, line): &(&String, &PhrasebookLine)| {
                    !items.contains(item.as_str())
                        || line.text.trim().is_empty()
                        || line.romanized.is_some() != romanized
                };
                if let Some((item, _)) = asked.find(wrong).or_else(|| own_asked.find(wrong)) {
                    return Err(error(
                        format!("{path}.asked.{item} ({})", variety.id),
                        "invalid_asked",
                        "Only goods are asked for, each with its text, romanized like the others.",
                    ));
                }
                complete(
                    &format!("{path}.things ({})", variety.id),
                    &things,
                    &spoken.things,
                    own.map(|own| &own.things),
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
