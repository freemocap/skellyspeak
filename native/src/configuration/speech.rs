//! Speech policy belongs to configuration. Consumers capture its result; transports
//! neither infer language support nor select a replacement after a request fails.
use super::{Result, error};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// Of 100 words. One that is wrong half as often, or this much less often, hears a language far better.
const FAR_FEWER: f64 = 10.0;
const ALWAYS_WRONG: f64 = 100.0;

#[derive(Debug, Clone, Default, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Preferences {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transcription: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speech: Option<Vec<String>>,
}
impl Preferences {
    pub fn is_empty(&self) -> bool {
        self.transcription.is_none() && self.speech.is_none()
    }
    pub fn overlay(&self, other: &Self) -> Self {
        Self {
            transcription: other.transcription.clone().or(self.transcription.clone()),
            speech: other.speech.clone().or(self.speech.clone()),
        }
    }
    fn for_task(&self, task: Task) -> Option<&Vec<String>> {
        match task {
            Task::Transcription => self.transcription.as_ref(),
            Task::Speech => self.speech.as_ref(),
        }
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Task {
    Transcription,
    Speech,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Model {
    pub allow_unlisted_languages: bool,
    pub provider: String,
    pub task: Task,
    pub languages: String,
}
/// Who has measured how well models hear, and what came out. We measure nothing ourselves.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HearingTest {
    /// The name it is known by. The interface has its page.
    pub by: String,
    pub source: String,
    /// Made by somebody else than whoever makes the model.
    #[serde(default)]
    pub independent: bool,
    /// Given in classes, and these are their upper ends.
    #[serde(default)]
    pub at_most: bool,
    /// The languages in which characters were counted, not words.
    #[serde(default)]
    pub characters: Vec<String>,
    /// By model and language, how many of 100 come out wrong.
    pub wrong: BTreeMap<String, BTreeMap<String, f64>>,
}
impl HearingTest {
    pub fn figure(&self, model: &str, code: &str) -> Option<f64> {
        self.wrong.get(model)?.get(code).copied()
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Catalog {
    pub version: u32,
    pub defaults: Preferences,
    pub language_sets: BTreeMap<String, BTreeMap<String, String>>,
    /// In the order in which they count.
    pub hearing_tests: Vec<HearingTest>,
    pub models: BTreeMap<String, Model>,
    pub sources: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Resolution {
    pub requested_model: String,
    pub model: String,
    pub provider: String,
    pub language_code: String,
    pub reason: String,
}
pub fn primary(tag: &str) -> Option<&str> {
    let mut parts = tag.split('-');
    let code = parts.next()?;
    ((2..=3).contains(&code.len())
        && code.bytes().all(|b| b.is_ascii_lowercase())
        && tag.len() <= 80
        && parts
            .all(|p| !p.is_empty() && p.len() <= 8 && p.bytes().all(|b| b.is_ascii_alphanumeric())))
    .then_some(code)
}
impl Catalog {
    pub fn bundled() -> &'static Self {
        static VALUE: std::sync::OnceLock<Catalog> = std::sync::OnceLock::new();
        VALUE.get_or_init(|| {
            let value: Catalog = serde_yaml_ng::from_str(include_str!(
                "../../../content/speech/speech-routing.yaml"
            ))
            .expect("invalid bundled speech catalog");
            value.validate().expect("invalid bundled speech policy");
            value
        })
    }
    pub fn validate_preferences(&self, preferences: &Preferences) -> Result<()> {
        for task in [Task::Transcription, Task::Speech] {
            if let Some(models) = preferences.for_task(task) {
                let mut seen = BTreeSet::new();
                if models.is_empty()
                    || models.len() > 64
                    || models.iter().any(|id| {
                        !seen.insert(id) || !self.models.get(id).is_some_and(|m| m.task == task)
                    })
                {
                    return Err(error(
                        "speech_routes",
                        "models",
                        "Preferences must name distinct declared models for the correct speech task.",
                    ));
                }
            }
        }
        Ok(())
    }
    pub fn validate(&self) -> Result<()> {
        if self.version != 1
            || self.defaults.transcription.is_none()
            || self.defaults.speech.is_none()
            || self.models.is_empty()
            || self.sources.is_empty()
        {
            return Err(error(
                "speech/speech-routing.yaml",
                "catalog",
                "Invalid speech catalog version or defaults.",
            ));
        }
        for (id, model) in &self.models {
            if id.is_empty()
                || id.len() > 128
                || !id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"_./-".contains(&c))
                || (model.provider == "groq" && model.task != Task::Transcription)
                || !matches!(model.provider.as_str(), "groq" | "elevenlabs")
                || !self.language_sets.get(&model.languages).is_some_and(|set| {
                    !set.is_empty()
                        && set.iter().all(|(key, value)| {
                            primary(key) == Some(key.as_str())
                                && primary(value) == Some(value.as_str())
                        })
                })
            {
                return Err(error(
                    "speech/speech-routing.yaml",
                    "capability",
                    "Invalid provider or language capability set.",
                ));
            }
        }
        for test in &self.hearing_tests {
            self.validate_test(test)?;
        }
        self.validate_preferences(&self.defaults)
    }

    fn validate_test(&self, test: &HearingTest) -> Result<()> {
        let fail = |message: String| {
            let path = format!("speech/speech-routing.yaml#hearing_tests.{}", test.by);
            Err(error(path, "hearing_tests", message))
        };
        if test.by.trim().is_empty() || !self.sources.contains(&test.source) {
            return fail("Name whoever measured it, and one of the sources.".into());
        }
        for (id, wrong) in &test.wrong {
            let set = self
                .models
                .get(id)
                .filter(|model| model.task == Task::Transcription)
                .and_then(|model| self.language_sets.get(&model.languages));
            if set.is_none_or(|set| {
                wrong
                    .iter()
                    .any(|(code, wrong)| !set.contains_key(code) || !(0.0..=100.0).contains(wrong))
            }) {
                return fail(format!(
                    "{id}: expected 0 to 100 for languages that this model lists."
                ));
            }
        }
        let measured = |code: &String| test.wrong.values().any(|wrong| wrong.contains_key(code));
        if !test.characters.iter().all(measured) {
            return fail("Characters are counted in a language without a figure.".into());
        }
        Ok(())
    }

    fn listing(&self, task: Task, code: &str) -> impl Iterator<Item = &String> {
        let known = self.defaults.for_task(task).into_iter().flatten();
        known.filter(move |id| {
            self.models
                .get(*id)
                .and_then(|model| self.language_sets.get(&model.languages))
                .is_some_and(|set| set.contains_key(code))
        })
    }

    /// Whether one of the models the app uses for this is made for the language.
    pub fn lists(&self, task: Task, code: &str) -> bool {
        self.listing(task, code).next().is_some()
    }

    /// What is published about how `model` hears a language, somebody else's figures before its maker's.
    pub fn heard_by(&self, model: &str, code: &str) -> impl Iterator<Item = (&HearingTest, f64)> {
        self.hearing_tests
            .iter()
            .filter_map(move |test| Some((test, test.figure(model, code)?)))
    }

    /// How often two models are wrong in a language. Only a test that had both compares them. Without one it is the least that
    /// anybody has published for each, and a model without a figure counts as always wrong.
    fn compared(&self, one: &str, other: &str, code: &str) -> (f64, f64) {
        let least = |model: &str| {
            let figures = self.heard_by(model, code).map(|(_, wrong)| wrong);
            figures.min_by(f64::total_cmp).unwrap_or(ALWAYS_WRONG)
        };
        self.hearing_tests
            .iter()
            .find_map(|test| Some((test.figure(one, code)?, test.figure(other, code)?)))
            .unwrap_or_else(|| (least(one), least(other)))
    }

    /// Whoever is published to hear a language far better than `chosen`, the best of them first.
    fn hears_far_better<'a>(
        &self,
        chosen: &str,
        among: &[(&'a str, &str)],
        code: &str,
        available: Option<&[String]>,
    ) -> Option<&'a str> {
        let measured = |id: &str| self.hearing_tests.iter().any(|t| t.wrong.contains_key(id));
        let lists = |id: &str| {
            let there = available.is_none_or(|list| list.iter().any(|m| m == id));
            let set = self
                .models
                .get(id)
                .map(|m| &self.language_sets[&m.languages]);
            there && set.is_some_and(|set| set.contains_key(code))
        };
        if !measured(chosen) {
            return None;
        }
        among
            .iter()
            .filter(|&&(id, _)| id != chosen && measured(id) && lists(id))
            .filter_map(|&(id, _)| {
                let (mine, theirs) = self.compared(chosen, id, code);
                let far = theirs <= mine / 2.0 || mine - theirs >= FAR_FEWER;
                far.then_some((id, theirs))
            })
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .map(|(id, _)| id)
    }

    /// Preference order: variety/language, learner's global default, shared fallbacks. Where the published figures say
    /// that another one of these hears the language far better, that one is asked, unless the language names its own.
    /// A supplied availability inventory restricts candidates before selection.
    pub fn resolve(
        &self,
        task: Task,
        tag: &str,
        preferred: &Preferences,
        default: &str,
        available: Option<&[String]>,
    ) -> Result<Resolution> {
        self.validate_preferences(preferred)?;
        let code = primary(tag).ok_or_else(|| {
            error(
                "speech_routes",
                "language",
                "Speech requires a valid explicit language tag.",
            )
        })?;
        let mut candidates: Vec<(&str, &str)> = preferred
            .for_task(task)
            .into_iter()
            .flatten()
            .map(|s| (s.as_str(), "language_preference"))
            .collect();
        candidates.push((default, "global_default"));
        candidates.extend(
            self.defaults
                .for_task(task)
                .into_iter()
                .flatten()
                .map(|s| (s.as_str(), "compatible_alternative")),
        );
        let mut unavailable = Vec::new();
        for &(id, reason) in &candidates {
            if let Some(model) = self.models.get(id) {
                if model.task != task {
                    continue;
                }
                if let Some(wire) = self.language_sets[&model.languages].get(code) {
                    if available.is_some_and(|list| !list.iter().any(|m| m == id)) {
                        unavailable.push(id);
                        continue;
                    }
                    let better = (task == Task::Transcription && reason != "language_preference")
                        .then(|| self.hears_far_better(id, &candidates, code, available))
                        .flatten();
                    let (id, model, wire, reason) = match better {
                        Some(id) => {
                            let model = &self.models[id];
                            let wire = &self.language_sets[&model.languages][code];
                            (id, model, wire, "published_figures")
                        }
                        None => (id, model, wire, reason),
                    };
                    return Ok(Resolution {
                        requested_model: default.into(),
                        model: id.into(),
                        provider: model.provider.clone(),
                        language_code: wire.clone(),
                        reason: reason.into(),
                    });
                }
            } else if id == default {
                if available.is_some_and(|list| !list.iter().any(|m| m == id)) {
                    unavailable.push(id);
                    continue;
                }
                // Explicit custom models retain their existing forwarding contract;
                // their capabilities are unknown, never advertised as verified support.
                return Ok(Resolution {
                    requested_model: default.into(),
                    model: id.into(),
                    provider: "custom".into(),
                    language_code: code.into(),
                    reason: "custom_model_unverified".into(),
                });
            }
        }
        // Listed support wins before a configured best-effort attempt. This is
        // selection before dispatch, never a retry after a provider failure.
        for (id, _) in candidates {
            let Some(model) = self.models.get(id) else {
                continue;
            };
            if model.task != task || !model.allow_unlisted_languages {
                continue;
            }
            if available.is_some_and(|list| !list.iter().any(|m| m == id)) {
                unavailable.push(id);
                continue;
            }
            return Ok(Resolution {
                requested_model: default.into(),
                model: id.into(),
                provider: model.provider.clone(),
                language_code: code.into(),
                reason: "unlisted_language_attempt".into(),
            });
        }
        if !unavailable.is_empty() {
            return Err(error(
                "speech_routes",
                "unavailable",
                format!(
                    "Compatible {task:?} models are not configured on this service: {}.",
                    unavailable.join(", ")
                ),
            ));
        }
        Err(error(
            "speech_routes",
            "unsupported",
            format!("No available {task:?} model supports language {tag}."),
        ))
    }
}
