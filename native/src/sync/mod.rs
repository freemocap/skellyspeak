//! Encrypted cross-device sync over the learner's own Google Drive `appDataFolder`.
pub(crate) mod drive;
pub(crate) mod engine;
pub(crate) mod lock;
pub(crate) mod sign_in;

#[cfg(test)]
mod tests;
