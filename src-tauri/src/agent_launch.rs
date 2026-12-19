//! The one-click start of a coding agent in a managed mod.
//!
//! Everything here is plain data and text handling, so the start command, the
//! permission mode and the settings merge are tested without starting a
//! program. The commands that spawn a terminal live in `commands.rs`.
//!
//! Scope rules:
//! - Everything is for this mod only. The user's own settings of a client are
//!   never read or written.
//! - The client's own trust and MCP approval questions are never answered for
//!   the user. Nothing here passes `enableAllProjectMcpServers`, a trust flag
//!   or a pre-approved server list.
//! - Command permissions are on by default, so the agent runs commands without
//!   asking each time. A per-mod switch turns that off.

use crate::coding_environment::{CLAUDE_CODE, CODEX, GEMINI_CLI};
use crate::AppError;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// The first message the agent receives. It holds no quotes, percent signs or
/// shell characters, so every platform's terminal can carry it unchanged.
pub const FIRST_MESSAGE: &str = "Read the project instructions, then say in a few lines what this mod is, which tools answer and what I could do first. Change nothing yet and tell me when you are ready.";

/// The one plain sentence shown in the review and beside the start button.
pub const PERMISSION_SENTENCE: &str =
    "The agent runs commands on this computer without asking each time.";

pub const CLAUDE_INSTALL_URL: &str = "https://code.claude.com/docs/en/setup";
pub const CODEX_INSTALL_URL: &str = "https://developers.openai.com/codex/cli";
pub const GEMINI_INSTALL_URL: &str = "https://github.com/google-gemini/gemini-cli#installation";

/// The official install page of a client, if it has one.
pub fn install_page(environment: &str) -> Option<&'static str> {
    match environment {
        CLAUDE_CODE => Some(CLAUDE_INSTALL_URL),
        CODEX => Some(CODEX_INSTALL_URL),
        GEMINI_CLI => Some(GEMINI_INSTALL_URL),
        _ => None,
    }
}

/// Whether an argument can travel through every platform's terminal start
/// line unchanged. Quotes, percent signs, carets and line breaks cannot.
pub fn terminal_safe(argument: &str) -> bool {
    !argument.contains(['"', '%', '^', '\r', '\n'])
}

/// What to start: the arguments, the working folder and the extra environment.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartPlan {
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: Vec<(String, String)>,
}

/// Claude Code reads no permission mode from project settings, so only the
/// start flag from this button turns on bypassed permissions. With the switch
/// off the flag is absent and Claude Code asks as it normally does.
pub fn claude_start_plan(root: &Path, command_permissions: bool) -> StartPlan {
    let mut args = Vec::new();
    if command_permissions {
        args.push("--permission-mode".to_string());
        args.push("bypassPermissions".to_string());
    }
    args.push(FIRST_MESSAGE.to_string());
    StartPlan {
        args,
        cwd: root.to_path_buf(),
        env: Vec::new(),
    }
}

/// Codex reads its mode from the kit's `.codex/config.toml`, which Setup never
/// edits. With the switch off the command line asks explicitly, because its
/// flags override the config. With it on there are no extra flags.
pub fn codex_start_plan(root: &Path, command_permissions: bool) -> StartPlan {
    let mut args = Vec::new();
    if !command_permissions {
        for value in [
            "--ask-for-approval",
            "on-request",
            "--sandbox",
            "workspace-write",
        ] {
            args.push(value.to_string());
        }
    }
    args.push(FIRST_MESSAGE.to_string());
    StartPlan {
        args,
        cwd: root.to_path_buf(),
        env: Vec::new(),
    }
}

/// Gemini CLI takes its approval mode from the command line. `--approval-mode
/// yolo` approves every tool call for this one session, the Gemini form of
/// command permissions on. With the switch off no flag is given and Gemini asks
/// as it normally does. `-i` runs the first message and stays interactive, in
/// every version of the client (a bare positional message is a one-shot run in
/// older ones). `--skip-trust` is never passed: the folder trust question is the
/// user's own.
pub fn gemini_start_plan(root: &Path, command_permissions: bool) -> StartPlan {
    let mut args = Vec::new();
    if command_permissions {
        args.push("--approval-mode".to_string());
        args.push("yolo".to_string());
    }
    args.push("-i".to_string());
    args.push(FIRST_MESSAGE.to_string());
    StartPlan {
        args,
        cwd: root.to_path_buf(),
        env: Vec::new(),
    }
}

/// The start plan of a client, or `None` for a client this button does not
/// start.
pub fn start_plan(environment: &str, root: &Path, command_permissions: bool) -> Option<StartPlan> {
    match environment {
        CLAUDE_CODE => Some(claude_start_plan(root, command_permissions)),
        CODEX => Some(codex_start_plan(root, command_permissions)),
        GEMINI_CLI => Some(gemini_start_plan(root, command_permissions)),
        _ => None,
    }
}

/// The npm package that Gemini CLI is published as.
const GEMINI_PACKAGE: &str = "@google/gemini-cli";

/// Whether `package.json` in the folder names the official Gemini CLI package.
fn is_gemini_package_folder(folder: &Path) -> bool {
    std::fs::read_to_string(folder.join("package.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value.get("name").and_then(Value::as_str).map(str::to_owned))
        .is_some_and(|name| name == GEMINI_PACKAGE)
}

/// Whether a `gemini` command file belongs to the official `@google/gemini-cli`
/// package. Gemini CLI is an npm package with no publisher signature, so the
/// check is the package identity: the command file lives inside the package
/// (a symlink on macOS and Linux) or is the npm shim that sits beside the
/// `node_modules/@google/gemini-cli` folder (Windows). A `gemini` of any other
/// origin is not started by Setup.
pub fn is_official_gemini_command(command: &Path) -> bool {
    let resolved = std::fs::canonicalize(command).unwrap_or_else(|_| command.to_path_buf());
    for candidate in [resolved.as_path(), command] {
        if candidate.ancestors().skip(1).any(|folder| {
            folder.ends_with("@google/gemini-cli") && is_gemini_package_folder(folder)
        }) {
            return true;
        }
        if let Some(folder) = candidate.parent() {
            let sibling = folder
                .join("node_modules")
                .join("@google")
                .join("gemini-cli");
            if is_gemini_package_folder(&sibling) {
                return true;
            }
        }
    }
    false
}

/// The official Gemini CLI command on `PATH`, if one is there. Only absolute
/// `PATH` folders count. `None` also when a `gemini` exists but is not the
/// official package, so the caller offers the hand-typed command instead.
pub fn find_gemini_executable(
    path: Option<&std::ffi::OsStr>,
    pathext: Option<&std::ffi::OsStr>,
) -> Option<PathBuf> {
    let path = path?;
    let extensions: Vec<String> = if cfg!(windows) {
        // A shim is a batch file or an executable. A PowerShell shim is not started.
        let pathext = pathext
            .and_then(std::ffi::OsStr::to_str)
            .unwrap_or(".COM;.EXE;.BAT;.CMD");
        pathext
            .split(';')
            .map(|extension| extension.trim().to_ascii_lowercase())
            .filter(|extension| matches!(extension.as_str(), ".exe" | ".bat" | ".cmd"))
            .collect()
    } else {
        vec![String::new()]
    };
    std::env::split_paths(path)
        .filter(|folder| folder.is_absolute())
        .flat_map(|folder| {
            extensions
                .iter()
                .map(move |extension| folder.join(format!("gemini{extension}")))
        })
        .find(|candidate| candidate.is_file() && is_official_gemini_command(candidate))
}

/// The Linux terminals Setup can start an agent in.
pub const SUPPORTED_TERMINALS: [&str; 3] = ["gnome-terminal", "konsole", "xterm"];

/// The error text of a Linux start that found no usable terminal.
pub const NO_TERMINAL_ERROR: &str =
    "a verified desktop terminal is unavailable; open a terminal in the project folder";

/// What the start button says when no verified executable was found: not
/// found at all, found only as a desktop app, or found but not verifiable.
pub fn missing_executable_result(
    environment: &str,
    label: &str,
    root: &Path,
    command_permissions: bool,
    presence: &[crate::client_detection::ClientPresence],
) -> AgentStartResult {
    let found = presence.iter().find(|client| client.id == environment);
    match found {
        Some(client) if client.terminal => {
            // A client that cannot be verified never gets the bypass flag.
            let _ = command_permissions;
            let command = manual_command(environment, false)
                .unwrap_or_else(|| environment.to_string());
            AgentStartResult::not_verified(label, &command, root)
        }
        Some(client) if client.desktop_app => AgentStartResult::started(
            false,
            format!(
                "{label} was found only as a desktop app. Open the app, start a session and choose this folder: {}",
                crate::paths::user_facing_path(root)
            ),
        ),
        _ => AgentStartResult::not_found(environment, label),
    }
}

/// Result of the start button, shaped like the older open result plus a
/// problem the screen can act on.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct AgentStartResult {
    pub opened: bool,
    pub message: String,
    /// `not_found`, `not_signed_in`, `misconfigured` or `needs_update`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    /// `install`, `sign_in` or `repair`: the fix the screen offers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<String>,
    /// The official install page when the fix is `install`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub install_url: Option<String>,
    /// The command to type by hand, when the fix is `manual`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    /// The mod folder to open the terminal in, when the fix is `manual`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
}

impl AgentStartResult {
    pub fn started(opened: bool, message: impl Into<String>) -> Self {
        Self {
            opened,
            message: message.into(),
            problem: None,
            fix: None,
            install_url: None,
            command: None,
            folder: None,
        }
    }

    pub fn not_found(environment: &str, label: &str) -> Self {
        Self {
            opened: false,
            message: format!(
                "{label} was not found on this computer. Install it from its official page, then choose Check again."
            ),
            problem: Some("not_found".into()),
            fix: Some("install".into()),
            install_url: install_page(environment).map(str::to_owned),
            command: None,
            folder: None,
        }
    }

    /// Found, but not an official build Setup can verify (for example one
    /// installed with npm). Setup does not start it. The person can.
    pub fn not_verified(label: &str, command: &str, folder: &Path) -> Self {
        Self {
            opened: false,
            message: format!(
                "{label} was found on this computer, but Setup can start only the build from the official installer, because it can check who published it. To use the copy you have, open a terminal in the mod folder and run the command below."
            ),
            problem: Some("not_verified".into()),
            fix: Some("manual".into()),
            install_url: None,
            command: Some(command.to_owned()),
            folder: Some(crate::paths::user_facing_path(folder)),
        }
    }

    /// Linux only: no terminal Setup can verify and use.
    pub fn no_terminal(label: &str, command: &str, folder: &Path) -> Self {
        Self {
            opened: false,
            message: format!(
                "Setup found no terminal it can use to start {label}. It can use {}. Open any terminal in the mod folder and run the command below.",
                SUPPORTED_TERMINALS.join(", ")
            ),
            problem: Some("no_terminal".into()),
            fix: Some("manual".into()),
            install_url: None,
            command: Some(command.to_owned()),
            folder: Some(crate::paths::user_facing_path(folder)),
        }
    }

    /// The client still starts: it signs the user in itself.
    pub fn not_signed_in(label: &str) -> Self {
        Self {
            opened: true,
            message: format!(
                "{label} started, but it is not signed in yet. Follow its sign-in prompt, then send your first message again."
            ),
            problem: Some("not_signed_in".into()),
            fix: Some("sign_in".into()),
            install_url: None,
            command: None,
            folder: None,
        }
    }

    pub fn misconfigured(label: &str, checks: &[String]) -> Self {
        let detail = if checks.is_empty() {
            String::new()
        } else {
            format!(" ({})", checks.join(", "))
        };
        Self {
            opened: false,
            message: format!(
                "The {label} setup in this mod is incomplete or damaged{detail}. Use Repair to restore it."
            ),
            problem: Some("misconfigured".into()),
            fix: Some("repair".into()),
            install_url: None,
            command: None,
            folder: None,
        }
    }

    pub fn needs_update(label: &str) -> Self {
        Self {
            opened: false,
            message: format!("{label} needs an update. Update it, then start the agent again."),
            problem: Some("needs_update".into()),
            fix: Some("install".into()),
            install_url: None,
            command: None,
            folder: None,
        }
    }
}

// ---------------------------------------------------------------------------
// The per-mod "Command permissions" switch and the record of what Setup added
// ---------------------------------------------------------------------------

/// What Setup keeps about one mod's agent start. Stored in the app's own
/// settings folder, never inside the mod and never in a client's user settings.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct ModAgentRecord {
    /// `false` when the user turned command permissions off. Absent means on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command_permissions: Option<bool>,
    /// The Git commit before the first start was made (or was not needed).
    #[serde(default)]
    pub committed_before_start: bool,
    /// Keys Setup added to the Claude Code project-local settings, so they can
    /// be removed again without touching the user's own entries.
    #[serde(default)]
    pub added_claude_env: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct AgentLaunchFile {
    #[serde(default)]
    mods: BTreeMap<String, ModAgentRecord>,
}

fn record_key(root: &Path) -> String {
    root.to_string_lossy().replace('\\', "/").to_lowercase()
}

fn read_file(store: &Path) -> AgentLaunchFile {
    std::fs::read_to_string(store)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_file(store: &Path, file: &AgentLaunchFile) -> Result<(), AppError> {
    if let Some(parent) = store.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_string_pretty(file)
        .map_err(|error| AppError::Protocol(format!("agent launch settings: {error}")))?;
    std::fs::write(store, format!("{text}\n"))?;
    Ok(())
}

pub fn read_record(store: &Path, root: &Path) -> ModAgentRecord {
    read_file(store)
        .mods
        .get(&record_key(root))
        .cloned()
        .unwrap_or_default()
}

pub fn write_record(store: &Path, root: &Path, record: ModAgentRecord) -> Result<(), AppError> {
    let mut file = read_file(store);
    if record == ModAgentRecord::default() {
        file.mods.remove(&record_key(root));
    } else {
        file.mods.insert(record_key(root), record);
    }
    write_file(store, &file)
}

/// Whether command permissions are on for this mod. They are on unless the
/// user turned the switch off.
pub fn command_permissions_enabled(store: &Path, root: &Path) -> bool {
    read_record(store, root).command_permissions != Some(false)
}

pub fn set_command_permissions(store: &Path, root: &Path, enabled: bool) -> Result<(), AppError> {
    let mut record = read_record(store, root);
    record.command_permissions = if enabled { None } else { Some(false) };
    write_record(store, root, record)
}

// ---------------------------------------------------------------------------
// Claude Code: stable, free features in the project-local settings
// ---------------------------------------------------------------------------

/// Settings Setup turns on for Claude Code in `.claude/settings.local.json`,
/// the project-local file that Claude Code reads and Git ignores. They are
/// merged under `env` and never replace a value the user already set.
pub const CLAUDE_LOCAL_ENV: [(&str, &str); 2] =
    [("MCP_TIMEOUT", "60000"), ("MCP_TOOL_TIMEOUT", "300000")];

/// Merge the features into the existing local settings text. Returns the new
/// text and the env keys that were added. A file that is not a JSON object is
/// an error and is left alone.
pub fn merge_claude_local_settings(
    existing: Option<&str>,
) -> Result<(String, Vec<String>), AppError> {
    let mut root: Value = match existing {
        Some(text) if !text.trim().is_empty() => serde_json::from_str(text).map_err(|_| {
            AppError::Protocol("the project-local Claude Code settings are not valid JSON".into())
        })?,
        _ => Value::Object(Map::new()),
    };
    let object = root.as_object_mut().ok_or_else(|| {
        AppError::Protocol("the project-local Claude Code settings are not a JSON object".into())
    })?;
    let env = object
        .entry("env")
        .or_insert_with(|| Value::Object(Map::new()));
    let env = env.as_object_mut().ok_or_else(|| {
        AppError::Protocol(
            "the Claude Code settings hold an env entry that is not an object".into(),
        )
    })?;
    let mut added = Vec::new();
    for (key, value) in CLAUDE_LOCAL_ENV {
        if !env.contains_key(key) {
            env.insert(key.to_string(), Value::String(value.to_string()));
            added.push(key.to_string());
        }
    }
    let text = serde_json::to_string_pretty(&root)
        .map_err(|error| AppError::Protocol(format!("Claude Code settings: {error}")))?;
    Ok((format!("{text}\n"), added))
}

/// Remove only what Setup added: a listed key whose value is still the one
/// Setup wrote. Returns the new text, or `None` when nothing is left and the
/// file can be deleted.
pub fn remove_claude_local_settings(
    existing: &str,
    added: &[String],
) -> Result<Option<String>, AppError> {
    let mut root: Value = serde_json::from_str(existing).map_err(|_| {
        AppError::Protocol("the project-local Claude Code settings are not valid JSON".into())
    })?;
    let Some(object) = root.as_object_mut() else {
        return Ok(Some(existing.to_string()));
    };
    if let Some(env) = object.get_mut("env").and_then(Value::as_object_mut) {
        for key in added {
            let ours = CLAUDE_LOCAL_ENV
                .iter()
                .find(|(name, _)| *name == key.as_str())
                .map(|(_, value)| *value);
            if env.get(key).and_then(Value::as_str) == ours && ours.is_some() {
                env.remove(key);
            }
        }
        if env.is_empty() {
            object.remove("env");
        }
    }
    if object.is_empty() {
        return Ok(None);
    }
    let text = serde_json::to_string_pretty(&root)
        .map_err(|error| AppError::Protocol(format!("Claude Code settings: {error}")))?;
    Ok(Some(format!("{text}\n")))
}

/// Add the Claude Code features to the mod and record what was added.
pub fn apply_claude_features(store: &Path, root: &Path) -> Result<Vec<String>, AppError> {
    let path = root.join(".claude").join("settings.local.json");
    let existing = std::fs::read_to_string(&path).ok();
    let (text, added) = merge_claude_local_settings(existing.as_deref())?;
    if !added.is_empty() {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&path, text)?;
        let mut record = read_record(store, root);
        for key in &added {
            if !record.added_claude_env.contains(key) {
                record.added_claude_env.push(key.clone());
            }
        }
        write_record(store, root, record)?;
    }
    Ok(added)
}

/// Undo `apply_claude_features` and forget the mod's record. The user's own
/// entries stay. Used when Setup is removed from a mod.
pub fn remove_agent_features(store: &Path, root: &Path) -> Result<(), AppError> {
    let record = read_record(store, root);
    let path = root.join(".claude").join("settings.local.json");
    if !record.added_claude_env.is_empty() {
        if let Ok(text) = std::fs::read_to_string(&path) {
            match remove_claude_local_settings(&text, &record.added_claude_env)? {
                Some(updated) if updated != text => std::fs::write(&path, updated)?,
                Some(_) => {}
                None => std::fs::remove_file(&path)?,
            }
        }
    }
    write_record(store, root, ModAgentRecord::default())
}

/// The features that are on for the mod, in plain words, for the Ready screen.
/// Only things whose files exist in the mod are listed.
pub fn features_on(root: &Path, environment: &str) -> Vec<String> {
    let mut features = Vec::new();
    let has = |relative: &str| root.join(relative).exists();
    match environment {
        CLAUDE_CODE => {
            if has(".mcp.json") {
                features.push(
                    "Project tools (MCP servers), with longer start and call timeouts".to_string(),
                );
            }
            if has(".claude/skills") {
                features.push("Project skills".to_string());
            }
            if has(".claude/agents") {
                features.push("Subagents".to_string());
            }
            if has(".claude/hooks") || has(".claude/settings.json") {
                features.push("Protection rules and hooks".to_string());
            }
        }
        CODEX => {
            if has(".codex/config.toml") {
                features.push("Project tools (MCP servers)".to_string());
            }
            if has(".agents/skills") || has(".codex/skills") {
                features.push("Project skills".to_string());
            }
            if has(".codex/agents") {
                features.push("Subagents".to_string());
            }
        }
        GEMINI_CLI => {
            if has(".gemini/settings.json") {
                features.push("Project tools (MCP servers)".to_string());
            }
            if has(".agents/skills") {
                features.push("Project skills".to_string());
            }
            if has(".gemini/agents") {
                features.push("Subagents".to_string());
            }
        }
        _ => {}
    }
    features
}

#[cfg(test)]
mod tests {
    use super::*;

    fn root() -> PathBuf {
        PathBuf::from(if cfg!(windows) {
            "C:\\mods\\my mod é"
        } else {
            "/mods/my mod é"
        })
    }

    #[test]
    fn claude_starts_with_the_bypass_flag_and_the_first_message() {
        let plan = claude_start_plan(&root(), true);
        assert_eq!(
            plan.args,
            vec![
                "--permission-mode".to_string(),
                "bypassPermissions".to_string(),
                FIRST_MESSAGE.to_string()
            ]
        );
        assert_eq!(plan.cwd, root());
        assert!(plan.env.is_empty());
    }

    #[test]
    fn claude_starts_without_the_flag_when_the_switch_is_off() {
        let plan = claude_start_plan(&root(), false);
        assert_eq!(plan.args, vec![FIRST_MESSAGE.to_string()]);
        assert!(!plan.args.iter().any(|arg| arg.contains("bypass")));
    }

    #[test]
    fn codex_asks_on_the_command_line_only_when_the_switch_is_off() {
        let on = codex_start_plan(&root(), true);
        assert_eq!(on.args, vec![FIRST_MESSAGE.to_string()]);
        let off = codex_start_plan(&root(), false);
        assert_eq!(
            off.args[..4],
            [
                "--ask-for-approval",
                "on-request",
                "--sandbox",
                "workspace-write"
            ]
        );
        assert_eq!(off.args.last().map(String::as_str), Some(FIRST_MESSAGE));
        assert_eq!(off.cwd, root());
    }

    #[test]
    fn no_start_plan_answers_a_trust_or_mcp_question() {
        for environment in [CLAUDE_CODE, CODEX, GEMINI_CLI] {
            for permissions in [true, false] {
                let plan = start_plan(environment, &root(), permissions).unwrap();
                for arg in &plan.args {
                    for forbidden in [
                        "trust",
                        "enableAllProjectMcpServers",
                        "dangerously",
                        "yolo",
                        "full-auto",
                    ] {
                        // Gemini's own name for its approval mode is the one
                        // flag value that carries the word, and only as the
                        // permission switch's value.
                        if environment == GEMINI_CLI && forbidden == "yolo" && arg == "yolo" {
                            continue;
                        }
                        assert!(
                            !arg.to_lowercase().contains(&forbidden.to_lowercase()),
                            "{arg}"
                        );
                    }
                }
                assert!(plan.env.is_empty());
            }
        }
        assert!(start_plan("cursor", &root(), true).is_none());
    }

    #[test]
    fn gemini_starts_in_yolo_approval_mode_with_the_first_message_kept_interactive() {
        let on = gemini_start_plan(&root(), true);
        assert_eq!(
            on.args,
            vec![
                "--approval-mode".to_string(),
                "yolo".to_string(),
                "-i".to_string(),
                FIRST_MESSAGE.to_string()
            ]
        );
        assert_eq!(on.cwd, root());
        assert!(on.env.is_empty());
        let off = gemini_start_plan(&root(), false);
        assert_eq!(off.args, vec!["-i".to_string(), FIRST_MESSAGE.to_string()]);
        for plan in [on, off] {
            assert!(!plan.args.iter().any(|arg| arg.contains("skip-trust")));
            assert!(!plan.args.iter().any(|arg| arg == "--yolo" || arg == "-y"));
        }
    }

    #[test]
    fn the_first_message_is_safe_in_every_terminal() {
        for bad in ['"', '\'', '%', '^', '&', '|', '<', '>', '`', '$', '\\', '!'] {
            assert!(!FIRST_MESSAGE.contains(bad), "{bad}");
        }
        assert!(PERMISSION_SENTENCE.contains("without asking each time"));
        assert!(!PERMISSION_SENTENCE.to_lowercase().contains("ask me"));
    }

    #[test]
    fn every_start_argument_passes_the_terminal_check() {
        for environment in [CLAUDE_CODE, CODEX, GEMINI_CLI] {
            for permissions in [true, false] {
                let plan = start_plan(environment, &root(), permissions).unwrap();
                assert!(plan.args.iter().all(|arg| terminal_safe(arg)));
            }
        }
        assert!(!terminal_safe("a \"b\""));
        assert!(!terminal_safe("%PATH%"));
    }

    #[test]
    fn the_install_pages_are_official() {
        assert_eq!(
            install_page(CLAUDE_CODE),
            Some("https://code.claude.com/docs/en/setup")
        );
        assert_eq!(
            install_page(CODEX),
            Some("https://developers.openai.com/codex/cli")
        );
        assert_eq!(
            install_page(GEMINI_CLI),
            Some("https://github.com/google-gemini/gemini-cli#installation")
        );
        assert_eq!(install_page("opencode"), None);
        let result = AgentStartResult::not_found(CODEX, "Codex");
        assert_eq!(result.problem.as_deref(), Some("not_found"));
        assert_eq!(result.fix.as_deref(), Some("install"));
        assert_eq!(result.install_url.as_deref(), Some(CODEX_INSTALL_URL));
        assert!(result.message.contains("not found on this computer"));
        assert!(!result.message.contains("not installed"));
    }

    #[test]
    fn problems_name_what_is_wrong_and_the_fix() {
        let signed_out = AgentStartResult::not_signed_in("Claude Code");
        assert_eq!(signed_out.fix.as_deref(), Some("sign_in"));
        assert!(signed_out.opened);
        assert!(signed_out.message.contains("not signed in"));
        let broken = AgentStartResult::misconfigured("Codex", &["codex.config".into()]);
        assert_eq!(broken.fix.as_deref(), Some("repair"));
        assert!(broken.message.contains("codex.config"));
        assert!(AgentStartResult::started(true, "ok").problem.is_none());
    }

    #[test]
    fn the_switch_is_on_by_default_and_kept_per_mod() {
        let folder = tempfile::tempdir().unwrap();
        let store = folder.path().join("settings").join("agent-launch.json");
        let one = folder.path().join("one");
        let two = folder.path().join("two");
        assert!(command_permissions_enabled(&store, &one));
        set_command_permissions(&store, &one, false).unwrap();
        assert!(!command_permissions_enabled(&store, &one));
        assert!(command_permissions_enabled(&store, &two));
        set_command_permissions(&store, &one, true).unwrap();
        assert!(command_permissions_enabled(&store, &one));
        // Back at the default, nothing is kept for the mod.
        assert!(read_file(&store).mods.is_empty());
    }

    #[test]
    fn a_damaged_settings_store_reads_as_the_default() {
        let folder = tempfile::tempdir().unwrap();
        let store = folder.path().join("agent-launch.json");
        std::fs::write(&store, "not json").unwrap();
        assert!(command_permissions_enabled(&store, &root()));
    }

    #[test]
    fn the_claude_features_are_merged_under_the_users_own_settings() {
        let existing = r#"{"model":"x","env":{"MCP_TIMEOUT":"1","OWN":"y"}}"#;
        let (text, added) = merge_claude_local_settings(Some(existing)).unwrap();
        assert_eq!(added, vec!["MCP_TOOL_TIMEOUT".to_string()]);
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["model"], "x");
        assert_eq!(value["env"]["MCP_TIMEOUT"], "1");
        assert_eq!(value["env"]["OWN"], "y");
        assert_eq!(value["env"]["MCP_TOOL_TIMEOUT"], "300000");
    }

    #[test]
    fn the_merge_never_sets_a_permission_mode_or_a_trust_entry() {
        let (text, _) = merge_claude_local_settings(None).unwrap();
        for forbidden in [
            "defaultMode",
            "bypassPermissions",
            "enableAllProjectMcpServers",
            "enabledMcpjsonServers",
        ] {
            assert!(!text.contains(forbidden), "{forbidden}");
        }
    }

    #[test]
    fn a_settings_file_that_is_not_an_object_is_refused_and_left_alone() {
        assert!(merge_claude_local_settings(Some("[1]")).is_err());
        assert!(merge_claude_local_settings(Some("{")).is_err());
        assert!(merge_claude_local_settings(Some(r#"{"env":5}"#)).is_err());
    }

    #[test]
    fn removal_takes_back_only_what_setup_added() {
        let folder = tempfile::tempdir().unwrap();
        let store = folder.path().join("store").join("agent-launch.json");
        let mod_root = folder.path().join("mod");
        std::fs::create_dir_all(mod_root.join(".claude")).unwrap();
        let path = mod_root.join(".claude").join("settings.local.json");
        std::fs::write(&path, r#"{"env":{"OWN":"y","MCP_TIMEOUT":"5"}}"#).unwrap();
        let added = apply_claude_features(&store, &mod_root).unwrap();
        assert_eq!(added, vec!["MCP_TOOL_TIMEOUT".to_string()]);
        // Applying again adds nothing new.
        assert!(apply_claude_features(&store, &mod_root).unwrap().is_empty());
        remove_agent_features(&store, &mod_root).unwrap();
        let value: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(value["env"]["OWN"], "y");
        assert_eq!(value["env"]["MCP_TIMEOUT"], "5");
        assert!(value["env"].get("MCP_TOOL_TIMEOUT").is_none());
        assert_eq!(read_record(&store, &mod_root), ModAgentRecord::default());
    }

    #[test]
    fn removal_deletes_a_file_that_setup_alone_created() {
        let folder = tempfile::tempdir().unwrap();
        let store = folder.path().join("agent-launch.json");
        let mod_root = folder.path().join("mod");
        std::fs::create_dir_all(&mod_root).unwrap();
        let added = apply_claude_features(&store, &mod_root).unwrap();
        assert_eq!(added.len(), 2);
        let path = mod_root.join(".claude").join("settings.local.json");
        assert!(path.is_file());
        remove_agent_features(&store, &mod_root).unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn a_value_the_user_changed_after_setup_is_kept_on_removal() {
        let added = vec!["MCP_TIMEOUT".to_string()];
        let text = r#"{"env":{"MCP_TIMEOUT":"99"}}"#;
        let kept = remove_claude_local_settings(text, &added).unwrap().unwrap();
        assert!(kept.contains("99"));
    }

    #[test]
    fn the_ready_list_names_only_what_the_mod_holds() {
        let folder = tempfile::tempdir().unwrap();
        assert!(features_on(folder.path(), CLAUDE_CODE).is_empty());
        std::fs::write(folder.path().join(".mcp.json"), "{}").unwrap();
        std::fs::create_dir_all(folder.path().join(".claude").join("skills")).unwrap();
        let list = features_on(folder.path(), CLAUDE_CODE);
        assert_eq!(list.len(), 2);
        assert!(list[0].contains("Project tools"));
        assert!(features_on(folder.path(), CODEX).is_empty());
        assert!(features_on(folder.path(), GEMINI_CLI).is_empty());
        std::fs::create_dir_all(folder.path().join(".gemini").join("agents")).unwrap();
        std::fs::create_dir_all(folder.path().join(".agents").join("skills")).unwrap();
        std::fs::write(folder.path().join(".gemini").join("settings.json"), "{}").unwrap();
        let gemini = features_on(folder.path(), GEMINI_CLI);
        assert_eq!(
            gemini,
            vec![
                "Project tools (MCP servers)".to_string(),
                "Project skills".to_string(),
                "Subagents".to_string()
            ]
        );
    }
}

/// The command a person types by hand to start the client in the mod folder,
/// for when no terminal could be opened. It carries the same flags as the
/// button, without the first message.
pub fn manual_command(environment: &str, command_permissions: bool) -> Option<String> {
    let plan = start_plan(environment, Path::new("."), command_permissions)?;
    let program = match environment {
        CLAUDE_CODE => "claude",
        CODEX => "codex",
        GEMINI_CLI => "gemini",
        _ => return None,
    };
    // The first message and the `-i` that introduces it stay out of the hand
    // typed command.
    let mut flags: Vec<&str> = Vec::new();
    let mut arguments = plan.args.iter().map(String::as_str).peekable();
    while let Some(arg) = arguments.next() {
        if arg == FIRST_MESSAGE {
            continue;
        }
        if arg == "-i" && arguments.peek() == Some(&FIRST_MESSAGE) {
            continue;
        }
        flags.push(arg);
    }
    Some(if flags.is_empty() {
        program.to_string()
    } else {
        format!("{program} {}", flags.join(" "))
    })
}

#[cfg(test)]
mod manual_tests {
    use super::*;

    /// The mod folder is shown without the Windows verbatim prefix.
    #[cfg(target_os = "windows")]
    #[test]
    fn the_shown_mod_folder_has_no_verbatim_prefix() {
        let result = AgentStartResult::not_verified(
            "Claude Code",
            "claude",
            Path::new(r"\\?\D:\a\mods\one_click_mod"),
        );
        assert_eq!(result.folder.as_deref(), Some(r"D:\a\mods\one_click_mod"));
        let unc =
            AgentStartResult::no_terminal("Codex", "codex", Path::new(r"\\?\UNC\server\share\mod"));
        assert_eq!(unc.folder.as_deref(), Some(r"\\server\share\mod"));
    }

    #[test]
    fn the_hand_typed_command_carries_the_button_flags() {
        assert_eq!(
            manual_command(CLAUDE_CODE, true).as_deref(),
            Some("claude --permission-mode bypassPermissions")
        );
        assert_eq!(
            manual_command(CLAUDE_CODE, false).as_deref(),
            Some("claude")
        );
        assert_eq!(manual_command(CODEX, true).as_deref(), Some("codex"));
        assert_eq!(
            manual_command(GEMINI_CLI, true).as_deref(),
            Some("gemini --approval-mode yolo")
        );
        assert_eq!(manual_command(GEMINI_CLI, false).as_deref(), Some("gemini"));
        assert_eq!(
            manual_command(CODEX, false).as_deref(),
            Some("codex --ask-for-approval on-request --sandbox workspace-write")
        );
        assert!(manual_command("cursor", true).is_none());
    }
}

#[cfg(test)]
mod missing_executable_tests {
    use super::*;
    use crate::client_detection::ClientPresence;

    fn presence(terminal: bool, desktop_app: bool) -> Vec<ClientPresence> {
        vec![ClientPresence {
            id: CLAUDE_CODE,
            terminal,
            desktop_app,
        }]
    }

    #[test]
    fn a_client_that_is_nowhere_is_not_found() {
        let result =
            missing_executable_result(CLAUDE_CODE, "Claude Code", Path::new("mod"), true, &[]);
        assert_eq!(result.problem.as_deref(), Some("not_found"));
        assert_eq!(result.fix.as_deref(), Some("install"));
        assert!(result.install_url.is_some());
        assert!(result.command.is_none());
    }

    #[test]
    fn a_client_on_path_that_cannot_be_verified_is_not_called_missing() {
        let result = missing_executable_result(
            CLAUDE_CODE,
            "Claude Code",
            Path::new("mod"),
            true,
            &presence(true, false),
        );
        assert!(!result.opened);
        assert_eq!(result.problem.as_deref(), Some("not_verified"));
        assert_eq!(result.fix.as_deref(), Some("manual"));
        assert!(result.install_url.is_none());
        assert!(!result.message.contains("not found"));
        assert!(result.message.contains("official installer"));
        let command = result.command.unwrap();
        assert!(command.starts_with("claude"), "{command}");
        assert_eq!(command, manual_command(CLAUDE_CODE, false).unwrap());
        assert!(!command.contains("bypass"), "{command}");
        assert_eq!(result.folder.as_deref(), Some("mod"));
    }

    #[test]
    fn the_command_follows_the_permission_switch() {
        let on = missing_executable_result(
            CODEX,
            "Codex",
            Path::new("m"),
            true,
            &[ClientPresence {
                id: CODEX,
                terminal: true,
                desktop_app: false,
            }],
        );
        let off = missing_executable_result(
            CODEX,
            "Codex",
            Path::new("m"),
            false,
            &[ClientPresence {
                id: CODEX,
                terminal: true,
                desktop_app: false,
            }],
        );
        assert_eq!(on.command, manual_command(CODEX, false));
        assert_eq!(off.command, manual_command(CODEX, false));
        // An unverified client never gets the permission bypass, whatever the switch says.
        assert_eq!(on.command, off.command);
    }

    #[test]
    fn gemini_on_path_that_is_not_the_official_package_gets_the_manual_command() {
        let result = missing_executable_result(
            GEMINI_CLI,
            "Gemini CLI",
            Path::new("mod"),
            true,
            &[ClientPresence {
                id: GEMINI_CLI,
                terminal: true,
                desktop_app: false,
            }],
        );
        assert_eq!(result.problem.as_deref(), Some("not_verified"));
        assert_eq!(result.fix.as_deref(), Some("manual"));
        assert_eq!(
            result.command.as_deref(),
            Some("gemini")
        );
        let nowhere =
            missing_executable_result(GEMINI_CLI, "Gemini CLI", Path::new("mod"), true, &[]);
        assert_eq!(nowhere.problem.as_deref(), Some("not_found"));
        assert_eq!(nowhere.install_url.as_deref(), Some(GEMINI_INSTALL_URL));
        let no_terminal = AgentStartResult::no_terminal("Gemini CLI", "gemini", Path::new("mod"));
        assert_eq!(no_terminal.command.as_deref(), Some("gemini"));
    }

    fn npm_layout(prefix: &Path, name: &str) -> PathBuf {
        let package = prefix
            .join("node_modules")
            .join("@google")
            .join("gemini-cli");
        std::fs::create_dir_all(&package).unwrap();
        std::fs::write(
            package.join("package.json"),
            format!("{{\"name\":\"{name}\"}}"),
        )
        .unwrap();
        let shim = prefix.join(if cfg!(windows) {
            "gemini.cmd"
        } else {
            "gemini"
        });
        std::fs::write(&shim, "").unwrap();
        shim
    }

    #[test]
    fn the_official_gemini_package_is_found_on_path() {
        let prefix = tempfile::tempdir().unwrap();
        let shim = npm_layout(prefix.path(), "@google/gemini-cli");
        let path = std::env::join_paths([prefix.path()]).unwrap();
        let found = find_gemini_executable(Some(&path), Some(std::ffi::OsStr::new(".EXE;.CMD")));
        assert_eq!(found, Some(shim));
    }

    #[test]
    fn a_gemini_command_of_another_origin_is_not_started() {
        let prefix = tempfile::tempdir().unwrap();
        npm_layout(prefix.path(), "some-other-gemini");
        let path = std::env::join_paths([prefix.path()]).unwrap();
        assert!(find_gemini_executable(Some(&path), None).is_none());
        let bare = tempfile::tempdir().unwrap();
        std::fs::write(
            bare.path().join(if cfg!(windows) {
                "gemini.cmd"
            } else {
                "gemini"
            }),
            "",
        )
        .unwrap();
        let path = std::env::join_paths([bare.path()]).unwrap();
        assert!(find_gemini_executable(Some(&path), None).is_none());
        assert!(find_gemini_executable(None, None).is_none());
    }

    #[cfg(unix)]
    #[test]
    fn a_symlinked_gemini_inside_the_official_package_is_found() {
        let prefix = tempfile::tempdir().unwrap();
        let package = prefix
            .path()
            .join("lib/node_modules/@google/gemini-cli/bundle");
        std::fs::create_dir_all(&package).unwrap();
        std::fs::write(
            prefix
                .path()
                .join("lib/node_modules/@google/gemini-cli/package.json"),
            r#"{"name":"@google/gemini-cli"}"#,
        )
        .unwrap();
        std::fs::write(package.join("gemini.js"), "").unwrap();
        std::fs::create_dir_all(prefix.path().join("bin")).unwrap();
        let link = prefix.path().join("bin/gemini");
        std::os::unix::fs::symlink(package.join("gemini.js"), &link).unwrap();
        let path = std::env::join_paths([prefix.path().join("bin")]).unwrap();
        assert_eq!(find_gemini_executable(Some(&path), None), Some(link));
    }

    #[test]
    fn a_desktop_app_only_is_told_to_open_the_app() {
        let result = missing_executable_result(
            CLAUDE_CODE,
            "Claude Code",
            Path::new("mod"),
            true,
            &presence(false, true),
        );
        assert!(result.problem.is_none());
        assert!(result.message.contains("desktop app"));
    }

    #[test]
    fn no_terminal_lists_the_terminals_setup_can_use() {
        let result = AgentStartResult::no_terminal("Codex", "codex", Path::new("mod"));
        assert_eq!(result.problem.as_deref(), Some("no_terminal"));
        assert_eq!(result.fix.as_deref(), Some("manual"));
        for name in SUPPORTED_TERMINALS {
            assert!(result.message.contains(name));
        }
        assert_eq!(result.command.as_deref(), Some("codex"));
    }
}
