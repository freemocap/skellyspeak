//! What the learner's message does is found out before the partner answers it, and the partner is told.
//! The first of two operations puts the questions of the moment to a decision model. The second one is
//! local and always comes to the same conclusion from the same answers: it says what the message did,
//! and completes the partner's instructions with it. The owner accepts that conclusion in its own
//! transaction (`world::hearing::record`), before the partner is asked for a reply.
use super::context;
use crate::ai::{
    connections::access::ResolvedTarget,
    decisions::{self, Answers},
    graph::{self, *},
    transport::{
        graph_evidence, graph_text,
        provider::{Completion, PromptMessage},
        text_request::TextRequest,
    },
};
use crate::conversations::visit_prompt::Script;
use crate::language::source_graph::{self, SourceText};
use crate::world::hearing::{Heard, Moment};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, future::Future, pin::Pin, sync::Arc};

pub(super) const HEARING: &str = "hearing";
pub(super) const TELLING: &str = "telling";

/// What is captured with a turn whose message is listened to in this way.
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Captured {
    pub moment: Moment,
    pub script: Script,
}

/// What came back, and from which version of the model.
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Judged {
    model: String,
    answers: Answers,
}

#[derive(Clone)]
pub(crate) struct Request {
    pub source: SourceText,
    pub moment: Moment,
    pub target: ResolvedTarget,
    pub install_id: String,
}

pub(crate) type Provider = Arc<
    dyn Fn(
            InvocationContext,
            Request,
        ) -> Pin<Box<dyn Future<Output = graph::Result<Completion>> + Send>>
        + Send
        + Sync,
>;

fn fault(path: &str) -> Fault {
    Fault {
        code: "hearing_invalid".into(),
        path: path.into(),
    }
}

impl Request {
    pub fn text_request(
        &self,
        attempt: String,
        operation: String,
    ) -> crate::model::Result<TextRequest> {
        let scene = &self.moment.scene;
        let body = decisions::request(&self.target.model, scene, &self.moment.questions)?;
        // None of this is sent as messages. It is what must not turn up in a report about a failure.
        let private = [&scene.message, &scene.villager_says]
            .into_iter()
            .chain(&scene.earlier);
        Ok(TextRequest {
            messages: private
                .map(|content| PromptMessage {
                    role: "user".into(),
                    content: content.clone(),
                })
                .collect(),
            decisions: Some(decisions::Payload {
                body,
                versions: &decisions::MODELS,
            }),
            temperature: crate::ai::connections::model_routing::TASK_TEMPERATURE,
            credential: self.target.credential.clone().unwrap_or_default(),
            model: self.target.model.clone(),
            route: self.target.route,
            target: self.target.clone(),
            install_id: self.install_id.clone(),
            attempt,
            operation,
        })
    }

    fn judged(&self, completion: &Completion) -> crate::model::Result<Judged> {
        let raw = serde_json::from_str(&completion.text).map_err(|cause| {
            crate::diagnostics::response::json_context(
                &cause,
                "hearing",
                crate::model::AppError::new(
                    crate::model::ErrorCode::Validation,
                    "What the message does could not be made out.",
                ),
            )
        })?;
        Ok(Judged {
            model: completion.actual_model.clone(),
            answers: decisions::answers(&raw, &self.moment.questions)?,
        })
    }
}

pub(crate) fn operation_contract() -> Contract {
    Contract::new("conversation.hear-message", 1)
}
pub(crate) fn telling_contract() -> Contract {
    Contract::new("conversation.tell-partner", 1)
}
fn moment_contract() -> Contract {
    Contract::new("conversation.captured-moment", 1)
}
fn script_contract() -> Contract {
    Contract::new("conversation.captured-script", 1)
}
fn answers_contract() -> Contract {
    Contract::new("conversation.moment-answers", 1)
}
fn heard_contract() -> Contract {
    Contract::new("conversation.heard-message", 1)
}

fn required(contract: Contract) -> Port {
    Port {
        contract,
        optional: false,
    }
}

fn inputs() -> Ports {
    let mut ports = graph_text::inputs();
    ports.insert("source".into(), required(source_graph::contract()));
    ports.insert("moment".into(), required(moment_contract()));
    ports
}

fn read<T: serde::de::DeserializeOwned>(values: &Values, name: &str) -> graph::Result<T> {
    let value = values.get(name).ok_or_else(|| fault(name))?;
    serde_json::from_value(value.clone()).map_err(|_| fault(name))
}

pub(crate) fn decode(values: &Values) -> graph::Result<Request> {
    let transport = graph_text::decode(values)?;
    let request = Request {
        source: read(values, "source")?,
        moment: read(values, "moment")?,
        target: transport.target,
        install_id: transport.install_id,
    };
    let message = &request.moment.scene.message;
    if request.source.id.is_empty()
        || message.is_empty()
        || !request.source.text.trim().starts_with(message.as_str())
    {
        return Err(fault("source"));
    }
    request
        .text_request(String::new(), String::new())
        .map_err(|_| fault("moment"))?;
    Ok(request)
}

/// The inputs that a graph needs besides those of the reply itself.
pub(super) fn capture(
    captured: &Captured,
    target: &ResolvedTarget,
    install: &str,
) -> graph::Result<Values> {
    let mut target = target.clone();
    target.model = decisions::MODELS[0].into();
    let settings = graph_text::capture(
        &target,
        install,
        crate::ai::connections::model_routing::TASK_TEMPERATURE,
    )?;
    let mut values: Values = settings
        .into_iter()
        .map(|(name, value)| (format!("{HEARING}_{name}"), value))
        .collect();
    for (name, value) in [
        ("moment", serde_json::to_value(&captured.moment)),
        ("script", serde_json::to_value(&captured.script)),
    ] {
        values.insert(name.into(), value.map_err(|_| fault(name))?);
    }
    Ok(values)
}

/// Runs hearing and telling in parallel beside the reply so the villager answers immediately
/// while deeds, wishes, and goodbyes settle concurrently.
pub(super) fn extend(definition: &mut Definition) {
    let output = |node: &str, port: &str| Source::Output {
        node: node.into(),
        port: port.into(),
    };
    let mut bindings = BTreeMap::new();
    for (name, port) in inputs() {
        let input = match name.as_str() {
            "source" => "learner_source".to_owned(),
            "moment" => name.clone(),
            _ => format!("{HEARING}_{name}"),
        };
        if name != "source" {
            definition.inputs.insert(input.clone(), port);
        }
        bindings.insert(name, Source::Input(input));
    }
    definition
        .inputs
        .insert("script".into(), required(script_contract()));
    definition.nodes.insert(
        HEARING.into(),
        Node {
            operation: operation_contract(),
            inputs: bindings,
            after: vec!["context".into()],
            guard: None,
            activation: Activation::Automatic,
        },
    );
    definition.nodes.insert(
        TELLING.into(),
        Node {
            operation: telling_contract(),
            inputs: BTreeMap::from([
                ("context".into(), output("context", "context")),
                ("moment".into(), Source::Input("moment".into())),
                ("script".into(), Source::Input("script".into())),
                ("answers".into(), output(HEARING, "answers")),
            ]),
            after: vec![],
            guard: None,
            activation: Activation::Automatic,
        },
    );
    definition.outputs.insert(
        "heard".into(),
        Port {
            contract: heard_contract(),
            optional: true,
        },
    );
    definition
        .results
        .insert("heard".into(), output(TELLING, "heard"));
}

pub(super) fn register(registry: &mut Registry, provider: Provider) -> graph::Result<()> {
    types(registry)?;
    registry.register(
        Operation {
            contract: operation_contract(),
            implementation: "conversations/execution/hearing/1".into(),
            inputs: inputs(),
            outputs: BTreeMap::from([("answers".into(), required(answers_contract()))]),
            resource: Resource::Provider,
            reuse: Reuse::Exact,
        },
        Arc::new(move |invocation, values| {
            let provider = provider.clone();
            Box::pin(async move {
                let request = decode(&values)?;
                let completion = provider(invocation.clone(), request.clone()).await?;
                let judged = request.judged(&completion).map_err(|error| {
                    let scene = &request.moment.scene;
                    let private = [&scene.message, &scene.villager_says, &completion.text];
                    invocation
                        .observe(graph_evidence::failure(
                            &error,
                            &completion.actual_model,
                            &private.map(String::as_str),
                        ))
                        .err()
                        .unwrap_or_else(|| fault("response"))
                })?;
                Ok(BTreeMap::from([(
                    "answers".into(),
                    serde_json::json!(judged),
                )]))
            })
        }),
    )?;
    registry.register(
        Operation {
            contract: telling_contract(),
            implementation: "conversations/execution/telling/1".into(),
            inputs: BTreeMap::from([
                ("context".into(), required(context::validated_contract())),
                ("moment".into(), required(moment_contract())),
                ("script".into(), required(script_contract())),
                ("answers".into(), required(answers_contract())),
            ]),
            outputs: BTreeMap::from([
                ("context".into(), required(context::validated_contract())),
                ("heard".into(), required(heard_contract())),
            ]),
            resource: Resource::Local,
            reuse: Reuse::Exact,
        },
        Arc::new(|_, values| {
            Box::pin(async move {
                let mut context: context::Captured = read(&values, "context")?;
                let moment: Moment = read(&values, "moment")?;
                let script: Script = read(&values, "script")?;
                let judged: Judged = read(&values, "answers")?;
                let heard = moment.hear(&judged.answers, &judged.model);
                let told = script.told(&heard).ok_or_else(|| fault("script.after"))?;
                let instructions = context
                    .messages
                    .first_mut()
                    .ok_or_else(|| fault("context"))?;
                instructions.content.push_str(&format!("\n\n{told}"));
                context::validate(&context).map_err(context::Violation::fault)?;
                Ok(BTreeMap::from([
                    ("context".into(), serde_json::json!(context)),
                    ("heard".into(), serde_json::json!(heard)),
                ]))
            })
        }),
    )
}

/// What was heard, as the local operation has concluded it.
pub(super) fn heard(values: &Values) -> graph::Result<Heard> {
    read(values, "heard")
}

fn types(registry: &mut Registry) -> graph::Result<()> {
    fn record<const N: usize>(fields: [(&str, Shape); N]) -> Shape {
        Shape::Record(fields.map(|(name, shape)| (name.into(), shape)).into())
    }
    let list = |shape: Shape| Shape::List(Box::new(shape));
    let map = |shape: Shape| Shape::Map(Box::new(shape));
    let maybe = |shape: Shape| Shape::Nullable(Box::new(shape));
    let (text, whole, yes) = (|| Shape::Text, || Shape::Integer, || Shape::Boolean);
    let question = record([("instructions", text()), ("criteria", map(text()))]);
    registry.define_type(
        moment_contract(),
        record([
            (
                "scene",
                record([
                    ("setting", text()),
                    ("earlier", list(text())),
                    ("villager_says", text()),
                    ("message", text()),
                    ("with_the_learner", list(text())),
                    ("to_be_had_here", list(text())),
                ]),
            ),
            ("questions", map(question)),
            (
                "reach",
                record([
                    ("bag", list(text())),
                    ("missing", list(text())),
                    (
                        "wares",
                        list(record([
                            ("id", text()),
                            ("price", whole()),
                            ("served", yes()),
                        ])),
                    ),
                    ("served", list(text())),
                    (
                        "pending",
                        list(record([
                            ("kind", text()),
                            ("item", text()),
                            ("price", maybe(whole())),
                        ])),
                    ),
                    (
                        "deciding",
                        maybe(record([("wish", text()), ("options", list(text()))])),
                    ),
                    ("coins", whole()),
                    ("reachable", yes()),
                    ("offered", yes()),
                    ("enough", map(Shape::Number)),
                ]),
            ),
        ]),
    )?;
    registry.define_type(
        script_contract(),
        record([
            ("answer_first", text()),
            ("happens", text()),
            ("lines", map(text())),
            ("names", map(text())),
            (
                "after",
                map(record([("purpose", text()), ("manner", text())])),
            ),
        ]),
    )?;
    let answer = record([
        ("choice", text()),
        ("probabilities", map(Shape::Number)),
        ("confidence", Shape::Number),
    ]);
    registry.define_type(
        answers_contract(),
        record([("model", text()), ("answers", map(maybe(answer)))]),
    )?;
    registry.define_type(
        heard_contract(),
        record([
            ("turn", text()),
            (
                "deeds",
                list(record([
                    ("kind", text()),
                    ("item", text()),
                    ("price", whole()),
                    ("words", text()),
                    ("refusal", maybe(text())),
                ])),
            ),
            (
                "prices",
                list(record([("item", text()), ("price", whole())])),
            ),
            (
                "decided",
                maybe(record([
                    ("wish", text()),
                    ("option", text()),
                    ("several", yes()),
                ])),
            ),
            ("asks", yes()),
            ("coins", whole()),
            ("model", text()),
        ]),
    )
}
