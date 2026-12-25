use crate::descriptors::{parse_descriptor, validate_thumbnail_png};
use crate::git::read_git_head;
use crate::models::*;
use crate::process::find_path_executable;
use crate::security::{
    is_link_metadata, path_has_link_component, safe_join, sha256_file,
    validate_external_destination,
};
use crate::AppError;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(test)]
pub(crate) fn manifest_wiki_pages() -> Vec<String> {
    serde_json::from_slice::<RemoteManifest>(include_bytes!(
        "../../docs/source-manifest/hoi4-mod-setup.manifest.json"
    ))
    .map(|manifest| manifest.wiki.required_pages)
    .unwrap_or_default()
}

fn mcp_component_is_selected(state: &str) -> bool {
    !matches!(state, "not_selected" | "removed" | "unsupported_platform")
}

fn component_dependency_is_satisfied(component: &LockComponent) -> bool {
    component.validation.as_deref() == Some("pass")
        || (component.id == "mcp.hoi4_agent_tools"
            && matches!(
                component.validation.as_deref(),
                Some("planned_unavailable" | "unsupported_platform")
            ))
}

const AGENT_TREE_MAX_FILES: usize = 20_000;
const AGENT_TREE_MAX_DEPTH: usize = 16;

fn bounded_agent_files(root: &Path, suffix: &str) -> Option<Vec<PathBuf>> {
    let mut pending = vec![(root.to_path_buf(), 0usize)];
    let mut files = Vec::new();
    while let Some((directory, depth)) = pending.pop() {
        if depth > AGENT_TREE_MAX_DEPTH
            || path_has_link_component(&directory)
            || !fs::symlink_metadata(&directory).ok()?.is_dir()
        {
            return None;
        }
        for entry in fs::read_dir(&directory).ok()? {
            let entry = entry.ok()?;
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path).ok()?;
            if is_link_metadata(&metadata) || path_has_link_component(&path) {
                return None;
            }
            if metadata.is_dir() {
                pending.push((path, depth + 1));
            } else if metadata.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.ends_with(suffix))
            {
                files.push(path);
                if files.len() > AGENT_TREE_MAX_FILES {
                    return None;
                }
            }
        }
    }
    Some(files)
}

const TEMPLATE_TAGS: [&str; 4] = ["{{PROJECT_", "<PROJECT_", "[MOD_NAME]", "[MOD_PREFIX]"];

/// Why a project instruction file cannot be used, in words that name the file
/// and what helps. `None` when it is fine.
pub(crate) fn instruction_file_problem(project_root: &Path, name: &str) -> Option<String> {
    let path = project_root.join(name);
    if valid_instruction_file(&path) {
        return None;
    }
    if fs::symlink_metadata(&path).is_err() {
        return Some(format!("{name} is missing. Choose Repair to put it back."));
    }
    Some(match fs::read_to_string(&path) {
        Err(_) => format!("{name} cannot be read as text. Save it as UTF-8 text in your editor."),
        Ok(text) if text.trim().is_empty() => {
            format!("{name} is empty. Delete it, then choose Repair to put it back.")
        }
        Ok(text) => match TEMPLATE_TAGS.iter().find(|tag| text.contains(**tag)) {
            Some(tag) => format!(
                "{name} still contains the placeholder {tag}. Write your mod's own value there, or delete the file and choose Repair."
            ),
            None => format!("{name} is not a normal file. Remove it, then choose Repair."),
        },
    })
}

/// What is missing or damaged in the package of one coding client.
fn coding_environment_problem(project_root: &Path, environment: &str) -> Option<String> {
    use crate::coding_environment::Layout;
    let repair = |what: String| Some(format!("{what} Choose Repair to put it back."));
    let Some(client) = crate::coding_environment::native_client(environment) else {
        return (environment == crate::coding_environment::CODEX)
            .then(|| {
                if !project_root.join(".codex/config.toml").is_file() {
                    repair(".codex/config.toml is missing.".into())
                } else if !valid_subagent_tree(project_root) {
                    repair("The agent files for Codex are missing or damaged.".into())
                } else {
                    None
                }
            })
            .flatten();
    };
    if let Some(layout) = client
        .layout
        .iter()
        .find(|layout| !valid_layout(project_root, **layout))
    {
        return match layout {
            Layout::Text(path) => instruction_file_problem(project_root, path)
                .or_else(|| repair(format!("{path} is missing or empty."))),
            Layout::Json(path) => repair(format!("{path} is missing or damaged.")),
            Layout::Agents(folder, _) => repair(format!(
                "The agent files in {folder} are missing or damaged."
            )),
            Layout::Skills(folder) => {
                repair(format!("The skills in {folder} are missing or damaged."))
            }
        };
    }
    client
        .mcp
        .filter(|route| !registered_route(project_root, *route))
        .and_then(|route| repair(format!("{} has no entry for HOI4 Agent Tools.", route.path)))
}

/// Give the blocked rows about the project instructions and the coding clients
/// a message that names the file, instead of the sentence that describes the
/// check. A person cannot act on "Check is not satisfied".
pub(crate) fn name_blocking_files<'a>(
    report: &mut ReadinessReport,
    project_root: &Path,
    environments: impl IntoIterator<Item = &'a str>,
) {
    let environments: Vec<&str> = environments.into_iter().collect();
    for check in report
        .checks
        .iter_mut()
        .filter(|check| check.status == "block")
    {
        let problem = match check.id.as_str() {
            "codex.agents" => ["CLAUDE.md", "AGENTS.md"]
                .into_iter()
                .filter(|name| *name == "AGENTS.md" || project_root.join(name).exists())
                .find_map(|name| instruction_file_problem(project_root, name)),
            "coding.environments" => environments
                .iter()
                .find_map(|environment| coding_environment_problem(project_root, environment)),
            _ => None,
        };
        if problem.is_some() {
            check.message = problem;
        }
    }
}

/// The failing rows of a report as one line for the diagnostics log, with the
/// setup record they belong to. `None` when nothing blocks.
pub(crate) fn readiness_diagnostic(
    report: &ReadinessReport,
    lock: Option<&InstallationLock>,
) -> Option<String> {
    let blocking: Vec<String> = report
        .checks
        .iter()
        .filter(|check| check.blocking && check.status == "block")
        .map(|check| {
            format!(
                "{} ({})",
                check.id,
                check.message.as_deref().unwrap_or("no reason given")
            )
        })
        .collect();
    if blocking.is_empty() {
        return None;
    }
    let record = match lock {
        Some(lock) => format!(
            "setup of {}, kit {}",
            lock.updated_at.as_deref().unwrap_or(&lock.installed_at),
            lock.source
                .release
                .as_deref()
                .unwrap_or(&lock.source.revision)
        ),
        None => "no setup record".into(),
    };
    Some(format!("blocked, {record}: {}", blocking.join(", ")))
}

fn valid_instruction_file(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .ok()
        .is_some_and(|metadata| metadata.is_file() && !path_has_link_component(path))
        && fs::read_to_string(path).ok().is_some_and(|text| {
            !text.trim().is_empty() && !TEMPLATE_TAGS.iter().any(|tag| text.contains(tag))
        })
}

/// AGENTS.md must be valid; the canonical CLAUDE.md must be valid too when
/// the project has one.
pub(crate) fn valid_agents_file(project_root: &Path) -> bool {
    let claude = project_root.join("CLAUDE.md");
    valid_instruction_file(&project_root.join("AGENTS.md"))
        && (!claude.exists() || valid_instruction_file(&claude))
}

/// Canonical skill library first (`.claude/skills`, manifest major 3), then
/// the runtime copy or the older canonical location (`.agents/skills`).
pub(crate) const SKILL_ROOTS: [&str; 2] = [".claude/skills", ".agents/skills"];
/// Canonical Claude Code agents first, then Codex agent files.
pub(crate) const AGENT_ROOTS: [&str; 2] = [".claude/agents", ".codex/agents"];

/// The folder that holds the project's canonical skills.
pub(crate) fn canonical_skill_root(project_root: &Path) -> &'static str {
    SKILL_ROOTS
        .into_iter()
        .find(|root| project_root.join(root).is_dir())
        .unwrap_or(SKILL_ROOTS[0])
}

/// The folder that holds the project's canonical subagents.
pub(crate) fn canonical_agent_root(project_root: &Path) -> &'static str {
    if bounded_agent_files(&project_root.join(AGENT_ROOTS[0]), ".md")
        .is_some_and(|files| !files.is_empty())
        || !project_root.join(AGENT_ROOTS[1]).is_dir()
    {
        AGENT_ROOTS[0]
    } else {
        AGENT_ROOTS[1]
    }
}

fn valid_frontmatter_files(files: &[PathBuf]) -> bool {
    files.iter().all(|path| {
        fs::read_to_string(path).ok().is_some_and(|text| {
            let text = text.replace("\r\n", "\n");
            text.starts_with("---\n") && text.contains("\nname:") && text.contains("\ndescription:")
        })
    })
}

/// Every skill tree that exists must be complete and parse; at least one must.
pub(crate) fn valid_skill_tree(project_root: &Path) -> bool {
    let mut found = false;
    for root in SKILL_ROOTS {
        let root = project_root.join(root);
        if !root.exists() {
            continue;
        }
        let Some(files) = bounded_agent_files(&root, "SKILL.md") else {
            return false;
        };
        if files.is_empty() || !valid_frontmatter_files(&files) {
            return false;
        }
        found = true;
    }
    found
}

/// Canonical Claude Code agents need valid frontmatter; Codex agent files,
/// when present, must parse and start without inherited context. At least one
/// of the two trees must exist.
pub(crate) fn valid_subagent_tree(project_root: &Path) -> bool {
    let claude = project_root.join(AGENT_ROOTS[0]);
    let codex = project_root.join(AGENT_ROOTS[1]);
    let claude_files = if claude.exists() {
        match bounded_agent_files(&claude, ".md") {
            Some(files) => files,
            None => return false,
        }
    } else {
        Vec::new()
    };
    if !valid_frontmatter_files(&claude_files) {
        return false;
    }
    if !codex.exists() {
        return !claude_files.is_empty();
    }
    valid_codex_subagent_tree(&codex)
}

fn valid_codex_subagent_tree(root: &Path) -> bool {
    let Some(files) = bounded_agent_files(root, ".toml") else {
        return false;
    };
    !files.is_empty()
        && files.iter().all(|path| {
            let Ok(text) = fs::read_to_string(path) else {
                return false;
            };
            let Ok(value) = toml::from_str::<toml::Value>(&text) else {
                return false;
            };
            match value.get("fork_context").and_then(toml::Value::as_bool) {
                Some(value) => !value,
                None => text.contains("fork_context=false"),
            }
        })
}

fn valid_json_file(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .ok()
        .is_some_and(|metadata| metadata.is_file() && !is_link_metadata(&metadata))
        && fs::read(path)
            .ok()
            .is_some_and(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).is_ok())
}

fn valid_text_file(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .ok()
        .is_some_and(|metadata| metadata.is_file() && !is_link_metadata(&metadata))
        && fs::read_to_string(path)
            .ok()
            .is_some_and(|text| !text.trim().is_empty())
}

/// How readiness checks a selected client's HOI4 Agent Tools registration.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum McpCheck {
    /// MCP is not installed for this client on this platform.
    NotRequired,
    /// The client's project MCP file must register the shared route.
    Route,
    /// An older package installed a file the client never read; only its
    /// structure is checked until the next update moves the route.
    LegacyFile,
}

/// The MCP check for one client, given the components the installation
/// selected.
pub(crate) fn native_mcp_check<'a>(
    environment: &str,
    selected_components: impl Iterator<Item = &'a str> + Clone,
    platform: Platform,
) -> McpCheck {
    if !crate::coding_environment::native_registration_required(
        environment,
        selected_components.clone(),
        platform,
    ) {
        return McpCheck::NotRequired;
    }
    let legacy = crate::coding_environment::native_client(environment)
        .and_then(|client| client.legacy_mcp)
        .is_some_and(|legacy| {
            selected_components
                .clone()
                .any(|selected| selected == legacy.component_id)
        });
    if legacy {
        McpCheck::LegacyFile
    } else {
        McpCheck::Route
    }
}

fn valid_skill_folder(root: &Path) -> bool {
    bounded_agent_files(root, "SKILL.md")
        .is_some_and(|files| !files.is_empty() && valid_frontmatter_files(&files))
}

fn valid_layout(project_root: &Path, layout: crate::coding_environment::Layout) -> bool {
    use crate::coding_environment::Layout;
    match layout {
        Layout::Text(path) => valid_text_file(&project_root.join(path)),
        Layout::Json(path) => valid_json_file(&project_root.join(path)),
        Layout::Agents(folder, extension) => {
            bounded_agent_files(&project_root.join(folder), extension).is_some_and(|files| {
                !files.is_empty() && files.iter().all(|path| valid_text_file(path))
            })
        }
        Layout::Skills(folder) => valid_skill_folder(&project_root.join(folder)),
    }
}

fn registered_route(project_root: &Path, mcp: crate::coding_environment::NativeMcp) -> bool {
    crate::flatten::read_bounded_regular_file_no_follow_under_root(
        project_root,
        mcp.path,
        crate::native_mcp::MAX_CONFIG_BYTES as u64,
    )
    .ok()
    .is_some_and(|bytes| {
        crate::native_mcp::registration(mcp.format, &bytes)
            .ok()
            .flatten()
            .is_some()
    })
}

/// Validate the complete native package for one coding client. Native
/// projections are generated from the canonical Claude Code files by the
/// source synchronizers; readiness checks their presence and parseability
/// without executing a client.
#[cfg(test)]
fn valid_coding_environment(project_root: &Path, environment: &str) -> bool {
    valid_coding_environment_with_mcp(project_root, environment, McpCheck::Route)
}

pub(crate) fn valid_coding_environment_with_mcp(
    project_root: &Path,
    environment: &str,
    mcp: McpCheck,
) -> bool {
    if environment == crate::coding_environment::CODEX {
        // The Codex MCP route is checked by the dedicated Codex detection.
        return fs::read_to_string(project_root.join(".codex/config.toml"))
            .ok()
            .is_some_and(|text| toml::from_str::<toml::Value>(&text).is_ok())
            && valid_subagent_tree(project_root);
    }
    let Some(client) = crate::coding_environment::native_client(environment) else {
        // An environment declared only by the manifest has no built-in layout
        // check; its installed files are verified by the managed-file checks.
        return crate::coding_environment::is_supported(environment);
    };
    client
        .layout
        .iter()
        .all(|layout| valid_layout(project_root, *layout))
        && match mcp {
            McpCheck::NotRequired => true,
            McpCheck::LegacyFile => client
                .legacy_mcp
                .is_some_and(|legacy| valid_json_file(&project_root.join(legacy.path))),
            McpCheck::Route => client
                .mcp
                .is_some_and(|route| registered_route(project_root, route)),
        }
}

fn native_mcp_check_for_lock(
    components: &[LockComponent],
    files: &[LockedFile],
    environment: &str,
    platform: Platform,
) -> McpCheck {
    // The legacy structural check applies only while the legacy component
    // still owns its locked file; an update that retired the file or released
    // it from management moves the client to its current route.
    let legacy =
        crate::coding_environment::native_client(environment).and_then(|client| client.legacy_mcp);
    native_mcp_check(
        environment,
        components
            .iter()
            .filter(|component| {
                mcp_component_is_selected(&component.state)
                    && !(component.id == crate::mcp::COMPONENT_ID
                        && matches!(
                            component.validation.as_deref(),
                            Some("planned_unavailable" | "unsupported_platform")
                        ))
                    && !legacy.is_some_and(|legacy| {
                        component.id == legacy.component_id
                            && !files.iter().any(|file| {
                                !file.external
                                    && file.component_id == legacy.component_id
                                    && file
                                        .path
                                        .replace('\\', "/")
                                        .eq_ignore_ascii_case(legacy.path)
                            })
                    })
            })
            .map(|component| component.id.as_str()),
        platform,
    )
}

pub(crate) fn flattened_artifact_status(
    project_root: &Path,
    artifacts: &[GeneratedArtifact],
) -> String {
    if artifacts.is_empty()
        || artifacts.iter().any(|artifact| {
            !artifact
                .destination
                .replace('\\', "/")
                .starts_with("chatgpt_project_sources/")
                || safe_join(project_root, &artifact.destination)
                    .ok()
                    .and_then(|path| fs::symlink_metadata(path).ok())
                    .is_none_or(|metadata| is_link_metadata(&metadata) || !metadata.is_file())
                || safe_join(project_root, &artifact.destination)
                    .ok()
                    .and_then(|path| sha256_file(&path).ok())
                    .is_none_or(|hash| hash != artifact.expected_sha256)
        })
    {
        return "block".into();
    }
    let has_agents = artifacts
        .iter()
        .any(|artifact| artifact.destination == "chatgpt_project_sources/AGENTS.md");
    let has_readme = artifacts
        .iter()
        .any(|artifact| artifact.destination == "chatgpt_project_sources/README.md");
    if has_agents && has_readme {
        "pass".into()
    } else {
        "block".into()
    }
}

pub(crate) fn flattened_lock_status(project_root: &Path, lock: &InstallationLock) -> String {
    if !lock.flatten_chat_sources {
        return "not_selected".into();
    }
    let artifacts = lock
        .files
        .iter()
        .filter(|file| file.component_id == "codex.chat_flatten" && !file.external)
        .map(|file| GeneratedArtifact {
            component_id: file.component_id.clone(),
            destination: file.path.clone(),
            content: file.generated_content.clone().unwrap_or_default(),
            expected_sha256: file.installed_sha256.clone(),
            external: false,
            bytes: file.generated_bytes.clone(),
        })
        .collect::<Vec<_>>();
    flattened_artifact_status(project_root, &artifacts)
}

fn locked_file_destination(
    project_root: &Path,
    file: &LockedFile,
) -> Result<std::path::PathBuf, AppError> {
    if file.external {
        validate_external_destination(&file.path)
    } else {
        safe_join(project_root, &file.path)
    }
}

#[cfg(unix)]
fn locked_executable_state_matches(path: &Path, expected: bool) -> bool {
    use std::os::unix::fs::PermissionsExt;

    fs::symlink_metadata(path)
        .ok()
        .filter(|metadata| metadata.is_file() && !is_link_metadata(metadata))
        .is_some_and(|metadata| (metadata.permissions().mode() & 0o111 != 0) == expected)
}

#[cfg(not(unix))]
fn locked_executable_state_matches(_path: &Path, _expected: bool) -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadinessInput {
    pub project_id: String,
    pub project_root: String,
    #[serde(default)]
    pub selected_components: Vec<String>,
    #[serde(default = "crate::models::default_coding_environment")]
    pub primary_coding_environment: String,
    #[serde(default)]
    pub additional_coding_environments: Vec<String>,
    #[serde(default)]
    pub coding_environments_status: String,
    #[serde(default)]
    pub source_verified: bool,
    #[serde(default)]
    pub descriptors_valid: bool,
    #[serde(default)]
    pub launcher_valid: bool,
    #[serde(default)]
    pub thumbnail_valid: bool,
    #[serde(default)]
    pub structure_valid: bool,
    #[serde(default)]
    pub agents_valid: bool,
    #[serde(default)]
    pub skills_valid: bool,
    #[serde(default)]
    pub subagents_valid: bool,
    #[serde(default)]
    pub codex_valid: bool,
    #[serde(default)]
    pub codex_authenticated: bool,
    #[serde(default)]
    pub codex_analysis_status: String,
    #[serde(default)]
    pub codex_confirmed_field_count: u32,
    #[serde(default = "crate::models::default_ai_provider")]
    pub ai_provider: String,
    #[serde(default = "crate::models::default_ai_model")]
    pub ai_model: String,
    #[serde(default)]
    pub ai_authenticated: bool,
    #[serde(default)]
    pub ai_analysis_status: String,
    #[serde(default)]
    pub ai_confirmed_field_count: u32,
    #[serde(default)]
    pub flatten_status: String,
    #[serde(default)]
    pub mcp_status: String,
    #[serde(default)]
    pub mcp_blocking: bool,
    #[serde(default)]
    pub wiki_status: String,
    #[serde(default)]
    pub wiki_required_pages: Vec<String>,
    #[serde(default)]
    pub wiki_broken_links: Vec<String>,
    #[serde(default)]
    pub git_status: String,
    #[serde(default)]
    pub environment_status: String,
    #[serde(default)]
    pub hashes_valid: bool,
    /// Text files the user or a coding agent edited since Setup last ran. Fine, and named.
    #[serde(default)]
    pub edited_files: Vec<String>,
    /// Setup files that are missing, or changed where nobody edits by hand.
    #[serde(default)]
    pub damaged_files: Vec<String>,
    #[serde(default)]
    pub conflict_status: String,
    #[serde(default)]
    pub dependency_status: String,
    #[serde(default)]
    pub workflow_3d_state: String,
    /// Why the 3D setup did not finish, in its own words.
    #[serde(default)]
    pub workflow_3d_reason: String,
    /// State of the development tools step (`runtime.agent_sync`) in the lock:
    /// empty when the project never had one.
    #[serde(default)]
    pub development_tools_state: String,
    #[serde(default)]
    pub development_tools_reason: String,
    #[serde(default)]
    pub workflow_super_events_state: String,
    #[serde(default)]
    pub live_testing: Option<LiveTestingSelection>,
    #[serde(default)]
    pub live_testing_runtime_state: String,
    /// Why Live Tools is not installed, in the installer's own words.
    #[serde(default)]
    pub live_testing_runtime_reason: String,
    /// The state and reason of the selected hoi4-imagegen tool, empty when it is not selected.
    #[serde(default)]
    pub imagegen_state: String,
    #[serde(default)]
    pub imagegen_reason: String,
    #[serde(default)]
    pub portrait_provider: String,
    #[serde(default)]
    pub portrait_provider_status: String,
    /// Provenance is copied from the exact locked manifest. Readiness does
    /// not substitute a newer bundled manifest for an installed revision.
    #[serde(default = "crate::models::default_unknown_status")]
    pub source_license_status: String,
    #[serde(default = "crate::models::default_unknown_status")]
    pub wiki_source_status: String,
    #[serde(default = "crate::models::default_unknown_status")]
    pub wiki_license_status: String,
    #[serde(default)]
    pub notes: Vec<String>,
}

impl Default for ReadinessInput {
    fn default() -> Self {
        Self {
            project_id: "project".into(),
            project_root: ".".into(),
            selected_components: vec![],
            primary_coding_environment: "codex".into(),
            additional_coding_environments: vec![],
            // Standalone readiness inputs predate environment selection. The
            // transaction and project adapters provide an explicit status
            // after checking the selected native package on disk.
            coding_environments_status: "pass".into(),
            source_verified: false,
            descriptors_valid: false,
            launcher_valid: false,
            thumbnail_valid: false,
            structure_valid: false,
            agents_valid: false,
            skills_valid: false,
            subagents_valid: false,
            codex_valid: false,
            codex_authenticated: false,
            codex_analysis_status: "blocked".into(),
            codex_confirmed_field_count: 0,
            ai_provider: crate::models::default_ai_provider(),
            ai_model: crate::models::default_ai_model(),
            ai_authenticated: false,
            ai_analysis_status: "blocked".into(),
            ai_confirmed_field_count: 0,
            flatten_status: "not_selected".into(),
            mcp_status: "not_selected".into(),
            mcp_blocking: false,
            wiki_status: "not_selected".into(),
            wiki_required_pages: vec![],
            wiki_broken_links: vec![],
            git_status: "not_selected".into(),
            environment_status: "not_selected".into(),
            hashes_valid: false,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            workflow_3d_state: "not_selected".into(),
            workflow_3d_reason: String::new(),
            development_tools_state: String::new(),
            development_tools_reason: String::new(),
            workflow_super_events_state: "not_selected".into(),
            live_testing: None,
            live_testing_runtime_state: String::new(),
            live_testing_runtime_reason: String::new(),
            imagegen_state: String::new(),
            imagegen_reason: String::new(),
            portrait_provider: "disabled".into(),
            portrait_provider_status: "not_selected".into(),
            source_license_status: "unknown".into(),
            wiki_source_status: "unknown".into(),
            wiki_license_status: "unknown".into(),
            notes: vec![],
        }
    }
}

pub fn evaluate(input: &ReadinessInput) -> ReadinessReport {
    let mut checks = Vec::new();
    let project_path = Path::new(&input.project_root);
    let skill_root = format!("{}/", canonical_skill_root(project_path));
    let agent_root = format!("{}/", canonical_agent_root(project_path));
    let ai_provider = if input.ai_provider.trim().is_empty() {
        "codex"
    } else {
        input.ai_provider.trim()
    };
    let ai_model = if input.ai_model.trim().is_empty() {
        "default"
    } else {
        input.ai_model.trim()
    };
    let codex_integration_selected = input
        .selected_components
        .iter()
        .any(|component| component == "codex.config" || component == "environment.codex.config");
    let launcher_required = input
        .selected_components
        .iter()
        .any(|component| component == "project.launcher_descriptor");
    let thumbnail_required = input
        .selected_components
        .iter()
        .any(|component| component == "project.thumbnail");
    add_bool_check(
        &mut checks,
        "source.revision",
        "Source revision",
        "dependency",
        input.source_verified,
        true,
        "The manifest and selected files share one verified exact revision.",
        "source",
    );
    let license_status = if input.source_license_status.trim().is_empty() {
        "unknown"
    } else {
        input.source_license_status.trim()
    };
    let wiki_source_status = if input.wiki_source_status.trim().is_empty() {
        "unknown"
    } else {
        input.wiki_source_status.trim()
    };
    let wiki_license_status = if input.wiki_license_status.trim().is_empty() {
        "unknown"
    } else {
        input.wiki_license_status.trim()
    };
    add_status_check(
        &mut checks,
        "source.license_metadata",
        "Source license metadata",
        "dependency",
        license_status,
        false,
        "License evidence is shown from the manifest and is never inferred.",
        "manifest.repository.license_evidence",
    );
    add_status_check(
        &mut checks,
        "wiki.provenance",
        "Wiki source provenance",
        "wiki",
        wiki_source_status,
        false,
        "Wiki provenance is shown from the manifest and is never invented.",
        "manifest.wiki.provenance",
    );
    add_status_check(
        &mut checks,
        "wiki.license_metadata",
        "Wiki license metadata",
        "wiki",
        wiki_license_status,
        false,
        "Wiki license evidence is shown from the exact locked manifest and is never inferred.",
        "manifest.wiki.provenance.license_status",
    );
    add_bool_check(
        &mut checks,
        "descriptor.project",
        "Project descriptor",
        "descriptor",
        input.descriptors_valid,
        true,
        "The internal descriptor parses and contains the required project metadata.",
        "descriptor.mod",
    );
    add_status_check(
        &mut checks,
        "launcher.registration",
        "Launcher registration",
        "launcher",
        if !launcher_required {
            "not_selected"
        } else if input.launcher_valid {
            "pass"
        } else {
            "block"
        },
        launcher_required,
        if launcher_required {
            "The external launcher descriptor resolves to the reviewed project root."
        } else {
            "No external launcher descriptor was selected. Launcher discovery has not been verified."
        },
        "HOI4 user mod directory",
    );
    add_status_check(
        &mut checks,
        "thumbnail.integrity",
        "Thumbnail integrity",
        "thumbnail",
        if !thumbnail_required {
            "not_selected"
        } else if input.thumbnail_valid {
            "pass"
        } else {
            "block"
        },
        thumbnail_required,
        if thumbnail_required {
            "thumbnail.png is a valid decoded PNG and is hash-tracked."
        } else {
            "No managed thumbnail was selected."
        },
        "thumbnail.png",
    );
    add_bool_check(
        &mut checks,
        "structure.core",
        "Project structure",
        "structure",
        input.structure_valid,
        true,
        "The selected structure profile is present.",
        "project root",
    );
    add_bool_check(
        &mut checks,
        "codex.agents",
        "Project instructions",
        "codex",
        input.agents_valid,
        true,
        "Project instructions are present and contain no unresolved template tokens.",
        "CLAUDE.md and AGENTS.md",
    );
    add_bool_check(
        &mut checks,
        "skills.core",
        "Workflow skills",
        "skill",
        input.skills_valid,
        true,
        "Selected skills are present and valid.",
        &skill_root,
    );
    add_bool_check(
        &mut checks,
        "subagents.core",
        "Bounded subagents",
        "subagent",
        input.subagents_valid,
        true,
        "Subagent definitions parse and start without inherited conversation context.",
        &agent_root,
    );
    add_bool_check(
        &mut checks,
        "codex.config",
        "Codex project configuration",
        "ai",
        !codex_integration_selected || input.codex_valid,
        codex_integration_selected,
        if codex_integration_selected {
            "Project Codex configuration parses and preserves unrelated entries."
        } else {
            "Codex project configuration was not selected."
        },
        ".codex/config.toml",
    );
    let authenticated = if ai_provider == "codex" {
        input.codex_authenticated
    } else {
        input.ai_authenticated
    };
    let analysis_status = if ai_provider == "codex" {
        input.codex_analysis_status.as_str()
    } else {
        input.ai_analysis_status.as_str()
    };
    let confirmed_field_count = if ai_provider == "codex" {
        input.codex_confirmed_field_count
    } else {
        input.ai_confirmed_field_count
    };
    let analysis_passed = analysis_status == "confirmed" && confirmed_field_count > 0;
    let auth_check_id = if ai_provider == "codex" {
        "codex.authenticated"
    } else {
        "ai.authenticated"
    };
    let provider_label = crate::ai::profile(ai_provider)
        .map(|profile| profile.display_name)
        .unwrap_or_else(|| ai_provider.to_string());
    let auth_label = if ai_provider == "codex" {
        "ChatGPT Codex authentication".to_string()
    } else if ai_provider == crate::claude_code::PROVIDER_ID {
        "Claude account sign-in".to_string()
    } else {
        format!("{provider_label} connection")
    };
    let auth_message = if ai_provider == "codex" {
        "The official Codex App Server reported an authenticated ChatGPT account during setup."
            .to_string()
    } else if ai_provider == crate::claude_code::PROVIDER_ID {
        "Claude Code reported a signed-in Claude account during setup.".to_string()
    } else {
        format!("The {provider_label} provider connection is available for semantic planning.")
    };
    let auth_path = if ai_provider == "codex" {
        "codex app-server account/read"
    } else if ai_provider == crate::claude_code::PROVIDER_ID {
        "claude auth status"
    } else {
        "OS credential vault or local endpoint"
    };
    add_bool_check(
        &mut checks,
        auth_check_id,
        &auth_label,
        "ai",
        authenticated,
        true,
        &auth_message,
        auth_path,
    );
    let analysis_check_id = if ai_provider == "codex" {
        "analysis.chatgpt"
    } else {
        "analysis.ai"
    };
    let analysis_label = if ai_provider == "codex" {
        "ChatGPT Codex analysis".to_string()
    } else {
        format!("{provider_label} semantic analysis")
    };
    let analysis_message = if ai_provider == "codex" {
        "Required schema-constrained Codex proposals were confirmed before planning.".to_string()
    } else {
        format!(
            "Required schema-constrained {provider_label} proposals were confirmed before planning."
        )
    };
    add_bool_check(
        &mut checks,
        analysis_check_id,
        &analysis_label,
        "analysis",
        analysis_passed,
        true,
        &analysis_message,
        ".hoi4-mod-setup/install.lock.json",
    );
    add_status_check(
        &mut checks,
        "mcp.hoi4",
        "HOI4 MCP route",
        "mcp",
        &input.mcp_status,
        input.mcp_blocking,
        "MCP state comes from the manifest-declared route; unsupported commands are not run.",
        ".codex/config.toml",
    );
    add_status_check(
        &mut checks,
        "codex.chat_flatten",
        "ChatGPT Chat sources",
        "ai",
        &input.flatten_status,
        false,
        "The optional flattened source folder is checked against its installed hashes.",
        "chatgpt_project_sources/",
    );
    add_wiki_check(&mut checks, input);
    add_status_check(
        &mut checks,
        "git.project",
        "Git setup",
        "git",
        &input.git_status,
        false,
        "Git is reported as selected, preserved, or intentionally skipped.",
        ".git",
    );
    add_status_check(
        &mut checks,
        "environment.required",
        "Required environment",
        "environment",
        &input.environment_status,
        true,
        "Secrets are available through the OS credential vault without entering the project.",
        "OS credential vault",
    );
    add_status_check(
        &mut checks,
        "coding.environments",
        "Coding environments",
        "coding_environment",
        &input.coding_environments_status,
        true,
        "Every selected coding client has its complete native package and synchronized agents.",
        ".codex/, .claude/, .cursor/, .qoder/, or .opencode/",
    );
    checks.push(managed_files_check(input));
    add_status_check(
        &mut checks,
        "conflicts.resolved",
        "Conflicts",
        "conflict",
        &input.conflict_status,
        true,
        "Every modified destination has a reviewed valid action.",
        "installation plan",
    );
    add_status_check(
        &mut checks,
        "dependencies.core",
        "Dependencies",
        "dependency",
        &input.dependency_status,
        true,
        "Selected component dependencies are complete and supported.",
        "manifest",
    );
    // A project written by an earlier release can still record a live testing
    // option that no longer exists. It is read as "none" and gets no row.
    if let Some(selection) = input
        .live_testing
        .as_ref()
        .map(crate::live_testing::normalize)
    {
        if selection.provider == "hoi4_live_tools" {
            let configured = matches!(input.live_testing_runtime_state.as_str(), "ready");
            checks.push(ReadinessCheck {
                id: "workflow.live_testing".into(),
                category: "workflow".into(),
                label: "Live testing".into(),
                status: if configured { "pass" } else { "warn" }.into(),
                blocking: false,
                message: Some(if configured {
                    "Provider configured. Gameplay has not been verified.".into()
                } else {
                    not_installed_message("HOI4 Live Tools", &input.live_testing_runtime_reason)
                }),
                evidence: vec![ReadinessEvidence {
                    kind: "provider_state".into(),
                    value: json!({"provider":selection.provider,"gameplay_verified":false}),
                    path: Some(".hoi4-mod-setup/install.lock.json".into()),
                }],
            });
        }
    }
    // An installed image tool has its own card. Only a failed installation gets a row.
    if input.imagegen_state == "incomplete" {
        checks.push(ReadinessCheck {
            id: "imagegen.hoi4_imagegen".into(),
            category: "workflow".into(),
            label: "Image generation".into(),
            status: "warn".into(),
            blocking: false,
            message: Some(not_installed_message(
                "hoi4-imagegen",
                &input.imagegen_reason,
            )),
            evidence: vec![ReadinessEvidence {
                kind: "provider_state".into(),
                value: json!({"state": input.imagegen_state}),
                path: Some(".hoi4-mod-setup/install.lock.json".into()),
            }],
        });
    }
    add_workflow_3d_check(
        &mut checks,
        &input.workflow_3d_state,
        &input.workflow_3d_reason,
    );
    add_development_tools_check(
        &mut checks,
        &input.development_tools_state,
        &input.development_tools_reason,
    );
    add_super_events_check(&mut checks, &input.workflow_super_events_state);
    add_portrait_check(
        &mut checks,
        &input.portrait_provider,
        &input.portrait_provider_status,
    );

    let mut summary = ReadinessSummary::default();
    let mut blocking_ids = Vec::new();
    for check in &checks {
        match check.status.as_str() {
            "pass" => summary.pass += 1,
            "warn" | "unsupported_platform" => summary.warn += 1,
            "block" => {
                summary.block += 1;
                if check.blocking {
                    blocking_ids.push(check.id.clone());
                }
            }
            "not_selected" => summary.not_selected += 1,
            "planned_unavailable" => summary.planned_unavailable += 1,
            _ => summary.warn += 1,
        }
    }
    let enabled = blocking_ids.is_empty();
    let mut notes = input.notes.clone();
    notes.push("Optional workflow status does not block core AI readiness.".into());
    let persisted_analysis_status = if analysis_passed {
        "confirmed"
    } else {
        "block"
    };
    let blocking_check_ids = blocking_ids.clone();
    let mut open_in_codex_blocking_ids = blocking_ids;
    if !codex_integration_selected {
        open_in_codex_blocking_ids.push("codex.config".into());
    }
    ReadinessReport {
        schema_version: "1.0.0".into(),
        report_id: uuid::Uuid::new_v4(),
        project_id: input.project_id.clone(),
        generated_at: Utc::now().to_rfc3339(),
        codex: ReadinessCodexSummary {
            provider: ai_provider.into(),
            model: ai_model.into(),
            integration: crate::ai::integration_and_auth_mode(ai_provider).0.into(),
            auth_mode: crate::ai::integration_and_auth_mode(ai_provider).1.into(),
            authenticated_during_setup: authenticated,
            analysis_status: persisted_analysis_status.into(),
            confirmed_field_count,
            no_account_metadata_persisted: true,
            blocking_check_ids: blocking_check_ids.clone(),
        },
        checks,
        summary,
        core_ready: enabled,
        open_in_codex: OpenInCodex {
            enabled: codex_integration_selected && enabled,
            blocking_check_ids: open_in_codex_blocking_ids,
            command_preview: (codex_integration_selected && enabled)
                .then(|| format!("codex app \"{}\"", input.project_root)),
        },
        notes,
    }
}

#[allow(clippy::too_many_arguments)]
fn add_bool_check(
    checks: &mut Vec<ReadinessCheck>,
    id: &str,
    label: &str,
    category: &str,
    passed: bool,
    blocking: bool,
    message: &str,
    path: &str,
) {
    checks.push(ReadinessCheck {
        id: id.into(),
        category: category.into(),
        label: label.into(),
        status: if passed { "pass" } else { "block" }.into(),
        blocking,
        message: Some(if passed {
            message.to_string()
        } else {
            format!("{message} Check is not satisfied.")
        }),
        evidence: vec![ReadinessEvidence {
            kind: "state".into(),
            value: json!(passed),
            path: Some(path.into()),
        }],
    });
}

/// "CLAUDE.md", "CLAUDE.md and AGENTS.md" or "CLAUDE.md, AGENTS.md and 3 more".
pub(crate) fn name_files(files: &[String]) -> String {
    match files {
        [] => String::new(),
        [one] => one.clone(),
        [one, two] => format!("{one} and {two}"),
        [one, two, rest @ ..] => format!("{one}, {two} and {} more", rest.len()),
    }
}

/// One row for the state of Setup's files, which names the files it is about.
fn managed_files_check(input: &ReadinessInput) -> ReadinessCheck {
    let (status, message) = if !input.hashes_valid {
        let message = if input.damaged_files.is_empty() {
            "The record of the installed files could not be read. Choose Repair to write it again."
                .into()
        } else {
            format!(
                "{} {} missing or changed. Choose Repair to put {} back.",
                name_files(&input.damaged_files),
                if input.damaged_files.len() == 1 {
                    "is"
                } else {
                    "are"
                },
                if input.damaged_files.len() == 1 {
                    "it"
                } else {
                    "them"
                },
            )
        };
        ("block", message)
    } else if !input.edited_files.is_empty() {
        (
            "warn",
            format!(
                "{} changed since Setup last ran. That is fine. An update asks before it replaces your changes.",
                name_files(&input.edited_files)
            ),
        )
    } else {
        (
            "pass",
            "Installed files match the recorded source and result hashes.".into(),
        )
    };
    let evidence = |kind: &str, files: &[String]| ReadinessEvidence {
        kind: kind.into(),
        value: json!(files.iter().take(50).collect::<Vec<_>>()),
        path: Some(".hoi4-mod-setup/install.lock.json".into()),
    };
    ReadinessCheck {
        id: "hashes.managed".into(),
        category: "hash".into(),
        label: "Managed file hashes".into(),
        status: status.into(),
        blocking: status == "block",
        message: Some(message),
        evidence: vec![
            evidence("damaged_files", &input.damaged_files),
            evidence("edited_files", &input.edited_files),
        ],
    }
}

/// Whether people and their coding agents edit this installed file in normal work: the
/// instructions, skills and settings, never the tools' programs or Setup's own records.
fn edited_in_normal_work(path: &str) -> bool {
    let path = path.replace('\\', "/");
    if path.starts_with(".tools/") || path.starts_with(".hoi4-mod-setup/") {
        return false;
    }
    path == ".gitignore"
        || Path::new(&path)
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| {
                matches!(
                    extension.to_ascii_lowercase().as_str(),
                    "md" | "mdc" | "json" | "toml" | "mod" | "txt" | "yml" | "yaml" | "png"
                )
            })
}

#[allow(clippy::too_many_arguments)]
fn add_status_check(
    checks: &mut Vec<ReadinessCheck>,
    id: &str,
    label: &str,
    category: &str,
    status: &str,
    blocking: bool,
    message: &str,
    path: &str,
) {
    let normalized = match status {
        "pass" | "ready" | "healthy" | "installed" | "supported" | "configured" => "pass",
        "not_selected" => "not_selected",
        "planned_unavailable" => "planned_unavailable",
        "unsupported_platform" => "unsupported_platform",
        "verified" => "pass",
        "repository_only" | "not_found" | "unknown" => "warn",
        "warn" | "incomplete" | "degraded" => "warn",
        _ => "block",
    };
    checks.push(ReadinessCheck {
        id: id.into(),
        category: category.into(),
        label: label.into(),
        status: normalized.into(),
        blocking: blocking && normalized == "block",
        message: Some(message.into()),
        evidence: vec![ReadinessEvidence {
            kind: "state".into(),
            value: json!(status),
            path: Some(path.into()),
        }],
    });
}

/// The kit's HOI4 wiki folder in an installed project: `hoi4_wiki`, or the
/// `paradox_wiki` name earlier kit versions used. A folder that holds a file
/// wins over an empty one, because a transaction that moves between kit revisions with
/// different wiki names leaves the emptied folder (and its subfolders) in
/// place until it has committed, and readiness runs before that cleanup.
pub(crate) fn wiki_folder(project_root: &Path) -> &'static str {
    hoi4_setup_core::manifest::WIKI_FOLDERS
        .into_iter()
        .find(|folder| directory_holds_a_file(&project_root.join(folder), 0))
        .unwrap_or_else(|| {
            hoi4_setup_core::manifest::wiki_folder_in(|folder| project_root.join(folder).is_dir())
        })
}

fn directory_holds_a_file(path: &Path, depth: usize) -> bool {
    if depth > 32 || path_has_link_component(path) {
        return false;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return false;
    };
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_file() || (kind.is_dir() && directory_holds_a_file(&entry.path(), depth + 1)) {
            return true;
        }
    }
    false
}

const MAX_WIKI_FILES: usize = 100_000;
const MAX_WIKI_BYTES: u64 = 512 * 1024 * 1024;

/// Check local Markdown and wiki-link targets without following external URLs
/// or links outside the installed offline wiki. The result is bounded so a
/// malformed snapshot cannot turn readiness into an unbounded scan.
pub(crate) fn wiki_link_integrity(project_root: &Path) -> Vec<String> {
    let folder = wiki_folder(project_root);
    let wiki_root = project_root.join(folder);
    if !wiki_root.is_dir() || path_has_link_component(&wiki_root) {
        return vec![format!("{folder}/")];
    }
    let mut files = Vec::new();
    let mut broken = Vec::new();
    let mut bytes_read = 0_u64;
    collect_wiki_files(&wiki_root, &mut files, &mut broken, &mut bytes_read, 0);
    let mut targets = Vec::new();
    for file in files {
        if file
            .extension()
            .and_then(|extension| extension.to_str())
            .is_none_or(|extension| !extension.eq_ignore_ascii_case("md"))
        {
            continue;
        }
        let bytes = match fs::read(&file) {
            Ok(bytes) => bytes,
            Err(_) => {
                broken.push(relative_wiki_path(&wiki_root, &file));
                continue;
            }
        };
        let text = String::from_utf8_lossy(&bytes);
        for target in markdown_targets(&text) {
            if let Some(target) = normalize_wiki_target(&target) {
                targets.push((relative_wiki_path(&wiki_root, &file), target));
            }
        }
    }
    for (source, target) in targets {
        let candidate = match safe_join(&wiki_root, &target) {
            Ok(path) => path,
            Err(_) => {
                broken.push(format!("{source} -> {target}"));
                continue;
            }
        };
        let exists = candidate.is_file()
            || (Path::new(&target).extension().is_none()
                && safe_join(&wiki_root, &format!("{target}.md"))
                    .map(|path| path.is_file())
                    .unwrap_or(false));
        if !exists {
            broken.push(format!("{source} -> {target}"));
        }
    }
    broken.sort();
    broken.dedup();
    broken.truncate(100);
    broken
}

fn collect_wiki_files(
    directory: &Path,
    files: &mut Vec<PathBuf>,
    broken: &mut Vec<String>,
    bytes_read: &mut u64,
    depth: usize,
) {
    if depth > 32 || files.len() >= MAX_WIKI_FILES || *bytes_read >= MAX_WIKI_BYTES {
        broken.push("wiki scan limit reached".into());
        return;
    }
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(_) => {
            broken.push(relative_wiki_path(directory, directory));
            return;
        }
    };
    for entry in entries.flatten() {
        if files.len() >= MAX_WIKI_FILES || *bytes_read >= MAX_WIKI_BYTES {
            broken.push("wiki scan limit reached".into());
            return;
        }
        let path = entry.path();
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        if is_link_metadata(&metadata) {
            broken.push(path.display().to_string());
        } else if metadata.is_dir() {
            collect_wiki_files(&path, files, broken, bytes_read, depth + 1);
        } else if metadata.is_file()
            && path
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
        {
            *bytes_read = bytes_read.saturating_add(metadata.len());
            files.push(path);
        }
    }
}

fn relative_wiki_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn markdown_targets(text: &str) -> Vec<String> {
    let mut targets = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find("](") {
        let after = &rest[start + 2..];
        let Some(end) = after.find(')') else { break };
        let raw_target = after[..end].trim();
        let target = if let Some(inner) = raw_target.strip_prefix('<') {
            inner.find('>').map(|close| inner[..close].to_string())
        } else {
            raw_target.split_whitespace().next().map(str::to_string)
        };
        if let Some(target) = target {
            targets.push(target);
        }
        rest = &after[end + 1..];
    }
    targets
}

fn normalize_wiki_target(raw: &str) -> Option<String> {
    let target = raw.trim();
    if target.is_empty()
        || target.starts_with('#')
        || target.starts_with("http://")
        || target.starts_with("https://")
        || target.starts_with("mailto:")
        || target.starts_with("tel:")
        || target.starts_with("data:")
    {
        return None;
    }
    let target = target.split(['#', '?']).next().unwrap_or_default();
    if target.is_empty() {
        return None;
    }
    let mut normalized = String::with_capacity(target.len());
    let mut characters = target.chars().peekable();
    while let Some(character) = characters.next() {
        if character == '\\' {
            if let Some(next) = characters.peek().copied() {
                if matches!(
                    next,
                    '\\' | '`'
                        | '*'
                        | '_'
                        | '{'
                        | '}'
                        | '['
                        | ']'
                        | '('
                        | ')'
                        | '#'
                        | '+'
                        | '-'
                        | '.'
                        | '!'
                ) {
                    normalized.push(next);
                    characters.next();
                    continue;
                }
            }
            normalized.push('/');
        } else {
            normalized.push(character);
        }
    }
    Some(normalized.trim_start_matches('/').to_string())
}

fn add_wiki_check(checks: &mut Vec<ReadinessCheck>, input: &ReadinessInput) {
    if input.wiki_status == "not_selected" {
        add_status_check(
            checks,
            "wiki.snapshot",
            "Offline wiki",
            "wiki",
            "not_selected",
            true,
            "The HOI4 wiki is not selected.",
            "hoi4_wiki/",
        );
        return;
    }
    let root = Path::new(&input.project_root);
    let folder = wiki_folder(root);
    let mut missing = Vec::new();
    for page in &input.wiki_required_pages {
        if safe_join(root, &format!("{folder}/{page}"))
            .map(|path| !path.is_file())
            .unwrap_or(true)
        {
            missing.push(page.clone());
        }
    }
    let status = if !missing.is_empty()
        || !input.wiki_broken_links.is_empty()
        || input.wiki_status == "block"
    {
        "block"
    } else {
        input.wiki_status.as_str()
    };
    let message = if !missing.is_empty() {
        format!("{} required wiki pages are missing.", missing.len())
    } else if !input.wiki_broken_links.is_empty() {
        format!(
            "{} offline wiki links are broken or unsafe.",
            input.wiki_broken_links.len()
        )
    } else {
        "Offline wiki integrity and declared coverage were checked.".into()
    };
    checks.push(ReadinessCheck {
        id: "wiki.coverage".into(),
        category: "wiki".into(),
        label: "Offline wiki coverage".into(),
        status: status.into(),
        blocking: true,
        message: Some(message),
        evidence: vec![ReadinessEvidence {
            kind: "required_pages".into(),
            value: json!({"required": input.wiki_required_pages.len(), "missing": missing, "broken_links": input.wiki_broken_links}),
            path: Some(format!("{folder}/")),
        }],
    });
}

/// The package's `check.py setup` step. Never blocking: the project itself is
/// usable without it, and the report says what is left to do.
fn not_installed_message(tool: &str, reason: &str) -> String {
    format!("{tool} is not installed. {}", reason.trim())
        .trim()
        .to_string()
}

fn add_development_tools_check(checks: &mut Vec<ReadinessCheck>, state: &str, reason: &str) {
    let status = match state {
        "" | "not_selected" | "unsupported_platform" => return,
        "ready" => "pass",
        _ => "warn",
    };
    checks.push(ReadinessCheck {
        id: "tools.development".into(),
        category: "workflow".into(),
        label: "Development tools".into(),
        status: status.into(),
        blocking: false,
        message: Some(if status == "pass" {
            "The development tools are prepared: Python packages, game folder, and agent files.".into()
        } else if reason.trim().is_empty() {
            "The development tools are not prepared yet; run Repair to try again. The project itself is usable.".into()
        } else {
            format!("The development tools are not fully prepared: {}", reason.trim())
        }),
        evidence: vec![ReadinessEvidence {
            kind: "workflow_state".into(),
            value: json!(state),
            path: None,
        }],
    });
}

fn add_workflow_3d_check(checks: &mut Vec<ReadinessCheck>, status: &str, reason: &str) {
    let normalized = match status {
        "ready" | "healthy" | "installed" => "pass",
        "not_selected" => "not_selected",
        "unsupported_platform" => "unsupported_platform",
        "planned_unavailable" => "planned_unavailable",
        _ => "warn",
    };
    checks.push(ReadinessCheck {
        id: "workflow.3d".into(),
        category: "workflow".into(),
        label: "3D models workflow".into(),
        status: normalized.into(),
        blocking: false,
        message: Some(match normalized {
            "pass" => "Blender, its HOI4 add-ons and the 3D tools of the mod are set up.".into(),
            "unsupported_platform" => "Not available on this computer.".into(),
            "not_selected" => "The 3D workflow was not selected.".into(),
            _ => format!("The 3D models workflow is not set up. {}", reason.trim())
                .trim()
                .to_string(),
        }),
        evidence: vec![ReadinessEvidence {
            kind: "workflow_state".into(),
            value: json!(status),
            path: None,
        }],
    });
}

fn add_super_events_check(checks: &mut Vec<ReadinessCheck>, status: &str) {
    let normalized = match status {
        "ready" | "healthy" | "installed" => "pass",
        "not_selected" | "" => "not_selected",
        "unsupported_platform" => "unsupported_platform",
        _ => "warn",
    };
    checks.push(ReadinessCheck {
        id: "workflow.super_events".into(),
        category: "workflow".into(),
        label: "Super Events workflow".into(),
        status: normalized.into(),
        blocking: false,
        message: Some(match normalized {
            "pass" => {
                "The selected Super Events skill is installed and covered by managed hash checks."
                    .into()
            }
            "not_selected" => "The Super Events workflow was not selected.".into(),
            _ => {
                "The optional Super Events workflow needs review; core setup remains usable.".into()
            }
        }),
        evidence: vec![ReadinessEvidence {
            kind: "workflow_state".into(),
            value: json!(status),
            path: Some(".agents/skills/hoi4-super-events/".into()),
        }],
    });
}

fn add_portrait_check(checks: &mut Vec<ReadinessCheck>, provider: &str, status: &str) {
    let normalized = match status {
        "ready" | "healthy" | "installed" => "pass",
        "not_selected" | "" => "not_selected",
        "unsupported_platform" => "unsupported_platform",
        _ => "warn",
    };
    let provider_label = match provider {
        "local" => "Local",
        "runpod" => "RunPod",
        _ => "Disabled",
    };
    let message = match normalized {
        "pass" => format!("{provider_label} portrait provider configuration is ready."),
        "not_selected" => "Portrait production is disabled.".into(),
        "unsupported_platform" => "Not available on this computer.".into(),
        _ => format!("{provider_label} portrait production is incomplete; source fallback remains available."),
    };
    checks.push(ReadinessCheck {
        id: "workflow.portraits".into(),
        category: "workflow".into(),
        label: "Portrait provider".into(),
        status: normalized.into(),
        blocking: false,
        message: Some(message),
        evidence: vec![ReadinessEvidence {
            kind: "provider_state".into(),
            value: json!({"provider": provider, "status": status}),
            path: Some(".codex/portrait_pipeline.toml".into()),
        }],
    });
}

pub fn core_ready(report: &ReadinessReport) -> bool {
    report.core_ready
}

pub(crate) fn project_descriptor_is_valid(bytes: &[u8], preserved_local: bool) -> bool {
    parse_descriptor(bytes).ok().is_some_and(|descriptor| {
        ["name", "supported_version"].iter().all(|key| {
            descriptor
                .fields
                .get(*key)
                .is_some_and(|value| !value.trim().is_empty())
        }) && (preserved_local
            || descriptor
                .fields
                .get("picture")
                .is_some_and(|value| value == "thumbnail.png"))
    })
}

pub fn project_input(project_root: &Path, project_id: &str) -> Result<ReadinessInput, AppError> {
    let lock_path = project_root.join(".hoi4-mod-setup/install.lock.json");
    let lock = fs::read(&lock_path).ok().and_then(|bytes| {
        let value = serde_json::from_slice::<serde_json::Value>(&bytes).ok()?;
        crate::migrations::migrate_lock(value).ok()
    });
    // An edit the user kept in a reviewed maintenance run is recorded with the
    // bytes they kept. While the file still holds exactly those bytes it is
    // their decision, not damage; a file changed again is not covered.
    let kept_edit_holds = |path: &str| -> bool {
        lock.as_ref().is_some_and(|lock| {
            lock.local_modifications.iter().any(|modification| {
                modification.path == path
                    && safe_join(project_root, path)
                        .ok()
                        .and_then(|destination| sha256_file(&destination).ok())
                        .is_some_and(|hash| hash == modification.current_sha256)
            })
        })
    };
    let mut edited_files = Vec::new();
    let mut damaged_files = Vec::new();
    let source_verified = lock.as_ref().is_some_and(|lock| {
        crate::source::validate_commit(&lock.source.revision).is_ok()
            && crate::source::validate_sha256(&lock.source.manifest_sha256).is_ok()
            && matches!(
                lock.source.manifest_origin.as_str(),
                "remote" | "bundled_revision_bootstrap"
            )
            && lock.files.iter().all(|file| {
                file.source_revision == lock.source.revision
                    && crate::source::validate_sha256(&file.source_sha256).is_ok()
                    && crate::source::validate_sha256(&file.installed_sha256).is_ok()
            })
    });
    if let Some(lock) = lock.as_ref() {
        for file in &lock.files {
            let intact = locked_file_destination(project_root, file).is_ok_and(|path| {
                let kept_edit = !file.external && kept_edit_holds(&file.path);
                let hash_valid = kept_edit
                    || sha256_file(&path)
                        .ok()
                        .is_some_and(|hash| hash == file.installed_sha256);
                let size_valid = kept_edit
                    || file
                        .installed_size
                        .map(|expected| {
                            fs::metadata(&path)
                                .map(|meta| meta.len() == expected)
                                .unwrap_or(false)
                        })
                        .unwrap_or(true);
                hash_valid && size_valid && locked_executable_state_matches(&path, file.executable)
            });
            if intact {
                continue;
            }
            let edited = !file.external
                && edited_in_normal_work(&file.path)
                && safe_join(project_root, &file.path).is_ok_and(|path| {
                    fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file() && meta.len() > 0)
                        && locked_executable_state_matches(&path, file.executable)
                });
            if edited {
                edited_files.push(file.path.clone());
            } else {
                damaged_files.push(file.path.clone());
            }
        }
    }
    let hashes_valid = lock.is_some() && damaged_files.is_empty();
    let preserved_descriptor = lock.as_ref().is_some_and(|lock| {
        lock.files
            .iter()
            .any(|file| !file.external && file.path == "descriptor.mod" && file.preserved_local)
    });
    let project_descriptor_valid = fs::read(project_root.join("descriptor.mod"))
        .ok()
        .is_some_and(|bytes| project_descriptor_is_valid(&bytes, preserved_descriptor));
    let launcher_descriptors_valid = lock.as_ref().is_some_and(|lock| {
        let launcher_files = lock
            .files
            .iter()
            .filter(|file| file.external && file.component_id.starts_with("project.launcher"))
            .collect::<Vec<_>>();
        !launcher_files.is_empty()
            && launcher_files.iter().all(|file| {
                locked_file_destination(project_root, file)
                    .ok()
                    .and_then(|path| fs::read(path).ok())
                    .is_some_and(|bytes| launcher_descriptor_matches_project(project_root, &bytes))
            })
    });
    let thumbnail_valid = lock.as_ref().is_some_and(|lock| {
        let Some(file) = lock
            .files
            .iter()
            .find(|file| !file.external && file.path == "thumbnail.png")
        else {
            return false;
        };
        fs::read(project_root.join("thumbnail.png"))
            .ok()
            .is_some_and(|bytes| {
                validate_thumbnail_png(&bytes).is_ok()
                    && sha256_file(&project_root.join("thumbnail.png"))
                        .ok()
                        .is_some_and(|hash| hash == file.installed_sha256)
            })
    });
    let descriptor_valid = project_descriptor_valid;
    let agents_valid = valid_agents_file(project_root);
    let codex_text = fs::read_to_string(project_root.join(".codex/config.toml")).ok();
    let codex_valid = codex_text
        .as_deref()
        .is_some_and(|text| toml::from_str::<toml::Value>(text).is_ok());
    let runtime_supported = crate::mcp::has_native_route(Platform::current());
    let mcp_unsupported = lock.as_ref().is_some_and(|lock| {
        lock.components.iter().any(|component| {
            component.id == "mcp.hoi4_agent_tools" && component.state == "unsupported_platform"
        })
    });
    let mcp_selected = lock.as_ref().is_some_and(|lock| {
        lock.components.iter().any(|component| {
            component.id == "mcp.hoi4_agent_tools" && mcp_component_is_selected(&component.state)
        })
    });
    let mcp_planned_unavailable = lock.as_ref().is_some_and(|lock| {
        lock.components.iter().any(|component| {
            component.id == "mcp.hoi4_agent_tools"
                && component.validation.as_deref() == Some("planned_unavailable")
        })
    });
    // Detection checks structure only. The production health boundary binds
    // every selected client's command and arguments to the locked manifest
    // and trusted runtime before setting the final status to pass.
    let mcp_declared = codex_text.as_deref().is_some_and(|text| {
        crate::mcp::client_registration(text.as_bytes(), ".codex/config.toml")
            .ok()
            .flatten()
            .is_some_and(|(command, args)| match Platform::current() {
                Platform::Windows => {
                    command == "hoi4-agent-tools.cmd"
                        || crate::paths::windows_npm_prefix().is_ok_and(|prefix| {
                            (command
                                == crate::paths::user_facing_path(
                                    &prefix.join("hoi4-agent-tools.cmd"),
                                )
                                && args.is_empty())
                                || crate::mcp::windows_node_registration_shape(
                                    &command, &args, &prefix,
                                )
                        })
                }
                Platform::Linux | Platform::Macos => {
                    Path::new(&command).is_absolute()
                        && args.len() == 1
                        && Path::new(&args[0]).is_absolute()
                }
                _ => false,
            })
    });
    let codex_config_selected = lock.as_ref().is_some_and(|lock| {
        lock.components.iter().any(|component| {
            (component.id == "codex.config" || component.id == "environment.codex.config")
                && mcp_component_is_selected(&component.state)
        })
    });
    let mcp_registration_ready = !codex_config_selected || mcp_declared;
    let mcp_status = if mcp_unsupported {
        "unsupported_platform".into()
    } else if !mcp_selected {
        "not_selected".into()
    } else if !mcp_registration_ready {
        "block".into()
    } else if runtime_supported && mcp_planned_unavailable {
        let locator = if crate::mcp::launches_with_node(Platform::current()) {
            "hoi4-agent-tools"
        } else {
            "hoi4-agent-tools.cmd"
        };
        if find_path_executable(&[locator]).is_ok() {
            "configured".into()
        } else {
            "planned_unavailable".into()
        }
    } else if runtime_supported {
        "health_not_run".into()
    } else {
        "unsupported_platform".into()
    };
    let wiki_selected = lock.as_ref().is_some_and(|lock| {
        lock.components.iter().any(|component| {
            component.id == "wiki.snapshot" && component.state != "unsupported_platform"
        })
    });
    let wiki_pages = lock
        .as_ref()
        .map(|lock| lock.wiki_required_pages.clone())
        .unwrap_or_default();
    let wiki_folder = wiki_folder(project_root);
    let wiki_broken_links = if project_root.join(wiki_folder).is_dir() {
        wiki_link_integrity(project_root)
    } else {
        vec![format!("{wiki_folder}/")]
    };
    let wiki_metadata_valid = !wiki_selected
        || lock.as_ref().is_some_and(|lock| {
            !lock.wiki_required_pages.is_empty() && lock.wiki_metadata.is_some()
        });
    let source_license_status = lock
        .as_ref()
        .and_then(|lock| lock.wiki_metadata.as_ref())
        .map(|metadata| metadata.repository_license_status.clone())
        .unwrap_or_else(|| "unknown".into());
    let wiki_source_status = lock
        .as_ref()
        .and_then(|lock| lock.wiki_metadata.as_ref())
        .map(|metadata| metadata.source_status.clone())
        .unwrap_or_else(|| "unknown".into());
    let wiki_license_status = lock
        .as_ref()
        .and_then(|lock| lock.wiki_metadata.as_ref())
        .map(|metadata| metadata.license_status.clone())
        .unwrap_or_else(|| "unknown".into());
    let wiki_status = if !wiki_selected {
        "not_selected".into()
    } else if project_root.join(wiki_folder).is_dir()
        && wiki_broken_links.is_empty()
        && wiki_metadata_valid
        && wiki_pages.iter().all(|page| {
            safe_join(project_root, &format!("{wiki_folder}/{page}"))
                .map(|path| path.is_file())
                .unwrap_or(false)
        })
    {
        "pass".into()
    } else {
        "block".into()
    };
    let git_status = if read_git_head(project_root).repository_present {
        "pass".into()
    } else {
        "not_selected".into()
    };
    let workflow_3d_state = lock
        .as_ref()
        .and_then(|lock| lock.optional_workflows.get("workflow.3d"))
        .map(|workflow| workflow.state.clone())
        .unwrap_or_else(|| "not_selected".into());
    let workflow_super_events_state = lock
        .as_ref()
        .and_then(|lock| lock.optional_workflows.get("workflow.super_events"))
        .map(|workflow| workflow.state.clone())
        .unwrap_or_else(|| "not_selected".into());
    let portrait_provider = lock
        .as_ref()
        .and_then(|lock| lock.portrait_pipeline.as_ref())
        .map(|pipeline| pipeline.provider.clone())
        .unwrap_or_else(|| "disabled".into());
    let portrait_provider_status = lock
        .as_ref()
        .and_then(|lock| lock.portrait_pipeline.as_ref())
        .map(|pipeline| pipeline.provider_status.clone())
        .or_else(|| {
            lock.as_ref()
                .and_then(|lock| lock.optional_workflows.get("workflow.portraits"))
                .map(|workflow| workflow.state.clone())
        })
        .unwrap_or_else(|| "not_selected".into());
    let codex_analysis = lock.as_ref().and_then(|lock| lock.codex_analysis.as_ref());
    let ai_provider = lock
        .as_ref()
        .map(|lock| lock.ai_provider.clone())
        .filter(|provider| !provider.trim().is_empty())
        .unwrap_or_else(|| "codex".into());
    let ai_model = lock
        .as_ref()
        .map(|lock| lock.ai_model.clone())
        .filter(|model| !model.trim().is_empty())
        .unwrap_or_else(|| "default".into());
    let ai_authenticated = lock.as_ref().is_some_and(|lock| {
        codex_analysis.is_some_and(|record| {
            crate::codex::validate_confirmed_record_for_profile(
                record,
                &lock.ai_provider,
                &lock.ai_model,
                &lock.ai_reasoning_effort,
                &lock.ai_optimization_profile,
            )
            .is_ok()
        })
    });
    let ai_analysis_status = if ai_authenticated {
        "confirmed"
    } else {
        "blocked"
    };
    let codex_confirmed_field_count = codex_analysis
        .map(|record| record.confirmed_fields.len() as u32)
        .unwrap_or(0);
    let dependency_status = if lock.as_ref().is_some_and(|lock| {
        lock.components
            .iter()
            .all(component_dependency_is_satisfied)
    }) {
        "pass"
    } else {
        "block"
    };
    let mcp_blocking = runtime_supported && mcp_selected && mcp_status != "planned_unavailable";
    let coding_selection = lock.as_ref().map(|lock| CodingEnvironmentSelection {
        primary: lock.primary_coding_environment.clone(),
        additional: lock.additional_coding_environments.clone(),
    });
    let coding_environments_status = if let Some(selection) = coding_selection.as_ref() {
        if crate::coding_environment::validate_selection(selection).is_ok()
            && crate::coding_environment::selected_environment_ids(selection)
                .iter()
                .all(|environment| {
                    let mcp = lock
                        .as_ref()
                        .map(|lock| {
                            native_mcp_check_for_lock(
                                &lock.components,
                                &lock.files,
                                environment,
                                Platform::current(),
                            )
                        })
                        .unwrap_or(McpCheck::NotRequired);
                    valid_coding_environment_with_mcp(project_root, environment, mcp)
                })
        {
            "pass"
        } else {
            "block"
        }
    } else {
        "block"
    };
    let mut readiness_components = lock
        .as_ref()
        .map(|lock| {
            lock.components
                .iter()
                .map(|component| component.id.clone())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    if let Some(lock) = &lock {
        for file in &lock.files {
            if file.external && file.component_id.starts_with("project.launcher") {
                readiness_components.push("project.launcher_descriptor".into());
            } else if !file.external && file.path == "thumbnail.png" {
                readiness_components.push("project.thumbnail".into());
            }
        }
    }
    readiness_components.sort();
    readiness_components.dedup();
    let selected_imagegen = lock.as_ref().and_then(|lock| {
        if !lock.image_generation.as_ref()?.uses("hoi4_imagegen") {
            return None;
        }
        lock.optional_workflows
            .get(hoi4_setup_core::release_binary::COMPONENT_ID)
    });
    Ok(ReadinessInput {
        project_id: project_id.into(),
        project_root: project_root.display().to_string(),
        selected_components: readiness_components,
        primary_coding_environment: lock
            .as_ref()
            .map(|lock| lock.primary_coding_environment.clone())
            .unwrap_or_else(|| "codex".into()),
        additional_coding_environments: lock
            .as_ref()
            .map(|lock| lock.additional_coding_environments.clone())
            .unwrap_or_default(),
        coding_environments_status: coding_environments_status.into(),
        source_verified,
        descriptors_valid: descriptor_valid,
        launcher_valid: launcher_descriptors_valid,
        thumbnail_valid,
        structure_valid: project_root.is_dir(),
        agents_valid,
        skills_valid: valid_skill_tree(project_root),
        subagents_valid: valid_subagent_tree(project_root),
        codex_valid,
        codex_authenticated: ai_provider == "codex" && ai_authenticated,
        codex_analysis_status: if ai_provider == "codex" {
            ai_analysis_status.into()
        } else {
            "blocked".into()
        },
        codex_confirmed_field_count,
        ai_provider,
        ai_model,
        ai_authenticated,
        ai_analysis_status: ai_analysis_status.into(),
        ai_confirmed_field_count: codex_confirmed_field_count,
        flatten_status: lock
            .as_ref()
            .map(|lock| flattened_lock_status(project_root, lock))
            .unwrap_or_else(|| "not_selected".into()),
        mcp_status,
        mcp_blocking,
        wiki_status,
        wiki_required_pages: wiki_pages,
        git_status,
        // Meshy is an optional workflow credential. Its incomplete state is
        // reported by the dedicated 3D check and must not block core setup.
        environment_status: "pass".into(),
        wiki_broken_links,
        hashes_valid,
        edited_files,
        damaged_files,
        // A kept edit is reported here. A file that changed after it was kept is one
        // cause, and the row about the installed files names it.
        conflict_status: match lock.as_ref() {
            Some(lock) if lock.local_modifications.is_empty() => "pass".into(),
            Some(_) => "warn".into(),
            None => "block".into(),
        },
        dependency_status: dependency_status.into(),
        workflow_3d_state,
        workflow_3d_reason: lock
            .as_ref()
            .and_then(|lock| lock.optional_workflows.get("workflow.3d"))
            .and_then(|workflow| workflow.reason.clone())
            .unwrap_or_default(),
        development_tools_state: lock
            .as_ref()
            .and_then(|lock| lock.optional_workflows.get(crate::agent_setup::COMPONENT_ID))
            .map(|workflow| workflow.state.clone())
            .unwrap_or_default(),
        development_tools_reason: lock
            .as_ref()
            .and_then(|lock| lock.optional_workflows.get(crate::agent_setup::COMPONENT_ID))
            .and_then(|workflow| workflow.reason.clone())
            .unwrap_or_default(),
        workflow_super_events_state,
        live_testing_runtime_state: lock.as_ref().and_then(|lock| lock.optional_workflows.get("workflow.live_tools")).map(|workflow| workflow.state.clone()).unwrap_or_default(),
        live_testing_runtime_reason: lock.as_ref().and_then(|lock| lock.optional_workflows.get("workflow.live_tools")).and_then(|workflow| workflow.reason.clone()).unwrap_or_default(),
        imagegen_state: selected_imagegen.map(|workflow| workflow.state.clone()).unwrap_or_default(),
        imagegen_reason: selected_imagegen.and_then(|workflow| workflow.reason.clone()).unwrap_or_default(),
        live_testing: lock.as_ref().map(|lock| lock.live_testing.clone().unwrap_or_else(|| crate::live_testing::legacy_selection(&lock.components))),
        portrait_provider,
        portrait_provider_status,
        source_license_status,
        wiki_source_status,
        wiki_license_status,
        notes: vec![
            "Readiness uses the required wiki page list recorded with the installed manifest revision.".into(),
            "MCP structural preflight is not a health result; the Tauri readiness command performs a bounded initialize and read-only tools/list probe before reporting pass.".into(),
        ],
    })
}

fn project_descriptor_name(project_root: &Path) -> Option<String> {
    fs::read(project_root.join("descriptor.mod"))
        .ok()
        .and_then(|bytes| parse_descriptor(&bytes).ok())
        .and_then(|descriptor| descriptor.fields.get("name").cloned())
}

pub(crate) fn launcher_descriptor_matches_project(project_root: &Path, bytes: &[u8]) -> bool {
    let Some(project_name) = project_descriptor_name(project_root) else {
        return false;
    };
    parse_descriptor(bytes).ok().is_some_and(|descriptor| {
        descriptor.fields.get("name") == Some(&project_name)
            && descriptor.fields.get("path").is_some_and(|path| {
                crate::descriptors::launcher_registers_project_root(bytes, path, project_root)
            })
    })
}

pub fn check_project_files(
    project_root: &Path,
    project_id: &str,
) -> Result<ReadinessReport, AppError> {
    Ok(evaluate(&project_input(project_root, project_id)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reported as a check nobody could act on and as empty diagnostics.
    #[test]
    fn a_blocked_report_names_the_file_and_reaches_the_diagnostics() {
        let project = tempfile::tempdir().unwrap();
        let root = project.path();
        fs::write(root.join("AGENTS.md"), "Rules").unwrap();
        fs::write(root.join("CLAUDE.md"), "Rules for [MOD_NAME]").unwrap();
        let mut report = evaluate(&ReadinessInput {
            coding_environments_status: "block".into(),
            ..Default::default()
        });
        name_blocking_files(&mut report, root, ["claude_code"]);
        let message = |report: &ReadinessReport, id: &str| {
            report
                .checks
                .iter()
                .find(|check| check.id == id)
                .and_then(|check| check.message.clone())
                .unwrap()
        };
        assert!(message(&report, "codex.agents")
            .starts_with("CLAUDE.md still contains the placeholder [MOD_NAME]."));
        fs::remove_file(root.join("CLAUDE.md")).unwrap();
        name_blocking_files(&mut report, root, ["claude_code"]);
        assert_eq!(
            message(&report, "coding.environments"),
            "CLAUDE.md is missing. Choose Repair to put it back."
        );
        let line = readiness_diagnostic(&report, None).unwrap();
        assert!(line.starts_with("blocked, no setup record: "), "{line}");
        assert!(
            line.contains(
                "coding.environments (CLAUDE.md is missing. Choose Repair to put it back.)"
            ),
            "{line}"
        );
        let healthy = ReadinessReport {
            checks: Vec::new(),
            ..report
        };
        assert!(readiness_diagnostic(&healthy, None).is_none());
    }

    #[test]
    fn an_edited_instruction_file_is_named_and_only_damage_blocks() {
        let project = tempfile::tempdir().unwrap();
        let root = project.path();
        fs::create_dir_all(root.join(".hoi4-mod-setup")).unwrap();
        let installed = b"installed instructions";
        let kept = b"installed instructions
my notes
";
        fs::write(root.join("AGENTS.md"), kept).unwrap();
        let mut lock: InstallationLock = serde_json::from_str(include_str!(
            "../../docs/examples/installation-lock.example.json"
        ))
        .unwrap();
        let mut file = lock.files[0].clone();
        file.path = "AGENTS.md".into();
        file.external = false;
        file.preserved_local = false;
        file.source_revision = lock.source.revision.clone();
        file.installed_sha256 = crate::security::sha256_bytes(installed);
        file.installed_size = Some(installed.len() as u64);
        lock.files = vec![file];
        let write_lock = |lock: &InstallationLock| {
            fs::write(
                root.join(".hoi4-mod-setup/install.lock.json"),
                serde_json::to_vec(lock).unwrap(),
            )
            .unwrap();
        };
        // An edit of the instructions is normal work: named, not blocking.
        write_lock(&lock);
        let input = project_input(root, "example").unwrap();
        assert!(input.hashes_valid && input.source_verified);
        assert_eq!(input.edited_files, ["AGENTS.md"]);
        let row = managed_files_check(&input);
        assert_eq!((row.status.as_str(), row.blocking), ("warn", false));
        assert!(row
            .message
            .unwrap()
            .starts_with("AGENTS.md changed since Setup last ran."));
        // The same edit, recorded when the user kept it, does not.
        lock.local_modifications = vec![LocalModification {
            path: "AGENTS.md".into(),
            installed_sha256: crate::security::sha256_bytes(installed),
            current_sha256: crate::security::sha256_bytes(kept),
            detected_at: "2026-10-24T00:00:00Z".into(),
        }];
        write_lock(&lock);
        let input = project_input(root, "example").unwrap();
        assert!(input.hashes_valid && input.edited_files.is_empty());
        assert_eq!(input.conflict_status, "warn");
        // Edited again after it was kept: named once, and no other row fails with it.
        fs::write(root.join("AGENTS.md"), b"edited again").unwrap();
        let input = project_input(root, "example").unwrap();
        assert!(input.hashes_valid && input.source_verified);
        assert_eq!(input.edited_files, ["AGENTS.md"]);
        assert_eq!(input.conflict_status, "warn");
        // A missing file is damage. One row blocks, names it and says what helps.
        fs::remove_file(root.join("AGENTS.md")).unwrap();
        let input = project_input(root, "example").unwrap();
        assert!(!input.hashes_valid && input.source_verified);
        assert_eq!(input.conflict_status, "warn");
        let row = managed_files_check(&input);
        assert!(row.blocking);
        assert_eq!(
            row.message.unwrap(),
            "AGENTS.md is missing or changed. Choose Repair to put it back."
        );
        // A changed tool program is damage too, unlike a changed skill.
        assert!(!edited_in_normal_work(".tools/check.py"));
        assert!(!edited_in_normal_work(".tools/requirements.txt"));
        assert!(!edited_in_normal_work(".claude/skills/x/tool.py"));
        assert!(edited_in_normal_work(".claude/skills/x/SKILL.md"));
        assert!(edited_in_normal_work(".mcp.json"));
    }

    #[test]
    fn preserved_descriptors_keep_optional_picture_metadata_but_not_invalid_fields() {
        for picture in ["", "picture=\"preview.dds\"\n"] {
            let text = format!("name=\"Workshop Example\"\nsupported_version=\"1.19.*\"\n{picture}replace_path=\"common/ideas\"\nreplace_path=\"common/decisions\"\n");
            assert!(project_descriptor_is_valid(text.as_bytes(), true));
            assert!(!project_descriptor_is_valid(text.as_bytes(), false));
        }
        assert!(project_descriptor_is_valid(
            b"name=\"New Mod\"\nsupported_version=\"1.19.*\"\npicture=\"thumbnail.png\"\n",
            false
        ));
        for bytes in [
            b"name=\"Missing version\"\n".as_slice(),
            b"name=\"\"\nsupported_version=\"1.19.*\"\n",
            b"name=\"One\"\nname=\"Two\"\nsupported_version=\"1.19.*\"\n",
            &[0xff],
        ] {
            assert!(!project_descriptor_is_valid(bytes, true));
        }
    }

    #[test]
    fn descriptor_or_legacy_scaffold_selection_does_not_invent_a_launcher_route() {
        let mut input = ReadinessInput {
            selected_components: vec![
                "project.descriptor".into(),
                "project.thumbnail".into(),
                "project.launcher_scaffold".into(),
            ],
            descriptors_valid: true,
            thumbnail_valid: true,
            ..Default::default()
        };
        let report = evaluate(&input);
        let launcher = report
            .checks
            .iter()
            .find(|check| check.id == "launcher.registration")
            .unwrap();
        assert_eq!(launcher.status, "not_selected");
        assert!(!launcher.blocking);
        assert!(launcher
            .message
            .as_deref()
            .unwrap()
            .contains("has not been verified"));
        input
            .selected_components
            .push("project.launcher_descriptor".into());
        let report = evaluate(&input);
        let launcher = report
            .checks
            .iter()
            .find(|check| check.id == "launcher.registration")
            .unwrap();
        assert_eq!(launcher.status, "block");
        assert!(launcher.blocking);
    }

    #[test]
    fn optional_incomplete_workflow_does_not_block_codex() {
        let input = ReadinessInput {
            selected_components: vec!["codex.config".into()],
            source_verified: true,
            descriptors_valid: true,
            launcher_valid: true,
            thumbnail_valid: true,
            structure_valid: true,
            agents_valid: true,
            skills_valid: true,
            subagents_valid: true,
            codex_valid: true,
            codex_authenticated: true,
            codex_analysis_status: "confirmed".into(),
            codex_confirmed_field_count: 1,
            mcp_status: "pass".into(),
            wiki_status: "pass".into(),
            git_status: "not_selected".into(),
            environment_status: "pass".into(),
            hashes_valid: true,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            workflow_3d_state: "incomplete".into(),
            workflow_3d_reason: "No fitting Blender.".into(),
            workflow_super_events_state: "ready".into(),
            wiki_required_pages: vec![],
            ..Default::default()
        };
        let report = evaluate(&input);
        assert!(report.open_in_codex.enabled);
        assert!(report.checks.iter().any(|check| check.id == "workflow.3d"
            && check.status == "warn"
            && check.message.as_deref()
                == Some("The 3D models workflow is not set up. No fitting Blender.")));
        assert!(report
            .checks
            .iter()
            .any(|check| check.id == "workflow.super_events" && check.status == "pass"));
        assert!(!report
            .checks
            .iter()
            .any(|check| check.id.contains("lora") || check.label.contains("ComfyUI")));
    }

    #[test]
    fn setup_provider_does_not_control_the_codex_development_handoff() {
        let input = ReadinessInput {
            selected_components: vec!["codex.config".into()],
            source_verified: true,
            descriptors_valid: true,
            launcher_valid: true,
            thumbnail_valid: true,
            structure_valid: true,
            agents_valid: true,
            skills_valid: true,
            subagents_valid: true,
            codex_valid: true,
            ai_provider: "deepseek".into(),
            ai_model: "deepseek-flash".into(),
            ai_authenticated: true,
            ai_analysis_status: "confirmed".into(),
            ai_confirmed_field_count: 10,
            mcp_status: "pass".into(),
            wiki_status: "pass".into(),
            git_status: "not_selected".into(),
            environment_status: "pass".into(),
            hashes_valid: true,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            ..Default::default()
        };

        let report = evaluate(&input);
        assert!(report.core_ready);
        assert!(report.open_in_codex.enabled);
        assert_eq!(
            report.open_in_codex.command_preview.as_deref(),
            Some("codex app \".\"")
        );
    }

    #[test]
    fn shared_mcp_does_not_require_an_unselected_codex_configuration() {
        let report = evaluate(&ReadinessInput {
            selected_components: vec!["mcp.hoi4_agent_tools".into()],
            source_verified: true,
            descriptors_valid: true,
            launcher_valid: true,
            thumbnail_valid: true,
            structure_valid: true,
            agents_valid: true,
            skills_valid: true,
            subagents_valid: true,
            codex_valid: false,
            ai_provider: "deepseek".into(),
            ai_model: "deepseek-flash".into(),
            ai_authenticated: true,
            ai_analysis_status: "confirmed".into(),
            ai_confirmed_field_count: 1,
            mcp_status: "pass".into(),
            wiki_status: "pass".into(),
            git_status: "not_selected".into(),
            environment_status: "pass".into(),
            hashes_valid: true,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            ..Default::default()
        });
        let codex_check = report
            .checks
            .iter()
            .find(|check| check.id == "codex.config")
            .expect("Codex check should remain visible");
        assert_eq!(codex_check.status, "pass");
        assert!(!codex_check.blocking);
    }

    #[test]
    fn core_ready_project_without_codex_config_cannot_open_in_codex() {
        let input = ReadinessInput {
            source_verified: true,
            descriptors_valid: true,
            launcher_valid: true,
            thumbnail_valid: true,
            structure_valid: true,
            agents_valid: true,
            skills_valid: true,
            subagents_valid: true,
            codex_valid: true,
            ai_provider: "deepseek".into(),
            ai_model: "deepseek-flash".into(),
            ai_authenticated: true,
            ai_analysis_status: "confirmed".into(),
            ai_confirmed_field_count: 10,
            mcp_status: "pass".into(),
            wiki_status: "pass".into(),
            git_status: "not_selected".into(),
            environment_status: "pass".into(),
            hashes_valid: true,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            ..Default::default()
        };

        let report = evaluate(&input);
        assert!(report.core_ready);
        assert!(!report.open_in_codex.enabled);
        assert!(report
            .open_in_codex
            .blocking_check_ids
            .iter()
            .any(|id| id == "codex.config"));
    }

    #[test]
    fn deselected_or_unsupported_mcp_is_non_blocking() {
        assert!(!mcp_component_is_selected("not_selected"));
        assert!(!mcp_component_is_selected("unsupported_platform"));
        assert!(mcp_component_is_selected("installed"));
        assert!(component_dependency_is_satisfied(&LockComponent {
            id: "mcp.hoi4_agent_tools".into(),
            version: None,
            state: "installed".into(),
            source_revision: None,
            validation: Some("planned_unavailable".into()),
        }));
        assert!(!component_dependency_is_satisfied(&LockComponent {
            id: "core.skills".into(),
            version: None,
            state: "installed".into(),
            source_revision: None,
            validation: Some("planned_unavailable".into()),
        }));
    }

    #[test]
    fn readiness_validates_agent_files_instead_of_only_directories() {
        let project = tempfile::tempdir().unwrap();
        fs::write(project.path().join("AGENTS.md"), "# instructions").unwrap();
        let skill = project.path().join(".agents/skills/example/SKILL.md");
        fs::create_dir_all(skill.parent().unwrap()).unwrap();
        fs::write(
            &skill,
            "---\nname: example\ndescription: Example skill.\n---\n# Skill\n",
        )
        .unwrap();
        let subagent = project.path().join(".codex/agents/example.toml");
        fs::create_dir_all(subagent.parent().unwrap()).unwrap();
        fs::write(
            &subagent,
            "name = \"example\"\ndescription = \"Example\"\ndeveloper_instructions = \"fork_context=false\"\n",
        )
        .unwrap();

        assert!(valid_agents_file(project.path()));
        assert!(valid_skill_tree(project.path()));
        assert!(valid_subagent_tree(project.path()));

        fs::write(&skill, "# malformed").unwrap();
        assert!(!valid_skill_tree(project.path()));

        fs::write(
            &subagent,
            "name = \"example\"\ndescription = \"Example\"\nfork_context = true\ndeveloper_instructions = \"fork_context=false\"\n",
        )
        .unwrap();
        assert!(!valid_subagent_tree(project.path()));
    }

    fn write_native_package(project: &Path, environment: &str) {
        let write = |relative: &str, content: &str| {
            let path = project.join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, content).unwrap();
        };
        let client = crate::coding_environment::native_client(environment).unwrap();
        for layout in client.layout {
            use crate::coding_environment::Layout;
            match *layout {
                Layout::Text(path) => write(path, "# Instructions\n"),
                Layout::Json(path) => write(path, "{}\n"),
                Layout::Agents(folder, extension) => write(
                    &format!("{folder}/example{extension}"),
                    "---\nname: example\ndescription: Example agent.\nmodel: haiku\n---\n\nBody.\n",
                ),
                Layout::Skills(folder) => write(
                    &format!("{folder}/example/SKILL.md"),
                    "---\nname: example\ndescription: Example skill.\n---\n\nBody.\n",
                ),
            }
        }
        if let Some(mcp) = client.mcp {
            let route = match mcp.format {
                crate::native_mcp::McpFormat::TomlMcpServers => {
                    "[mcp_servers.hoi4_agent_tools]\ncommand = 'hoi4-agent-tools.cmd'\n".to_string()
                }
                crate::native_mcp::McpFormat::LocalCommandArray => serde_json::to_string(
                    &json!({"mcp": {"hoi4_agent_tools": {"type": "local", "command": ["hoi4-agent-tools.cmd"]}}}),
                )
                .unwrap(),
                crate::native_mcp::McpFormat::VscodeServers => serde_json::to_string(
                    &json!({"servers": {"hoi4_agent_tools": {"type": "stdio", "command": "hoi4-agent-tools.cmd", "args": []}}}),
                )
                .unwrap(),
                crate::native_mcp::McpFormat::JsonMcpServers => serde_json::to_string(
                    &json!({"mcpServers": {"hoi4_agent_tools": {"command": "hoi4-agent-tools.cmd", "args": []}}}),
                )
                .unwrap(),
            };
            write(mcp.path, &route);
        }
    }

    #[test]
    fn readiness_parses_the_complete_native_package_for_every_environment() {
        let project = tempfile::tempdir().unwrap();
        let write = |relative: &str, content: &str| {
            let path = project.path().join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, content).unwrap();
        };
        write(
            ".codex/config.toml",
            "[mcp_servers.hoi4_agent_tools]\ncommand = 'hoi4-agent-tools.cmd'\n",
        );
        write(
            ".codex/agents/example.toml",
            "name = 'example'\nfork_context = false\n",
        );
        for client in crate::coding_environment::NATIVE_CLIENTS {
            if client.id != crate::coding_environment::CODEX {
                write_native_package(project.path(), client.id);
            }
        }
        for client in crate::coding_environment::NATIVE_CLIENTS {
            let check = if client.mcp.is_some() && client.readiness_checks_mcp {
                McpCheck::Route
            } else {
                McpCheck::NotRequired
            };
            assert!(
                valid_coding_environment_with_mcp(project.path(), client.id, check),
                "native package should be ready for {}",
                client.id
            );
        }
        fs::write(project.path().join(".cursor/settings.json"), "not json").unwrap();
        assert!(!valid_coding_environment(project.path(), "cursor"));
        // A missing agent projection or skill copy blocks the client that
        // needs it, not the others.
        fs::remove_dir_all(project.path().join(".kiro/skills")).unwrap();
        assert!(!valid_coding_environment(project.path(), "kiro"));
        assert!(valid_coding_environment(project.path(), "qwen_code"));
        fs::write(project.path().join(".gemini/agents/example.md"), "  \n").unwrap();
        assert!(!valid_coding_environment(project.path(), "gemini_cli"));
        // A manifest-only client has no built-in layout to check.
        assert!(valid_coding_environment_with_mcp(
            project.path(),
            "future_client",
            McpCheck::NotRequired
        ));
    }

    #[test]
    fn native_mcp_readiness_requires_the_registered_route_not_just_parseable_json() {
        for environment in [
            "cursor",
            "gemini_cli",
            "github_copilot",
            "kilo_code",
            "grok_build",
        ] {
            let project = tempfile::tempdir().unwrap();
            write_native_package(project.path(), environment);
            assert!(
                valid_coding_environment(project.path(), environment),
                "{environment}"
            );
            let mcp = crate::coding_environment::native_client(environment)
                .unwrap()
                .mcp
                .unwrap();
            let empty: &[u8] = if mcp.format.is_toml() {
                b"[mcp_servers]\n"
            } else {
                b"{}"
            };
            fs::write(project.path().join(mcp.path), empty).unwrap();
            assert!(
                valid_coding_environment_with_mcp(
                    project.path(),
                    environment,
                    McpCheck::NotRequired
                ),
                "{environment}"
            );
            assert!(
                !valid_coding_environment(project.path(), environment),
                "{environment}"
            );
            fs::remove_file(project.path().join(mcp.path)).unwrap();
            assert!(
                !valid_coding_environment(project.path(), environment),
                "{environment}"
            );
        }
    }

    #[test]
    fn legacy_opencode_locks_keep_the_structural_check_until_updated() {
        let project = tempfile::tempdir().unwrap();
        write_native_package(project.path(), "opencode");
        fs::write(project.path().join("opencode.json"), "{}").unwrap();
        fs::write(
            project.path().join(".opencode/mcp.json"),
            "{\"mcpServers\":{}}",
        )
        .unwrap();
        assert!(valid_coding_environment_with_mcp(
            project.path(),
            "opencode",
            McpCheck::LegacyFile
        ));
        assert!(!valid_coding_environment_with_mcp(
            project.path(),
            "opencode",
            McpCheck::Route
        ));
        fs::write(project.path().join(".opencode/mcp.json"), "not json").unwrap();
        assert!(!valid_coding_environment_with_mcp(
            project.path(),
            "opencode",
            McpCheck::LegacyFile
        ));
    }

    #[test]
    fn native_mcp_check_tracks_platform_selection_and_legacy_components() {
        let component = |id: &str, state: &str| LockComponent {
            id: id.into(),
            version: None,
            state: state.into(),
            source_revision: None,
            validation: Some("pass".into()),
        };
        let cursor = [
            component("runtime.cursor.mcp", "installed"),
            component("mcp.hoi4_agent_tools", "installed"),
        ];
        for platform in [Platform::Windows, Platform::Linux, Platform::Macos] {
            assert_eq!(
                native_mcp_check_for_lock(&cursor, &[], "cursor", platform),
                McpCheck::Route
            );
        }
        let unsupported = [
            component("runtime.cursor.mcp", "unsupported_platform"),
            component("mcp.hoi4_agent_tools", "installed"),
        ];
        assert_eq!(
            native_mcp_check_for_lock(&unsupported, &[], "cursor", Platform::Windows),
            McpCheck::NotRequired
        );
        // A macOS lock written from a manifest without a macOS route.
        let older_macos = [
            component("runtime.cursor.mcp", "unsupported_platform"),
            component("mcp.hoi4_agent_tools", "unsupported_platform"),
        ];
        assert_eq!(
            native_mcp_check_for_lock(&older_macos, &[], "cursor", Platform::Macos),
            McpCheck::NotRequired
        );
        let legacy = [
            component("runtime.opencode.config", "installed"),
            component("runtime.opencode.mcp", "installed"),
            component("mcp.hoi4_agent_tools", "installed"),
        ];
        let legacy_file = LockedFile {
            path: ".opencode/mcp.json".into(),
            location_scope: Some("project".into()),
            component_id: "runtime.opencode.mcp".into(),
            source_path: ".opencode/mcp.json".into(),
            source_revision: "a".repeat(40),
            source_sha256: "a".repeat(64),
            source_size: Some(1),
            base_sha256: None,
            installed_sha256: "a".repeat(64),
            installed_size: Some(1),
            ownership: Ownership::Merged,
            preserved_local: false,
            external: false,
            generated_content: None,
            generated_bytes: None,
            executable: false,
            platform: Some(ManifestPlatform::All),
            installer_created: false,
        };
        assert_eq!(
            native_mcp_check_for_lock(
                &legacy,
                std::slice::from_ref(&legacy_file),
                "opencode",
                Platform::Windows
            ),
            McpCheck::LegacyFile
        );
        // After an update retires or releases the legacy file, a component
        // left behind no longer holds the client on the old check.
        assert_eq!(
            native_mcp_check_for_lock(&legacy, &[], "opencode", Platform::Windows),
            McpCheck::Route
        );
        let moved = LockedFile {
            component_id: "runtime.opencode.config".into(),
            ..legacy_file.clone()
        };
        assert_eq!(
            native_mcp_check_for_lock(&legacy, &[moved], "opencode", Platform::Windows),
            McpCheck::Route
        );
        let current = [
            component("runtime.opencode.config", "installed"),
            component("mcp.hoi4_agent_tools", "installed"),
        ];
        assert_eq!(
            native_mcp_check_for_lock(&current, &[], "opencode", Platform::Linux),
            McpCheck::Route
        );
        let manual = [
            component("runtime.cline", "installed"),
            component("mcp.hoi4_agent_tools", "installed"),
        ];
        assert_eq!(
            native_mcp_check_for_lock(&manual, &[], "cline", Platform::Windows),
            McpCheck::NotRequired
        );
    }

    #[test]
    fn failed_core_check_disables_open_in_codex() {
        let report = evaluate(&ReadinessInput::default());
        assert!(!report.open_in_codex.enabled);
        assert!(!report.open_in_codex.blocking_check_ids.is_empty());
    }

    #[test]
    fn broken_offline_wiki_link_blocks_core_readiness() {
        let report = evaluate(&ReadinessInput {
            source_verified: true,
            descriptors_valid: true,
            launcher_valid: true,
            thumbnail_valid: true,
            structure_valid: true,
            agents_valid: true,
            skills_valid: true,
            subagents_valid: true,
            codex_valid: true,
            codex_authenticated: true,
            codex_analysis_status: "confirmed".into(),
            codex_confirmed_field_count: 1,
            mcp_status: "pass".into(),
            wiki_status: "pass".into(),
            wiki_broken_links: vec!["index.md -> missing.md".into()],
            git_status: "not_selected".into(),
            environment_status: "pass".into(),
            hashes_valid: true,
            edited_files: Vec::new(),
            damaged_files: Vec::new(),
            conflict_status: "pass".into(),
            dependency_status: "pass".into(),
            ..Default::default()
        });
        assert_eq!(
            report
                .checks
                .iter()
                .find(|check| check.id == "wiki.coverage")
                .map(|check| check.status.as_str()),
            Some("block")
        );
        assert!(!report.open_in_codex.enabled);
    }

    #[test]
    fn the_wiki_folder_is_hoi4_wiki_with_the_legacy_name_as_a_fallback() {
        let project = tempfile::tempdir().unwrap();
        assert_eq!(wiki_folder(project.path()), "hoi4_wiki");
        fs::create_dir_all(project.path().join("paradox_wiki")).unwrap();
        assert_eq!(wiki_folder(project.path()), "paradox_wiki");
        fs::create_dir_all(project.path().join("hoi4_wiki")).unwrap();
        assert_eq!(wiki_folder(project.path()), "hoi4_wiki");
    }

    #[test]
    fn a_wiki_folder_with_pages_wins_over_an_emptied_one() {
        let project = tempfile::tempdir().unwrap();
        // A move from the hoi4_wiki layout back to a paradox_wiki revision
        // leaves empty hoi4_wiki folders until the transaction has committed.
        fs::create_dir_all(project.path().join("hoi4_wiki/extra")).unwrap();
        fs::create_dir_all(project.path().join("paradox_wiki")).unwrap();
        fs::write(project.path().join("paradox_wiki/Home.md"), b"page").unwrap();
        assert_eq!(wiki_folder(project.path()), "paradox_wiki");
        // With pages in both folders the current name is the wiki.
        fs::write(project.path().join("hoi4_wiki/extra/Page.md"), b"page").unwrap();
        assert_eq!(wiki_folder(project.path()), "hoi4_wiki");
    }

    #[test]
    fn wiki_link_integrity_reads_either_wiki_folder() {
        for folder in ["hoi4_wiki", "paradox_wiki"] {
            let project = tempfile::tempdir().unwrap();
            let wiki = project.path().join(folder);
            fs::create_dir_all(&wiki).unwrap();
            fs::write(wiki.join("index.md"), "[missing](missing.md)").unwrap();
            assert_eq!(
                wiki_link_integrity(project.path()),
                vec!["index.md -> missing.md"],
                "{folder}"
            );
        }
        let project = tempfile::tempdir().unwrap();
        assert_eq!(wiki_link_integrity(project.path()), vec!["hoi4_wiki/"]);
    }

    #[test]
    fn wiki_link_integrity_accepts_local_pages_and_ignores_external_links() {
        let project = tempfile::tempdir().unwrap();
        let wiki = project.path().join("paradox_wiki");
        fs::create_dir_all(&wiki).unwrap();
        fs::write(
            wiki.join("index.md"),
            "[local](<Page Two.md>) [missing](missing.md) [external](https://example.test)",
        )
        .unwrap();
        fs::write(wiki.join("Page Two.md"), "# page").unwrap();
        let broken = wiki_link_integrity(project.path());
        assert_eq!(broken, vec!["index.md -> missing.md"]);
    }

    #[test]
    fn wiki_link_integrity_handles_markdown_escapes_citations_and_binary_media() {
        let project = tempfile::tempdir().unwrap();
        let wiki = project.path().join("paradox_wiki");
        fs::create_dir_all(wiki.join("media")).unwrap();
        fs::write(
            wiki.join("index.md"),
            "[objects](loc\\_objects.md) [[1]](#cite-note-1) [[a]](#cnote-a)",
        )
        .unwrap();
        fs::write(wiki.join("loc_objects.md"), "# objects").unwrap();
        fs::write(
            wiki.join("media").join("image.png"),
            b"\x89PNG\r\n\x1a\n](missing.md)",
        )
        .unwrap();

        assert!(wiki_link_integrity(project.path()).is_empty());
    }
}
#[cfg(test)]
mod live_provider_readiness_tests {
    use super::*;
    #[test]
    fn live_tools_requires_completed_runtime_installation() {
        for (state, expected) in [
            ("", "warn"),
            ("selected_pending", "warn"),
            ("incomplete", "warn"),
            ("ready", "pass"),
        ] {
            let report = evaluate(&ReadinessInput {
                live_testing: Some(LiveTestingSelection {
                    provider: "hoi4_live_tools".into(),
                }),
                live_testing_runtime_state: state.into(),
                live_testing_runtime_reason: "The release archive is too large.".into(),
                ..Default::default()
            });
            let message = report
                .checks
                .iter()
                .find(|check| check.id == "workflow.live_testing")
                .and_then(|check| check.message.clone())
                .unwrap();
            // The last page shows the installer's own reason, not just that something is incomplete.
            assert_eq!(
                message == "HOI4 Live Tools is not installed. The release archive is too large.",
                expected == "warn",
                "{message}"
            );
            let row = report
                .checks
                .iter()
                .find(|check| check.id == "workflow.live_testing")
                .unwrap();
            assert_eq!(row.status, expected);
            assert!(!row.blocking);
            assert_eq!(row.evidence[0].value["gameplay_verified"], false);
        }
    }

    #[test]
    fn the_window_sends_only_these_fields() {
        // `evaluateReadiness` in src/lib/tauri.ts. A new field without a default refuses every check.
        let sent = json!({"project_id": "example", "project_root": "C:/mods/example", "workflow_3d_state": "not_selected"});
        let input: ReadinessInput = serde_json::from_value(sent).unwrap();
        assert_eq!(input.imagegen_state, "");
        assert_eq!(input.live_testing_runtime_reason, "");
    }

    #[test]
    fn only_a_failed_image_tool_gets_a_row() {
        for (state, shown) in [("", false), ("ready", false), ("incomplete", true)] {
            let report = evaluate(&ReadinessInput {
                imagegen_state: state.into(),
                imagegen_reason: "version-check-failed".into(),
                ..Default::default()
            });
            let row = report
                .checks
                .iter()
                .find(|check| check.id == "imagegen.hoi4_imagegen");
            assert_eq!(row.is_some(), shown, "{state}");
            if let Some(row) = row {
                assert!(!row.blocking);
                assert_eq!(row.status, "warn");
            }
        }
    }

    #[test]
    fn a_recorded_option_that_no_longer_exists_gets_no_live_testing_row() {
        for provider in crate::live_testing::retired_provider_ids().chain(["none"]) {
            let report = evaluate(&ReadinessInput {
                live_testing: Some(LiveTestingSelection {
                    provider: provider.into(),
                }),
                ..Default::default()
            });
            assert!(
                report
                    .checks
                    .iter()
                    .all(|check| check.id != "workflow.live_testing"),
                "{provider}"
            );
        }
    }

    #[test]
    fn the_development_tools_step_is_reported_but_never_blocks() {
        let mut checks = Vec::new();
        add_development_tools_check(&mut checks, "", "");
        add_development_tools_check(&mut checks, "not_selected", "");
        assert!(
            checks.is_empty(),
            "a project without the step shows nothing"
        );

        add_development_tools_check(&mut checks, "ready", "");
        add_development_tools_check(
            &mut checks,
            "incomplete",
            "Python 3.9 or newer was not found",
        );
        add_development_tools_check(&mut checks, "selected_pending", "");
        assert_eq!(checks.len(), 3);
        assert!(checks
            .iter()
            .all(|check| !check.blocking && check.id == "tools.development"));
        assert_eq!(checks[0].status, "pass");
        assert_eq!(checks[1].status, "warn");
        assert!(checks[1].message.as_deref().unwrap().contains("Python 3.9"));
        assert_eq!(checks[2].status, "warn");
    }
}
