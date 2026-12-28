//! Lightning on the globe, as others have seen it: it comes from the National Weather Service of the USA (NOAA
//! nowCOAST), which counts the strikes of the last quarter of an hour. It is open to everybody and needs no key, and
//! nothing about the learner is sent.
use super::clouds::{Asked, download};
use crate::model::{AppError, ErrorCode, Result};
use base64::Engine;

const LIGHTNING: &str = "https://nowcoast.noaa.gov/geoserver/lightning_detection/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=ldn_lightning_strike_density&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=1440&HEIGHT=720";
const MOST_BYTES: usize = 2 * 1024 * 1024;
/// Where lightning has struck in the last quarter of an hour, as a PNG in base64 that is clear
/// everywhere else. It reaches from East Asia over the Pacific and the Americas to Africa's coast.
#[tauri::command]
pub(crate) async fn get_lightning_picture() -> Result<String> {
    let bytes = download(
        LIGHTNING,
        MOST_BYTES,
        Asked {
            of: "NOAA nowCOAST",
            what: "the lightning",
        },
    )
    .await?;
    if !bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Err(AppError::new(
            ErrorCode::Provider,
            "NOAA has no picture of the lightning right now.",
        ));
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}
