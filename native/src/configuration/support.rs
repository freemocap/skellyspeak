//! How far a language is supported. The makers of the services say which languages they hear, speak, read and write, and others have
//! measured how well they are heard. The level follows from that every time it is asked for: no file and no save has a level in it,
//! so a language moves up as soon as the lists do. Nothing here comes from a test of ours, and what nobody has published is not known.
use super::{
    Registry, Result, error,
    speech::{Preferences, Task, primary},
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub const PATH: &str = "policies/language-support.yaml";

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Listed {
    pub sources: Vec<String>,
    pub languages: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SupportPolicy {
    pub schema_version: u32,
    /// The day the lists were read.
    pub read_on: String,
    pub hears_with_at_most_wrong: f64,
    pub listed: Listed,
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
    /// Somebody lists the language, and nobody has published how well it works.
    Unrated,
    No,
}

/// Who says that the AI reads and writes a language.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum Writing {
    /// Whoever makes the model that plays the villagers.
    Listed,
    /// Nobody but us: the app teaches it.
    Taught,
    Unknown,
}

/// A published figure for how a language is heard.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct HeardFigure {
    /// Whoever measured it, by the name that the interface has a page for.
    pub by: String,
    /// How many of 100 words came out wrong.
    pub wrong: f64,
    /// Measured by somebody else than whoever makes the service.
    pub independent: bool,
    /// The upper end of a class.
    pub at_most: bool,
    /// Characters were counted, not words.
    pub characters: bool,
}

/// What works in a language, who says so, and what follows from it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LanguageSupport {
    pub level: SupportLevel,
    pub hears: Hearing,
    /// The model that is asked to hear it.
    pub hears_with: Option<String>,
    /// How well that one does: somebody else's figure, then its maker's, as far as there are any. The first one counts.
    pub heard: Vec<HeardFigure>,
    /// The model that speaks it.
    pub speaks_with: Option<String>,
    pub writes: Writing,
}

impl Registry {
    /// How far the language of this tag is supported.
    pub fn support(&self, tag: &str) -> LanguageSupport {
        let code = primary(tag);
        let hears_with = self.asked(Task::Transcription, tag);
        let speaks_with = self.asked(Task::Speech, tag);
        let heard = match (&hears_with, code) {
            (Some(model), Some(code)) => self.heard(model, code),
            _ => vec![],
        };
        let hears = match (&hears_with, heard.first()) {
            (None, _) => Hearing::No,
            (_, None) => Hearing::Unrated,
            (_, Some(figure)) if figure.wrong <= self.language_support.hears_with_at_most_wrong => {
                Hearing::Well
            }
            _ => Hearing::Poorly,
        };
        let writes = code.map_or(Writing::Unknown, |code| self.writes(code));
        LanguageSupport {
            level: match (writes, hears == Hearing::Well, speaks_with.is_some()) {
                (Writing::Unknown, ..) => SupportLevel::Unsupported,
                (_, true, true) => SupportLevel::Full,
                (_, false, false) => SupportLevel::Text,
                _ => SupportLevel::Partial,
            },
            hears,
            hears_with,
            heard,
            speaks_with,
            writes,
        }
    }

    /// The model that this is asked of while every service is there and nobody has chosen another one.
    fn asked(&self, task: Task, tag: &str) -> Option<String> {
        let first = match task {
            Task::Transcription => &self.speech.defaults.transcription,
            Task::Speech => &self.speech.defaults.speech,
        };
        let default = first.as_ref()?.first()?;
        let none = Preferences::default();
        let asked = self.speech.resolve(task, tag, &none, default, None).ok()?;
        Some(asked.model)
    }

    /// The first figure by somebody else, and the first by the maker.
    fn heard(&self, model: &str, code: &str) -> Vec<HeardFigure> {
        let first = |independent: bool| {
            let mut all = self.speech.heard_by(model, code);
            all.find(|(test, _)| test.independent == independent)
        };
        [first(true), first(false)]
            .into_iter()
            .flatten()
            .map(|(test, wrong)| HeardFigure {
                by: test.by.clone(),
                wrong,
                independent: test.independent,
                at_most: test.at_most,
                characters: test.characters.iter().any(|counted| counted == code),
            })
            .collect()
    }

    fn writes(&self, code: &str) -> Writing {
        let listed = &self.language_support.listed.languages;
        let taught = || {
            self.languages.iter().any(|language| {
                language
                    .external_tags
                    .get("language_tag")
                    .and_then(|tag| primary(tag))
                    == Some(code)
            })
        };
        if listed.iter().any(|listed| listed == code) {
            Writing::Listed
        } else if taught() {
            Writing::Taught
        } else {
            Writing::Unknown
        }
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

    /// Who measured it, and how many of 100 words came out wrong.
    fn figures(tag: &str) -> Vec<(String, f64)> {
        let heard = registry().support(tag).heard;
        heard.into_iter().map(|one| (one.by, one.wrong)).collect()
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
            // Only listed for writing.
            ("haw", SupportLevel::Text),
            // It is heard and has a voice, and nobody says that the AI writes it.
            ("tt", SupportLevel::Unsupported),
            ("ee", SupportLevel::Unsupported),
            // Nothing is known about it.
            ("nv", SupportLevel::Unsupported),
            ("cab", SupportLevel::Unsupported),
            ("not a tag", SupportLevel::Unsupported),
        ] {
            assert_eq!(level(tag), expected, "{tag}");
        }
    }

    #[test]
    fn what_somebody_else_measured_comes_before_what_the_maker_says() {
        let named = |all: &[(&str, f64)]| -> Vec<(String, f64)> {
            all.iter().map(|&(by, wrong)| (by.into(), wrong)).collect()
        };
        for (tag, expected) in [
            ("ml", vec![("Voice of India", 23.0), ("ElevenLabs", 5.0)]),
            ("ar-LB", vec![("Sada-ASR", 20.7), ("ElevenLabs", 20.0)]),
            ("es", vec![("Open ASR Leaderboard", 3.7), ("OpenAI", 2.8)]),
            // Nobody else has published one for these.
            ("et", vec![("ElevenLabs", 5.0)]),
            ("pl", vec![("OpenAI", 4.6)]),
            // It is listed, and there is no figure at all.
            ("tt", vec![]),
        ] {
            assert_eq!(figures(tag), named(&expected), "{tag}");
        }
        assert_eq!(registry().support("ml").hears, Hearing::Well);
    }

    #[test]
    fn a_figure_is_about_the_model_that_is_asked() {
        let registry = registry();
        for language in registry.tongues().tongues.iter().map(|one| &one.code) {
            let support = registry.support(language);
            let Some(model) = &support.hears_with else {
                assert!(support.heard.is_empty(), "{language}");
                continue;
            };
            for figure in &support.heard {
                let tests = &registry.speech.hearing_tests;
                let test = tests.iter().find(|test| test.by == figure.by).unwrap();
                assert_eq!(
                    test.figure(model, language),
                    Some(figure.wrong),
                    "{language}"
                );
            }
        }
    }

    #[test]
    fn whatever_is_missing_is_named() {
        let registry = registry();
        let irish = registry.support("ga");
        assert_eq!(irish.hears, Hearing::Poorly);
        assert!(irish.speaks_with.is_some() && irish.writes == Writing::Listed);
        assert_eq!(registry.support("tt").hears, Hearing::Unrated);
        let navajo = registry.support("nv");
        assert_eq!((navajo.hears, navajo.hears_with), (Hearing::No, None));
        assert_eq!(
            (navajo.speaks_with, navajo.writes),
            (None, Writing::Unknown)
        );
        let ewe = registry.support("ee");
        assert!(ewe.speaks_with.is_some() && ewe.writes == Writing::Unknown);
        // Google does not list it, and the app teaches it all the same.
        assert_eq!(registry.support("yue").writes, Writing::Taught);
        // Characters are counted where nobody puts spaces between words.
        let counted = |tag: &str| registry.support(tag).heard[0].characters;
        assert!(counted("ja") && !counted("es"));
    }

    #[test]
    fn two_letters_and_three_name_the_same_language() {
        let registry = registry();
        for (short, long) in [("ga", "gle"), ("tt", "tat"), ("mt", "mlt"), ("am", "amh")] {
            let (short, long) = (registry.support(short), registry.support(long));
            assert_eq!(
                (short.hears, short.speaks_with),
                (long.hears, long.speaks_with)
            );
        }
    }

    #[test]
    fn a_language_moves_up_as_soon_as_the_lists_do() {
        let mut registry = Registry::bundled().unwrap();
        registry.language_support.hears_with_at_most_wrong = 50.0;
        assert_eq!(registry.support("ga").level, SupportLevel::Full);
        registry.language_support.listed.languages.push("nv".into());
        assert_eq!(registry.support("nv").level, SupportLevel::Text);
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
    fn whoever_measured_something_is_a_source_and_never_us() {
        let speech = &registry().speech;
        for test in &speech.hearing_tests {
            assert!(speech.sources.contains(&test.source), "{}", test.by);
            assert!(!test.by.to_lowercase().contains("skelly"), "{}", test.by);
        }
        let mut unnamed = speech.clone();
        unnamed.hearing_tests[0].source = "our_own_test".into();
        assert!(unnamed.validate().is_err());
    }
}
