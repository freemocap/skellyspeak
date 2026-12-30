//! Authenticated encryption (AES-256-GCM via `ring`) for Google Drive sync files.
//!
//! Each file gets a fresh 12-byte random nonce and binds its Drive file name as
//! additional authenticated data (AAD), so swapping one file into another's slot
//! fails authentication before SQLite ever sees a byte.
use crate::model::{AppError, ErrorCode, Result};
use base64::{Engine, engine::general_purpose::STANDARD};
use ring::aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey};
use zeroize::Zeroizing;

pub(crate) const NONCE_LEN: usize = 12;
pub(crate) const KEY_LEN: usize = 32;

pub(crate) fn decode_key(b64: &str) -> Result<Zeroizing<[u8; KEY_LEN]>> {
    let raw = STANDARD.decode(b64.trim()).map_err(|_| {
        AppError::new(
            ErrorCode::Credential,
            "Sync key is malformed. Connect Google Drive again.",
        )
    })?;
    if raw.len() != KEY_LEN {
        return Err(AppError::new(
            ErrorCode::Credential,
            "Sync key has an unexpected length. Connect Google Drive again.",
        ));
    }
    let mut out = Zeroizing::new([0u8; KEY_LEN]);
    out.copy_from_slice(&raw);
    Ok(out)
}

/// Encrypts `plaintext` with AES-256-GCM, binding `file_name` as AAD.
/// Output format: `[12-byte random nonce][ciphertext || 16-byte tag]`.
pub(crate) fn seal(key: &[u8; KEY_LEN], file_name: &str, plaintext: &[u8]) -> Result<Vec<u8>> {
    let mut nonce_bytes = [0u8; NONCE_LEN];
    getrandom::fill(&mut nonce_bytes).map_err(|_| {
        AppError::new(
            ErrorCode::Internal,
            "Could not generate random bytes for sync encryption.",
        )
    })?;
    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not initialize sync cipher."))?;
    let cipher = LessSafeKey::new(unbound);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let mut in_out = plaintext.to_vec();
    cipher
        .seal_in_place_append_tag(nonce, Aad::from(file_name.as_bytes()), &mut in_out)
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not encrypt save data."))?;
    let mut out = Vec::with_capacity(NONCE_LEN + in_out.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&in_out);
    Ok(out)
}

/// Decrypts a sealed payload produced by `seal`, verifying `file_name` AAD.
pub(crate) fn open(key: &[u8; KEY_LEN], file_name: &str, sealed: &[u8]) -> Result<Vec<u8>> {
    if sealed.len() < NONCE_LEN + AES_256_GCM.tag_len() {
        return Err(AppError::new(
            ErrorCode::Validation,
            "Encrypted save file is incomplete or damaged.",
        ));
    }
    let mut nonce_bytes = [0u8; NONCE_LEN];
    nonce_bytes.copy_from_slice(&sealed[..NONCE_LEN]);
    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not initialize sync cipher."))?;
    let cipher = LessSafeKey::new(unbound);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let mut in_out = sealed[NONCE_LEN..].to_vec();
    let plain = cipher
        .open_in_place(nonce, Aad::from(file_name.as_bytes()), &mut in_out)
        .map_err(|_| {
            AppError::new(
                ErrorCode::Validation,
                "Could not unlock synced save file. It may belong to another key or slot.",
            )
        })?;
    Ok(plain.to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_put_in_place_of_another_does_not_open() {
        let key = [42u8; KEY_LEN];
        let sealed = seal(&key, "saveA.dev1.now", b"secret-save-bytes").unwrap();
        assert_eq!(
            open(&key, "saveA.dev1.now", &sealed).unwrap(),
            b"secret-save-bytes"
        );
        assert!(open(&key, "saveA.dev1.2026-12-28", &sealed).is_err());
        let wrong_key = [7u8; KEY_LEN];
        assert!(open(&wrong_key, "saveA.dev1.now", &sealed).is_err());
        assert!(open(&key, "saveA.dev1.now", &sealed[..10]).is_err());
    }
}
