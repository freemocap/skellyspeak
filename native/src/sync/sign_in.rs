//! Google Drive OAuth sign-in, token refresh, and OS keychain credential storage.
//!
//! Refresh tokens and the 32-byte account sync key are stored strictly in the
//! system keychain via `credentials`, indexed in `credentials.index` so Factory
//! Reset always removes them.
use crate::ai::connections::credentials;
use crate::ai::hosted::ORIGIN;
use crate::model::{AppError, ErrorCode, Result};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use zeroize::Zeroizing;

pub(crate) struct DriveTokens {
    pub access_token: Zeroizing<String>,
    pub refresh_token: Zeroizing<String>,
    pub account: String,
    pub key_b64: Zeroizing<String>,
}

pub(crate) fn refresh_cred_id(save_id: &str) -> String {
    format!("drive-refresh:{save_id}")
}

pub(crate) fn key_cred_id(save_id: &str) -> String {
    format!("drive-key:{save_id}")
}

/// Persists refresh token and encryption key in the OS keychain and indexes both
/// for Factory Reset cleanup.
pub(crate) fn save_credentials(
    root: &Path,
    save_id: &str,
    refresh_token: &str,
    key_b64: &str,
) -> Result<()> {
    let index = credentials::index_path(root);
    let r_id = refresh_cred_id(save_id);
    let k_id = key_cred_id(save_id);
    credentials::remember(&index, &r_id)?;
    credentials::remember(&index, &k_id)?;
    credentials::save(&r_id, refresh_token)?;
    credentials::save(&k_id, key_b64)?;
    Ok(())
}

pub(crate) fn read_credentials(save_id: &str) -> Result<(Zeroizing<String>, Zeroizing<[u8; 32]>)> {
    let refresh = credentials::read(&refresh_cred_id(save_id))?;
    let key_b64 = credentials::read(&key_cred_id(save_id))?;
    let key = super::lock::decode_key(&key_b64)?;
    Ok((refresh, key))
}

pub(crate) fn remove_credentials(save_id: &str) {
    let _ = credentials::remove(&refresh_cred_id(save_id));
    let _ = credentials::remove(&key_cred_id(save_id));
}

fn new_pkce() -> Result<(Zeroizing<String>, String)> {
    let mut raw = [0u8; 48];
    getrandom::fill(&mut raw)
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not generate sign-in proof."))?;
    let verifier = Zeroizing::new(URL_SAFE_NO_PAD.encode(raw));
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    Ok((verifier, challenge))
}

fn start_url(origin: &str, redirect: &str, challenge: &str) -> Result<String> {
    reqwest::Url::parse_with_params(
        &format!("{}/auth/start", origin.trim_end_matches('/')),
        &[
            ("provider", "google"),
            ("purpose", "drive"),
            ("redirect_uri", redirect),
            ("code_challenge", challenge),
            ("code_challenge_method", "S256"),
            ("app_state", challenge),
        ],
    )
    .map(String::from)
    .map_err(|_| AppError::new(ErrorCode::Internal, "Could not build Drive sign-in URL."))
}

/// Runs the browser OAuth flow for Google Drive (`purpose=drive`) and exchanges
/// the returned code via `POST /auth/drive/exchange`.
#[cfg(desktop)]
pub(crate) async fn connect_google_drive(app: &tauri::AppHandle) -> Result<DriveTokens> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|_| {
            AppError::new(
                ErrorCode::Provider,
                "Could not open the local sign-in callback port.",
            )
        })?;
    let port = listener
        .local_addr()
        .map_err(|_| AppError::new(ErrorCode::Provider, "Could not read callback address."))?
        .port();
    let (verifier, challenge) = new_pkce()?;
    let url = start_url(
        ORIGIN,
        &format!("http://127.0.0.1:{port}/callback"),
        &challenge,
    )?;
    let browser = crate::ai::hosted::browser::open_url(app, &url)?;

    let receive = async {
        loop {
            let (mut stream, _) = listener
                .accept()
                .await
                .map_err(|_| AppError::new(ErrorCode::Provider, "Sign-in listener failed."))?;
            let mut req_buf = Vec::new();
            let mut chunk = [0u8; 1024];
            loop {
                let n = stream.read(&mut chunk).await.unwrap_or(0);
                if n == 0 {
                    break;
                }
                req_buf.extend_from_slice(&chunk[..n]);
                if req_buf.len() > 8192 || req_buf.windows(4).any(|w| w == b"\r\n\r\n") {
                    break;
                }
            }
            let text = std::str::from_utf8(&req_buf).unwrap_or("");
            let target = text
                .lines()
                .next()
                .and_then(|l| l.split_whitespace().nth(1))
                .unwrap_or("");
            if !target.starts_with("/callback") {
                let _ = stream
                    .write_all(
                        b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                    )
                    .await;
                continue;
            }
            let parsed = parse_callback(target, &challenge);
            let body = if parsed.is_ok() {
                "Google Drive connected. You can close this tab and return to SkellySpeak."
            } else {
                "Google Drive connection was cancelled or failed. Return to SkellySpeak."
            };
            let reply = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = stream.write_all(reply.as_bytes()).await;
            return parsed;
        }
    };
    let code = tokio::time::timeout(Duration::from_secs(300), async {
        tokio::select! {
            result = receive => result,
            detail = browser.failed() => Err(
                AppError::new(ErrorCode::Internal, "Could not open your system browser.")
                    .with_diagnostics(serde_json::json!({
                        "stage": "sign_in_browser",
                        "detail": detail,
                    })),
            ),
        }
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::Provider, "Google Drive sign-in timed out."))??;

    exchange_code(ORIGIN, &code, &verifier).await
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub(crate) async fn connect_google_drive(app: &tauri::AppHandle) -> Result<DriveTokens> {
    let (verifier, challenge) = new_pkce()?;
    let url = start_url(ORIGIN, "skellyspeak://auth", &challenge)?;
    let code = crate::ai::hosted::mobile_oauth_code(app, &url, &challenge).await?;
    exchange_code(ORIGIN, &code, &verifier).await
}

#[cfg(not(any(desktop, target_os = "android", target_os = "ios")))]
pub(crate) async fn connect_google_drive(_app: &tauri::AppHandle) -> Result<DriveTokens> {
    Err(AppError::new(
        ErrorCode::Validation,
        "Google Drive sign-in is not available on this platform.",
    ))
}

#[cfg(desktop)]
fn parse_callback(target: &str, expected_state: &str) -> Result<String> {
    let url = reqwest::Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|_| AppError::new(ErrorCode::Provider, "Malformed sign-in callback."))?;
    let state = url
        .query_pairs()
        .find(|(k, _)| k == "state")
        .map(|(_, v)| v.to_string());
    if state.as_deref() != Some(expected_state) {
        return Err(AppError::new(
            ErrorCode::Provider,
            "Sign-in response did not match this request.",
        ));
    }
    if url.query_pairs().any(|(k, _)| k == "error") {
        return Err(AppError::new(
            ErrorCode::Provider,
            "Google Drive connection was declined.",
        ));
    }
    url.query_pairs()
        .find(|(k, _)| k == "code")
        .map(|(_, v)| v.to_string())
        .filter(|c| !c.is_empty())
        .ok_or_else(|| AppError::new(ErrorCode::Provider, "Missing sign-in code."))
}

#[derive(Deserialize)]
struct ExchangeResponse {
    access_token: String,
    refresh_token: String,
    account: String,
    key: String,
}

#[derive(Deserialize)]
struct RefreshResponse {
    access_token: String,
    expires_in: u64,
}

fn server_detail(body: &[u8], private: &[&str]) -> Option<String> {
    let parsed: serde_json::Value = serde_json::from_slice(body).ok()?;
    let detail = parsed.get("detail")?.as_str()?.trim();
    if detail.is_empty() {
        return None;
    }
    let scrubbed = crate::diagnostics::response::scrub(detail, private);
    Some(scrubbed.chars().take(240).collect())
}

pub(crate) async fn exchange_code(origin: &str, code: &str, verifier: &str) -> Result<DriveTokens> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not start auth client."))?;
    let resp = client
        .post(format!(
            "{}/auth/drive/exchange",
            origin.trim_end_matches('/')
        ))
        .json(&serde_json::json!({ "code": code, "code_verifier": verifier }))
        .send()
        .await
        .map_err(|cause| {
            crate::diagnostics::response::network_context(
                &cause,
                "drive_exchange",
                AppError::new(ErrorCode::Provider, "Google Drive cannot be reached."),
            )
        })?;
    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let body = resp.bytes().await.unwrap_or_default();
        let detail = server_detail(&body, &[code, verifier]);
        log::warn!(
            "drive_exchange_failed status={} detail={}",
            status,
            detail.as_deref().unwrap_or("")
        );
        let message = if status >= 500 || status == 404 {
            "Google Drive cannot be reached."
        } else {
            "Connect Google Drive again."
        };
        let code_kind = if status >= 500 || status == 404 {
            ErrorCode::Provider
        } else {
            ErrorCode::Credential
        };
        return Err(
            AppError::new(code_kind, message).with_diagnostics(serde_json::json!({
                "stage": "drive_exchange",
                "status": status,
                "detail": detail,
            })),
        );
    }
    let parsed: ExchangeResponse = resp
        .json()
        .await
        .map_err(|_| AppError::new(ErrorCode::Provider, "Invalid Drive sign-in response."))?;
    Ok(DriveTokens {
        access_token: Zeroizing::new(parsed.access_token),
        refresh_token: Zeroizing::new(parsed.refresh_token),
        account: parsed.account,
        key_b64: Zeroizing::new(parsed.key),
    })
}

pub(crate) async fn refresh_access_token(
    origin: &str,
    refresh_token: &str,
) -> Result<(Zeroizing<String>, u64)> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| AppError::new(ErrorCode::Internal, "Could not start auth client."))?;
    let resp = client
        .post(format!(
            "{}/auth/drive/refresh",
            origin.trim_end_matches('/')
        ))
        .json(&serde_json::json!({ "refresh_token": refresh_token }))
        .send()
        .await
        .map_err(|cause| {
            crate::diagnostics::response::network_context(
                &cause,
                "drive_refresh",
                AppError::new(ErrorCode::Provider, "Google Drive cannot be reached."),
            )
        })?;
    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let body = resp.bytes().await.unwrap_or_default();
        let detail = server_detail(&body, &[refresh_token]);
        log::warn!(
            "drive_refresh_failed status={} detail={}",
            status,
            detail.as_deref().unwrap_or("")
        );
        let diag = serde_json::json!({
            "stage": "drive_refresh",
            "status": status,
            "detail": detail,
        });
        if status == 401 || status == 400 {
            return Err(
                AppError::new(ErrorCode::Credential, "Connect Google Drive again.")
                    .with_diagnostics(diag),
            );
        }
        return Err(
            AppError::new(ErrorCode::Provider, "Google Drive cannot be reached.")
                .with_diagnostics(diag),
        );
    }
    let parsed: RefreshResponse = resp
        .json()
        .await
        .map_err(|_| AppError::new(ErrorCode::Provider, "Invalid Drive refresh response."))?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    Ok((
        Zeroizing::new(parsed.access_token),
        now + parsed.expires_in.saturating_sub(60),
    ))
}
