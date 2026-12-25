//! What goes on in a village: what is happening to each villager at every visit, and what the
//! learner decides for them by saying it.
use super::{
    Result, error,
    phrasebook::Phrasebook,
    world::{VILLAGE_NAME_MAX, VillageTemplates},
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct StoryScene {
    pub id: String,
    /// What is going on, for whoever is about to walk up. Interface text; {name} is the villager.
    pub title: String,
    /// The same for the AI that speaks for them. May name {village} and {stock}.
    pub scene: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VillagerStory {
    pub villager: String,
    /// The very first visit, for whoever has one like no other.
    #[serde(default)]
    pub first: Option<StoryScene>,
    /// While the brambles have their place, in turn. For whoever never lost theirs, while the
    /// brambles have anybody's.
    pub thorns: Vec<StoryScene>,
    /// The first visit after the brambles let go of their place.
    #[serde(default)]
    pub freed: Option<StoryScene>,
    /// After that, in turn.
    pub later: Vec<StoryScene>,
}

/// Something the learner decides for a villager by saying it. The village shows it from then on.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Wish {
    pub id: String,
    pub villager: String,
    /// The scene that asks for it.
    pub scene: String,
    /// Phrases of the phrasebook.
    pub options: Vec<String>,
    /// What the AI knows about it afterward; {choice} is what the chosen phrase means.
    pub fact: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Stories {
    pub schema_version: u32,
    pub revision: String,
    pub villagers: Vec<VillagerStory>,
    pub wishes: Vec<Wish>,
}

/// How far a villager's story has got as the learner walks up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Standing {
    /// The brambles have their place; for whoever never lost theirs, anybody's.
    pub thorns: bool,
    /// The visits they have had, and how many of those since the brambles let go.
    pub earlier: usize,
    pub since: usize,
}

const FILE: &str = "world/stories.yaml";

fn in_turn(scenes: &[StoryScene], nth: usize) -> &StoryScene {
    &scenes[nth % scenes.len()]
}

impl StoryScene {
    /// The scene as this village has it, with what its shop can sell.
    pub fn told(&self, templates: &VillageTemplates, village: &str, shop_tier: u32) -> String {
        let stock = templates
            .shop_items
            .iter()
            .filter(|item| item.required_shop_tier <= shop_tier)
            .map(|item| format!("{} ({})", item.label, item.base_cost))
            .collect::<Vec<_>>()
            .join(", ");
        self.scene
            .replace("{stock}", &stock)
            .replace("{village}", village)
    }
}

impl VillagerStory {
    /// What is going on with them at a visit that begins now.
    pub fn scene(&self, at: Standing) -> &StoryScene {
        match (&self.first, &self.freed) {
            (Some(first), _) if at.earlier == 0 => first,
            (first, _) if at.thorns => {
                in_turn(&self.thorns, at.earlier - usize::from(first.is_some()))
            }
            (_, Some(freed)) if at.since == 0 => freed,
            (_, freed) => in_turn(
                &self.later,
                at.since.saturating_sub(usize::from(freed.is_some())),
            ),
        }
    }

    fn scenes(&self) -> impl Iterator<Item = &StoryScene> {
        self.first
            .iter()
            .chain(&self.thorns)
            .chain(&self.freed)
            .chain(&self.later)
    }

    /// The scenes somebody can meet them in for the first time.
    fn meetings(&self) -> impl Iterator<Item = &StoryScene> {
        self.first
            .iter()
            .chain(self.thorns.first())
            .chain(&self.freed)
    }
}

impl Stories {
    pub fn of(&self, villager: &str) -> Option<&VillagerStory> {
        self.villagers
            .iter()
            .find(|story| story.villager == villager)
    }

    pub fn wish_of(&self, villager: &str) -> Option<&Wish> {
        self.wishes.iter().find(|wish| wish.villager == villager)
    }

    pub fn validate(&self, templates: &VillageTemplates, book: &Phrasebook) -> Result<()> {
        if self.schema_version != 1 {
            return Err(error(FILE, "schema_version", "Expected schema_version 1."));
        }
        if self.revision.trim().is_empty() {
            return Err(error(FILE, "empty_revision", "Expected non-empty text."));
        }
        let told: Vec<&str> = self.villagers.iter().map(|s| s.villager.as_str()).collect();
        let wanted: BTreeSet<&str> = templates.villagers.iter().map(|v| v.id.as_str()).collect();
        if told.len() != wanted.len() || told.iter().any(|villager| !wanted.contains(villager)) {
            return Err(error(
                FILE,
                "missing_story",
                "Tell one story for every villager of village-templates.yaml, and for nobody else.",
            ));
        }
        let mut scenes = BTreeSet::new();
        for story in &self.villagers {
            let path = format!("{FILE}#villagers.{}", story.villager);
            if story.thorns.is_empty()
                || story.later.is_empty()
                || story.first.is_some() == story.freed.is_some()
            {
                return Err(error(
                    &path,
                    "incomplete_story",
                    "A story needs scenes among the thorns, later ones, and either a first visit or the one after the thorns let go.",
                ));
            }
            for scene in story.scenes() {
                scene.validate(&path, templates)?;
                if !scenes.insert(scene.id.as_str()) {
                    return Err(error(&path, "duplicate_id", "Duplicate scene id."));
                }
            }
            // Whoever is only beginning meets everybody with a line that was written for them.
            if let Some(silent) = story
                .meetings()
                .find(|scene| !book.openers.iter().any(|opener| opener.id == scene.id))
            {
                return Err(error(
                    &path,
                    "missing_first_line",
                    format!(
                        "Write the first line of '{}' in phrasebook.yaml.",
                        silent.id
                    ),
                ));
            }
        }
        if let Some(stray) = book
            .openers
            .iter()
            .find(|opener| !scenes.contains(opener.id.as_str()))
        {
            return Err(error(
                FILE,
                "unknown_scene",
                format!("The first line '{}' belongs to no scene.", stray.id),
            ));
        }
        self.validate_wishes(book)
    }

    fn validate_wishes(&self, book: &Phrasebook) -> Result<()> {
        let mut ids = BTreeSet::new();
        for wish in &self.wishes {
            let path = format!("{FILE}#wishes.{}", wish.id);
            if wish.id.trim().is_empty() || !ids.insert(wish.id.as_str()) {
                return Err(error(&path, "duplicate_id", "Wishes need distinct ids."));
            }
            let asked = self
                .of(&wish.villager)
                .and_then(|story| story.freed.as_ref())
                .is_some_and(|scene| scene.id == wish.scene);
            if !asked {
                return Err(error(
                    &path,
                    "unknown_scene",
                    "A wish is asked for at the visit after the thorns let go of that villager's place.",
                ));
            }
            // Whatever a beginner is offered as an answer has to be one that counts.
            let offered = book
                .openers
                .iter()
                .find(|opener| opener.id == wish.scene)
                .is_some_and(|opener| opener.answers == wish.options);
            if wish.options.len() < 2 || !offered {
                return Err(error(
                    &path,
                    "invalid_options",
                    "Offer at least two phrases, the same as the scene's first line has as answers.",
                ));
            }
            if !wish.fact.contains("{choice}") {
                return Err(error(
                    &path,
                    "invalid_fact",
                    "Say what was chosen with {choice}.",
                ));
            }
        }
        Ok(())
    }
}

impl StoryScene {
    fn validate(&self, path: &str, templates: &VillageTemplates) -> Result<()> {
        let path = format!("{path}.{}", self.id);
        let title = self.title.replace("{name}", "");
        if self.id.trim().is_empty() || title.trim().is_empty() || title.contains(['{', '}']) {
            return Err(error(
                &path,
                "invalid_title",
                "A scene needs an id and a title, which may only name {name}.",
            ));
        }
        // The longest a learner can reach: every shelf full, in a village with the longest name.
        // It becomes the conversation's topic.
        let longest = self.told(templates, &"m".repeat(VILLAGE_NAME_MAX), u32::MAX);
        if longest.contains(['{', '}']) {
            return Err(error(
                &path,
                "unknown_placeholder",
                "A scene may only name {village} and {stock}.",
            ));
        }
        crate::conversations::direction::validate_text(&longest)
            .map_err(|reason| error(&path, "invalid_scene", reason.message))
    }
}
