//! Google Antigravity detection and verified project launcher.
//!
//! Antigravity can be installed either as the `agy` command-line tool on
//! `PATH` or as the standalone desktop application (for example
//! `%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe` on Windows). This
//! module locates either entry without executing it during detection, checks
//! the executable publisher before launching where verified identities exist,
//! and launches with argument arrays only.

use crate::AppError;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

/// Reviewed signing identity of official Google Antigravity builds on Windows.
pub const PUBLISHER: &str = "Google";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AntigravityLaunch {
    /// Interactive `agy` CLI started in a terminal rooted at the project folder.
    Cli(PathBuf),
    /// Standalone desktop app invoked with the project folder path.
    DesktopApp(PathBuf),
}

fn command_extensions(pathext: Option<&OsStr>) -> Vec<String> {
    if !cfg!(windows) {
        return vec![String::new()];
    }
    let mut extensions = vec![String::new()];
    let pathext = pathext
        .and_then(OsStr::to_str)
        .unwrap_or(".COM;.EXE;.BAT;.CMD");
    extensions.extend(
        pathext
            .split(';')
            .map(str::trim)
            .filter(|extension| extension.starts_with('.') && extension.len() <= 8)
            .map(str::to_ascii_lowercase),
    );
    extensions
}

/// Candidate `agy` CLI executables found on `PATH`.
pub fn cli_candidates(path: Option<&OsStr>, pathext: Option<&OsStr>) -> Vec<PathBuf> {
    let Some(path) = path else {
        return Vec::new();
    };
    let extensions = command_extensions(pathext);
    let mut out = Vec::new();
    for folder in std::env::split_paths(path).filter(|folder| folder.is_absolute()) {
        for extension in &extensions {
            let candidate = folder.join(format!("agy{extension}"));
            if candidate.is_file() {
                out.push(candidate);
            }
        }
    }
    out
}

/// Standard desktop application install locations for this platform.
pub fn app_candidates(local_app_data: Option<&OsStr>, home: Option<&OsStr>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    {
        let _ = home;
        if let Some(local) = local_app_data.map(PathBuf::from) {
            if local.is_absolute() {
                out.push(local.join("Programs").join("antigravity").join("Antigravity.exe"));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let _ = local_app_data;
        out.push(PathBuf::from("/Applications/Antigravity.app"));
        if let Some(home) = home.map(PathBuf::from) {
            if home.is_absolute() {
                out.push(home.join("Applications").join("Antigravity.app"));
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        let _ = (local_app_data, home);
        out.push(PathBuf::from("/usr/bin/antigravity"));
        out.push(PathBuf::from("/usr/local/bin/antigravity"));
    }
    out
}

/// Non-executing check used by client pre-selection when `agy` is not on `PATH`.
pub fn detect_installed_app() -> bool {
    let local_app_data = std::env::var_os("LOCALAPPDATA");
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    app_candidates(local_app_data.as_deref(), home.as_deref())
        .into_iter()
        .any(|path| path.exists())
}

/// Locate a publisher-verified Antigravity executable for opening a project.
///
/// Prefers `agy` on `PATH` and falls back to the desktop app. Only platforms
/// with a reviewed Google signing identity are launched automatically; other
/// platforms return an error so the UI shows honest manual open instructions.
pub fn verified_launch() -> Result<AntigravityLaunch, AppError> {
    let path = std::env::var_os("PATH");
    let pathext = std::env::var_os("PATHEXT");
    let local_app_data = std::env::var_os("LOCALAPPDATA");
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));

    for candidate in cli_candidates(path.as_deref(), pathext.as_deref()) {
        if let Ok(resolved) = std::fs::canonicalize(&candidate) {
            if crate::process::verified_executable_sha256(&resolved, PUBLISHER).is_ok() {
                return Ok(AntigravityLaunch::Cli(resolved));
            }
        }
    }
    for candidate in app_candidates(local_app_data.as_deref(), home.as_deref()) {
        if !candidate.is_file() {
            continue;
        }
        if let Ok(resolved) = std::fs::canonicalize(&candidate) {
            if crate::process::verified_executable_sha256(&resolved, PUBLISHER).is_ok() {
                return Ok(AntigravityLaunch::DesktopApp(resolved));
            }
        }
    }
    Err(AppError::Process(
        "a verified Google Antigravity executable was not found".into(),
    ))
}

/// Open the project folder in the verified Antigravity desktop application.
pub fn launch_desktop_app(root: &Path, executable: &Path) -> Result<(), AppError> {
    let mut command = std::process::Command::new(executable);
    command.arg(root).current_dir(root);
    command.spawn().map(|_| ()).map_err(|error| {
        AppError::Process(format!("Antigravity could not start: {error}"))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_agy_cli_on_path_and_ignores_relative_folders() {
        let dir = tempfile::tempdir().unwrap();
        let name = if cfg!(windows) { "agy.exe" } else { "agy" };
        let binary = dir.path().join(name);
        fs::write(&binary, b"").unwrap();
        let path = std::env::join_paths([Path::new("relative"), dir.path()]).unwrap();
        let found = cli_candidates(Some(&path), Some(OsStr::new(".EXE;.CMD")));
        assert_eq!(found, vec![binary]);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_app_candidate_uses_local_app_data() {
        let dir = tempfile::tempdir().unwrap();
        let found = app_candidates(Some(dir.path().as_os_str()), None);
        assert_eq!(
            found,
            vec![dir
                .path()
                .join("Programs")
                .join("antigravity")
                .join("Antigravity.exe")]
        );
    }

    #[test]
    fn relative_local_app_data_is_ignored() {
        assert!(app_candidates(Some(OsStr::new("relative")), Some(OsStr::new("relative")))
            .into_iter()
            .all(|path| path.is_absolute()));
    }
}
