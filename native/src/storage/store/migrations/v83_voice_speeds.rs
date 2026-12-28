//! Learner preferences gain how fast each language is played. Without one a language
//! plays at the speed that was set for all of them, so nothing sounds different after
//! the upgrade. Stored preferences stay as they are; the marker prevents older builds
//! from opening workspaces once such a speed has been saved.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v82_ring_pace::validate(db)
}
