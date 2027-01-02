//! Desktop browser launch helpers.
//!
//! Linux AppImages prepend bundled `$APPDIR` paths to `LD_LIBRARY_PATH` and
//! related runtime variables. Spawning `xdg-open` with that inherited
//! environment causes host launchers and browsers on newer distributions
//! (including SteamOS/Arch) to fail on library mismatches, while detached
//! launching hides the exit status and leaves OAuth waiting until timeout.
use crate::model::{AppError, ErrorCode, Result};
#[cfg(desktop)]
use tauri_plugin_opener::OpenerExt;

/// Tracks a launched desktop browser command so OAuth flows can detect an
/// immediate launcher failure without blocking the local callback listener.
pub(crate) struct Launched {
    #[cfg(any(target_os = "linux", test))]
    failed: Option<tokio::sync::oneshot::Receiver<String>>,
}

impl Launched {
    #[cfg(not(target_os = "linux"))]
    fn ok() -> Self {
        Self {
            #[cfg(test)]
            failed: None,
        }
    }

    #[cfg(any(target_os = "linux", test))]
    fn watching(failed: tokio::sync::oneshot::Receiver<String>) -> Self {
        Self {
            failed: Some(failed),
        }
    }

    /// Resolves only if the browser launcher exits with a non-zero status.
    /// Otherwise stays pending so callers can `select!` against OAuth callbacks.
    pub(crate) async fn failed(self) -> String {
        #[cfg(any(target_os = "linux", test))]
        if let Some(receiver) = self.failed
            && let Ok(detail) = receiver.await
        {
            return detail;
        }
        std::future::pending().await
    }
}

/// Opens an external `http`/`https` URL in the user's desktop browser.
#[cfg(desktop)]
pub(crate) fn open_url(app: &tauri::AppHandle, url: &str) -> Result<Launched> {
    #[cfg(target_os = "linux")]
    {
        open_linux_url(app, url)
    }
    #[cfg(not(target_os = "linux"))]
    {
        app.opener().open_url(url, None::<&str>).map_err(|cause| {
            crate::diagnostics::failures::platform(
                &cause,
                "sign_in_browser",
                &[url],
                AppError::new(ErrorCode::Provider, "Could not open your system browser."),
            )
        })?;
        Ok(Launched::ok())
    }
}

#[cfg(target_os = "linux")]
fn open_linux_url(app: &tauri::AppHandle, url: &str) -> Result<Launched> {
    use std::io::ErrorKind;
    use std::process::{Command, Stdio};

    let cleaned = std::env::var_os("APPDIR")
        .filter(|value| !value.is_empty())
        .map(|appdir| clean_appimage_env(std::env::vars_os(), &appdir));

    let candidates: &[(&str, &[&str])] = &[
        ("xdg-open", &[url]),
        ("gio", &["open", url]),
        ("kde-open", &[url]),
        ("kde-open5", &[url]),
    ];

    let mut last_error: Option<std::io::Error> = None;
    for (program, args) in candidates {
        let mut command = Command::new(program);
        command
            .args(*args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        if let Some(env) = &cleaned {
            command.env_clear();
            for (key, value) in env {
                command.env(key, value);
            }
        }
        match command.spawn() {
            Ok(child) => {
                let (tx, rx) = tokio::sync::oneshot::channel();
                let launched_program = (*program).to_owned();
                let private_url = url.to_owned();
                std::thread::spawn(move || match child.wait_with_output() {
                    Ok(output) if output.status.success() => {}
                    Ok(output) => {
                        let code = output
                            .status
                            .code()
                            .map_or_else(|| "signal".to_owned(), |c| c.to_string());
                        let raw_stderr = String::from_utf8_lossy(&output.stderr);
                        let scrubbed = crate::diagnostics::response::scrub(
                            raw_stderr.trim(),
                            &[private_url.as_str()],
                        );
                        let excerpt: String = scrubbed.chars().take(240).collect();
                        let detail = if excerpt.is_empty() {
                            format!("{launched_program} exited with status {code}")
                        } else {
                            format!("{launched_program} exited with status {code}: {excerpt}")
                        };
                        let _ = tx.send(detail);
                    }
                    Err(error) => {
                        let _ =
                            tx.send(format!("{launched_program} wait failed: {}", error.kind()));
                    }
                });
                return Ok(Launched::watching(rx));
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {
                last_error = Some(error);
            }
            Err(error) => {
                return Err(crate::diagnostics::response::io_context(
                    &error,
                    "sign_in_browser",
                    AppError::new(ErrorCode::Provider, "Could not open your system browser."),
                ));
            }
        }
    }

    // Fallback if none of the standard Linux desktop openers are on PATH.
    app.opener().open_url(url, None::<&str>).map_err(|cause| {
        let mut error = crate::diagnostics::failures::platform(
            &cause,
            "sign_in_browser",
            &[url],
            AppError::new(ErrorCode::Provider, "Could not open your system browser."),
        );
        if let Some(io_err) = last_error {
            error = crate::diagnostics::response::io_context(&io_err, "sign_in_browser", error);
        }
        error
    })?;
    Ok(Launched { failed: None })
}

#[cfg(any(target_os = "linux", test))]
const APPIMAGE_INTERNAL_VARS: &[&str] = &["APPIMAGE", "APPDIR", "ARGV0", "OWD"];

#[cfg(any(target_os = "linux", test))]
const COLON_PATH_VARS: &[&str] = &[
    "LD_LIBRARY_PATH",
    "LD_PRELOAD",
    "GIO_EXTRA_MODULES",
    "GTK_PATH",
    "QT_PLUGIN_PATH",
    "GSETTINGS_SCHEMA_DIR",
    "XDG_DATA_DIRS",
    "GST_PLUGIN_PATH",
    "GST_PLUGIN_PATH_1_0",
    "GST_PLUGIN_SYSTEM_PATH",
    "GST_PLUGIN_SYSTEM_PATH_1_0",
    "PATH",
];

#[cfg(any(target_os = "linux", test))]
const SINGLE_PATH_VARS: &[&str] = &[
    "GTK_EXE_PREFIX",
    "GDK_PIXBUF_MODULE_FILE",
    "GDK_PIXBUF_MODULEDIR",
    "GST_PLUGIN_SCANNER",
    "GTK_IM_MODULE_FILE",
    "QT_QPA_PLATFORM_PLUGIN_PATH",
];

#[cfg(any(target_os = "linux", test))]
fn is_inside_appdir(path: &str, appdir: &str) -> bool {
    let root = appdir.trim_end_matches('/');
    if root.is_empty() {
        return false;
    }
    path == root
        || path
            .strip_prefix(root)
            .is_some_and(|rest| rest.starts_with('/'))
}

/// Removes AppImage-bundled paths from an environment map so host binaries
/// spawned via `xdg-open` load the host system's own shared libraries.
#[cfg(any(target_os = "linux", test))]
fn clean_appimage_env(
    vars: impl IntoIterator<Item = (std::ffi::OsString, std::ffi::OsString)>,
    appdir: &std::ffi::OsStr,
) -> Vec<(std::ffi::OsString, std::ffi::OsString)> {
    let Some(appdir_str) = appdir.to_str() else {
        return vars.into_iter().collect();
    };
    let mut cleaned = Vec::new();
    for (key, value) in vars {
        let Some(key_str) = key.to_str() else {
            cleaned.push((key, value));
            continue;
        };
        if APPIMAGE_INTERNAL_VARS.contains(&key_str) {
            continue;
        }
        if SINGLE_PATH_VARS.contains(&key_str) {
            if value
                .to_str()
                .is_some_and(|v| is_inside_appdir(v, appdir_str))
            {
                continue;
            }
            cleaned.push((key, value));
            continue;
        }
        if COLON_PATH_VARS.contains(&key_str) {
            let Some(val_str) = value.to_str() else {
                cleaned.push((key, value));
                continue;
            };
            let kept: Vec<&str> = val_str
                .split(':')
                .filter(|entry| {
                    if entry.is_empty() {
                        return false;
                    }
                    if key_str == "LD_PRELOAD" {
                        !entry
                            .split_whitespace()
                            .any(|token| is_inside_appdir(token, appdir_str))
                    } else {
                        !is_inside_appdir(entry, appdir_str)
                    }
                })
                .collect();
            if !kept.is_empty() {
                cleaned.push((key, std::ffi::OsString::from(kept.join(":"))));
            }
            continue;
        }
        cleaned.push((key, value));
    }
    cleaned
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use std::ffi::OsString;

    fn map_of(pairs: Vec<(OsString, OsString)>) -> BTreeMap<String, String> {
        pairs
            .into_iter()
            .map(|(k, v)| {
                (
                    k.to_string_lossy().into_owned(),
                    v.to_string_lossy().into_owned(),
                )
            })
            .collect()
    }

    #[test]
    fn strips_appdir_entries_and_preserves_host_environment() {
        let appdir = OsString::from("/tmp/.mount_Skelly1234/");
        let input = [
            ("APPIMAGE", "/home/deck/SkellySpeak.AppImage"),
            ("APPDIR", "/tmp/.mount_Skelly1234"),
            ("ARGV0", "./SkellySpeak.AppImage"),
            ("OWD", "/home/deck"),
            (
                "LD_LIBRARY_PATH",
                "/tmp/.mount_Skelly1234/usr/lib:/usr/local/lib:/tmp/.mount_Skelly1234_other/lib",
            ),
            (
                "GIO_EXTRA_MODULES",
                "/tmp/.mount_Skelly1234/usr/lib/gio/modules",
            ),
            ("GTK_EXE_PREFIX", "/tmp/.mount_Skelly1234/usr"),
            (
                "GST_PLUGIN_SCANNER",
                "/tmp/.mount_Skelly1234/usr/lib/gstreamer-1.0/gst-plugin-scanner",
            ),
            (
                "XDG_DATA_DIRS",
                "/tmp/.mount_Skelly1234/usr/share:/var/lib/flatpak/exports/share:/usr/share",
            ),
            ("PATH", "/tmp/.mount_Skelly1234/usr/bin:/usr/bin:/bin"),
            ("DISPLAY", ":0"),
            ("WAYLAND_DISPLAY", "wayland-0"),
            ("DBUS_SESSION_BUS_ADDRESS", "unix:path=/run/user/1000/bus"),
        ]
        .into_iter()
        .map(|(k, v)| (OsString::from(k), OsString::from(v)));

        let out = map_of(clean_appimage_env(input, &appdir));

        assert!(!out.contains_key("APPIMAGE"));
        assert!(!out.contains_key("APPDIR"));
        assert!(!out.contains_key("ARGV0"));
        assert!(!out.contains_key("OWD"));
        assert!(!out.contains_key("GIO_EXTRA_MODULES"));
        assert!(!out.contains_key("GTK_EXE_PREFIX"));
        assert!(!out.contains_key("GST_PLUGIN_SCANNER"));
        assert_eq!(
            out.get("LD_LIBRARY_PATH").map(String::as_str),
            Some("/usr/local/lib:/tmp/.mount_Skelly1234_other/lib")
        );
        assert_eq!(
            out.get("XDG_DATA_DIRS").map(String::as_str),
            Some("/var/lib/flatpak/exports/share:/usr/share")
        );
        assert_eq!(out.get("PATH").map(String::as_str), Some("/usr/bin:/bin"));
        assert_eq!(out.get("DISPLAY").map(String::as_str), Some(":0"));
        assert_eq!(
            out.get("WAYLAND_DISPLAY").map(String::as_str),
            Some("wayland-0")
        );
        assert_eq!(
            out.get("DBUS_SESSION_BUS_ADDRESS").map(String::as_str),
            Some("unix:path=/run/user/1000/bus")
        );
    }

    #[test]
    fn unsets_ld_library_path_when_all_entries_belong_to_appdir() {
        let appdir = OsString::from("/tmp/.mount_Skelly99");
        let input = [(
            OsString::from("LD_LIBRARY_PATH"),
            OsString::from("/tmp/.mount_Skelly99/usr/lib:/tmp/.mount_Skelly99/lib"),
        )];
        let out = map_of(clean_appimage_env(input, &appdir));
        assert!(!out.contains_key("LD_LIBRARY_PATH"));
    }

    #[tokio::test]
    async fn launched_failed_resolves_on_error_and_stays_pending_on_success() {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = tx.send("xdg-open exited with status 3".to_owned());
        let detail = Launched::watching(rx).failed().await;
        assert_eq!(detail, "xdg-open exited with status 3");

        let (tx, rx) = tokio::sync::oneshot::channel();
        drop(tx);
        let timed_out = tokio::time::timeout(
            std::time::Duration::from_millis(20),
            Launched::watching(rx).failed(),
        )
        .await;
        assert!(timed_out.is_err());
    }
}
