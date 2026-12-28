use super::{Completion, RequestOutput};
use crate::model::{AppError, ErrorCode, Result};
use std::time::Duration;
/// One client for the whole application, so that every kind of request finds the connections of the others
/// open. A connection of its own takes several trips to the server before the first byte.
pub fn client() -> Result<reqwest::Client> {
    // Every test has a runtime of its own, and connections end with theirs.
    #[cfg(not(test))]
    {
        static SHARED: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
        if let Some(client) = SHARED.get() {
            return Ok(client.clone());
        }
        let client = build()?;
        Ok(SHARED.get_or_init(|| client).clone())
    }
    #[cfg(test)]
    build()
}

fn build() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(90))
        .connect_timeout(Duration::from_secs(15))
        // Somebody thinks about an answer for a while. The server keeps a connection for ten minutes.
        .pool_idle_timeout(Duration::from_secs(300))
        .tcp_keepalive(Duration::from_secs(45))
        // All requests share one connection where the server allows it. When a phone changes from one network to
        // another nobody says that it is gone, so it is asked now and then and given up if it does not answer.
        .http2_keep_alive_interval(Duration::from_secs(20))
        .http2_keep_alive_timeout(Duration::from_secs(8))
        .http2_keep_alive_while_idle(true)
        .build()
        .map_err(|cause| {
            crate::diagnostics::response::network_context(
                &cause,
                "http_client",
                AppError::new(
                    ErrorCode::Provider,
                    "Could not initialize the secure HTTP client.",
                ),
            )
        })
}
pub async fn complete(
    client: &reqwest::Client,
    key: &str,
    dispatch: &crate::ai::transport::text_request::TextRequest,
) -> Result<Completion> {
    crate::ai::transport::grouped::complete(client, key, dispatch).await
}
pub async fn complete_with_output(
    client: &reqwest::Client,
    key: &str,
    dispatch: &crate::ai::transport::text_request::TextRequest,
    output: RequestOutput<'_>,
) -> Result<Completion> {
    crate::ai::transport::grouped::complete_with_output(client, key, dispatch, output).await
}
