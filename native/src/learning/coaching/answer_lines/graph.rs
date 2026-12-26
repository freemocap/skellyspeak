//! The graphs that write lines to answer with, one for each kind. They have a run of their own, begun
//! when somebody wants the lines, and the reply they belong to goes on without them.
use super::{
    AnswerLines,
    asked::{Asked, Check},
    made,
};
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

pub type Provider = Arc<
    dyn Fn(InvocationContext) -> Pin<Box<dyn Future<Output = graph::Result<Completion>> + Send>>
        + Send
        + Sync,
>;

/// Where the lines come out, of either graph.
pub(crate) const PORT: &str = "lines";
/// The transport of the decision model is captured beside that of the writer, under these names.
const CHECKING: &str = "checking_";
/// What the longest lines need, with all their pieces in two writings.
pub(crate) const OUTPUT_TOKENS: i32 = 6_000;

/// The step that has the lines in the end. A request goes by this name.
pub(crate) fn operation(lines: AnswerLines) -> Contract {
    Contract::new(
        match lines {
            AnswerLines::Pick => "conversation.judge-lines-to-pick",
            AnswerLines::Build => "conversation.write-lines-to-build",
        },
        1,
    )
}
/// Writes the lines to pick from, before anybody has judged them.
fn writing() -> Contract {
    Contract::new("conversation.write-lines-to-pick", 1)
}
/// Which kind of lines a step works on, if it is one of these.
pub(crate) fn kind(step: &Contract) -> Option<AnswerLines> {
    if *step == writing() {
        return Some(AnswerLines::Pick);
    }
    AnswerLines::ALL
        .into_iter()
        .find(|lines| operation(*lines) == *step)
}

fn result(lines: AnswerLines) -> Contract {
    Contract::new(
        match lines {
            AnswerLines::Pick => "conversation.lines-to-pick",
            AnswerLines::Build => "conversation.lines-to-build",
        },
        1,
    )
}
fn drafted_contract() -> Contract {
    Contract::new("conversation.drafted-lines-to-pick", 1)
}
fn asked_contract() -> Contract {
    Contract::new("conversation.asked-lines", 1)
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

/// One step, as it is sent: either the writing of lines, or the judging of lines that were written.
#[derive(Clone)]
pub(crate) struct Request {
    lines: AnswerLines,
    pub source: SourceText,
    asked: Asked,
    drafted: Option<Vec<made::Drafted>>,
    pub target: ResolvedTarget,
    install_id: String,
    temperature: f64,
}

impl Request {
    /// The form of the answer; a decision model has one of its own.
    pub fn schema(&self) -> Option<serde_json::Value> {
        self.drafted
            .is_none()
            .then(|| self.asked.schema(self.lines))
    }

    /// What the decision model is asked, for the step that judges.
    fn questions(&self) -> Option<(&Check, decisions::Questions)> {
        let drafted = self.drafted.as_ref()?;
        let lines = drafted.iter().map(|line| line.text.as_str());
        Some((self.asked.check.as_ref()?, self.asked.questions(lines)?))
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
        let (messages, payload) = match self.questions() {
            Some((check, questions)) => {
                let state = serde_json::json!({
                    "setting": check.setting,
                    "earlier": check.earlier,
                    "said_to_the_learner": self.source.text,
                });
                // None of this is sent as messages. It is what must not turn up in a report about a failure.
                let private = check
                    .earlier
                    .iter()
                    .chain([&self.source.text])
                    .map(|text| message("user", text))
                    .collect();
                let body = decisions::request(&self.target.model, &state, &questions)?;
                let versions = &decisions::MODELS;
                (private, Some(decisions::Payload { body, versions }))
            }
            None => (
                vec![
                    message("system", &self.asked.instructions),
                    message("user", &self.asked.moment),
                ],
                None,
            ),
        };
        Ok(TextRequest {
            decisions: payload,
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

    /// What comes of the answer, by the name it goes on under.
    fn settle(&self, completion: &Completion) -> crate::model::Result<Values> {
        let bound =
            |value: serde_json::Value| serde_json::json!({"source": self.source, "value": value});
        Ok(match (self.lines, &self.drafted, self.questions()) {
            (AnswerLines::Build, ..) => {
                let made = made::pieces(completion, &self.asked, &self.source.id)?;
                Values::from([(PORT.into(), bound(serde_json::to_value(made)?))])
            }
            (AnswerLines::Pick, Some(drafted), Some((check, questions))) => {
                let raw = serde_json::from_str(&completion.text)?;
                let answers = decisions::answers(&raw, &questions)?;
                let made = made::judged(drafted.clone(), &answers, check.enough, &self.source.id)?;
                Values::from([(PORT.into(), bound(serde_json::to_value(made)?))])
            }
            (AnswerLines::Pick, ..) => {
                let made = made::drafted(completion, &self.source.text)?;
                Values::from([("drafted".into(), serde_json::to_value(made)?)])
            }
        })
    }

    /// Everything somebody has said or written, for a report that must not contain it.
    fn private<'a>(&'a self, completion: &'a Completion) -> Vec<&'a str> {
        let drafted = self.drafted.iter().flatten().map(|line| line.text.as_str());
        [
            self.source.text.as_str(),
            &self.asked.moment,
            &completion.text,
        ]
        .into_iter()
        .chain(drafted)
        .collect()
    }
}

/// What a step was given, as it is kept with its run.
pub(crate) fn decode(step: &Contract, values: &Values) -> graph::Result<Request> {
    let lines = kind(step).ok_or_else(|| fault("operation"))?;
    let transport = graph_text::decode(values)?;
    let judging = lines == AnswerLines::Pick && *step != writing();
    let request = Request {
        lines,
        source: read(values, "source")?,
        asked: read(values, "asked")?,
        drafted: judging.then(|| read(values, "drafted")).transpose()?,
        target: transport.target,
        install_id: transport.install_id,
        temperature: transport.temperature,
    };
    if request.source.id.is_empty()
        || request.source.text.trim().is_empty()
        || (lines == AnswerLines::Pick) != request.asked.check.is_some()
    {
        return Err(fault("source"));
    }
    request
        .text_request(String::new(), String::new())
        .map_err(|_| fault("asked"))?;
    Ok(request)
}

/// The inputs of the graph that writes these lines for this message.
pub(crate) fn capture(
    lines: AnswerLines,
    source: &SourceText,
    asked: &Asked,
    target: &ResolvedTarget,
    install: &str,
) -> graph::Result<Values> {
    let temperature = crate::ai::connections::model_routing::TASK_TEMPERATURE;
    let mut values = graph_text::capture(target, install, temperature)?;
    if lines == AnswerLines::Pick {
        let mut judge = target.clone();
        judge.model = decisions::MODELS[0].into();
        values.extend(
            graph_text::capture(&judge, install, temperature)?
                .into_iter()
                .map(|(name, value)| (format!("{CHECKING}{name}"), value)),
        );
    }
    values.insert("source".into(), serde_json::json!(source));
    values.insert(
        "asked".into(),
        serde_json::to_value(asked).map_err(|_| fault("asked"))?,
    );
    let first = match lines {
        AnswerLines::Pick => writing(),
        AnswerLines::Build => operation(lines),
    };
    decode(&first, &values)?;
    Ok(values)
}

/// The ports of one step.
fn inputs(judging: bool) -> Ports {
    let mut ports = graph_text::inputs();
    ports.insert("source".into(), required(source_graph::contract()));
    ports.insert("asked".into(), required(asked_contract()));
    if judging {
        ports.insert("drafted".into(), required(drafted_contract()));
    }
    ports
}

fn register(
    registry: &mut Registry,
    step: Contract,
    output: (&str, Contract),
    judging: bool,
    provider: Provider,
) -> graph::Result<()> {
    let contract = step.clone();
    registry.register(
        Operation {
            implementation: format!("learning/coaching/answer-lines/{}/1", step.name),
            contract: step,
            inputs: inputs(judging),
            outputs: BTreeMap::from([(output.0.into(), required(output.1))]),
            resource: Resource::Provider,
            reuse: Reuse::Exact,
        },
        Arc::new(move |invocation, values| {
            let (provider, contract) = (provider.clone(), contract.clone());
            Box::pin(async move {
                let request = decode(&contract, &values)?;
                let completion = provider(invocation.clone()).await?;
                request.settle(&completion).map_err(|error| {
                    let private = request.private(&completion);
                    invocation
                        .observe(graph_evidence::failure(
                            &error,
                            &request.target.model,
                            &private,
                        ))
                        .err()
                        .unwrap_or_else(|| fault("response"))
                })
            })
        }),
    )
}

pub(crate) fn compile(lines: AnswerLines, provider: Provider) -> graph::Result<Executable> {
    let mut registry = Registry::default();
    graph_text::register_types(&mut registry)?;
    source_graph::register(&mut registry)?;
    types(&mut registry)?;
    let output = |node: &str, port: &str| Source::Output {
        node: node.into(),
        port: port.into(),
    };
    let mut ports = inputs(false);
    let own = |ports: Ports| -> BTreeMap<String, Source> {
        let bound = |name: String| (name.clone(), Source::Input(name));
        ports.into_keys().map(bound).collect()
    };
    let node = |step: Contract, inputs: BTreeMap<String, Source>| Node {
        operation: step,
        inputs,
        after: vec![],
        guard: None,
        activation: Activation::Automatic,
    };
    let mut nodes = BTreeMap::new();
    let last = match lines {
        AnswerLines::Pick => {
            let drafted = ("drafted", drafted_contract());
            register(&mut registry, writing(), drafted, false, provider.clone())?;
            let judged = (PORT, result(lines));
            register(&mut registry, operation(lines), judged, true, provider)?;
            nodes.insert("write".into(), node(writing(), own(inputs(false))));
            let mut judging = own(inputs(false));
            for (name, port) in graph_text::inputs() {
                let checking = format!("{CHECKING}{name}");
                judging.insert(name, Source::Input(checking.clone()));
                ports.insert(checking, port);
            }
            judging.insert("drafted".into(), output("write", "drafted"));
            nodes.insert("judge".into(), node(operation(lines), judging));
            "judge"
        }
        AnswerLines::Build => {
            let written = (PORT, result(lines));
            register(&mut registry, operation(lines), written, false, provider)?;
            nodes.insert("write".into(), node(operation(lines), own(inputs(false))));
            "write"
        }
    };
    registry.compile(Definition {
        contract: Contract::new(
            match lines {
                AnswerLines::Pick => "conversation.answer-by-picking",
                AnswerLines::Build => "conversation.answer-by-building",
            },
            1,
        ),
        inputs: ports,
        outputs: BTreeMap::from([(PORT.into(), required(result(lines)))]),
        nodes,
        results: BTreeMap::from([(PORT.into(), output(last, PORT))]),
        compositions: BTreeMap::new(),
    })
}

fn types(registry: &mut Registry) -> graph::Result<()> {
    fn record<const N: usize>(fields: [(&str, Shape); N]) -> Shape {
        Shape::Record(fields.map(|(name, shape)| (name.into(), shape)).into())
    }
    let list = |shape: Shape| Shape::List(Box::new(shape));
    let maybe = |shape: Shape| Shape::Nullable(Box::new(shape));
    let (text, yes) = (|| Shape::Text, || Shape::Boolean);
    let latin = || maybe(text());
    registry.define_type(
        asked_contract(),
        record([
            ("instructions", text()),
            ("moment", text()),
            ("explanation", text()),
            ("romanized", yes()),
            ("spaced", yes()),
            (
                "check",
                maybe(record([
                    ("setting", text()),
                    ("earlier", list(text())),
                    ("instructions", text()),
                    ("criteria", Shape::Map(Box::new(text()))),
                    (
                        "enough",
                        record([
                            ("answers", Shape::Number),
                            ("answers_after_all", Shape::Number),
                        ]),
                    ),
                ])),
            ),
        ]),
    )?;
    registry.define_type(
        drafted_contract(),
        list(record([
            ("text", text()),
            ("romanized", latin()),
            ("meaning", text()),
            ("instead", maybe(text())),
        ])),
    )?;
    let bound = |value: Shape| record([("source", source_graph::shape()), ("value", value)]);
    registry.define_type(
        result(AnswerLines::Pick),
        bound(record([(
            "lines",
            list(record([
                ("text", text()),
                ("romanized", latin()),
                ("meaning", text()),
                ("answers", yes()),
                ("instead", maybe(text())),
            ])),
        )])),
    )?;
    let form = || {
        record([
            ("text", text()),
            ("romanized", latin()),
            ("meaning", text()),
        ])
    };
    registry.define_type(
        result(AnswerLines::Build),
        bound(record([
            ("spaced", yes()),
            (
                "lines",
                list(record([
                    ("text", text()),
                    ("romanized", latin()),
                    ("meaning", text()),
                    (
                        "pieces",
                        list(record([
                            ("text", text()),
                            ("romanized", latin()),
                            ("meaning", text()),
                            ("glued", yes()),
                            ("others", list(form())),
                        ])),
                    ),
                ])),
            ),
        ])),
    )
}
