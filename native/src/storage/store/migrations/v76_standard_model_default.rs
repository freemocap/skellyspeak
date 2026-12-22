//! Adopt the new bundled standard model default without rewriting historical receipts.
use super::*;

pub(super) fn apply(db: &Connection) -> Result<()> {
    v75_blob_references::validate(db)?;
    // Existing google/gemini-2.5-flash selections were the retired bundled default.
    // Explicit custom model identities stay untouched.
    db.execute(
        "UPDATE ai_config SET standard_model='google/gemini-3-flash-preview', revision=revision+1 WHERE standard_model='google/gemini-2.5-flash'",
        [],
    )?;
    Ok(())
}

pub(super) fn validate(db: &Connection) -> Result<()> {
    v75_blob_references::validate(db)
}
