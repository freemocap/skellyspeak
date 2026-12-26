//! What goes in and out of the steps, as the graph checks it.
use super::super::AnswerLines;
use super::Step;
use crate::ai::graph::{self, *};
use crate::language::source_graph;

pub(super) fn asked(lines: AnswerLines) -> Contract {
    Contract::new(
        match lines {
            AnswerLines::Pick => "conversation.asked-lines-to-pick",
            AnswerLines::Build => "conversation.asked-words-to-build",
        },
        1,
    )
}
/// Which of the words a request is about.
pub(super) fn part() -> Contract {
    Contract::new("conversation.part-of-words", 1)
}

fn record<const N: usize>(fields: [(&str, Shape); N]) -> Shape {
    Shape::Record(fields.map(|(name, shape)| (name.into(), shape)).into())
}
fn list(shape: Shape) -> Shape {
    Shape::List(Box::new(shape))
}
fn maybe(shape: Shape) -> Shape {
    Shape::Nullable(Box::new(shape))
}
fn texts() -> Shape {
    Shape::Map(Box::new(Shape::Text))
}
/// Bound to the message it was made for.
fn bound(value: Shape) -> Shape {
    record([("source", source_graph::shape()), ("value", value)])
}

pub(super) fn register(registry: &mut Registry) -> graph::Result<()> {
    let (text, yes) = (|| Shape::Text, || Shape::Boolean);
    registry.define_type(
        asked(AnswerLines::Pick),
        record([
            ("instructions", text()),
            ("moment", text()),
            ("explanation", text()),
            ("romanized", yes()),
            (
                "check",
                record([
                    ("setting", text()),
                    ("earlier", list(text())),
                    ("instructions", text()),
                    ("criteria", texts()),
                    (
                        "enough",
                        record([
                            ("answers", Shape::Number),
                            ("answers_after_all", Shape::Number),
                        ]),
                    ),
                ]),
            ),
        ]),
    )?;
    registry.define_type(
        Step::WritePicks.result(),
        list(record([
            ("text", text()),
            ("romanized", maybe(text())),
            ("meaning", text()),
            ("instead", maybe(text())),
        ])),
    )?;
    registry.define_type(
        Step::JudgePicks.result(),
        bound(record([(
            "lines",
            list(record([
                ("text", text()),
                ("romanized", maybe(text())),
                ("meaning", text()),
                ("answers", yes()),
                ("instead", maybe(text())),
            ])),
        )])),
    )?;
    registry.define_type(part(), text())?;
    registry.define_type(
        asked(AnswerLines::Build),
        record([
            ("words", text()),
            ("moment", text()),
            ("verbs", text()),
            ("others", text()),
            ("given", text()),
            ("kinds", texts()),
            ("romanized", yes()),
            ("spaced", yes()),
        ]),
    )?;
    let form = || {
        list(record([
            ("text", text()),
            ("romanized", maybe(text())),
            ("meaning", text()),
        ]))
    };
    let forms = || record([("now", form()), ("before", form()), ("later", form())]);
    registry.define_type(
        Step::ChooseWords.result(),
        bound(record([
            ("spaced", yes()),
            (
                "marks",
                record([("says", text()), ("asks", text()), ("pause", text())]),
            ),
            (
                "ideas",
                list(record([("text", text()), ("meaning", text())])),
            ),
            (
                "words",
                list(record([
                    ("kind", text()),
                    ("text", text()),
                    ("romanized", maybe(text())),
                    ("meaning", text()),
                    ("joined", yes()),
                    ("forms", maybe(forms())),
                ])),
            ),
        ])),
    )?;
    registry.define_type(
        Step::TurnWords.result(),
        bound(list(record([("nth", Shape::Integer), ("forms", forms())]))),
    )
}
