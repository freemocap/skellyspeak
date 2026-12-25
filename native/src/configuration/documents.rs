//! Authored content contracts. Runtime records are built only after linking these documents.
use super::identity::{DefinitionId, LanguageId, ReviewStatus, VarietyId};
use super::types::*;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

macro_rules! document {
    ($(#[$outer:meta])* $name:ident { $($(#[$meta:meta])* $field:ident: $kind:ty),* $(,)? }) => {
        $(#[$outer])*
        #[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
        #[serde(deny_unknown_fields)]
        pub struct $name { $($(#[$meta])* pub $field: $kind),* }
    };
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(untagged, deny_unknown_fields)]
pub enum DefinitionRef {
    Local { local: DefinitionId },
    Shared { shared: DefinitionId },
}
impl DefinitionRef {
    pub fn key(&self, language: &str) -> String {
        match self {
            Self::Local { local } => format!("{language}:{local}"),
            Self::Shared { shared } => format!("shared:{shared}"),
        }
    }
    pub fn source(&self, language: &str, collection: &str) -> String {
        match self {
            Self::Local { local } => {
                format!(
                    "languages/{language}/{language}-language.yaml#definitions.{collection}.{local}"
                )
            }
            Self::Shared { shared } => {
                format!("language-foundations/language-foundations.yaml#{collection}.{shared}")
            }
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
pub enum RomanizationSelection {
    Disabled,
    Scheme { scheme: DefinitionRef },
}
impl RomanizationSelection {
    pub fn key(&self, language: &str) -> Option<String> {
        match self {
            Self::Disabled => None,
            Self::Scheme { scheme } => Some(scheme.key(language)),
        }
    }
}

pub type LanguageDocument = super::authoring::Language;
document!(LanguageIdentity {
    id: LanguageId,
    name: String,
    native_name: String,
    family: String,
    review: ReviewStatus
});
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Integrations {
    pub language_tag: Option<String>,
    /// A mapping for the current transcription adapters, not a language identity.
    pub transcription: Option<String>,
}
impl Integrations {
    pub fn tags(&self) -> BTreeMap<String, String> {
        let mut tags = BTreeMap::new();
        if let Some(tag) = &self.language_tag {
            tags.insert("language_tag".into(), tag.clone());
        }
        if let Some(tag) = &self.transcription {
            tags.insert("transcription".into(), tag.clone());
        }
        tags
    }
}
document!(Definitions {
    orthographies: BTreeMap<String, OrthographyDefinition>,
    romanization_schemes: BTreeMap<String, RomanizationDefinition>,
});
document!(OrthographyDefinition { script: String, guidance: Vec<Guidance> });
document!(RomanizationDefinition { label: String, instructions: String, examples: Vec<RomanizationExample>, sources: Vec<String>, review: ReviewStatus });
document!(RomanizationExample {
    original: String,
    romanized: String
});
document!(LanguageDefaults {
    #[serde(default)]
    speech_routes: super::speech::Preferences,
    variety: VarietyId,
    orthography: DefinitionRef,
    scalars: ScalarOverrides,
    romanization: RomanizationSelection,
    supported_romanizations: Vec<DefinitionRef>,
});
document!(VarietyDocument { id: VarietyId, name: String, description: String, review: ReviewStatus, sources: Vec<String>, overrides: VarietyOverrides, guidance: Vec<Guidance> });
#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VarietyOverrides {
    #[serde(default)]
    pub speech_routes: super::speech::Preferences,
    pub orthography: Option<DefinitionRef>,
    pub romanization: Option<RomanizationSelection>,
    pub supported_romanizations: Option<Vec<DefinitionRef>>,
    #[serde(default)]
    pub scalars: ScalarOverrides,
    #[serde(default)]
    pub integrations: Integrations,
}
document!(ConversationContent {
    default_partner: crate::model::PersonaDetails,
    greeting: GreetingContent
});
document!(
/// The greeting the start surface offers as a first thing to say. Display
/// content with one canonical wording.
GreetingContent {
    text: String,
    /// Keyed by romanization scheme key, as ConversationTopic::romanizations is.
    romanizations: BTreeMap<String, String>
});
document!(Foundations {
    scripts: Vec<Script>, families: Vec<Family>, traits: Vec<TraitDefinition>,
    orthographies: BTreeMap<String, OrthographyDefinition>, romanization_schemes: BTreeMap<String, RomanizationDefinition>,
});
document!(TraitDefinition {
    id: String,
    review: ReviewStatus
});
document!(TeachingPolicy { guidance: Vec<Guidance>, feedback: FeedbackPolicy, estimator: EstimatorPolicy, game: GamePolicy });
document!(ConversationTopic {
    id: String,
    /// One emoji identifying the scene. Shared across languages: decorative, and
    /// never the only carrier of the card's meaning.
    glyph: String,
    /// The scene name in every language. Read twice per card: once at the
    /// conversation's target language, once at its explanation language.
    labels: BTreeMap<String, String>,
    /// The label transliterated, keyed by romanization SCHEME key
    /// ("mandarin:pinyin"), not by language: `supported_romanizations` is a list
    /// and a language may offer more than one scheme.
    romanizations: BTreeMap<String, String>,
    subject: String
});

document!(ConversationPromptContent {
    base: String, persona: String, interaction: String, history_start: String,
    examples_intro: String, examples: BTreeMap<String, String>, opening_angles: Vec<String>,
    difficulty: BTreeMap<String,String>, ceiling: String,
    coach_focus: String, past: String, future: String, opening: String, phrase_opening: String, response: String, subject: String,
    visit: VisitPrompt
});

/// How a villager behaves over one visit; see `world::visits`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitPrompt {
    /// Stands in for the messaging rules: the two are face to face.
    pub interaction: String,
    /// Stands in for the messaging opening: a visit starts with a greeting.
    pub opening: String,
    /// Stands in for the easiest level, above the phrases a newcomer has been given.
    pub first_steps: String,
    /// One of these three says how well they know each other.
    pub stranger: String,
    pub acquaintance: String,
    pub friend: String,
    pub friend_from_hearts: u32,
    /// Introduces what was said last time.
    pub remembered: String,
    /// The reply before the last one, the last one, and any after that.
    pub closing: String,
    pub goodbye: String,
    pub staying: String,
    pub facts: VisitFacts,
}

/// What is true in the village as somebody speaks, one line each. The words in braces are
/// filled in by `world::facts`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitFacts {
    pub intro: String,
    pub time: String,
    pub season: String,
    /// The speaker's own place: still under thorns, or free since a moment ago.
    pub stuck: String,
    pub freed: String,
    pub let_go: String,
    /// The village as a whole.
    pub open: String,
    pub closed: String,
    pub all_open: String,
    /// What the learner has not decided for the speaker yet.
    pub undecided: String,
}

impl VisitPrompt {
    pub(super) fn parts(&self) -> [&str; 20] {
        let facts = &self.facts;
        [
            &self.interaction,
            &self.opening,
            &self.first_steps,
            &self.stranger,
            &self.acquaintance,
            &self.friend,
            &self.remembered,
            &self.closing,
            &self.goodbye,
            &self.staying,
            &facts.intro,
            &facts.time,
            &facts.season,
            &facts.stuck,
            &facts.freed,
            &facts.let_go,
            &facts.open,
            &facts.closed,
            &facts.all_open,
            &facts.undecided,
        ]
    }
}
