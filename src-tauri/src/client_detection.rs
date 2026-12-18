//! Which coding clients this computer already has, so setup can pre-select
//! them instead of asking.
//!
//! This only checks that a command file exists on `PATH`. It never runs it:
//! running and signature-checking a client stays with the commands that use
//! it (for example `claude_code::verified_executable_path`).

use crate::coding_environment::{ANTIGRAVITY, CLAUDE_CODE, CODEX, CURSOR, OPENCODE, QODER};
use std::ffi::OsStr;
use std::path::Path;

/// Coding environment ids with the command names their installers put on
/// `PATH`, in the order setup prefers a primary client.
pub const CLIENT_COMMANDS: [(&str, &[&str]); 6] = [
    (CLAUDE_CODE, &["claude"]),
    (CODEX, &["codex"]),
    (ANTIGRAVITY, &["agy"]),
    (CURSOR, &["cursor", "cursor-agent"]),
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

/// The clients found on this computer's `PATH`, plus the standalone
/// Antigravity desktop app when installed without `agy` on `PATH`.
pub fn detect_installed() -> Vec<&'static str> {
    let mut found = detect_on_path(
        std::env::var_os("PATH").as_deref(),
        std::env::var_os("PATHEXT").as_deref(),
    );
    if !found.contains(&ANTIGRAVITY) && crate::antigravity::detect_installed_app() {
        let insert_at = found
            .iter()
            .position(|id| !matches!(*id, CLAUDE_CODE | CODEX))
            .unwrap_or(found.len());
        found.insert(insert_at, ANTIGRAVITY);
    }
    found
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
        touch(second.path(), &format!("agy{suffix}"));
        let path = path_of(&[first.path(), second.path()]);
        let found = detect_on_path(Some(&path), Some(OsStr::new(".EXE;.CMD")));
        assert_eq!(found, vec![CLAUDE_CODE, CODEX, ANTIGRAVITY, OPENCODE]);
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
    fn no_path_and_relative_entries_find_nothing() {
        assert!(detect_on_path(None, None).is_empty());
        let relative = OsString::from(if cfg!(windows) { "bin;." } else { "bin:." });
        assert!(detect_on_path(Some(&relative), None).is_empty());
    }
}
