//! Minimal Google Drive `appDataFolder` client.
//!
//! This is the only module in the application that knows Google Drive URLs.
//! Supports list, read, write (multipart up to 5 MB, resumable above 5 MB), and delete.
use crate::model::{AppError, ErrorCode, Result};
use crate::storage::join::small::MAX_PACKED_BYTES;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::time::{Duration, SystemTime};

const DEFAULT_API_ORIGIN: &str = "https://www.googleapis.com";
const MULTIPART_LIMIT_BYTES: usize = 5 * 1024 * 1024;
const MAX_READ_BYTES: usize = MAX_PACKED_BYTES + 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Listed {
    pub id: String,
    pub name: String,
    pub properties: BTreeMap<String, String>,
}

#[derive(Clone)]
pub(crate) struct DriveClient {
    client: reqwest::Client,
    api_origin: String,
}

impl DriveClient {
    pub(crate) fn google() -> Result<Self> {
        Self::with_origin(DEFAULT_API_ORIGIN)
    }

    pub(crate) fn with_origin(origin: &str) -> Result<Self> {
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|_| AppError::new(ErrorCode::Internal, "Could not start Drive client."))?;
        Ok(Self {
            client,
            api_origin: origin.trim_end_matches('/').to_owned(),
        })
    }

    /// Lists all files in `appDataFolder` along with Google's server clock (`Date` header).
    pub(crate) async fn list(&self, access: &str) -> Result<(Vec<Listed>, SystemTime)> {
        let mut files = Vec::new();
        let mut page_token: Option<String> = None;
        let mut server_time = SystemTime::now();

        loop {
            let mut url = reqwest::Url::parse(&format!("{}/drive/v3/files", self.api_origin))
                .map_err(|_| AppError::new(ErrorCode::Internal, "Invalid Drive URL."))?;
            {
                let mut q = url.query_pairs_mut();
                q.append_pair("spaces", "appDataFolder");
                q.append_pair("fields", "nextPageToken,files(id,name,appProperties)");
                q.append_pair("pageSize", "1000");
                if let Some(tok) = &page_token {
                    q.append_pair("pageToken", tok);
                }
            }
            let response = self
                .client
                .get(url)
                .bearer_auth(access)
                .send()
                .await
                .map_err(|cause| network_error(&cause, "drive_list", access))?;

            if let Some(date) = response
                .headers()
                .get(reqwest::header::DATE)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| httpdate::parse_http_date(s).ok())
            {
                server_time = date;
            }
            let body = check_and_read(response, 4 * 1024 * 1024, "drive_list", access).await?;
            let parsed: ListResponse = serde_json::from_slice(&body).map_err(|_| {
                AppError::new(
                    ErrorCode::Provider,
                    "Google Drive returned an incomplete response.",
                )
            })?;
            for item in parsed.files {
                files.push(Listed {
                    id: item.id,
                    name: item.name,
                    properties: item.app_properties.unwrap_or_default(),
                });
            }
            match parsed.next_page_token {
                Some(tok) if !tok.is_empty() => page_token = Some(tok),
                _ => break,
            }
        }
        Ok((files, server_time))
    }

    /// Downloads raw file bytes (`alt=media`).
    pub(crate) async fn read(&self, access: &str, id: &str) -> Result<Vec<u8>> {
        let url = format!("{}/drive/v3/files/{}?alt=media", self.api_origin, id);
        let response = self
            .client
            .get(url)
            .bearer_auth(access)
            .send()
            .await
            .map_err(|cause| network_error(&cause, "drive_read", access))?;
        check_and_read(response, MAX_READ_BYTES, "drive_read", access).await
    }

    /// Creates or updates a file in `appDataFolder`. Uses multipart up to 5 MB and
    /// Drive's resumable upload protocol above 5 MB.
    pub(crate) async fn write(
        &self,
        access: &str,
        known: Option<&str>,
        name: &str,
        properties: &BTreeMap<String, String>,
        bytes: Vec<u8>,
    ) -> Result<String> {
        let mut metadata = serde_json::json!({
            "name": name,
            "appProperties": properties,
        });
        if known.is_none() {
            metadata["parents"] = serde_json::json!(["appDataFolder"]);
        }
        let meta_bytes = serde_json::to_vec(&metadata)?;

        if bytes.len() <= MULTIPART_LIMIT_BYTES {
            let boundary = format!("skelly-{}", uuid::Uuid::new_v4().simple());
            let mut body = Vec::with_capacity(meta_bytes.len() + bytes.len() + 256);
            body.extend_from_slice(
                format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n")
                    .as_bytes(),
            );
            body.extend_from_slice(&meta_bytes);
            body.extend_from_slice(
                format!("\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n")
                    .as_bytes(),
            );
            body.extend_from_slice(&bytes);
            body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

            let req = match known {
                Some(id) => self.client.patch(format!(
                    "{}/upload/drive/v3/files/{id}?uploadType=multipart&fields=id",
                    self.api_origin
                )),
                None => self.client.post(format!(
                    "{}/upload/drive/v3/files?uploadType=multipart&fields=id",
                    self.api_origin
                )),
            };
            let response = req
                .bearer_auth(access)
                .header(
                    reqwest::header::CONTENT_TYPE,
                    format!("multipart/related; boundary={boundary}"),
                )
                .body(body)
                .send()
                .await
                .map_err(|cause| network_error(&cause, "drive_write_multipart", access))?;
            let resp_bytes =
                check_and_read(response, 64 * 1024, "drive_write_multipart", access).await?;
            let created: IdResponse = serde_json::from_slice(&resp_bytes).map_err(|_| {
                AppError::new(
                    ErrorCode::Provider,
                    "Google Drive returned an incomplete response.",
                )
            })?;
            return Ok(created.id);
        }

        // Resumable upload for payloads > 5 MB.
        let init_req = match known {
            Some(id) => self.client.patch(format!(
                "{}/upload/drive/v3/files/{id}?uploadType=resumable&fields=id",
                self.api_origin
            )),
            None => self.client.post(format!(
                "{}/upload/drive/v3/files?uploadType=resumable&fields=id",
                self.api_origin
            )),
        };
        let init_resp = init_req
            .bearer_auth(access)
            .header("X-Upload-Content-Type", "application/octet-stream")
            .header("X-Upload-Content-Length", bytes.len().to_string())
            .header(
                reqwest::header::CONTENT_TYPE,
                "application/json; charset=UTF-8",
            )
            .body(meta_bytes)
            .send()
            .await
            .map_err(|cause| network_error(&cause, "drive_write_resumable_init", access))?;
        if !init_resp.status().is_success() {
            return Err(map_status_error(init_resp, "drive_write_resumable_init", access).await);
        }
        let upload_uri = init_resp
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| {
                AppError::new(
                    ErrorCode::Provider,
                    "Google Drive did not supply an upload address.",
                )
            })?
            .to_owned();
        let put_resp = self
            .client
            .put(upload_uri)
            .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
            .body(bytes)
            .send()
            .await
            .map_err(|cause| network_error(&cause, "drive_write_resumable_put", access))?;
        let resp_bytes =
            check_and_read(put_resp, 64 * 1024, "drive_write_resumable_put", access).await?;
        let created: IdResponse = serde_json::from_slice(&resp_bytes).map_err(|_| {
            AppError::new(
                ErrorCode::Provider,
                "Google Drive returned an incomplete response.",
            )
        })?;
        Ok(created.id)
    }

    /// Deletes a file from `appDataFolder`. 404 is treated as already deleted.
    pub(crate) async fn delete(&self, access: &str, id: &str) -> Result<()> {
        let url = format!("{}/drive/v3/files/{id}", self.api_origin);
        let response = self
            .client
            .delete(url)
            .bearer_auth(access)
            .send()
            .await
            .map_err(|cause| network_error(&cause, "drive_delete", access))?;
        if response.status().as_u16() == 404 {
            return Ok(());
        }
        if !response.status().is_success() {
            return Err(map_status_error(response, "drive_delete", access).await);
        }
        Ok(())
    }
}

#[derive(Deserialize)]
struct ListResponse {
    #[serde(default)]
    files: Vec<FileItem>,
    #[serde(rename = "nextPageToken")]
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
struct FileItem {
    id: String,
    name: String,
    #[serde(rename = "appProperties")]
    app_properties: Option<BTreeMap<String, String>>,
}

#[derive(Deserialize)]
struct IdResponse {
    id: String,
}

fn network_error(cause: &reqwest::Error, stage: &str, access: &str) -> AppError {
    let mut err = crate::diagnostics::response::network_context(
        cause,
        stage,
        AppError::new(ErrorCode::Provider, "Google Drive cannot be reached."),
    );
    if let Some(diag) = &mut err.diagnostics {
        *diag = serde_json::json!({
            "stage": stage,
            "cause": crate::diagnostics::response::scrub(&diag.to_string(), &[access]),
        });
    }
    err
}

async fn check_and_read(
    mut response: reqwest::Response,
    limit: usize,
    stage: &str,
    access: &str,
) -> Result<Vec<u8>> {
    if !response.status().is_success() {
        return Err(map_status_error(response, stage, access).await);
    }
    let mut out = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|cause| network_error(&cause, stage, access))?
    {
        if out.len() + chunk.len() > limit {
            return Err(AppError::new(
                ErrorCode::Validation,
                "Google Drive file exceeded the size limit.",
            ));
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

async fn map_status_error(response: reqwest::Response, stage: &str, access: &str) -> AppError {
    let status = response.status().as_u16();
    let text = response.text().await.unwrap_or_default();
    let parsed: Option<serde_json::Value> = serde_json::from_str(&text).ok();
    let reason = parsed
        .as_ref()
        .and_then(|v| {
            v.pointer("/error/errors/0/reason")
                .or_else(|| v.pointer("/error/status"))
                .and_then(serde_json::Value::as_str)
        })
        .unwrap_or("");
    let scrubbed_reason = crate::diagnostics::response::scrub(reason, &[access]);
    log::warn!(
        "drive_http_failed stage={} status={} reason={}",
        stage,
        status,
        scrubbed_reason
    );
    let diag = serde_json::json!({
        "stage": stage,
        "status": status,
        "reason": scrubbed_reason,
    });
    if status == 401 {
        return AppError::new(ErrorCode::Credential, "Connect Google Drive again.")
            .with_diagnostics(diag);
    }
    if status == 507
        || (status == 403 && text.to_ascii_lowercase().contains("storagequotaexceeded"))
    {
        return AppError::new(ErrorCode::Provider, "Google Drive is full.").with_diagnostics(diag);
    }
    if status == 403 {
        if reason.eq_ignore_ascii_case("accessNotConfigured") {
            return AppError::new(
                ErrorCode::Provider,
                "Google Drive API is not enabled for this server.",
            )
            .with_diagnostics(diag);
        }
        return AppError::new(ErrorCode::Credential, "Connect Google Drive again.")
            .with_diagnostics(diag);
    }
    AppError::new(ErrorCode::Provider, "Google Drive cannot be reached.").with_diagnostics(diag)
}
