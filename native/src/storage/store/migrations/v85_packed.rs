//! What the graphs keep and every sound may be packed from here on; see `ai/graph_store/packed.rs` and
//! `speech/packed.rs`. Nothing is changed in this step, because both ways can be read: what is there already is packed a little
//! at a time while nothing is going on (`ai/results/tidy.rs`). An application that cannot read it does not open the
//! workspace.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v84_pacing::validate(db)
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v84_pacing::validate(db)
}
