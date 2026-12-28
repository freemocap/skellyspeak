//! Where a learner stands in each variety of each language, and what moves them. A talk is held at that
//! place from its beginning to its end. Nothing here knows a village, a prompt or a screen; see
//! `world::pace` for who is followed, and docs/notes/town-game-transition/19-difficulty-follows-you.md.
pub(crate) mod evidence;
pub(crate) mod record;
pub(crate) mod rule;
#[cfg(test)]
mod tests;
