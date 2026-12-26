//! The graphs that write something to answer with, one for each way. They have a run of their own, begun
//! when somebody wants it, and the reply it belongs to goes on without them.
mod types;

use super::{AnswerLines, picks, words};
use crate::ai::{
    connections::access::ResolvedTarget,
    decisions,
    graph::{self, *},
    transport::{
        graph_evidence, graph_text,
        provider::{Completion, PromptMessage},
        text_request::TextRequest,
    },
};
use crate::language::source_graph::{self, SourceText};
use serde::de::DeserializeOwned;
use std::{collections::BTreeMap, future::Future, pin::Pin, sync::Arc};
use words::Part;

pub type Provider = Arc<
    dyn Fn(InvocationContext) -> Pin<Box<dyn Future<Output = graph::Result<Completion>> + Send>>
        + Send
        + Sync,
>;

/// The transport of the decision model is captured beside that of the writer, under these names.
const CHECKING: &str = "checking_";
/// What the longest answer needs: a dozen forms of three verbs at three times, in two writings.
pub(crate) const OUTPUT_TOKENS: i32 = 6_000;

/// What one node does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Step {
    /// Writes the lines to pick from, before anybody has judged them.
    WritePicks,
    /// Has a decision model say what each of them does.
    JudgePicks,
    /// Chooses the words to build with.
    ChooseWords,
    /// Gives the forms of some of them.
    TurnWords,
}

impl Step {
    const ALL: [Self; 4] = [
        Self::WritePicks,
        Self::JudgePicks,
        Self::ChooseWords,
        Self::TurnWords,
    ];

    /// The step that has everything in the end. A request goes by its name.
    pub fn last(lines: AnswerLines) -> Self {
        match lines {
            AnswerLines::Pick => Self::JudgePicks,
            AnswerLines::Build => Self::TurnWords,
        }
    }

    pub fn of(operation: &Contract) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|step| step.contract() == *operation)
    }

    pub fn lines(self) -> AnswerLines {
        match self {
            Self::WritePicks | Self::JudgePicks => AnswerLines::Pick,
            Self::ChooseWords | Self::TurnWords => AnswerLines::Build,
        }
    }

    pub fn contract(self) -> Contract {
        Contract::new(
            match self {
                Self::WritePicks => "conversation.write-lines-to-pick",
                Self::JudgePicks => "conversation.judge-lines-to-pick",
                Self::ChooseWords => "conversation.choose-words-to-build",
                Self::TurnWords => "conversation.turn-words-to-build",
            },
            1,
        )
    }

    /// Where its result comes out.
    pub fn port(self) -> &'static str {
        match self {
            Self::WritePicks => "drafted",
            Self::JudgePicks => "lines",
            Self::ChooseWords => "words",
            Self::TurnWords => "forms",
        }
    }

    fn result(self) -> Contract {
        Contract::new(
            match self {
                Self::WritePicks => "conversation.drafted-lines-to-pick",
                Self::JudgePicks => "conversation.lines-to-pick",
                Self::ChooseWords => "conversation.words-to-build",
                Self::TurnWords => "conversation.forms-of-words",
            },
            1,
        )
    }

    fn asked(self) -> Contract {
        types::asked(self.lines())
    }

    /// What it needs besides the transport, the message and what was asked.
    fn needs(self) -> Vec<(&'static str, Contract)> {
        match self {
            Self::WritePicks | Self::ChooseWords => vec![],
            Self::JudgePicks => vec![(Self::WritePicks.port(), Self::WritePicks.result())],
            Self::TurnWords => vec![
                (Self::ChooseWords.port(), Self::ChooseWords.result()),
                ("part", types::part()),
            ],
        }
    }

    fn inputs(self) -> Ports {
        let mut ports = graph_text::inputs();
        ports.insert("source".into(), required(source_graph::contract()));
        ports.insert("asked".into(), required(self.asked()));
        let needs = self.needs().into_iter();
        ports.extend(needs.map(|(name, contract)| (name.into(), required(contract))));
        ports
    }
}

fn fault(path: &str) -> Fault {
    Fault {
        code: "answer_lines_invalid".into(),
        path: path.into(),
    }
}
fn required(contract: Contract) -> Port {
    Port {
        contract,
        optional: false,
    }
}
fn read<T: DeserializeOwned>(values: &Values, name: &str) -> graph::Result<T> {
    let value = values.get(name).ok_or_else(|| fault(name))?;
    serde_json::from_value(value.clone()).map_err(|_| fault(name))
}

/// What a step works on.
#[derive(Clone)]
enum Task {
    WritePicks(picks::Asked),
    JudgePicks(picks::Asked, Vec<picks::made::Drafted>),
    ChooseWords(words::Asked),
    TurnWords(words::Asked, words::WordsToBuild, Part),
}

/// One step, as it is sent.
#[derive(Clone)]
pub(crate) struct Request {
    task: Task,
    pub source: SourceText,
    pub target: ResolvedTarget,
    install_id: String,
    temperature: f64,
}

impl Request {
    /// The form of the answer; a decision model has one of its own.
    pub fn schema(&self) -> Option<serde_json::Value> {
        match &self.task {
            Task::WritePicks(asked) => Some(asked.schema()),
            Task::JudgePicks(..) => None,
            Task::ChooseWords(asked) => Some(asked.schema()),
            Task::TurnWords(_, _, part) => Some(words::Asked::forms(*part)),
        }
    }

    pub fn text_request(
        &self,
        attempt: String,
        operation: String,
    ) -> crate::model::Result<TextRequest> {
        let message = |role: &str, content: &str| PromptMessage {
            role: role.into(),
            content: content.to_owned(),
        };
        let written = |instructions: &str, about: &str| {
            vec![message("system", instructions), message("user", about)]
        };
        let mut decisions = None;
        let messages = match &self.task {
            Task::WritePicks(asked) => written(&asked.instructions, &asked.moment),
            Task::ChooseWords(asked) => written(&asked.words, &asked.moment),
            Task::TurnWords(asked, words, part) => {
                let [instructions, given] = asked.turning(*part, words);
                written(&instructions, &given)
            }
            Task::JudgePicks(asked, drafted) => {
                let check = &asked.check;
                let state = serde_json::json!({
                    "setting": check.setting,
                    "earlier": check.earlier,
                    "said_to_the_learner": self.source.text,
                });
                let questions = asked.questions(drafted.iter().map(|line| line.text.as_str()));
                decisions = Some(decisions::Payload {
                    body: decisions::request(&self.target.model, &state, &questions)?,
                    versions: &decisions::MODELS,
                });
                // None of this is sent as messages. It is what must not turn up in a report about a failure.
                let known = check.earlier.iter().chain([&self.source.text]);
                known.map(|text| message("user", text)).collect()
            }
        };
        Ok(TextRequest {
            decisions,
            temperature: self.temperature,
            credential: self.target.credential.clone().unwrap_or_default(),
            model: self.target.model.clone(),
            route: self.target.route,
            target: self.target.clone(),
            install_id: self.install_id.clone(),
            attempt,
            operation,
            messages,
        })
    }

    /// What comes of the answer.
    fn settle(&self, completion: &Completion) -> crate::model::Result<serde_json::Value> {
        let bound =
            |value: serde_json::Value| serde_json::json!({"source": self.source, "value": value});
        Ok(match &self.task {
            Task::WritePicks(_) => {
                serde_json::to_value(picks::made::drafted(completion, &self.source.text)?)?
            }
            Task::JudgePicks(asked, drafted) => {
                let raw = serde_json::from_str(&completion.text)?;
                let questions = asked.questions(drafted.iter().map(|line| line.text.as_str()));
                let answers = decisions::answers(&raw, &questions)?;
                let enough = asked.check.enough;
                let made = picks::made::judged(drafted.clone(), &answers, enough, &self.source.id)?;
                bound(serde_json::to_value(made)?)
            }
            Task::ChooseWords(asked) => bound(serde_json::to_value(words::made::chosen(
                completion, asked,
            )?)?),
            Task::TurnWords(asked, words, part) => {
                let turned = words::made::turned(completion, asked, words, *part)?;
                bound(serde_json::to_value(turned)?)
            }
        })
    }

    /// Everything somebody has said or written, for a report that must not contain it.
    fn private<'a>(&'a self, completion: &'a Completion) -> Vec<&'a str> {
        let mut private = vec![self.source.text.as_str(), &completion.text];
        match &self.task {
            Task::WritePicks(asked) => private.push(&asked.moment),
            Task::JudgePicks(asked, drafted) => {
                private.push(&asked.moment);
                private.extend(drafted.iter().map(|line| line.text.as_str()));
            }
            Task::ChooseWords(asked) => private.push(&asked.moment),
            Task::TurnWords(asked, words, _) => {
                private.push(&asked.moment);
                private.extend(words.ideas.iter().map(|idea| idea.text.as_str()));
            }
        }
        private
    }
}

/// What a step was given, as it is kept with its run.
pub(crate) fn decode(operation: &Contract, values: &Values) -> graph::Result<Request> {
    let step = Step::of(operation).ok_or_else(|| fault("operation"))?;
    let transport = graph_text::decode(values)?;
    let source: SourceText = read(values, "source")?;
    let request = Request {
        task: match step {
            Step::WritePicks => Task::WritePicks(read(values, "asked")?),
            Step::JudgePicks => Task::JudgePicks(
                read(values, "asked")?,
                read(values, Step::WritePicks.port())?,
            ),
            Step::ChooseWords => Task::ChooseWords(read(values, "asked")?),
            Step::TurnWords => {
                #[derive(serde::Deserialize)]
                #[serde(deny_unknown_fields)]
                struct Bound {
                    source: SourceText,
                    value: words::WordsToBuild,
                }
                let chosen: Bound = read(values, Step::ChooseWords.port())?;
                if chosen.source != source {
                    return Err(fault("source"));
                }
                Task::TurnWords(read(values, "asked")?, chosen.value, read(values, "part")?)
            }
        },
        source,
        target: transport.target,
        install_id: transport.install_id,
        temperature: transport.temperature,
    };
    if request.source.id.is_empty() || request.source.text.trim().is_empty() {
        return Err(fault("source"));
    }
    request
        .text_request(String::new(), String::new())
        .map_err(|_| fault("asked"))?;
    Ok(request)
}

/// What somebody answers with, asked for one message.
pub(crate) enum Wanted {
    Picks(picks::Asked),
    Words(words::Asked),
}

/// The inputs of the graph that writes it.
pub(crate) fn capture(
    wanted: &Wanted,
    source: &SourceText,
    target: &ResolvedTarget,
    install: &str,
) -> graph::Result<Values> {
    let temperature = crate::ai::connections::model_routing::TASK_TEMPERATURE;
    let mut values = graph_text::capture(target, install, temperature)?;
    values.insert("source".into(), serde_json::json!(source));
    let (first, asked) = match wanted {
        Wanted::Picks(asked) => {
            let mut judge = target.clone();
            judge.model = decisions::MODELS[0].into();
            let judge = graph_text::capture(&judge, install, temperature)?.into_iter();
            values.extend(judge.map(|(name, value)| (format!("{CHECKING}{name}"), value)));
            (Step::WritePicks, serde_json::to_value(asked))
        }
        Wanted::Words(asked) => (Step::ChooseWords, serde_json::to_value(asked)),
    };
    values.insert("asked".into(), asked.map_err(|_| fault("asked"))?);
    decode(&first.contract(), &values)?;
    Ok(values)
}

fn register(registry: &mut Registry, step: Step, provider: Provider) -> graph::Result<()> {
    let contract = step.contract();
    registry.register(
        Operation {
            implementation: format!("learning/coaching/answer-lines/{}/1", contract.name),
            contract,
            inputs: step.inputs(),
            outputs: BTreeMap::from([(step.port().into(), required(step.result()))]),
            resource: Resource::Provider,
            reuse: Reuse::Exact,
        },
        Arc::new(move |invocation, values| {
            let provider = provider.clone();
            Box::pin(async move {
                let request = decode(&step.contract(), &values)?;
                let completion = provider(invocation.clone()).await?;
                let made = request.settle(&completion).map_err(|error| {
                    let private = request.private(&completion);
                    invocation
                        .observe(graph_evidence::failure(
                            &error,
                            &request.target.model,
                            &private,
                        ))
                        .err()
                        .unwrap_or_else(|| fault("response"))
                })?;
                Ok(Values::from([(step.port().into(), made)]))
            })
        }),
    )
}

/// A step that begins by itself, with everything it does not get from another one coming from the graph's own
/// inputs.
fn node(step: Step, given: impl IntoIterator<Item = (String, Source)>) -> Node {
    let mut inputs: BTreeMap<_, _> = step
        .inputs()
        .into_keys()
        .map(|name| (name.clone(), Source::Input(name)))
        .collect();
    inputs.extend(given);
    Node {
        operation: step.contract(),
        inputs,
        after: vec![],
        guard: None,
        activation: Activation::Automatic,
    }
}

/// What another step has made.
fn from(node: &str, step: Step) -> (String, Source) {
    let port = step.port().to_owned();
    let source = Source::Output {
        node: node.into(),
        port: port.clone(),
    };
    (port, source)
}

pub(crate) fn compile(lines: AnswerLines, provider: Provider) -> graph::Result<Executable> {
    let mut registry = Registry::default();
    graph_text::register_types(&mut registry)?;
    source_graph::register(&mut registry)?;
    types::register(&mut registry)?;
    let steps = Step::ALL.into_iter().filter(|step| step.lines() == lines);
    for step in steps {
        register(&mut registry, step, provider.clone())?;
    }
    let (name, first, mut ports) = match lines {
        AnswerLines::Pick => (
            "conversation.answer-by-picking",
            Step::WritePicks,
            graph_text::inputs()
                .into_iter()
                .map(|(name, port)| (format!("{CHECKING}{name}"), port))
                .collect(),
        ),
        AnswerLines::Build => (
            "conversation.answer-by-building",
            Step::ChooseWords,
            Ports::new(),
        ),
    };
    ports.extend(first.inputs());
    let mut nodes = BTreeMap::new();
    let (node_of, result) = match lines {
        AnswerLines::Pick => {
            nodes.insert("write".into(), node(Step::WritePicks, []));
            let checking = graph_text::inputs().into_keys().map(|name| {
                let checking = Source::Input(format!("{CHECKING}{name}"));
                (name, checking)
            });
            let judging = checking.chain([from("write", Step::WritePicks)]);
            nodes.insert("judge".into(), node(Step::JudgePicks, judging));
            ("judge", Step::JudgePicks)
        }
        AnswerLines::Build => {
            nodes.insert("choose".into(), node(Step::ChooseWords, []));
            for part in Part::ALL {
                let named = serde_json::to_value(part).map_err(|_| fault("part"))?;
                let name = format!("turn-{}", named.as_str().unwrap_or_default());
                let which = Source::Constant {
                    contract: types::part(),
                    value: named,
                };
                let turning = [from("choose", Step::ChooseWords), ("part".into(), which)];
                nodes.insert(name, node(Step::TurnWords, turning));
            }
            ("choose", Step::ChooseWords)
        }
    };
    let (port, made) = from(node_of, result);
    registry.compile(Definition {
        contract: Contract::new(name, 1),
        inputs: ports,
        outputs: BTreeMap::from([(port.clone(), required(result.result()))]),
        nodes,
        results: BTreeMap::from([(port, made)]),
        compositions: BTreeMap::new(),
    })
}
