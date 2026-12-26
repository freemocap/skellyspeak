//! How far a language is supported. The makers of the services say which languages they hear, speak, read and write; a test says it
//! of the languages that nobody lists for writing. The level follows from that every time it is asked for. No file and no save has a
//! level in it, so a language moves up as soon as the lists do.
use super::{
    Registry, Result, error,
    speech::{Task, primary},
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

pub const PATH: &str = "policies/language-support.yaml";

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Listed {
    pub sources: Vec<String>,
    pub languages: Vec<String>,
}

/// How the model did in one language.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct TestResult {
    /// Of 100 sentences, how many it got right.
    pub understood: u8,
    /// How close its own sentences are to a human's, from 0 to 100.
    pub written: u8,
    pub sentences: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Tested {
    pub model: String,
    pub understood_at_least: u8,
    pub written_at_least: u8,
    pub results: BTreeMap<String, TestResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SupportPolicy {
    pub schema_version: u32,
    /// The day the lists were read.
    pub read_on: String,
    pub hears_with_at_most_wrong: f64,
    pub listed: Listed,
    pub tested: Tested,
}

impl SupportPolicy {
    pub fn validate(&self) -> Result<()> {
        let fail = |at: &str, message: &str| Err(error(format!("{PATH}#{at}"), "support", message));
        if self.schema_version != 1 {
            return fail("schema_version", "Expected schema_version 1.");
        }
        if self.read_on.trim().is_empty() || self.listed.sources.is_empty() {
            return fail("read_on", "Say when the lists were read, and where.");
        }
        if !(0.0..=100.0).contains(&self.hears_with_at_most_wrong) {
            return fail("hears_with_at_most_wrong", "Expected 0 to 100.");
        }
        let code = |code: &String| primary(code) == Some(code.as_str());
        if self.listed.languages.is_empty() || !self.listed.languages.iter().all(code) {
            return fail("listed.languages", "Expected language codes.");
        }
        let tested = &self.tested;
        if tested.model.trim().is_empty() || !tested.results.keys().all(code) {
            return fail("tested.results", "Expected language codes and the model.");
        }
        let share = |value: u8| value <= 100;
        if !share(tested.understood_at_least)
            || !share(tested.written_at_least)
            || tested.results.values().any(|result| {
                !share(result.understood) || !share(result.written) || result.sentences == 0
            })
        {
            return fail("tested", "Expected 0 to 100, and at least one sentence.");
        }
        // Whoever lists a language answers for it. A result beside that would only raise the question which counts.
        if let Some(twice) = self
            .listed
            .languages
            .iter()
            .find(|listed| tested.results.contains_key(*listed))
        {
            return fail(
                &format!("tested.results.{twice}"),
                "This language is listed already.",
            );
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum SupportLevel {
    Full,
    Partial,
    Text,
    Unsupported,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum Hearing {
    Well,
    /// Too many words come out wrong to talk by.
    Poorly,
    /// Somebody lists the language and does not say how well it works.
    Unrated,
    No,
}

/// What works in a language, and what follows from it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LanguageSupport {
    pub level: SupportLevel,
    pub hears: Hearing,
    /// How many of 100 words come out wrong with the speech recognition that does best, by its maker's figures.
    pub misheard: Option<f64>,
    pub speaks: bool,
    pub writes: bool,
}

impl Registry {
    /// How far the language of this tag is supported.
    pub fn support(&self, tag: &str) -> LanguageSupport {
        let Some(code) = primary(tag) else {
            return LanguageSupport {
                level: SupportLevel::Unsupported,
                hears: Hearing::No,
                misheard: None,
                speaks: false,
                writes: false,
            };
        };
        let policy = &self.language_support;
        let (hears, misheard) = match self.speech.published_error(code) {
            _ if !self.speech.lists(Task::Transcription, code) => (Hearing::No, None),
            Some(wrong) if wrong <= policy.hears_with_at_most_wrong => (Hearing::Well, Some(wrong)),
            Some(wrong) => (Hearing::Poorly, Some(wrong)),
            None => (Hearing::Unrated, None),
        };
        let speaks = self.speech.lists(Task::Speech, code);
        let writes = self.writes(code);
        LanguageSupport {
            level: match (writes, hears == Hearing::Well, speaks) {
                (false, ..) => SupportLevel::Unsupported,
                (true, true, true) => SupportLevel::Full,
                (true, false, false) => SupportLevel::Text,
                _ => SupportLevel::Partial,
            },
            hears,
            misheard,
            speaks,
            writes,
        }
    }

    fn writes(&self, code: &str) -> bool {
        let policy = &self.language_support;
        let listed = policy.listed.languages.iter().any(|listed| listed == code);
        // What the app teaches has been written and gone over by people.
        let taught = || {
            self.languages.iter().any(|language| {
                language
                    .external_tags
                    .get("language_tag")
                    .and_then(|tag| primary(tag))
                    == Some(code)
            })
        };
        let passed = || {
            policy.tested.results.get(code).is_some_and(|result| {
                result.understood >= policy.tested.understood_at_least
                    && result.written >= policy.tested.written_at_least
            })
        };
        listed || taught() || passed()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::LazyLock;

    /// Reading everything the app comes with takes a while, and none of these tests changes it.
    static REGISTRY: LazyLock<Registry> = LazyLock::new(|| Registry::bundled().unwrap());

    fn registry() -> &'static Registry {
        &REGISTRY
    }

    fn level(tag: &str) -> SupportLevel {
        registry().support(tag).level
    }

    #[test]
    fn a_level_follows_from_what_is_heard_spoken_and_written() {
        for (tag, expected) in [
            ("es-MX", SupportLevel::Full),
            ("ar-LB", SupportLevel::Full),
            ("yue-Hant-HK", SupportLevel::Full),
            // A voice, and more than one word in four is misheard.
            ("ga-IE", SupportLevel::Partial),
            ("yo", SupportLevel::Partial),
            // A voice, and nobody says how well it is heard.
            ("tt", SupportLevel::Partial),
            // Nobody hears or speaks it, and the AI has shown that it writes it.
            ("nv", SupportLevel::Text),
            // Only listed for writing.
            ("haw", SupportLevel::Text),
            // It has a voice, but the AI does not write it well enough.
            ("ee", SupportLevel::Unsupported),
            ("quc", SupportLevel::Unsupported),
            // Nothing is known about it.
            ("cab", SupportLevel::Unsupported),
            ("not a tag", SupportLevel::Unsupported),
        ] {
            assert_eq!(level(tag), expected, "{tag}");
        }
    }

    #[test]
    fn whatever_is_missing_is_named() {
        let registry = registry();
        let irish = registry.support("ga");
        assert_eq!(irish.hears, Hearing::Poorly);
        assert!(irish.misheard.unwrap() > 25.0 && irish.speaks && irish.writes);
        let tatar = registry.support("tt");
        assert_eq!((tatar.hears, tatar.misheard), (Hearing::Unrated, None));
        let navajo = registry.support("nv");
        assert_eq!((navajo.hears, navajo.speaks), (Hearing::No, false));
        let ewe = registry.support("ee");
        assert!(ewe.speaks && !ewe.writes);
        // The better of the two that hear it counts, whichever is asked first.
        assert_eq!(registry.support("ml").misheard, Some(5.0));
        assert_eq!(registry.support("es").misheard, Some(2.8));
    }

    #[test]
    fn two_letters_and_three_name_the_same_language() {
        let registry = registry();
        for (short, long) in [("ga", "gle"), ("tt", "tat"), ("mt", "mlt"), ("am", "amh")] {
            let (short, long) = (registry.support(short), registry.support(long));
            assert_eq!((short.hears, short.speaks), (long.hears, long.speaks));
        }
    }

    #[test]
    fn a_language_moves_up_as_soon_as_the_lists_do() {
        let mut registry = Registry::bundled().unwrap();
        registry.language_support.hears_with_at_most_wrong = 50.0;
        assert_eq!(registry.support("ga").level, SupportLevel::Full);
        registry.language_support.tested.written_at_least = 33;
        assert_eq!(registry.support("quc").level, SupportLevel::Text);
    }

    #[test]
    fn everything_the_app_teaches_is_at_least_partly_supported() {
        let registry = registry();
        let mut partial = vec![];
        for language in &registry.languages {
            let tag = &language.external_tags["language_tag"];
            match registry.support(tag).level {
                SupportLevel::Full => {}
                SupportLevel::Partial => partial.push(language.id.as_str()),
                level => panic!("{} is {level:?}", language.id),
            }
        }
        assert_eq!(partial, ["irish"]);
    }

    #[test]
    fn a_language_is_not_listed_and_tested_at_once() {
        let mut policy = registry().language_support.clone();
        policy.validate().unwrap();
        let result = *policy.tested.results.values().next().unwrap();
        policy.tested.results.insert("es".into(), result);
        assert!(policy.validate().is_err());
    }
}
