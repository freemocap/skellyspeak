//! From here on a new engine takes over once one is full, under a key that counts them (`graph_store::following`), and a
//! turn does not keep any more what its partner would have been told after the hearing. Nothing is changed in this step:
//! what is there already can be read as it is. An application that cannot read what comes after it does not open the
//! workspace.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v85_packed::validate(db)
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v85_packed::validate(db)
}
