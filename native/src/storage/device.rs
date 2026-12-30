//! Stable per-device identity kept outside any individual save so copying a save
//! cannot make two machines share one writer identity.
use crate::model::{AppError, ErrorCode, Result};
use crate::storage::store::prepare_private_directory;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub(crate) const DEVICE_FILE: &str = "device.json";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct DeviceRecord {
    id: String,
}

pub(crate) fn path(root: &Path) -> PathBuf {
    root.join(DEVICE_FILE)
}

pub(crate) fn platform_kind() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "windows"
    }
}

fn write_device(root: &Path, id: &str) -> Result<()> {
    prepare_private_directory(root).map_err(|e| {
        AppError::new(
            ErrorCode::Storage,
            format!("Could not prepare device directory: {e}"),
        )
    })?;
    let target = path(root);
    let temp = root.join(format!(".{DEVICE_FILE}.{}.tmp", Uuid::new_v4()));
    let bytes = serde_json::to_vec_pretty(&DeviceRecord { id: id.to_owned() })?;
    let write = (|| -> std::io::Result<()> {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        std::fs::rename(&temp, &target)
    })();
    if let Err(error) = write {
        let _ = std::fs::remove_file(&temp);
        return Err(AppError::new(
            ErrorCode::Storage,
            format!("Could not save device identity: {error}"),
        ));
    }
    Ok(())
}

pub(crate) fn load_or_init(root: &Path) -> Result<String> {
    let target = path(root);
    match std::fs::read_to_string(&target) {
        Ok(raw) => {
            if let Ok(record) = serde_json::from_str::<DeviceRecord>(&raw)
                && Uuid::parse_str(&record.id).is_ok()
            {
                return Ok(record.id);
            }
            rotate(root)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => rotate(root),
        Err(error) => Err(AppError::new(
            ErrorCode::Storage,
            format!("Could not read device identity: {error}"),
        )),
    }
}

pub(crate) fn rotate(root: &Path) -> Result<String> {
    let id = Uuid::new_v4().to_string();
    write_device(root, &id)?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_id_is_created_once_reused_and_rotatable() {
        let dir = tempfile::tempdir().unwrap();
        let first = load_or_init(dir.path()).unwrap();
        assert_eq!(first.len(), 36);
        assert!(Uuid::parse_str(&first).is_ok());
        assert_eq!(load_or_init(dir.path()).unwrap(), first);
        let second = rotate(dir.path()).unwrap();
        assert_ne!(second, first);
        assert_eq!(load_or_init(dir.path()).unwrap(), second);
    }
}
