//! Which coding clients this computer already has, so setup can pre-select
//! them instead of asking.
//!
//! This only checks that a command file exists on `PATH`. It never runs it:
//! running and signature-checking a client stays with the commands that use
//! it (for example `claude_code::verified_executable_path`).

use crate::coding_environment::{CLAUDE_CODE, CODEX, CURSOR, GEMINI_CLI, OPENCODE, QODER};
use std::ffi::OsStr;
use std::path::Path;

/// Coding environment ids with the command names their installers put on
/// `PATH`, in the order setup prefers a primary client.
pub const CLIENT_COMMANDS: [(&str, &[&str]); 6] = [
    (CLAUDE_CODE, &["claude"]),
    (CODEX, &["codex"]),
    (CURSOR, &["cursor", "cursor-agent"]),
    (GEMINI_CLI, &["gemini"]),
    (OPENCODE, &["opencode"]),
    (QODER, &["qoder", "qodercli"]),
];

/// File extensions a command may carry on this platform. Windows reads
/// `PATHEXT`. Other platforms use the bare name.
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

/// The coding environment ids whose command exists in one of the `PATH`
/// folders, in `CLIENT_COMMANDS` order and without duplicates.
pub fn detect_on_path(path: Option<&OsStr>, pathext: Option<&OsStr>) -> Vec<&'static str> {
    let Some(path) = path else {
        return Vec::new();
    };
    let folders: Vec<_> = std::env::split_paths(path)
        .filter(|folder| folder.is_absolute())
        .collect();
    let extensions = command_extensions(pathext);
    CLIENT_COMMANDS
        .iter()
        .filter(|(_, commands)| {
            commands.iter().any(|command| {
                folders
                    .iter()
                    .any(|folder| command_exists(folder, command, &extensions))
            })
        })
        .map(|(id, _)| *id)
        .collect()
}

fn command_exists(folder: &Path, command: &str, extensions: &[String]) -> bool {
    extensions.iter().any(|extension| {
        let candidate = folder.join(format!("{command}{extension}"));
        candidate.is_file()
    })
}

/// The clients found on this computer's `PATH`.
pub fn path_clients() -> Vec<&'static str> {
    detect_on_path(
        std::env::var_os("PATH").as_deref(),
        std::env::var_os("PATHEXT").as_deref(),
    )
}

/// Where a client was found. A client found nowhere is not reported at all:
/// "not found" means only that these lookups came up empty (a portable copy or
/// another folder stays invisible), never that it is not installed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClientPresence {
    pub id: &'static str,
    /// A command on `PATH`, which can be started in a terminal.
    pub terminal: bool,
    /// The client's desktop application in a standard location.
    pub desktop_app: bool,
}

/// Folders a desktop application can be installed in. Injected so tests never
/// read the real computer.
#[derive(Debug, Clone, Default)]
pub struct DesktopRoots {
    pub local_app_data: Option<std::path::PathBuf>,
    pub home: Option<std::path::PathBuf>,
    /// `/Applications` on macOS.
    pub applications: Vec<std::path::PathBuf>,
}

impl DesktopRoots {
    pub fn current() -> Self {
        let absolute = |name: &str| {
            std::env::var_os(name)
                .map(std::path::PathBuf::from)
                .filter(|path| path.is_absolute())
        };
        let home = if cfg!(windows) {
            absolute("USERPROFILE")
        } else {
            absolute("HOME")
        };
        let mut applications = Vec::new();
        if cfg!(target_os = "macos") {
            applications.push(std::path::PathBuf::from("/Applications"));
            if let Some(home) = &home {
                applications.push(home.join("Applications"));
            }
        }
        Self {
            local_app_data: absolute("LOCALAPPDATA"),
            home,
            applications,
        }
    }
}

/// Whether the client's desktop application exists in a standard location.
pub fn desktop_app_exists(id: &str, roots: &DesktopRoots) -> bool {
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    match id {
        CLAUDE_CODE => {
            // Claude Code is a tab of the Claude desktop app.
            for applications in &roots.applications {
                candidates.push(applications.join("Claude.app"));
            }
            if let Some(local) = &roots.local_app_data {
                candidates.push(local.join("AnthropicClaude"));
                candidates.push(local.join("Programs").join("Claude"));
            }
        }
        CODEX => {
            for applications in &roots.applications {
                candidates.push(applications.join("Codex.app"));
            }
            if let Some(local) = &roots.local_app_data {
                candidates.push(local.join("OpenAI").join("Codex").join("bin"));
                candidates.push(local.join("Programs").join("OpenAI").join("Codex"));
            }
        }
        _ => {}
    }
    candidates.iter().any(|candidate| candidate.exists())
}

/// Every known client and where it was found, in `CLIENT_COMMANDS` order. Only
/// clients found somewhere are listed.
pub fn detect_presence(
    path: Option<&OsStr>,
    pathext: Option<&OsStr>,
    roots: &DesktopRoots,
) -> Vec<ClientPresence> {
    let on_path = detect_on_path(path, pathext);
    CLIENT_COMMANDS
        .iter()
        .map(|(id, _)| ClientPresence {
            id,
            terminal: on_path.contains(id),
            desktop_app: desktop_app_exists(id, roots),
        })
        .filter(|presence| presence.terminal || presence.desktop_app)
        .collect()
}

/// The clients found on this computer, either in a terminal or as an app.
pub fn detect_installed() -> Vec<&'static str> {
    detect_presence(
        std::env::var_os("PATH").as_deref(),
        std::env::var_os("PATHEXT").as_deref(),
        &DesktopRoots::current(),
    )
    .into_iter()
    .map(|presence| presence.id)
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsString;
    use std::fs;

    fn touch(folder: &Path, name: &str) {
        fs::write(folder.join(name), b"").unwrap();
    }

    fn path_of(folders: &[&Path]) -> OsString {
        std::env::join_paths(folders).unwrap()
    }

    #[test]
    fn finds_clients_across_path_folders_in_preference_order() {
        let first = tempfile::tempdir().unwrap();
        let second = tempfile::tempdir().unwrap();
        let suffix = if cfg!(windows) { ".cmd" } else { "" };
        touch(second.path(), &format!("opencode{suffix}"));
        touch(first.path(), &format!("codex{suffix}"));
        touch(first.path(), &format!("claude{suffix}"));
        let path = path_of(&[first.path(), second.path()]);
        let found = detect_on_path(Some(&path), Some(OsStr::new(".EXE;.CMD")));
        assert_eq!(found, vec![CLAUDE_CODE, CODEX, OPENCODE]);
    }

    #[test]
    fn gemini_cli_is_found_by_its_command() {
        let folder = tempfile::tempdir().unwrap();
        let suffix = if cfg!(windows) { ".cmd" } else { "" };
        touch(folder.path(), &format!("gemini{suffix}"));
        let path = path_of(&[folder.path()]);
        assert_eq!(
            detect_on_path(Some(&path), Some(OsStr::new(".EXE;.CMD"))),
            vec![GEMINI_CLI]
        );
    }

    #[test]
    fn an_alternative_command_name_counts_once() {
        let folder = tempfile::tempdir().unwrap();
        let suffix = if cfg!(windows) { ".exe" } else { "" };
        touch(folder.path(), &format!("cursor{suffix}"));
        touch(folder.path(), &format!("cursor-agent{suffix}"));
        let path = path_of(&[folder.path()]);
        assert_eq!(detect_on_path(Some(&path), None), vec![CURSOR]);
    }

    #[test]
    fn folders_and_unrelated_files_are_not_clients() {
        let folder = tempfile::tempdir().unwrap();
        fs::create_dir(folder.path().join("claude")).unwrap();
        touch(folder.path(), "codex.txt");
        touch(folder.path(), "claude-helper");
        let path = path_of(&[folder.path()]);
        assert!(detect_on_path(Some(&path), Some(OsStr::new(".EXE"))).is_empty());
    }

    #[test]
    fn a_claude_code_that_exists_only_in_the_terminal_is_found_as_a_terminal() {
        let folder = tempfile::tempdir().unwrap();
        let suffix = if cfg!(windows) { ".exe" } else { "" };
        touch(folder.path(), &format!("claude{suffix}"));
        let path = path_of(&[folder.path()]);
        let empty = tempfile::tempdir().unwrap();
        let roots = DesktopRoots {
            local_app_data: Some(empty.path().to_path_buf()),
            home: None,
            applications: vec![empty.path().to_path_buf()],
        };
        let found = detect_presence(Some(&path), None, &roots);
        assert_eq!(
            found,
            vec![ClientPresence {
                id: CLAUDE_CODE,
                terminal: true,
                desktop_app: false
            }]
        );
    }

    #[test]
    fn a_claude_code_that_exists_only_as_the_desktop_app_is_found_as_an_app() {
        let applications = tempfile::tempdir().unwrap();
        fs::create_dir(applications.path().join("Claude.app")).unwrap();
        let local = tempfile::tempdir().unwrap();
        fs::create_dir_all(local.path().join("AnthropicClaude")).unwrap();
        let roots = DesktopRoots {
            local_app_data: Some(local.path().to_path_buf()),
            home: None,
            applications: vec![applications.path().to_path_buf()],
        };
        let found = detect_presence(None, None, &roots);
        assert_eq!(
            found,
            vec![ClientPresence {
                id: CLAUDE_CODE,
                terminal: false,
                desktop_app: true
            }]
        );
    }

    #[test]
    fn nothing_found_anywhere_lists_no_client() {
        let empty = tempfile::tempdir().unwrap();
        let roots = DesktopRoots {
            local_app_data: Some(empty.path().to_path_buf()),
            home: Some(empty.path().to_path_buf()),
            applications: vec![empty.path().to_path_buf()],
        };
        assert!(detect_presence(None, None, &roots).is_empty());
    }

    #[test]
    fn a_client_in_both_places_reports_both() {
        let folder = tempfile::tempdir().unwrap();
        let suffix = if cfg!(windows) { ".exe" } else { "" };
        touch(folder.path(), &format!("codex{suffix}"));
        let applications = tempfile::tempdir().unwrap();
        fs::create_dir(applications.path().join("Codex.app")).unwrap();
        let roots = DesktopRoots {
            local_app_data: None,
            home: None,
            applications: vec![applications.path().to_path_buf()],
        };
        let path = path_of(&[folder.path()]);
        let found = detect_presence(Some(&path), None, &roots);
        assert_eq!(found.len(), 1);
        assert!(found[0].terminal && found[0].desktop_app);
        assert_eq!(found[0].id, CODEX);
    }

    #[test]
    fn no_path_and_relative_entries_find_nothing() {
        assert!(detect_on_path(None, None).is_empty());
        let relative = OsString::from(if cfg!(windows) { "bin;." } else { "bin:." });
        assert!(detect_on_path(Some(&relative), None).is_empty());
    }
}
