//! Sentences of learners, and what the decision model really answered to them. They stand in
//! tools/test-fixtures/village-talks, with how to record them again.
use super::super::super::{here::Here, thorns::Place};
use super::*;
use crate::ai::decisions::{MODELS, request};
use crate::ai::transport::provider::PromptMessage;
use crate::configuration::{Registry, world::LocationRole};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

fn file(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../tools/test-fixtures/village-talks")
        .join(name)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Sentences {
    moments: Vec<Setting>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Setting {
    id: String,
    speaks: (String, String),
    villager: Who,
    place: Where,
    #[serde(default)]
    earlier: Vec<Line>,
    said: String,
    #[serde(default)]
    asks_for_wares: bool,
    bag: Vec<String>,
    #[serde(default)]
    menu: BTreeMap<String, u32>,
    #[serde(default)]
    shelf: BTreeMap<String, u32>,
    #[serde(default)]
    served: Vec<String>,
    offered: Option<String>,
    priced: Option<String>,
    decide: Option<String>,
    sentences: Vec<Sentence>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Who {
    id: String,
    name: String,
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Where {
    Inside,
    Outside,
    Thorns,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Line {
    who: String,
    text: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Sentence {
    say: String,
    #[serde(default)]
    does: Vec<String>,
    turn: Option<String>,
    choice: Option<String>,
    #[serde(default)]
    hard: bool,
}

/// What came back when all of them were asked about.
#[derive(Serialize, Deserialize)]
struct Recording {
    /// The questions as they were put. Once they are put differently, the answers say nothing any more.
    questions: String,
    /// Where one thing has another name since then, how that was put, by its place in hearing.yaml. This is for a name and
    /// nothing else, and there is nothing of it left once the answers are recorded again.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    renamed: BTreeMap<String, String>,
    models: BTreeMap<String, Recorded>,
}

#[derive(Serialize, Deserialize)]
struct Recorded {
    /// The version that answered.
    actual: String,
    /// By moment and sentence, and then by question: how likely each answer is, in percent. What is less
    /// likely than one in a hundred is left out, and so is a question whose answer is sure to be no.
    answers: BTreeMap<String, BTreeMap<String, BTreeMap<String, u8>>>,
}

fn sentences() -> Sentences {
    read(&file("sentences.yaml"))
}

fn read(path: &std::path::Path) -> Sentences {
    serde_yaml_ng::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

impl Setting {
    fn moment(&self, config: &Registry, text: &str) -> Moment {
        let role = match self.villager.id.as_str() {
            "barista" => LocationRole::Cafe,
            "shopkeeper" => LocationRole::Shop,
            "home-neighbor" => LocationRole::Home,
            "guide" => LocationRole::Welcome,
            "artisan" => LocationRole::Workshop,
            _ => LocationRole::Plaza,
        };
        let templates = config.village_templates();
        let kind = templates
            .location_archetypes
            .iter()
            .find(|kind| kind.role == role)
            .unwrap();
        let closed = self.place == Where::Thorns;
        let here = Here {
            village: "village".into(),
            kind: "village".into(),
            language: self.speaks.0.clone(),
            variety: self.speaks.1.clone(),
            authored_region: true,
            places: vec![Place {
                slot: "home".into(),
                role,
                tier: u32::from(!closed),
                name: kind.tiers[0].name.clone(),
                gone: 0,
                all: kind.thorns,
                opened: (!closed).then(|| "2026-12-25T09:00:00.000Z".into()),
            }],
            ..Here::default()
        };
        let earlier: Vec<_> = self
            .earlier
            .iter()
            .map(|line| (line.who == "learner", line.text.as_str()))
            .chain([(false, self.said.as_str())])
            .map(|(learner, text)| PromptMessage {
                role: if learner { "user" } else { "assistant" }.into(),
                content: text.into(),
            })
            .collect();
        let wares = |of: &BTreeMap<String, u32>, served| {
            let ware = |(id, price): (&String, &u32)| Ware {
                id: id.clone(),
                price: *price,
                served,
            };
            of.iter().map(ware).collect::<Vec<_>>()
        };
        let offered = self
            .offered
            .iter()
            .map(|item| Deed::new(DeedKind::Offer, item, 0, ""));
        let priced = self
            .priced
            .iter()
            .map(|item| Deed::new(DeedKind::Request, item, self.shelf[item], ""));
        let wishes = &config.stories().wishes;
        Circumstances {
            config,
            here: &here,
            villager: &self.villager.name,
            living: super::super::super::visits::occupation(config, &self.villager.id),
            home: "home",
            inside: self.place == Where::Inside,
            earlier: &earlier,
            wares: [wares(&self.menu, true), wares(&self.shelf, false)].concat(),
            asked_for_wares: self.asks_for_wares,
            served: self.served.clone(),
            bag: self.bag.clone(),
            coins: 40,
            before: &offered.chain(priced).collect::<Vec<_>>(),
            offered: self.offered.is_some(),
            wish: self
                .decide
                .as_ref()
                .map(|id| wishes.iter().find(|wish| wish.id == *id).unwrap()),
        }
        .moment(text)
        .unwrap()
    }
}

/// Every sentence with its moment, by the name under which its answers are kept.
fn all<'a>(
    config: &'a Registry,
    set: &'a Sentences,
) -> impl Iterator<Item = (String, &'a Setting, &'a Sentence, Moment)> {
    set.moments.iter().flat_map(move |setting| {
        setting.sentences.iter().map(move |sentence| {
            let name = format!("{}: {}", setting.id, sentence.say);
            let moment = setting.moment(config, &sentence.say);
            (name, setting, sentence, moment)
        })
    })
}

/// The answers of one sentence as they were recorded, for the questions that are asked today.
fn given(moment: &Moment, recorded: &BTreeMap<String, BTreeMap<String, u8>>) -> Answers {
    let answer = |(id, question): (&String, &crate::ai::decisions::Question)| {
        let Some(likely) = recorded.get(id) else {
            // Sure to be a no, or a question about something that did not exist yet.
            return (id.clone(), None);
        };
        let best = likely.iter().max_by_key(|(_, percent)| **percent).unwrap();
        let percent = |label: &String| f64::from(likely.get(label).copied().unwrap_or(0)) / 100.0;
        let labels = question.criteria.keys();
        let answer = Answer {
            choice: best.0.clone(),
            probabilities: labels
                .map(|label| (label.clone(), percent(label)))
                .collect(),
            confidence: f64::from(*best.1) / 100.0,
        };
        (id.clone(), Some(answer))
    };
    moment.questions.iter().map(answer).collect()
}

/// How sure an answer has to be is not a part of the question, and can be tried out on the same answers.
fn asked_with(config: &Registry, renamed: &BTreeMap<String, String>) -> String {
    use sha2::{Digest, Sha256};
    let mut hearing = serde_json::to_value(&config.conversation_prompt().hearing).unwrap();
    hearing.as_object_mut().unwrap().remove("enough");
    for (place, before) in renamed {
        *hearing.pointer_mut(place).unwrap() = before.as_str().into();
    }
    format!("{:x}", Sha256::digest(hearing.to_string().as_bytes()))
}

/// What is right about a sentence, and what is not.
fn judge(setting: &Setting, sentence: &Sentence, heard: &Heard, said: &str) -> Vec<String> {
    let mut wrong = Vec::new();
    let mut does = sentence.does.clone();
    does.sort();
    let done = notation(heard);
    if done != does {
        wrong.push(format!("does {done:?} and not {does:?}"));
    }
    // Whoever does something is told about that first, so that the rest counts only without it.
    let turn = sentence.turn.as_deref().unwrap_or(label::ANSWERS);
    if (does.is_empty() || sentence.turn.is_some()) && said != turn {
        wrong.push(format!("{said} and not {turn}"));
    }
    let choice = heard.decided.as_ref().map(|decided| &decided.option);
    if setting.decide.is_some() && choice != sentence.choice.as_ref() {
        wrong.push(format!("decides {choice:?} and not {:?}", sentence.choice));
    }
    wrong
}

/// Real answers of the model to real questions of the app, and what the app makes of them. The newest version is
/// hardly ever wrong; the first one, which every server carries, a little more often.
#[test]
fn what_learners_say_is_heard_in_whatever_words_and_languages() {
    let config = Registry::bundled().unwrap();
    let set = sentences();
    let recording: Recording =
        serde_json::from_slice(&std::fs::read(file("sentences.answers.json")).unwrap()).unwrap();
    assert_eq!(
        recording.questions,
        asked_with(&config, &recording.renamed),
        "The questions of hearing.yaml have changed since these answers were recorded. Record them again; \
         see tools/test-fixtures/village-talks/README.md."
    );
    for (model, allowed) in [(MODELS[0], 4), (MODELS[1], 12)] {
        let recorded = &recording.models[model];
        let mut wrong = Vec::new();
        let mut clear = 0;
        for (name, setting, sentence, moment) in all(&config, &set) {
            let answers = recorded
                .answers
                .get(&name)
                .unwrap_or_else(|| panic!("nobody has recorded “{name}”"));
            let answers = given(&moment, answers);
            let heard = moment.hear(&answers, &recorded.actual);
            for deed in &heard.deeds {
                assert!(
                    sentence.say.contains(&deed.words),
                    "{name}: “{}”",
                    deed.words
                );
            }
            if sentence.hard {
                continue;
            }
            clear += 1;
            let said = answers["turn"]
                .as_ref()
                .map_or("", |turn| turn.choice.as_str());
            let failures = judge(setting, sentence, &heard, said);
            if !failures.is_empty() {
                wrong.push(format!("{name}: {}", failures.join("; ")));
            }
        }
        assert!(clear >= 190, "only {clear} sentences");
        assert!(
            wrong.len() <= allowed,
            "{model} is wrong about {} of {clear}:\n{}",
            wrong.len(),
            wrong.join("\n")
        );
    }
}

/// Asks both versions about every sentence, and writes down what they answer. Other sentences can stand in
/// the file that SKELLY_SENTENCES names, such as what somebody has really said, which is nobody else's
/// business. Their answers are put next to it. With SKELLY_MOMENTS, only the moments are tried whose names
/// begin like one of those, and nothing is written.
#[tokio::test]
#[ignore = "asks the local server, which costs about three cents"]
async fn records_what_is_heard_in_the_sentences() {
    let config = Registry::bundled().unwrap();
    let path =
        std::env::var_os("SKELLY_SENTENCES").map_or_else(|| file("sentences.yaml"), Into::into);
    let set = read(&path);
    let only = std::env::var("SKELLY_MOMENTS").ok();
    let wanted = |name: &str| {
        only.as_ref()
            .is_none_or(|only| only.split(',').any(|start| name.starts_with(start)))
    };
    let asked: Vec<_> = all(&config, &set)
        .filter(|(name, ..)| wanted(name))
        .collect();
    let mut models = BTreeMap::new();
    for model in MODELS {
        let requests: Vec<_> = asked
            .iter()
            .map(|(_, _, _, moment)| request(model, &moment.scene, &moment.questions).unwrap())
            .collect();
        let came_back = crate::application::local_ai::decide(&requests).await;
        let mut actual = String::new();
        let mut recorded = BTreeMap::new();
        let (mut wrong, mut input) = (Vec::new(), 0);
        for ((name, setting, sentence, moment), answer) in asked.iter().zip(came_back) {
            let completion = answer.unwrap_or_else(|error| panic!("{name}: {error:?}"));
            let raw = serde_json::from_str(&completion.text).unwrap();
            let answers = crate::ai::decisions::answers(&raw, &moment.questions).unwrap();
            actual.clone_from(&completion.actual_model);
            input += completion.input_tokens.unwrap_or(0);
            let mut likely = BTreeMap::new();
            for (id, answer) in &answers {
                let Some(answer) = answer else { continue };
                let percent = |(label, p): (&String, &f64)| {
                    let percent = (p * 100.0).round() as u8;
                    (percent > 0).then(|| (label.clone(), percent))
                };
                let of: BTreeMap<_, _> = answer.probabilities.iter().filter_map(percent).collect();
                let sure = of.len() == 1 && of.contains_key(label::NO);
                if !sure {
                    likely.insert(id.clone(), of);
                }
            }
            let heard = moment.hear(&given(moment, &likely), &actual);
            let said = answers["turn"]
                .as_ref()
                .map_or("", |turn| turn.choice.as_str());
            let failures = judge(setting, sentence, &heard, said);
            if !failures.is_empty() {
                let hard = if sentence.hard { " (hard)" } else { "" };
                wrong.push(format!("  {name}{hard}: {}", failures.join("; ")));
            }
            recorded.insert(name.clone(), likely);
        }
        println!(
            "{actual}: {} of {} not as they should be, {} tokens each\n{}",
            wrong.len(),
            asked.len(),
            input / i32::try_from(asked.len()).unwrap(),
            wrong.join("\n")
        );
        models.insert(
            model.to_owned(),
            Recorded {
                actual,
                answers: recorded,
            },
        );
    }
    if only.is_some() {
        return;
    }
    let renamed = BTreeMap::new();
    let recording = Recording {
        questions: asked_with(&config, &renamed),
        renamed,
        models,
    };
    // One line for each sentence, so that a change can be read.
    let text = serde_json::to_string(&recording).unwrap();
    let text = text.replace("}},\"", "}},\n\"");
    std::fs::write(path.with_extension("answers.json"), text + "\n").unwrap();
}

/// One of these moments, with something else said in it.
pub(super) fn moment(id: &str, text: &str) -> Moment {
    let set = sentences();
    let setting = set.moments.iter().find(|setting| setting.id == id).unwrap();
    setting.moment(&Registry::bundled().unwrap(), text)
}
