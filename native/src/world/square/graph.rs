//! The graph that writes some lines of a round and has them read by somebody who does not know who is meant.
use super::lines::{Asked, Read};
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
use serde::de::DeserializeOwned;
use std::{collections::BTreeMap, future::Future, pin::Pin, sync::Arc};

pub(crate) type Provider = Arc<
    dyn Fn(InvocationContext) -> Pin<Box<dyn Future<Output = graph::Result<Completion>> + Send>>
        + Send
        + Sync,
>;

/// The transport of the model that reads is captured beside that of the writer, under these names.
const READING: &str = "reading_";
/// The writer only puts into words what it is given. With more freedom it makes more mistakes and no better lines.
const TEMPERATURE: f64 = 0.2;
/// Four lines of the longest kind in a script that takes many tokens.
pub(crate) const OUTPUT_TOKENS: i32 = 2_000;
/// Where the results come out.
pub(super) const LINES: &str = "lines";
pub(super) const READ: &str = "read";

/// What one node does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Step {
    Write,
    Read,
}

impl Step {
    pub(super) const ALL: [Self; 2] = [Self::Write, Self::Read];

    pub fn of(operation: &Contract) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|step| step.contract() == *operation)
    }

    fn contract(self) -> Contract {
        Contract::new(
            match self {
                Self::Write => "square.write-lines",
                Self::Read => "square.read-lines",
            },
            1,
        )
    }

    /// What the node is called.
    pub(super) fn node(self) -> &'static str {
        match self {
            Self::Write => "write",
            Self::Read => "read",
        }
    }

    fn port(self) -> &'static str {
        match self {
            Self::Write => LINES,
            Self::Read => READ,
        }
    }

    fn result(self) -> Contract {
        Contract::new(
            match self {
                Self::Write => "square.written-lines",
                Self::Read => "square.read-in-lines",
            },
            1,
        )
    }

    fn inputs(self) -> Ports {
        let mut ports = graph_text::inputs();
        ports.insert("asked".into(), required(asked()));
        if self == Self::Read {
            ports.insert(LINES.into(), required(Self::Write.result()));
        }
        ports
    }
}

fn asked() -> Contract {
    Contract::new("square.asked-lines", 1)
}

fn fault(path: &str) -> Fault {
    Fault {
        code: "square_lines_invalid".into(),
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

/// One step, as it is sent.
#[derive(Clone)]
pub(crate) struct Request {
    asked: Asked,
    /// What was written, once it is to be read.
    lines: Option<Vec<Option<String>>>,
    target: ResolvedTarget,
    install_id: String,
    temperature: f64,
}

impl Request {
    /// The form of the answer. The model that reads has one of its own.
    pub fn schema(&self) -> Option<serde_json::Value> {
        self.lines.is_none().then(Asked::schema)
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
        let (decisions, messages) = match &self.lines {
            None => (
                None,
                vec![
                    message("system", &self.asked.instructions),
                    message("user", &self.asked.given()),
                ],
            ),
            Some(lines) => {
                let questions = self.asked.questions(lines);
                let body = decisions::request(&self.target.model, &self.asked.state(), &questions)?;
                let payload = decisions::Payload {
                    body,
                    versions: &decisions::MODELS,
                };
                // None of this is sent as messages. It is what must not turn up in a report about a failure.
                let said = lines.iter().flatten();
                (
                    Some(payload),
                    said.map(|line| message("user", line)).collect(),
                )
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
        let Some(lines) = &self.lines else {
            return Ok(serde_json::to_value(self.asked.written(completion)?)?);
        };
        let raw = serde_json::from_str(&completion.text)?;
        let answers = decisions::answers(&raw, &self.asked.questions(lines))?;
        let read: Vec<Read> = self.asked.read(lines, &answers);
        Ok(serde_json::to_value(read)?)
    }
}

/// What a step was given, as it is kept with its run.
pub(crate) fn decode(operation: &Contract, values: &Values) -> graph::Result<Request> {
    let step = Step::of(operation).ok_or_else(|| fault("operation"))?;
    let transport = graph_text::decode(values)?;
    let request = Request {
        asked: read(values, "asked")?,
        lines: match step {
            Step::Write => None,
            Step::Read => Some(read(values, LINES)?),
        },
        target: transport.target,
        install_id: transport.install_id,
        temperature: transport.temperature,
    };
    if request.asked.entries.is_empty() {
        return Err(fault("asked"));
    }
    request
        .text_request(String::new(), String::new())
        .map_err(|_| fault("asked"))?;
    Ok(request)
}

/// The inputs of the graph.
pub(crate) fn capture(
    asked: &Asked,
    target: &ResolvedTarget,
    install: &str,
) -> graph::Result<Values> {
    let mut values = graph_text::capture(target, install, TEMPERATURE)?;
    let mut reader = target.clone();
    reader.model = decisions::MODELS[0].into();
    let reader = graph_text::capture(&reader, install, TEMPERATURE)?;
    values.extend(
        reader
            .into_iter()
            .map(|(name, value)| (format!("{READING}{name}"), value)),
    );
    let asked = serde_json::to_value(asked).map_err(|_| fault("asked"))?;
    values.insert("asked".into(), asked);
    decode(&Step::Write.contract(), &values)?;
    Ok(values)
}

fn record<const N: usize>(fields: [(&str, Shape); N]) -> Shape {
    Shape::Record(fields.map(|(name, shape)| (name.into(), shape)).into())
}
fn list(shape: Shape) -> Shape {
    Shape::List(Box::new(shape))
}
fn map(shape: Shape) -> Shape {
    Shape::Map(Box::new(shape))
}

fn register(registry: &mut Registry, step: Step, provider: Provider) -> graph::Result<()> {
    let contract = step.contract();
    registry.register(
        Operation {
            implementation: format!("world/square/{}/1", contract.name),
            contract,
            inputs: step.inputs(),
            outputs: BTreeMap::from([(step.port().into(), required(step.result()))]),
            resource: Resource::Provider,
            reuse: Reuse::Fresh,
        },
        Arc::new(move |invocation, values| {
            let provider = provider.clone();
            Box::pin(async move {
                let request = decode(&step.contract(), &values)?;
                let completion = provider(invocation.clone()).await?;
                let made = request.settle(&completion).map_err(|error| {
                    let mut private = vec![completion.text.as_str()];
                    private.extend(request.lines.iter().flatten().flatten().map(String::as_str));
                    let model = &request.target.model;
                    invocation
                        .observe(graph_evidence::failure(&error, model, &private))
                        .err()
                        .unwrap_or_else(|| fault("response"))
                })?;
                Ok(Values::from([(step.port().into(), made)]))
            })
        }),
    )
}

pub(crate) fn compile(provider: Provider) -> graph::Result<Executable> {
    let mut registry = Registry::default();
    graph_text::register_types(&mut registry)?;
    let entry = record([
        ("by", Shape::Text),
        ("who", Shape::Text),
        ("seen", list(Shape::Text)),
        ("how", Shape::Text),
    ]);
    let question = record([
        ("instructions", Shape::Text),
        ("criteria", map(Shape::Text)),
    ]);
    registry.define_type(
        asked(),
        record([
            ("instructions", Shape::Text),
            ("entries", list(entry)),
            ("setting", Shape::Text),
            ("questions", map(question)),
        ]),
    )?;
    registry.define_type(
        Step::Write.result(),
        list(Shape::Nullable(Box::new(Shape::Text))),
    )?;
    registry.define_type(Step::Read.result(), list(map(map(Shape::Number))))?;
    for step in Step::ALL {
        register(&mut registry, step, provider.clone())?;
    }
    let transport = || graph_text::inputs().into_iter();
    let mut inputs = Step::Write.inputs();
    inputs.extend(transport().map(|(name, port)| (format!("{READING}{name}"), port)));
    let given = |name: &str| (name.to_owned(), Source::Input(name.to_owned()));
    let node = |step: Step, inputs: BTreeMap<String, Source>| {
        let node = Node {
            operation: step.contract(),
            inputs,
            after: vec![],
            guard: None,
            activation: Activation::Automatic,
        };
        (step.node().to_owned(), node)
    };
    let from = |step: Step| Source::Output {
        node: step.node().into(),
        port: step.port().into(),
    };
    let write = Step::Write
        .inputs()
        .keys()
        .map(|name| given(name))
        .collect();
    let read = transport()
        .map(|(name, _)| {
            let captured = Source::Input(format!("{READING}{name}"));
            (name, captured)
        })
        .chain([given("asked"), (LINES.into(), from(Step::Write))])
        .collect();
    let results = Step::ALL.map(|step| (step.port().to_owned(), from(step)));
    let outputs = Step::ALL.map(|step| (step.port().to_owned(), required(step.result())));
    registry.compile(Definition {
        contract: Contract::new("square.lines-to-hear", 1),
        inputs,
        outputs: outputs.into(),
        nodes: BTreeMap::from([node(Step::Write, write), node(Step::Read, read)]),
        results: results.into(),
        compositions: BTreeMap::new(),
    })
}
