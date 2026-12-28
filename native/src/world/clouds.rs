//! The clouds that are drawn over the globe, as a satellite saw them. They come from NASA's Global
//! Imagery Browse Services (GIBS), which is open to everybody and needs no key: one small picture of
//! the whole Earth for each day, put together from what NOAA-20 passed over. Nothing about the
//! learner is sent, only the day that is asked for, and each day is asked for once.
use crate::model::{AppError, ErrorCode, Result};
use base64::Engine;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::Manager;

const SOURCE: &str = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=1024&HEIGHT=512&TIME=";
const MOST_BYTES: usize = 1024 * 1024;
/// As many days as are kept, so that the globe has its clouds again right away.
const KEPT: usize = 12;
/// The first day of which there is a picture.
const FIRST_DAY: &str = "2018-01-06";

fn failure(message: &str) -> AppError {
    AppError::new(ErrorCode::Provider, message)
}

/// A day as `2026-12-25`, and nothing else that could end up in an address or in the name of a file.
pub(super) fn is_day(day: &str) -> bool {
    let bytes = day.as_bytes();
    bytes.len() == 10
        && bytes.iter().enumerate().all(|(nth, byte)| match nth {
            4 | 7 => *byte == b'-',
            _ => byte.is_ascii_digit(),
        })
        && ("01"..="12").contains(&&day[5..7])
        && ("01"..="31").contains(&&day[8..10])
        && day >= FIRST_DAY
}

/// A JPEG begins with these. Whatever else comes back is not a picture.
fn is_picture(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xff, 0xd8, 0xff])
}

fn file_for(folder: &Path, day: &str) -> PathBuf {
    folder.join(format!("clouds-{day}.jpg"))
}

fn keep(folder: &Path, day: &str, bytes: &[u8]) -> std::io::Result<()> {
    std::fs::create_dir_all(folder)?;
    let whole = file_for(folder, day);
    let part = whole.with_extension("part");
    std::fs::write(&part, bytes)?;
    std::fs::rename(&part, &whole)?;
    let mut days: Vec<PathBuf> = std::fs::read_dir(folder)?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path != &whole && path.extension().is_some_and(|end| end == "jpg"))
        .collect();
    days.sort_by_key(|path| {
        std::fs::metadata(path)
            .and_then(|meta| meta.modified())
            .ok()
    });
    let too_many = (days.len() + 1).saturating_sub(KEPT);
    for path in days.into_iter().take(too_many) {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

/// Who is asked, and for what of the sky.
#[derive(Clone, Copy)]
pub(super) struct Asked {
    pub of: &'static str,
    pub what: &'static str,
}

/// Gets one public file of at most `most` bytes. Nothing but the address is sent.
pub(super) async fn download(url: &str, most: usize, asked: Asked) -> Result<Vec<u8>> {
    #[cfg(feature = "workflow-capture")]
    crate::ai::transport::workflow::require_live_network()?;
    let Asked { of, what } = asked;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("SkellySpeak-globe")
        .build()
        .map_err(|cause| {
            crate::diagnostics::response::network_context(
                &cause,
                "sky_http_client",
                failure(&format!("Could not get ready to ask for {what}.")),
            )
        })?;
    let mut response = client.get(url).send().await.map_err(|cause| {
        crate::diagnostics::response::network_context(
            &cause,
            "sky_request",
            failure(&format!("Could not reach {of} for {what}.")),
        )
    })?;
    if !response.status().is_success() {
        return Err(crate::diagnostics::response::http_error(response, of, &[]).await);
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|cause| {
        crate::diagnostics::response::network_context(
            &cause,
            "sky_response_body",
            failure(&format!("{of} broke off in the middle of {what}.")),
        )
    })? {
        if bytes.len() + chunk.len() > most {
            return Err(failure(&format!("{of} sent too much for {what}.")));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

async fn fetch(day: &str) -> Result<Vec<u8>> {
    let asked = Asked {
        of: "NASA GIBS",
        what: "the clouds",
    };
    let bytes = download(&format!("{SOURCE}{day}"), MOST_BYTES, asked).await?;
    if !is_picture(&bytes) {
        return Err(failure("NASA has no picture of the clouds for that day."));
    }
    Ok(bytes)
}

/// The whole Earth from above on one day, as a JPEG in base64.
#[tauri::command]
pub(crate) async fn get_cloud_picture(app: tauri::AppHandle, day: String) -> Result<String> {
    if !is_day(&day) {
        return Err(AppError::new(
            ErrorCode::Validation,
            "There are no clouds for that day.",
        ));
    }
    let folder = app
        .path()
        .app_cache_dir()
        .map_err(|_| AppError::new(ErrorCode::Internal, "There is no folder to keep clouds in."))?
        .join("clouds");
    let bytes = match std::fs::read(file_for(&folder, &day)) {
        Ok(bytes) if is_picture(&bytes) => bytes,
        _ => {
            let bytes = fetch(&day).await?;
            // They can be asked for again: one that cannot be kept is still shown.
            if let Err(cause) = keep(&folder, &day, &bytes) {
                log::warn!("Clouds of {day} could not be kept: {:?}", cause.kind());
            }
            bytes
        }
    };
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_day_can_be_asked_for() {
        for day in ["2018-01-06", "2026-12-25"] {
            assert!(is_day(day), "{day}");
        }
        for day in [
            "",
            "2017-12-31",
            "2026-13-01",
            "2026-00-10",
            "2026-1-1",
            "2026-12-25&X=1",
            "../2026-12",
            "2026-12-3é",
        ] {
            assert!(!is_day(day), "{day}");
        }
    }

    #[test]
    fn keeps_the_last_days_and_no_more() {
        let folder = tempfile::tempdir().unwrap();
        let picture = [0xff, 0xd8, 0xff, 1, 2, 3];
        assert!(is_picture(&picture));
        assert!(!is_picture(b"<ServiceException>"));
        for nth in 1..=KEPT + 4 {
            keep(folder.path(), &format!("2026-03-{nth:02}"), &picture).unwrap();
        }
        let left = std::fs::read_dir(folder.path()).unwrap().count();
        assert_eq!(left, KEPT);
        // The one that was just asked for is always among them.
        let last = file_for(folder.path(), &format!("2026-03-{:02}", KEPT + 4));
        assert_eq!(std::fs::read(last).unwrap(), picture);
    }
}
