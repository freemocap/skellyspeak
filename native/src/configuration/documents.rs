//! Authored content contracts. Runtime records are built only after linking these documents.
use super::difficulty::Asks;
use super::identity::{DefinitionId, LanguageId, ReviewStatus, VarietyId};
use super::types::*;
use crate::model::Difficulty;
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
    visit: VisitPrompt, hearing: super::hearing::HearingPrompt, lines: super::lines::LinesPrompt
});

/// How a villager behaves over one visit; see `world::visits`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitPrompt {
    /// Introduces who the villager is.
    pub persona: String,
    /// Stands in for the messaging rules: the two are face to face.
    pub interaction: String,
    /// Introduces what is going on.
    pub scene: String,
    /// Stands in for the messaging opening.
    pub opening: String,
    /// How much the learner follows. Stands in for the levels that people who write from afar go by.
    pub talk: VisitTalk,
    /// How much is asked of them.
    pub ask: VisitAsks,
    /// Introduces how people there put what the message names, for the easiest.
    pub named: String,
    /// One of these three says how well they know each other.
    pub stranger: String,
    pub acquaintance: String,
    pub friend: String,
    pub friend_from_hearts: u32,
    /// Introduces what was said last time.
    pub remembered: String,
    /// Whoever answers does so before it is known what the learner's message does. This introduces everything that it can
    /// be, one thing after the other, and the first that fits is done.
    pub choose: String,
    /// The last of them, after which the story goes on.
    pub anything_else: String,
    /// How to answer.
    pub answer: String,
    /// Introduces what comes with the answer.
    pub first: String,
    /// Somebody has not understood; {said} is what they were told last.
    pub again: String,
    /// What the message is for.
    pub now: VisitNow,
    /// Stands at the very end for whoever has asked something with their last message.
    pub asks_nothing: String,
    /// The same in the fewest words, which every beat has as well.
    pub in_short: VisitInShort,
    /// Introduces what is still to be decided.
    pub undecided: String,
    /// How people there say “you”; {address} is the word.
    pub address: String,
    pub goodbye: String,
    pub staying: String,
    pub deeds: VisitDeeds,
    pub facts: VisitFacts,
}

/// What introduces a beat's `say`: one of the first two, and then `own_words`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitNow {
    /// Where the villager speaks first.
    pub begins: String,
    /// Where the learner has said something.
    pub answers: String,
    pub own_words: String,
}

/// What introduces a beat's `short`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitInShort {
    /// Where the villager speaks first.
    pub begins: String,
    /// Where the learner has said something.
    pub answers: String,
    /// Comes after either of these. For somebody who knows almost nothing of the language it is all there is to say.
    pub whole: String,
    /// What the words in square brackets stand for.
    pub brackets: String,
    /// For everybody else it is what may not be missing.
    pub least: String,
}

/// One text for each level of `configuration::difficulty`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitTalk {
    pub absolute_zero: String,
    pub beginner: String,
    pub intermediate: String,
    pub advanced: String,
    pub fluent: String,
}

impl VisitTalk {
    pub fn at(&self, level: &Difficulty) -> &str {
        match level {
            Difficulty::AbsoluteZero => &self.absolute_zero,
            Difficulty::Beginner => &self.beginner,
            Difficulty::Intermediate => &self.intermediate,
            Difficulty::Advanced => &self.advanced,
            Difficulty::Fluent => &self.fluent,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitAsks {
    pub word: String,
    pub sentence: String,
    pub reason: String,
}

impl VisitAsks {
    pub fn at(&self, asks: Asks) -> &str {
        match asks {
            Asks::Word => &self.word,
            Asks::Sentence => &self.sentence,
            Asks::Reason => &self.reason,
        }
    }
}

/// What the learner does by saying it, for whoever answers. The words in braces are filled in by
/// `conversations::visit_prompt`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitDeeds {
    pub gift: String,
    pub gift_through_thorns: String,
    pub offer: String,
    pub request: String,
    pub short: String,
    pub purchase: String,
    pub order: String,
    pub treat: String,
    pub goodbye: String,
    pub goodbye_stuck: String,
    /// What something costs that they have only asked about.
    pub price: String,
    /// Introduces what they were about to say, where one of these comes first.
    pub carry: String,
}

/// What is true in the village as somebody speaks, one line each. The words in braces are
/// filled in by `world::facts`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisitFacts {
    pub intro: String,
    pub time: String,
    pub season: String,
    /// The word that people there have for the brambles.
    pub brambles: String,
    /// What lies or stands beside somebody out in the open.
    pub seen: String,
    /// What people have in that part of the world.
    pub typical: String,
    /// Who has sent the learner there.
    pub sent: String,
    /// The speaker's own place: still under thorns, or free since a moment ago.
    pub stuck: String,
    pub freed: String,
    pub let_go: String,
    /// Where the two of them are, once nothing stands between them.
    pub inside: String,
    pub outside: String,
    /// Who else is in the café.
    pub guests: String,
    /// What stands in front of the learner, and what they have given the speaker.
    pub served: String,
    pub gifts: String,
    /// The village as a whole.
    pub open: String,
    pub closed: String,
    pub all_open: String,
}

impl VisitPrompt {
    pub(super) fn parts(&self) -> Vec<&str> {
        let (facts, deeds, talk, ask) = (&self.facts, &self.deeds, &self.talk, &self.ask);
        let (now, short) = (&self.now, &self.in_short);
        vec![
            &self.persona,
            &self.interaction,
            &self.scene,
            &self.opening,
            &talk.absolute_zero,
            &talk.beginner,
            &talk.intermediate,
            &talk.advanced,
            &talk.fluent,
            &ask.word,
            &ask.sentence,
            &ask.reason,
            &self.named,
            &self.stranger,
            &self.acquaintance,
            &self.friend,
            &self.remembered,
            &self.choose,
            &self.anything_else,
            &self.answer,
            &self.first,
            &self.again,
            &now.begins,
            &now.answers,
            &now.own_words,
            &self.asks_nothing,
            &short.begins,
            &short.answers,
            &short.whole,
            &short.brackets,
            &short.least,
            &self.undecided,
            &self.address,
            &self.goodbye,
            &self.staying,
            &deeds.gift,
            &deeds.gift_through_thorns,
            &deeds.offer,
            &deeds.request,
            &deeds.short,
            &deeds.purchase,
            &deeds.order,
            &deeds.treat,
            &deeds.goodbye,
            &deeds.goodbye_stuck,
            &deeds.price,
            &deeds.carry,
            &facts.intro,
            &facts.time,
            &facts.season,
            &facts.brambles,
            &facts.seen,
            &facts.typical,
            &facts.sent,
            &facts.stuck,
            &facts.freed,
            &facts.let_go,
            &facts.inside,
            &facts.outside,
            &facts.guests,
            &facts.served,
            &facts.gifts,
            &facts.open,
            &facts.closed,
            &facts.all_open,
        ]
    }
}
