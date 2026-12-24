//! A partner's message that is written already, such as a villager's first line to somebody
//! who is only beginning. No provider is asked for it, so it has no destination, takes up no
//! allowance and cannot come back as something else. It is published like any other reply.
use super::prose;
use crate::ai::graph::{self, *};
use crate::model::{AppError, ErrorCode, Result};
use rusqlite::{Connection, params};
use std::{collections::BTreeMap, sync::Arc};

pub fn operation_contract() -> Contract {
    Contract::new("conversation.say-written-line", 1)
}
pub fn line_contract() -> Contract {
    Contract::new("conversation.written-line", 1)
}

fn port(contract: Contract) -> Port {
    Port {
        contract,
        optional: false,
    }
}

pub(super) fn register(registry: &mut Registry) -> graph::Result<()> {
    registry.define_type(line_contract(), Shape::Text)?;
    registry.register(
        Operation {
            contract: operation_contract(),
            implementation: "conversations/execution/written/1".into(),
            inputs: BTreeMap::from([("line".into(), port(line_contract()))]),
            outputs: prose::outputs(),
            resource: Resource::Local,
            reuse: Reuse::Fresh,
        },
        Arc::new(|_, values| {
            Box::pin(async move {
                let line = values["line"]
                    .as_str()
                    .filter(|line| !line.trim().is_empty())
                    .ok_or(Fault {
                        code: "written_line_invalid".into(),
                        path: "line".into(),
                    })?;
                Ok(BTreeMap::from([("text".into(), serde_json::json!(line))]))
            })
        }),
    )
}

/// The line becomes an input of the graph, and the node that would have written one says it.
pub(super) fn replace_prose(inputs: &mut Ports, nodes: &mut BTreeMap<String, Node>) {
    for name in prose::inputs().keys().filter(|name| *name != "context") {
        inputs.remove(name);
    }
    inputs.insert("line".into(), port(line_contract()));
    nodes.insert(
        "reply".into(),
        Node {
            operation: operation_contract(),
            inputs: BTreeMap::from([("line".into(), Source::Input("line".into()))]),
            after: vec!["context".into()],
            guard: None,
            activation: Activation::Automatic,
        },
    );
}

/// Gives a turn that has just been accepted its line. `source` says where it is from.
pub(crate) fn assign(db: &Connection, turn: &str, source: &str, line: &str) -> Result<()> {
    let given = db.execute(
        "UPDATE turns SET context=json_set(context,'$.writtenLine',json(?2)) WHERE id=?1",
        params![
            turn,
            serde_json::json!({"source":source,"text":line}).to_string()
        ],
    )?;
    if given != 1 {
        return Err(AppError::new(
            ErrorCode::Storage,
            "The opening of this conversation is missing.",
        ));
    }
    Ok(())
}
