//! Bounded health probes for manifest-declared MCP servers.
//!
//! The probe starts only the reviewed command recorded by the locked source
//! manifest, performs MCP initialization and a required read-only tools/list
//! request, then terminates the child.
//! It never calls an MCP tool and never receives credential environment
//! variables.

use crate::codex::{JsonlTransport, ProcessJsonlTransport};
use crate::models::{ExternalAction, Platform};
use crate::process::find_path_executable;
use crate::security::{is_link_metadata, path_has_link_component, safe_join, sha256_file};
use crate::AppError;
pub use hoi4_setup_core::mcp_target::{
    contained_link_target, has_native_route, launches_with_node, manifest_target,
    manifest_target_for_platform, required_parameter, validate_bare_command_name,
    validate_package_identity, VerifiedMcpTarget, COMPONENT_ID, HEALTH_RULE_ID,
    LIVE_TOOLS_COMPONENT_ID, MAX_TOOL_COUNT, MAX_TOOL_NAME_BYTES,
};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

const MCP_PROTOCOL_VERSION: &str = "2025-11-25";

struct McpProtocol<T: JsonlTransport> {
    transport: T,
    next_id: u64,
    timeout: Duration,
}

impl<T: JsonlTransport> McpProtocol<T> {
    fn new(transport: T, timeout: Duration) -> Self {
        Self {
            transport,
            next_id: 1,
            timeout: timeout.max(Duration::from_millis(100)),
        }
    }

    fn request(&mut self, method: &str, params: Value) -> Result<Value, AppError> {
        let id = self.next_id;
        self.next_id = self.next_id.saturating_add(1);
        self.transport.send(&json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params
        }))?;
        let started = std::time::Instant::now();
        loop {
            let remaining = self.timeout.saturating_sub(started.elapsed());
            if remaining.is_zero() {
                return Err(AppError::Process(format!("MCP {method} timed out")));
            }
            let message = self
                .transport
                .receive(remaining)
                .map_err(|error| match error {
                    // The shared JSONL transport names the Codex App Server in
                    // its errors; report the MCP server instead.
                    AppError::Process(message) if message.contains("timed out") => {
                        AppError::Process(format!(
                            "the HOI4 Agent Tools MCP server did not answer {method} within {} seconds",
                            self.timeout.as_secs()
                        ))
                    }
                    other => other,
                })?
                .ok_or_else(|| AppError::Process(format!("MCP closed during {method}")))?;
            if message.get("id") != Some(&json!(id)) {
                continue;
            }
            if message.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
                return Err(AppError::Process(
                    "MCP returned an invalid JSON-RPC envelope".into(),
                ));
            }
            if message.get("error").is_some() {
                return Err(AppError::Process(format!("MCP {method} failed")));
            }
            return message
                .get("result")
                .cloned()
                .ok_or_else(|| AppError::Process(format!("MCP {method} omitted result")));
        }
    }

    fn initialize(&mut self) -> Result<Value, AppError> {
        let result = self.request(
            "initialize",
            json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {},
                "clientInfo": {
                    "name": "hoi4-mod-setup",
                    "version": env!("CARGO_PKG_VERSION")
                }
            }),
        )?;
        self.transport.send(&json!({
            "jsonrpc": "2.0",
            "method": "notifications/initialized",
            "params": {}
        }))?;
        Ok(result)
    }
}

impl<T: JsonlTransport> Drop for McpProtocol<T> {
    fn drop(&mut self) {
        self.transport.close();
    }
}

/// A first start right after installation loads native libraries that
/// antivirus scanning may hold for many seconds.
const MCP_HEALTH_TIMEOUT: Duration = Duration::from_secs(60);
const MAX_SERVER_FIELD_BYTES: usize = 256;
const MAX_PACKAGE_FILE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_PACKAGE_TREE_BYTES: u64 = 512 * 1024 * 1024;

pub(crate) struct VerifiedPackageTree {
    _temporary: tempfile::TempDir,
    pub(crate) root: PathBuf,
    pub(crate) sha256: String,
    pub(crate) file_count: u64,
    symlinks: BTreeMap<String, String>,
    /// Seconds spent reading and hashing the installed tree, writing the
    /// private copy, and re-reading that copy to prove it matches.
    pub(crate) phase_seconds: [f64; 3],
}

fn read_installed_package_tree(root: &Path) -> Result<Vec<(String, Vec<u8>)>, AppError> {
    read_installed_package_tree_with_links(root, &BTreeMap::new())
}

fn read_installed_package_tree_with_links(
    root: &Path,
    symlinks: &BTreeMap<String, String>,
) -> Result<Vec<(String, Vec<u8>)>, AppError> {
    if path_has_link_component(root) || !root.is_dir() {
        return Err(AppError::PathSecurity(
            "the installed MCP package root is not a link-free directory".into(),
        ));
    }
    let mut pending = vec![root.to_path_buf()];
    let mut files = Vec::new();
    // Regular files are read after the walk, several at a time: each read
    // re-checks its whole path, which dominates the time on a large tree.
    let mut regular_files = Vec::new();
    let mut observed_links = BTreeSet::new();
    let mut retained_bytes = 0u64;
    let mut visited_entries = 0usize;
    while let Some(directory) = pending.pop() {
        for entry in std::fs::read_dir(&directory)? {
            visited_entries += 1;
            if visited_entries > 20_000 {
                return Err(AppError::PathSecurity(
                    "the installed MCP package exceeds its entry bound".into(),
                ));
            }
            let entry = entry?;
            let path = entry.path();
            let metadata = std::fs::symlink_metadata(&path)?;
            if is_link_metadata(&metadata) {
                let relative = path
                    .strip_prefix(root)
                    .map_err(|_| AppError::PathSecurity("MCP link escaped package".into()))?
                    .to_string_lossy()
                    .replace('\\', "/");
                let expected = symlinks.get(&relative).ok_or_else(|| {
                    AppError::PathSecurity(
                        "the installed MCP package contains an undeclared link".into(),
                    )
                })?;
                if !metadata.file_type().is_symlink()
                    || std::fs::read_link(&path)?.to_str() != Some(expected.as_str())
                {
                    return Err(AppError::PathSecurity(
                        "the installed MCP package link differs from the reviewed identity".into(),
                    ));
                }
                let destination = contained_link_target(&relative, expected)?;
                // This read proves that the declared target is a contained,
                // regular, link-free file; never read through the link itself.
                crate::flatten::read_bounded_regular_file_no_follow_under_root(
                    root,
                    &destination,
                    MAX_PACKAGE_FILE_BYTES,
                )?;
                observed_links.insert(relative.clone());
                let mut bytes = b"symlink\0".to_vec();
                bytes.extend(expected.as_bytes());
                retained_bytes = retained_bytes
                    .checked_add(bytes.len() as u64)
                    .ok_or_else(|| AppError::PathSecurity("MCP package size overflowed".into()))?;
                files.push((relative, bytes));
                continue;
            }
            if metadata.is_dir() {
                pending.push(path);
            } else if metadata.is_file() {
                let relative = path
                    .strip_prefix(root)
                    .map_err(|_| {
                        AppError::PathSecurity("MCP package path escaped its root".into())
                    })?
                    .to_string_lossy()
                    .replace('\\', "/");
                regular_files.push(relative);
            } else {
                return Err(AppError::PathSecurity(
                    "the installed MCP package contains a special file".into(),
                ));
            }
        }
        if files.len() + regular_files.len() > 10_000 {
            return Err(AppError::PathSecurity(
                "the installed MCP package exceeds its file bound".into(),
            ));
        }
    }
    files.extend(read_package_files(root, regular_files, retained_bytes)?);
    if observed_links != symlinks.keys().cloned().collect() {
        return Err(AppError::PathSecurity(
            "a declared MCP package link is missing".into(),
        ));
    }
    files.sort_by(|left, right| left.0.cmp(&right.0));
    let total_bytes = files.iter().try_fold(0_u64, |total, (_, bytes)| {
        total.checked_add(bytes.len() as u64).ok_or_else(|| {
            AppError::PathSecurity("the installed MCP package size overflowed".into())
        })
    })?;
    if total_bytes > MAX_PACKAGE_TREE_BYTES || files.len() > 10_000 {
        return Err(AppError::PathSecurity(
            "the installed MCP package exceeds its verification bounds".into(),
        ));
    }
    Ok(files)
}

/// One package file's read result while the readers are still running.
type PackageRead = Result<Vec<u8>, AppError>;

/// Read regular package files with the same no-follow, bounded read as before,
/// on several threads. The package root is opened and identity-checked once and
/// its handle is retained for every read (a per-file root open repeated the
/// whole ancestor walk thousands of times); every file still goes through the
/// per-file contained open, containment and link checks, so only the repeated
/// root work and the waiting change. The result keeps the byte bounds: a file
/// over its limit, or a tree over the tree limit, fails the whole read.
fn read_package_files(
    root: &Path,
    relatives: Vec<String>,
    already_retained: u64,
) -> Result<Vec<(String, Vec<u8>)>, AppError> {
    use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
    if relatives.is_empty() {
        return Ok(Vec::new());
    }
    let bounded_root = crate::flatten::BoundedReadRoot::open(root)?;
    let workers = std::thread::available_parallelism()
        .map_or(4, std::num::NonZeroUsize::get)
        .clamp(1, 8)
        .min(relatives.len());
    let next = AtomicUsize::new(0);
    let failed = AtomicBool::new(false);
    let retained = AtomicU64::new(already_retained);
    let slots: Vec<std::sync::Mutex<Option<PackageRead>>> = relatives
        .iter()
        .map(|_| std::sync::Mutex::new(None))
        .collect();
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, Ordering::SeqCst);
                if index >= relatives.len() || failed.load(Ordering::SeqCst) {
                    break;
                }
                let mut result = bounded_root.read_bounded_with_check(
                    &relatives[index],
                    MAX_PACKAGE_FILE_BYTES,
                    || false,
                );
                if let Ok(bytes) = &result {
                    let total = retained.fetch_add(bytes.len() as u64, Ordering::SeqCst)
                        + bytes.len() as u64;
                    if total > MAX_PACKAGE_TREE_BYTES {
                        result = Err(AppError::PathSecurity(
                            "the installed MCP package exceeds its verification byte bound".into(),
                        ));
                    }
                }
                if result.is_err() {
                    failed.store(true, Ordering::SeqCst);
                }
                if let Ok(mut slot) = slots[index].lock() {
                    *slot = Some(result);
                }
            });
        }
    });
    let results = slots
        .into_iter()
        .map(|slot| slot.into_inner().ok().flatten())
        .collect::<Vec<_>>();
    // Report the real failure, not a slot a worker skipped after it.
    if let Some(index) = results
        .iter()
        .position(|result| matches!(result, Some(Err(_))))
    {
        if let Some(Err(error)) = results.into_iter().nth(index).flatten() {
            return Err(error);
        }
        unreachable!("the failing slot was just found");
    }
    let mut files = Vec::with_capacity(relatives.len());
    for (relative, result) in relatives.into_iter().zip(results) {
        match result {
            Some(Ok(bytes)) => files.push((relative, bytes)),
            _ => {
                return Err(AppError::PathSecurity(
                    "the installed MCP package read was interrupted".into(),
                ))
            }
        }
    }
    Ok(files)
}

fn package_tree_identity(files: &[(String, Vec<u8>)]) -> (String, u64) {
    let mut digest = Sha256::new();
    for (relative, bytes) in files {
        digest.update(relative.as_bytes());
        digest.update([0]);
        digest.update(bytes.len().to_string().as_bytes());
        digest.update([0]);
        digest.update(bytes);
    }
    (hex::encode(digest.finalize()), files.len() as u64)
}

/// Hash a link-free installed package directory without copying it. This is
/// used for generated runtimes whose files are not part of the downloaded
/// component manifest, such as the GPTImage dependency tree.
pub(crate) fn package_tree_sha256(root: &Path) -> Result<String, AppError> {
    let files = read_installed_package_tree(root)?;
    Ok(package_tree_identity(&files).0)
}

fn verify_optional_npm_lock_integrity(
    bin_root: &Path,
    package_name: &str,
    package_integrity: &str,
) -> Result<(), AppError> {
    let lock_relative = "node_modules/.package-lock.json";
    let lock_path = safe_join(bin_root, lock_relative)?;
    match std::fs::symlink_metadata(&lock_path) {
        Ok(metadata) => {
            if is_link_metadata(&metadata)
                || !metadata.is_file()
                || path_has_link_component(&lock_path)
            {
                return Err(AppError::PathSecurity(
                    "the installed MCP npm lock is not a regular, link-free file".into(),
                ));
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    }
    let lock_bytes = crate::flatten::read_bounded_regular_file_no_follow_under_root(
        bin_root,
        lock_relative,
        16 * 1024 * 1024,
    )?;
    let lock: Value = serde_json::from_slice(&lock_bytes)?;
    let lock_key = format!("node_modules/{package_name}");
    let installed_integrity = lock
        .get("packages")
        .and_then(|packages| packages.get(&lock_key))
        .and_then(|package| package.get("integrity"))
        .and_then(Value::as_str);
    if installed_integrity != Some(package_integrity) {
        return Err(AppError::Credential(
            "the installed MCP package does not match the reviewed registry integrity".into(),
        ));
    }
    Ok(())
}

/// Name of the private directory that receives a verified copy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PrivateTreeLayout {
    /// One package whose dependencies are nested inside its own tree.
    Package,
    /// A hoisted dependency directory. Node resolves bare specifiers only
    /// from directories named `node_modules`, so sibling packages stay
    /// resolvable only under that exact name.
    NodeModules,
}

impl PrivateTreeLayout {
    fn directory_name(self) -> &'static str {
        match self {
            Self::Package => "package",
            Self::NodeModules => "node_modules",
        }
    }
}

#[cfg(test)]
pub(crate) fn materialize_verified_package_tree(
    root: &Path,
    layout: PrivateTreeLayout,
) -> Result<VerifiedPackageTree, AppError> {
    materialize_verified_package_tree_with_links(root, &BTreeMap::new(), layout, &[])
}

/// As `materialize_verified_package_tree`, leaving the named root files, and
/// folders (names ending in `/`), out of both the identity and the private copy,
/// so their unverified bytes never reach the runtime. Such a file added to the
/// copy later still changes the identity that
/// `verify_materialized_package_tree` checks.
pub(crate) fn materialize_verified_package_tree_without(
    root: &Path,
    layout: PrivateTreeLayout,
    left_out: &[&str],
) -> Result<VerifiedPackageTree, AppError> {
    materialize_verified_package_tree_with_links(root, &BTreeMap::new(), layout, left_out)
}

fn materialize_verified_package_tree_with_links(
    root: &Path,
    symlinks: &BTreeMap<String, String>,
    layout: PrivateTreeLayout,
    left_out: &[&str],
) -> Result<VerifiedPackageTree, AppError> {
    let started = std::time::Instant::now();
    let mut files = read_installed_package_tree_with_links(root, symlinks)?;
    files.retain(|(relative, _)| {
        !left_out
            .iter()
            .any(|name| relative == name || (name.ends_with('/') && relative.starts_with(name)))
    });
    let (sha256, file_count) = package_tree_identity(&files);
    let read_seconds = started.elapsed().as_secs_f64();
    let started = std::time::Instant::now();
    let temporary = tempfile::tempdir()?;
    let private_root = temporary.path().join(layout.directory_name());
    std::fs::create_dir(&private_root)?;
    write_private_copy(&private_root, &files, symlinks)?;
    let write_seconds = started.elapsed().as_secs_f64();
    let started = std::time::Instant::now();
    let copied = read_installed_package_tree_with_links(&private_root, symlinks)?;
    let copied_identity = package_tree_identity(&copied);
    if copied_identity != (sha256.clone(), file_count) {
        return Err(AppError::PathSecurity(
            "the private MCP runtime copy changed during materialization".into(),
        ));
    }
    Ok(VerifiedPackageTree {
        _temporary: temporary,
        root: private_root,
        sha256,
        file_count,
        symlinks: symlinks.clone(),
        phase_seconds: [read_seconds, write_seconds, started.elapsed().as_secs_f64()],
    })
}

/// Write the verified bytes into the new private directory. Directories are
/// created first, one thread, so the file writers only create distinct files;
/// the copy is then re-read and re-hashed, so the write order proves nothing
/// and the concurrency only overlaps the per-file waiting.
fn write_private_copy(
    private_root: &Path,
    files: &[(String, Vec<u8>)],
    symlinks: &BTreeMap<String, String>,
) -> Result<(), AppError> {
    use std::sync::atomic::{AtomicUsize, Ordering};
    let mut directories = BTreeSet::new();
    let mut regular = Vec::with_capacity(files.len());
    for (relative, bytes) in files {
        let destination = safe_join(private_root, relative)?;
        if let Some(parent) = destination.parent() {
            directories.insert(parent.to_path_buf());
        }
        if symlinks.contains_key(relative) {
            continue;
        }
        regular.push((destination, bytes));
    }
    for directory in &directories {
        std::fs::create_dir_all(directory)?;
    }
    #[cfg(unix)]
    for (relative, target) in symlinks {
        std::os::unix::fs::symlink(target, safe_join(private_root, relative)?)?;
    }
    #[cfg(not(unix))]
    if !symlinks.is_empty() {
        return Err(AppError::UnsupportedPlatform(
            "declared package symlinks require Unix".into(),
        ));
    }
    let workers = std::thread::available_parallelism()
        .map_or(4, std::num::NonZeroUsize::get)
        .clamp(1, 8)
        .min(regular.len().max(1));
    let next = AtomicUsize::new(0);
    let failures = std::sync::Mutex::new(Vec::<std::io::Error>::new());
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, Ordering::SeqCst);
                let Some((destination, bytes)) = regular.get(index) else {
                    break;
                };
                if let Err(error) = std::fs::write(destination, bytes) {
                    if let Ok(mut failures) = failures.lock() {
                        failures.push(error);
                    }
                    // Stop the other workers: one failed write fails the copy.
                    next.store(usize::MAX / 2, Ordering::SeqCst);
                    break;
                }
            });
        }
    });
    let mut failures = failures.into_inner().map_err(|_| {
        AppError::PathSecurity("the private MCP runtime copy could not be written".into())
    })?;
    if failures.is_empty() {
        Ok(())
    } else {
        Err(AppError::from(failures.remove(0)))
    }
}

/// The bootstrap outcomes that only lack a python.org Python. The review
/// already names it and says Repair finishes the tools, so the installation
/// keeps its files and the Ready screen shows the tools as needing Repair,
/// on Windows as on Linux (`python_only_deferral`).
pub(crate) const PYTHON_MISSING_EVIDENCE: &str =
    "Python is unavailable for the source-declared MCP bootstrap";
pub(crate) const PYTHON_PUBLISHER_EVIDENCE: &str =
    "Python publisher validation did not pass for the MCP bootstrap";

/// Whether the journal's MCP bootstrap stopped only because Python was
/// missing or not the python.org build. Any other incomplete outcome (a failed
/// bootstrap, a failed health check) is not deferred.
pub(crate) fn python_only_deferral<'a>(evidence: impl IntoIterator<Item = &'a String>) -> bool {
    evidence.into_iter().any(|line| {
        [PYTHON_MISSING_EVIDENCE, PYTHON_PUBLISHER_EVIDENCE]
            .iter()
            .any(|reason| *line == format!("external-action:{COMPONENT_ID}:incomplete:{reason}"))
    })
}

#[cfg(test)]
pub(crate) const HOISTED_FIXTURE_ENTRY: &str = "@fixture/entry/dist/index.js";
#[cfg(test)]
pub(crate) const HOISTED_FIXTURE_OUTPUT: &str = "resolved sibling dependency";

/// Write a synthetic npm-style hoisted tree: an ES module entry package that
/// imports a sibling dependency by bare specifier, as Meshy imports dotenv.
#[cfg(test)]
pub(crate) fn write_hoisted_dependency_fixture(root: &Path) {
    let files: [(&str, String); 4] = [
        (
            "@fixture/entry/package.json",
            r#"{"name":"@fixture/entry","version":"1.0.0","type":"module"}"#.into(),
        ),
        (
            HOISTED_FIXTURE_ENTRY,
            "import value from \"sibling-dep\";\nprocess.stdout.write(value);\n".into(),
        ),
        (
            "sibling-dep/package.json",
            r#"{"name":"sibling-dep","version":"1.0.0","type":"module","main":"index.js"}"#.into(),
        ),
        (
            "sibling-dep/index.js",
            format!("export default {HOISTED_FIXTURE_OUTPUT:?};\n"),
        ),
    ];
    for (relative, contents) in files {
        let path = root.join(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, contents).unwrap();
    }
}

/// Run a fixture entry under the real PATH Node with a cleared environment
/// and a working directory outside the materialized tree.
#[cfg(test)]
pub(crate) fn run_fixture_entry(entry: &Path) -> std::process::Output {
    let node = find_path_executable(&["node.exe", "node"]).unwrap();
    let neutral = tempfile::tempdir().unwrap();
    let mut command = std::process::Command::new(node);
    command
        .arg(entry)
        .current_dir(neutral.path())
        .env_clear()
        .stdin(std::process::Stdio::null());
    if let Some(system_root) = std::env::var_os("SystemRoot") {
        command.env("SystemRoot", system_root);
    }
    command.output().unwrap()
}

pub(crate) fn verify_materialized_package_tree(tree: &VerifiedPackageTree) -> Result<(), AppError> {
    let copied = read_installed_package_tree_with_links(&tree.root, &tree.symlinks)?;
    if package_tree_identity(&copied) != (tree.sha256.clone(), tree.file_count) {
        return Err(AppError::PathSecurity(
            "the private MCP runtime tree changed before execution".into(),
        ));
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct HealthEvidence {
    pub protocol_version: String,
    pub server_name: String,
    pub server_version: String,
    pub tool_count: usize,
    pub required_tools: Vec<String>,
    /// Seconds spent in each health-check phase, for the journal's timing evidence.
    pub phase_seconds: Vec<(&'static str, f64)>,
}

/// Parse only the managed HOI4 Agent Tools registration. Unrelated client
/// routes never authorize execution and are left to ordinary conflict review.
pub fn client_registration(
    bytes: &[u8],
    destination: &str,
) -> Result<Option<(String, Vec<String>)>, AppError> {
    let (_, route) =
        crate::coding_environment::mcp_route_for_path(destination).ok_or_else(|| {
            AppError::Process("the managed MCP client registration is malformed".into())
        })?;
    crate::native_mcp::registration(route.format, bytes)
}

/// Extract the target from the external action captured in an installation
/// plan. This keeps transaction readiness bound to the exact source-declared
/// action that the user reviewed.
pub fn reviewed_plan_target(actions: &[ExternalAction]) -> Result<VerifiedMcpTarget, AppError> {
    let matches = actions
        .iter()
        .filter(|action| {
            action.component_id == COMPONENT_ID
                && action.id == format!("external.{COMPONENT_ID}.{HEALTH_RULE_ID}")
                && has_native_route(action.platform)
                && matches!(
                    action.command_source.as_str(),
                    "remote_manifest" | "repository_script"
                )
                && action.environment_names.is_empty()
                && action.arguments.len() == 1
        })
        .collect::<Vec<_>>();
    if matches.len() != 1 {
        return Err(AppError::Source(
            "the installation plan does not contain one reviewed MCP health action".into(),
        ));
    }
    let target = matches[0].arguments[0].as_str();
    validate_bare_command_name(target)?;
    let runtime_entry_sha256 = matches[0]
        .verified_executable_sha256
        .as_deref()
        .ok_or_else(|| {
            AppError::UnsupportedPlatform(
                "the reviewed MCP action has no immutable runtime-entry SHA-256 evidence".into(),
            )
        })?;
    crate::source::validate_sha256(runtime_entry_sha256)?;
    let runtime_entry_size = matches[0].verified_executable_size.ok_or_else(|| {
        AppError::UnsupportedPlatform(
            "the reviewed MCP action has no immutable runtime-entry size evidence".into(),
        )
    })?;
    let package_name = matches[0]
        .verified_package_name
        .as_deref()
        .ok_or_else(|| AppError::Source("the reviewed MCP action has no package name".into()))?;
    let package_version = matches[0]
        .verified_package_version
        .as_deref()
        .ok_or_else(|| AppError::Source("the reviewed MCP action has no package version".into()))?;
    let package_integrity = matches[0]
        .verified_package_integrity
        .as_deref()
        .ok_or_else(|| {
            AppError::Source("the reviewed MCP action has no package integrity".into())
        })?;
    let runtime_entry = matches[0]
        .verified_runtime_entry
        .as_deref()
        .ok_or_else(|| AppError::Source("the reviewed MCP action has no runtime entry".into()))?;
    let package_tree_sha256 = matches[0]
        .verified_package_tree_sha256
        .as_deref()
        .ok_or_else(|| {
            AppError::Source("the reviewed MCP action has no package-tree hash".into())
        })?;
    let package_file_count = matches[0].verified_package_file_count.ok_or_else(|| {
        AppError::Source("the reviewed MCP action has no package file count".into())
    })?;
    validate_package_identity(
        package_name,
        package_version,
        package_integrity,
        package_tree_sha256,
        package_file_count,
        runtime_entry,
        &matches[0].required_tool_names,
    )?;
    Ok(VerifiedMcpTarget {
        target: target.to_owned(),
        package_name: package_name.to_owned(),
        package_version: package_version.to_owned(),
        package_integrity: package_integrity.to_owned(),
        package_tree_sha256: package_tree_sha256.to_owned(),
        package_file_count,
        runtime_entry: runtime_entry.to_owned(),
        runtime_entry_sha256: runtime_entry_sha256.to_owned(),
        runtime_entry_size,
        package_symlinks: matches[0].verified_package_symlinks.clone(),
        required_tools: matches[0].required_tool_names.clone(),
    })
}

/// Start the exact package runtime behind the source-declared Windows wrapper.
/// The wrapper is used only to locate npm's global package root; it is never
/// executed. Node runs the manifest-hashed entry directly after package
/// version, npm integrity, entry size, and entry SHA-256 verification.
pub fn initialize_health(
    project_root: &Path,
    target: &VerifiedMcpTarget,
) -> Result<HealthEvidence, AppError> {
    if !crate::mcp::has_native_route(Platform::current()) {
        return Err(AppError::UnsupportedPlatform(
            "the verified MCP route is supported only on Windows, Linux and macOS".into(),
        ));
    }
    validate_bare_command_name(&target.target)?;
    if !project_root.is_absolute() || !project_root.is_dir() {
        return Err(AppError::PathSecurity(
            "MCP health working directory must be an existing absolute directory".into(),
        ));
    }
    if path_has_link_component(project_root) {
        return Err(AppError::PathSecurity(
            "MCP health working directory contains a symlink or junction".into(),
        ));
    }
    let (bin_root, package_root) = if launches_with_node(Platform::current()) {
        let prefix = crate::paths::node_route_npm_prefix(Platform::current())?;
        let package = prefix.join("lib/node_modules").join(&target.package_name);
        let locator = prefix.join("bin").join(&target.target);
        let expected = format!(
            "../lib/node_modules/{}/{}",
            target.package_name, target.runtime_entry
        );
        let metadata = std::fs::symlink_metadata(&locator)?;
        if !metadata.file_type().is_symlink()
            || std::fs::read_link(&locator)?.to_str() != Some(expected.as_str())
            || path_has_link_component(&prefix)
        {
            return Err(AppError::PathSecurity(
                "the native MCP locator differs from the reviewed package entry".into(),
            ));
        }
        (prefix.join("lib"), package)
    } else {
        let wrapper = resolved_wrapper(&target.target)?;
        let metadata = std::fs::symlink_metadata(&wrapper)?;
        if is_link_metadata(&metadata) || !metadata.is_file() || path_has_link_component(&wrapper) {
            return Err(AppError::PathSecurity(
                "the resolved MCP executable is not a regular, link-free file".into(),
            ));
        }
        let bin_root = wrapper
            .parent()
            .ok_or_else(|| AppError::Process("the MCP wrapper has no containing directory".into()))?
            .to_path_buf();
        let package = bin_root.join("node_modules").join(&target.package_name);
        (bin_root, package)
    };
    let package_relative = format!("node_modules/{}/package.json", target.package_name);
    let package_bytes = crate::flatten::read_bounded_regular_file_no_follow_under_root(
        &bin_root,
        &package_relative,
        1024 * 1024,
    )?;
    let package: Value = serde_json::from_slice(&package_bytes)?;
    if package.get("name").and_then(Value::as_str) != Some(target.package_name.as_str())
        || package.get("version").and_then(Value::as_str) != Some(target.package_version.as_str())
    {
        return Err(AppError::Credential(
            "the installed MCP package does not match the reviewed package identity".into(),
        ));
    }
    let mut phases: Vec<(&'static str, f64)> = Vec::new();
    // The Node publisher check (a cold Authenticode lookup on Windows) does not depend on the
    // package tree, so it runs while the tree is read, copied and verified.
    let (verified_tree, node_identity) = std::thread::scope(|scope| {
        let node_check = scope.spawn(verified_node_identity);
        let tree = materialize_verified_package_tree_with_links(
            &package_root,
            &target.package_symlinks,
            PrivateTreeLayout::Package,
            &[],
        );
        let node_identity = node_check.join().unwrap_or_else(|_| {
            Err(AppError::Process(
                "the Node publisher check stopped unexpectedly".into(),
            ))
        });
        (tree, node_identity)
    });
    let verified_tree = verified_tree?;
    let [read_seconds, write_seconds, verify_seconds] = verified_tree.phase_seconds;
    phases.push(("tree_read", read_seconds));
    phases.push(("copy_write", write_seconds));
    phases.push(("copy_verify", verify_seconds));
    if verified_tree.sha256 != target.package_tree_sha256
        || verified_tree.file_count != target.package_file_count
    {
        return Err(AppError::Credential(
            "the installed MCP package tree does not match the reviewed release".into(),
        ));
    }
    verify_optional_npm_lock_integrity(&bin_root, &target.package_name, &target.package_integrity)?;
    let started = std::time::Instant::now();
    let entry = safe_join(&verified_tree.root, &target.runtime_entry)?;
    let entry_metadata = std::fs::symlink_metadata(&entry)?;
    if is_link_metadata(&entry_metadata)
        || !entry_metadata.is_file()
        || path_has_link_component(&entry)
        || entry_metadata.len() != target.runtime_entry_size
        || sha256_file(&entry)? != target.runtime_entry_sha256
    {
        return Err(AppError::Credential(
            "the installed MCP runtime entry does not match the reviewed identity".into(),
        ));
    }
    phases.push(("entry_checks", started.elapsed().as_secs_f64()));
    let (node, node_sha256, node_directory, node_phases) = node_identity?;
    phases.extend(node_phases);
    let started = std::time::Instant::now();
    let transport = ProcessJsonlTransport::start_command_with_path_and_identity(
        node.clone(),
        vec![entry.display().to_string()],
        Some(project_root.to_path_buf()),
        Some(node_directory),
        &node_sha256,
    )?;
    let mut protocol = McpProtocol::new(transport, MCP_HEALTH_TIMEOUT);
    phases.push(("node_start", started.elapsed().as_secs_f64()));
    let started = std::time::Instant::now();
    let initialized = protocol.initialize()?;
    phases.push(("initialize", started.elapsed().as_secs_f64()));
    let evidence = validate_verified_initialize_result(&initialized, &target.package_version)?;
    let started = std::time::Instant::now();
    let listing = protocol.request("tools/list", json!({}))?;
    phases.push(("tools_list", started.elapsed().as_secs_f64()));
    let tool_count = validate_tools_result(&listing, &target.required_tools)?;
    Ok(HealthEvidence {
        tool_count,
        required_tools: target.required_tools.clone(),
        phase_seconds: phases,
        ..evidence
    })
}

/// Resolve Node and verify its publisher, returning the path, the verified content hash, its
/// directory and the seconds spent. The phases separate the PATH lookup, the first (cold) read of
/// the executable and the publisher check, so a slow first run can be attributed.
type NodeIdentity = (PathBuf, String, PathBuf, Vec<(&'static str, f64)>);

fn verified_node_identity() -> Result<NodeIdentity, AppError> {
    let started = std::time::Instant::now();
    let node = resolved_node()?;
    let resolve_seconds = started.elapsed().as_secs_f64();
    let started = std::time::Instant::now();
    sha256_file(&node)?;
    let cold_read_seconds = started.elapsed().as_secs_f64();
    let started = std::time::Instant::now();
    let node_sha256 = crate::process::verified_executable_sha256(&node, "OpenJS Foundation")?;
    let node_directory = node.parent().map(Path::to_path_buf).ok_or_else(|| {
        AppError::Process("the resolved Node executable has no containing directory".into())
    })?;
    let publisher_seconds = started.elapsed().as_secs_f64();
    Ok((
        node,
        node_sha256,
        node_directory,
        vec![
            ("node_resolve", resolve_seconds),
            ("node_cold_read", cold_read_seconds),
            ("node_identity", publisher_seconds),
        ],
    ))
}

fn validate_verified_initialize_result(
    initialized: &Value,
    expected_version: &str,
) -> Result<HealthEvidence, AppError> {
    let evidence = validate_initialize_result(initialized)?;
    if evidence.server_version != expected_version {
        return Err(AppError::Process(
            "MCP server version does not match the reviewed package identity".into(),
        ));
    }
    require_tools_capability(initialized)?;
    Ok(evidence)
}

fn require_tools_capability(initialized: &Value) -> Result<(), AppError> {
    if !initialized
        .get("capabilities")
        .and_then(Value::as_object)
        .is_some_and(|capabilities| capabilities.contains_key("tools"))
    {
        return Err(AppError::Process(
            "MCP initialize did not advertise the required tools capability".into(),
        ));
    }
    Ok(())
}

pub fn validate_initialize_result(value: &Value) -> Result<HealthEvidence, AppError> {
    let object = value
        .as_object()
        .ok_or_else(|| AppError::Process("MCP initialize returned a non-object result".into()))?;
    let protocol_version = bounded_string(object, "protocolVersion", "protocol version")?;
    if protocol_version != MCP_PROTOCOL_VERSION {
        return Err(AppError::Process(format!(
            "MCP negotiated unsupported protocol version {protocol_version}"
        )));
    }
    let server_info = object
        .get("serverInfo")
        .and_then(Value::as_object)
        .ok_or_else(|| AppError::Process("MCP initialize omitted serverInfo".into()))?;
    let server_name = bounded_string(server_info, "name", "server name")?;
    let server_version = bounded_string(server_info, "version", "server version")?;
    if object
        .get("capabilities")
        .and_then(Value::as_object)
        .is_none()
    {
        return Err(AppError::Process(
            "MCP initialize omitted capabilities".into(),
        ));
    }
    Ok(HealthEvidence {
        protocol_version,
        server_name,
        server_version,
        tool_count: 0,
        required_tools: Vec::new(),
        phase_seconds: Vec::new(),
    })
}

fn validate_tools_result(value: &Value, required_tools: &[String]) -> Result<usize, AppError> {
    let tools = value
        .get("tools")
        .and_then(Value::as_array)
        .ok_or_else(|| AppError::Process("MCP tools/list returned no tools array".into()))?;
    if tools.len() > MAX_TOOL_COUNT {
        return Err(AppError::Process(
            "MCP tools/list exceeded the bounded tool count".into(),
        ));
    }
    let mut names = BTreeSet::new();
    for tool in tools {
        let name = tool
            .get("name")
            .and_then(Value::as_str)
            .filter(|name| !name.trim().is_empty() && name.len() <= MAX_TOOL_NAME_BYTES)
            .ok_or_else(|| AppError::Process("MCP tools/list contained an invalid tool".into()))?;
        if name.contains('\0') {
            return Err(AppError::Process(
                "MCP tools/list contained an invalid tool name".into(),
            ));
        }
        if !names.insert(name) {
            return Err(AppError::Process(
                "MCP tools/list contained a duplicate tool name".into(),
            ));
        }
    }
    let missing = required_tools
        .iter()
        .filter(|required| !names.contains(required.as_str()))
        .cloned()
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        return Err(AppError::Process(format!(
            "MCP tools/list omitted source-advertised routes: {}",
            missing.join(", ")
        )));
    }
    Ok(tools.len())
}

fn bounded_string(
    object: &serde_json::Map<String, Value>,
    key: &str,
    label: &str,
) -> Result<String, AppError> {
    let value = object
        .get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty() && value.len() <= MAX_SERVER_FIELD_BYTES)
        .ok_or_else(|| AppError::Process(format!("MCP initialize returned an invalid {label}")))?;
    if value.contains('\0') {
        return Err(AppError::Process(format!(
            "MCP initialize returned an invalid {label}"
        )));
    }
    Ok(value.to_owned())
}

fn resolved_wrapper(target: &str) -> Result<PathBuf, AppError> {
    validate_bare_command_name(target)?;
    #[cfg(target_os = "windows")]
    {
        let candidate = crate::paths::windows_npm_prefix()?.join(target);
        let metadata = std::fs::symlink_metadata(&candidate)?;
        if !is_link_metadata(&metadata)
            && metadata.is_file()
            && !path_has_link_component(&candidate)
        {
            return std::fs::canonicalize(candidate).map_err(AppError::from);
        }
    }
    Err(AppError::Process(
        "the reviewed MCP package command is not installed".into(),
    ))
}

/// The Node.js the Windows MCP runtime uses. One resolver serves the review
/// and the runtime (`crate::mcp::resolved_node`). It searches `node` on
/// Path, then `%ProgramFiles%/nodejs` and `%LOCALAPPDATA%/Programs/nodejs`,
/// skips every candidate outside the supported range or without the official
/// build, and takes the first supported one. The bootstrap installs the
/// official Node.js 24 zip when none is installed and fails when only
/// unsupported ones are.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum McpNode {
    /// The version and the file that was found, and a sentence about an
    /// earlier candidate that was skipped, if there was one.
    Supported(String, PathBuf, Option<String>),
    Absent,
    Unsupported(String),
}

/// HOI4 Agent Tools' engines range: Node.js 22.19+ in major 22, or 24, as
/// native x64 (the bootstrap's own check).
pub(crate) fn mcp_node_version_supported(version: &str, arch: &str) -> bool {
    let Some(captures) = regex::Regex::new(r"^v(22|24)\.([0-9]+)\.([0-9]+)$")
        .expect("static Node.js version regex")
        .captures(version)
    else {
        return false;
    };
    arch == "x64"
        && (&captures[1] == "24" || captures[2].parse::<u32>().is_ok_and(|minor| minor >= 19))
}

/// Whether a version is below the supported range, not above it.
fn mcp_node_version_older(version: &str) -> bool {
    let mut numbers = version.trim_start_matches('v').split('.');
    let major = numbers.next().and_then(|n| n.parse::<u32>().ok());
    let minor = numbers.next().and_then(|n| n.parse::<u32>().ok());
    match (major, minor) {
        (Some(major), _) if major < 22 => true,
        (Some(22), Some(minor)) => minor < 19,
        _ => false,
    }
}

pub(crate) fn mcp_node_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(path) = crate::process::find_path_executable(&["node.exe"]) {
        candidates.push(path);
    }
    for (variable, relative) in [
        ("ProgramFiles", "nodejs/node.exe"),
        ("LOCALAPPDATA", "Programs/nodejs/node.exe"),
    ] {
        if let Some(value) = std::env::var_os(variable).filter(|value| !value.is_empty()) {
            let candidate = PathBuf::from(value).join(relative);
            if candidate.is_file() && !crate::security::path_has_link_component(&candidate) {
                candidates.push(candidate);
            }
        }
    }
    let mut unique: Vec<PathBuf> = Vec::new();
    for candidate in candidates {
        let canonical = std::fs::canonicalize(&candidate).unwrap_or(candidate);
        if !unique.contains(&canonical) {
            unique.push(canonical);
        }
    }
    unique
}

/// Run an installed Node.js for its version and architecture. Only the
/// OpenJS Foundation build is run, which is also what the MCP health check
/// accepts; any other build is described without being started.
pub(crate) fn probe_mcp_node(node: &Path) -> Result<(String, String), String> {
    let Ok(sha256) = crate::process::verified_executable_sha256(node, "OpenJS Foundation") else {
        return Err(if Platform::current() == Platform::Linux {
            "a Node.js at /usr/bin/node that the package manager did not install".into()
        } else {
            "a Node.js that is not the official nodejs.org build".into()
        });
    };
    let spec = crate::process::ProcessSpec {
        executable: node.to_path_buf(),
        executable_sha256: Some(sha256),
        args: vec!["-p".into(), "process.version + ' ' + process.arch".into()],
        cwd: None,
        platform: Platform::current(),
        environment_names: Vec::new(),
        timeout_seconds: 30,
        max_output_bytes: 256,
    };
    let unknown = || "an installed Node.js that could not report its version".to_string();
    let result = spec
        .run(&[node.to_path_buf()], None)
        .map_err(|_| unknown())?;
    if result.status_code != Some(0) || result.timed_out {
        return Err(unknown());
    }
    let mut parts = result.stdout.split_whitespace();
    match (parts.next(), parts.next(), parts.next()) {
        (Some(version), Some(arch), None)
            if version.len() <= 32
                && arch.len() <= 16
                && version
                    .chars()
                    .all(|c| c == 'v' || c == '.' || c.is_ascii_digit())
                && arch.chars().all(|c| c.is_ascii_alphanumeric()) =>
        {
            Ok((version.to_owned(), arch.to_owned()))
        }
        _ => Err(unknown()),
    }
}

pub(crate) fn classify_mcp_node(
    candidates: &[PathBuf],
    probe: impl Fn(&Path) -> Result<(String, String), String>,
) -> McpNode {
    let mut first_unsupported = None;
    let mut skipped_note: Option<String> = None;
    for candidate in candidates {
        match probe(candidate) {
            Ok((version, arch)) if mcp_node_version_supported(&version, &arch) => {
                return McpNode::Supported(version, candidate.clone(), skipped_note);
            }
            Ok((version, arch)) => {
                first_unsupported.get_or_insert(format!("Node.js {version} ({arch})"));
                skipped_note.get_or_insert_with(|| {
                    let reason = if arch == "x64" && mcp_node_version_older(&version) {
                        "too old"
                    } else {
                        "not supported"
                    };
                    format!(
                        "Node.js {version} ({}) is {reason} and is not used.",
                        crate::paths::user_facing_path(candidate)
                    )
                });
            }
            Err(described) => {
                first_unsupported.get_or_insert(described.clone());
                skipped_note.get_or_insert_with(|| {
                    format!(
                        "{described} ({}) is not used.",
                        crate::paths::user_facing_path(candidate)
                    )
                });
            }
        }
    }
    first_unsupported.map_or(McpNode::Absent, McpNode::Unsupported)
}

/// The first candidate whose Node.js is in the supported range and the
/// official build, or an error when there is none.
fn resolve_supported_node(
    candidates: &[PathBuf],
    probe: impl Fn(&Path) -> Result<(String, String), String>,
) -> Result<PathBuf, AppError> {
    match classify_mcp_node(candidates, probe) {
        McpNode::Supported(_, path, _) => Ok(path),
        _ => Err(AppError::Process(
            "the reviewed MCP package requires Node.js 24 LTS, or Node.js 22.19 or later".into(),
        )),
    }
}

/// Whether a Windows registration has the form `mcp_client_launch` writes
/// when it names Node.js: an absolute `node.exe` and one argument, the
/// package's entry script under the npm prefix. Anything else is refused.
pub(crate) fn windows_node_registration_shape(
    command: &str,
    args: &[String],
    npm_prefix: &Path,
) -> bool {
    let node = Path::new(command);
    let [entry] = args else {
        return false;
    };
    let entry = Path::new(entry);
    let package_root = npm_prefix.join("node_modules").join("hoi4-agent-tools");
    let package_root = crate::paths::user_facing_path(&package_root).to_ascii_lowercase();
    node.is_absolute()
        && node
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("node.exe"))
        && entry.is_absolute()
        && !entry
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
        && crate::paths::user_facing_path(entry)
            .to_ascii_lowercase()
            .starts_with(&format!("{package_root}\\"))
}

/// The Node.js the Windows review, the client registrations and the runtime
/// all use: the first supported candidate.
pub(crate) fn resolve_windows_node() -> Result<PathBuf, AppError> {
    resolve_supported_node(&mcp_node_candidates(), probe_mcp_node)
}

fn resolved_node() -> Result<PathBuf, AppError> {
    // macOS runs only the private official Node.js the bootstrap installed,
    // the same path the client registrations name; its caller verifies the
    // Node.js Foundation signature before starting it.
    if Platform::current() == Platform::Macos {
        let node = crate::paths::macos_npm_prefix()?.join("node/bin/node");
        let metadata = std::fs::symlink_metadata(&node).map_err(|_| {
            AppError::Process("the private Node.js runtime of HOI4 Agent Tools is missing".into())
        })?;
        if is_link_metadata(&metadata) || !metadata.is_file() || path_has_link_component(&node) {
            return Err(AppError::PathSecurity(
                "the private Node.js runtime is not a regular, link-free file".into(),
            ));
        }
        return Ok(node);
    }
    if Platform::current() == Platform::Windows {
        // The review resolves Node.js with the same function, so it names the
        // file that runs here: the first supported candidate, not the first
        // `node` on Path.
        return resolve_windows_node();
    }
    if let Ok(path) = find_path_executable(&["node.exe", "node"]) {
        return Ok(path);
    }
    Err(AppError::Process(
        "the reviewed MCP package requires Node.js 24 LTS, or Node.js 22.19 or later".into(),
    ))
}

#[cfg(any(target_os = "windows", test))]
const MAX_NATIVE_SCAN_ENTRIES: usize = 20_000;

/// Native libraries of the installed MCP package that a running MCP client
/// has loaded, when the reviewed setup must replace that package. The
/// bootstrap keeps an installation whose complete tree already matches the
/// reviewed release and otherwise removes and reinstalls it, and npm cannot
/// replace a loaded library, so setup would otherwise fail only after the
/// project files were applied.
pub fn loaded_native_files_blocking_replacement(
    target: &VerifiedMcpTarget,
) -> Result<Vec<String>, AppError> {
    #[cfg(target_os = "windows")]
    {
        let root = crate::paths::windows_npm_prefix()?
            .join("node_modules")
            .join(&target.package_name);
        loaded_native_files_in(&root, target)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = target;
        Ok(Vec::new())
    }
}

#[cfg(any(target_os = "windows", test))]
fn installed_package_version(package_root: &Path) -> Option<String> {
    let bytes = std::fs::read(package_root.join("package.json")).ok()?;
    if bytes.len() > 1024 * 1024 {
        return None;
    }
    let package: Value = serde_json::from_slice(&bytes).ok()?;
    package
        .get("version")
        .and_then(Value::as_str)
        .map(str::to_owned)
}

/// Whether the installed package is exactly the reviewed release: its version
/// and its complete tree identity and file count.
#[cfg(any(target_os = "windows", test))]
fn installed_package_matches(package_root: &Path, target: &VerifiedMcpTarget) -> bool {
    if installed_package_version(package_root).as_deref() != Some(target.package_version.as_str()) {
        return false;
    }
    read_installed_package_tree(package_root).is_ok_and(|files| {
        package_tree_identity(&files)
            == (
                target.package_tree_sha256.clone(),
                target.package_file_count,
            )
    })
}

#[cfg(any(target_os = "windows", test))]
fn loaded_native_files_in(
    package_root: &Path,
    target: &VerifiedMcpTarget,
) -> Result<Vec<String>, AppError> {
    let metadata = match std::fs::symlink_metadata(package_root) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.into()),
    };
    if is_link_metadata(&metadata) || !metadata.is_dir() {
        return Ok(Vec::new());
    }
    if installed_package_matches(package_root, target) {
        return Ok(Vec::new());
    }
    let mut loaded = Vec::new();
    let mut pending = vec![package_root.to_path_buf()];
    let mut visited = 0usize;
    while let Some(directory) = pending.pop() {
        for entry in std::fs::read_dir(&directory)? {
            let entry = entry?;
            visited += 1;
            if visited > MAX_NATIVE_SCAN_ENTRIES {
                loaded.sort();
                return Ok(loaded);
            }
            let file_type = entry.file_type()?;
            if file_type.is_symlink() {
                continue;
            }
            let path = entry.path();
            if file_type.is_dir() {
                pending.push(path);
                continue;
            }
            let native = path
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| {
                    extension.eq_ignore_ascii_case("node") || extension.eq_ignore_ascii_case("dll")
                });
            if native && is_loaded_by_another_process(&path) {
                let relative = path.strip_prefix(package_root).unwrap_or(&path);
                loaded.push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    loaded.sort();
    Ok(loaded)
}

/// A mapped image refuses write access even when every sharing mode is
/// granted, so a sharing violation here means another process has loaded it.
#[cfg(target_os = "windows")]
fn is_loaded_by_another_process(path: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_SHARE_ALL: u32 = 0x1 | 0x2 | 0x4;
    const ERROR_SHARING_VIOLATION: i32 = 32;
    match std::fs::OpenOptions::new()
        .write(true)
        .share_mode(FILE_SHARE_ALL)
        .open(path)
    {
        Ok(_) => false,
        Err(error) => error.raw_os_error() == Some(ERROR_SHARING_VIOLATION),
    }
}

#[cfg(all(not(target_os = "windows"), test))]
fn is_loaded_by_another_process(_path: &Path) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::RemoteManifest;
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    fn fake_node_probe(
        answers: &'static [(&'static str, &'static str, &'static str)],
    ) -> impl Fn(&Path) -> Result<(String, String), String> {
        move |path: &Path| {
            answers
                .iter()
                .find(|(candidate, _, _)| Path::new(candidate) == path)
                .map(|(_, version, arch)| ((*version).to_owned(), (*arch).to_owned()))
                .ok_or_else(|| "a Node.js that is not the official nodejs.org build".to_owned())
        }
    }

    /// The review and the runtime must choose one Node.js. An old one first on
    /// Path used to be run by the runtime while the review named a later one.
    #[test]
    fn the_review_and_the_runtime_choose_the_same_node() {
        static ANSWERS: [(&str, &str, &str); 2] = [
            ("C:/old/node.exe", "v20.19.0", "x64"),
            ("C:/Program Files/nodejs/node.exe", "v22.24.0", "x64"),
        ];
        let candidates = [
            PathBuf::from("C:/old/node.exe"),
            PathBuf::from("C:/Program Files/nodejs/node.exe"),
        ];
        let runtime = resolve_supported_node(&candidates, fake_node_probe(&ANSWERS)).unwrap();
        let review = classify_mcp_node(&candidates, fake_node_probe(&ANSWERS));
        assert_eq!(runtime, PathBuf::from("C:/Program Files/nodejs/node.exe"));
        match review {
            McpNode::Supported(version, path, note) => {
                assert_eq!(path, runtime);
                assert_eq!(version, "v22.24.0");
                assert_eq!(
                    note.as_deref(),
                    Some("Node.js v20.19.0 (C:/old/node.exe) is too old and is not used.")
                );
            }
            other => panic!("the review disagrees with the runtime: {other:?}"),
        }
    }

    #[test]
    fn the_review_and_the_runtime_both_refuse_when_only_an_old_node_exists() {
        static ANSWERS: [(&str, &str, &str); 1] = [("C:/old/node.exe", "v20.19.0", "x64")];
        let candidates = [PathBuf::from("C:/old/node.exe")];
        assert!(resolve_supported_node(&candidates, fake_node_probe(&ANSWERS)).is_err());
        assert!(matches!(
            classify_mcp_node(&candidates, fake_node_probe(&ANSWERS)),
            McpNode::Unsupported(_)
        ));
        assert!(resolve_supported_node(&[], fake_node_probe(&ANSWERS)).is_err());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn readiness_accepts_exactly_the_windows_node_registration() {
        let prefix = Path::new(r"C:\Users\u\AppData\Roaming\npm");
        let target = native_scan_target("1.0.0", "0", 0);
        let (command, args) = crate::service::runtime::windows_node_launch(
            &target,
            Path::new(r"C:\Program Files\nodejs\node.exe"),
            prefix,
        );
        assert!(windows_node_registration_shape(&command, &args, prefix));
        // Another program, a missing or extra argument, an entry outside the
        // package, or a traversal are all refused.
        assert!(!windows_node_registration_shape(
            r"C:\tools\other.exe",
            &args,
            prefix
        ));
        assert!(!windows_node_registration_shape(&command, &[], prefix));
        let extra = [args[0].clone(), "--flag".to_string()];
        assert!(!windows_node_registration_shape(&command, &extra, prefix));
        for entry in [
            r"C:\evil\entry.js",
            r"C:\Users\u\AppData\Roaming\npm\node_modules\other\x.js",
            r"C:\Users\u\AppData\Roaming\npm\node_modules\hoi4-agent-tools\..\..\x.js",
        ] {
            assert!(
                !windows_node_registration_shape(&command, &[entry.to_string()], prefix),
                "{entry}"
            );
        }
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_mcp_wrapper_resolution_ignores_shadowed_path() {
        if std::env::var_os("HOI4_TEST_MCP_SHADOW_CHILD").is_some() {
            let expected =
                PathBuf::from(std::env::var_os("HOI4_TEST_MCP_PROFILE_EXPECTED").unwrap());
            let resolved = resolved_wrapper("hoi4-agent-tools.cmd").unwrap();
            assert_eq!(resolved, expected.canonicalize().unwrap());
            assert_eq!(
                std::fs::read(&expected).unwrap(),
                b"reviewed prefix locator",
                "refuse to remove anything except this regression's synthetic locator"
            );
            // A missing reviewed-prefix wrapper must not fall back to the
            // stale same-named command that remains on the child's PATH.
            std::fs::remove_file(&expected).unwrap();
            assert!(resolved_wrapper("hoi4-agent-tools.cmd").is_err());
            return;
        }
        let fixture = tempfile::tempdir().unwrap();
        let profile = fixture.path().join("profile");
        let installed = profile.join("npm");
        let stale = fixture.path().join("stale-global");
        std::fs::create_dir_all(&installed).unwrap();
        std::fs::create_dir_all(&stale).unwrap();
        let expected = installed.join("hoi4-agent-tools.cmd");
        std::fs::write(&expected, b"reviewed prefix locator").unwrap();
        std::fs::write(stale.join("hoi4-agent-tools.cmd"), b"stale PATH locator").unwrap();
        let executable = std::env::current_exe().unwrap();
        let spec = crate::process::ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some(sha256_file(&executable).unwrap()),
            args: vec![
                "--exact".into(),
                "mcp::tests::windows_mcp_wrapper_resolution_ignores_shadowed_path".into(),
            ],
            cwd: None,
            platform: Platform::Windows,
            environment_names: vec![],
            timeout_seconds: 15,
            max_output_bytes: 8192,
        };
        let environment = vec![
            ("APPDATA".into(), profile.into_os_string()),
            ("PATH".into(), stale.into_os_string()),
            ("HOI4_TEST_MCP_SHADOW_CHILD".into(), "1".into()),
            (
                "HOI4_TEST_MCP_PROFILE_EXPECTED".into(),
                expected.into_os_string(),
            ),
        ];
        let result = spec
            .run_reviewed_tool(&[executable], &environment, None, None, false)
            .unwrap();
        assert_eq!(result.status_code, Some(0), "{}", result.stderr);
        assert!(!result.timed_out);
        assert!(
            result.stdout.contains("1 passed"),
            "the isolated regression did not execute"
        );
    }

    #[test]
    fn client_registration_preserves_exact_argument_arrays_and_rejects_malformed_or_disabled_routes(
    ) {
        for destination in [".mcp.json", ".cursor/mcp.json", ".qoder/mcp.json"] {
            let bytes = serde_json::to_vec(&json!({"mcpServers":{"hoi4_agent_tools":{"command":"/usr/bin/node","args":["/private/entry.js"]},"custom":{"command":"ignored"}}})).unwrap();
            assert_eq!(
                client_registration(&bytes, destination).unwrap(),
                Some(("/usr/bin/node".into(), vec!["/private/entry.js".into()]))
            );
            for route in [
                json!({"command":"/usr/bin/node","args":[1]}),
                json!({"command":[],"args":[]}),
                json!({"command":"/usr/bin/node","enabled":"true"}),
            ] {
                assert!(client_registration(
                    &serde_json::to_vec(&json!({"mcpServers":{"hoi4_agent_tools":route}})).unwrap(),
                    destination
                )
                .is_err());
            }
            let disabled = serde_json::to_vec(&json!({"mcpServers":{"hoi4_agent_tools":{"command":"/usr/bin/node","enabled":false}}})).unwrap();
            assert!(client_registration(&disabled, destination)
                .unwrap()
                .is_none());
        }
        let codex = b"[mcp_servers.hoi4_agent_tools]\ncommand='/usr/bin/node'\nargs=['/private/entry.js']\n";
        assert_eq!(
            client_registration(codex, ".codex/config.toml").unwrap(),
            Some(("/usr/bin/node".into(), vec!["/private/entry.js".into()]))
        );
        let opencode = serde_json::to_vec(&json!({"mcp":{"hoi4_agent_tools":{"type":"local","command":["/usr/bin/node","/private/entry.js"]}}})).unwrap();
        assert_eq!(
            client_registration(&opencode, "opencode.json").unwrap(),
            Some(("/usr/bin/node".into(), vec!["/private/entry.js".into()]))
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires an explicitly installed manifest-bound native MCP package"]
    fn native_linux_mcp_health_verifies_private_tree_and_lists_tools_only() {
        let manifest_path = std::env::var_os("HOI4_TEST_LINUX_MCP_MANIFEST")
            .expect("provide an explicit verified source manifest");
        let manifest =
            crate::source::parse_manifest(&std::fs::read(manifest_path).unwrap(), None).unwrap();
        let target = manifest_target_for_platform(&manifest, Platform::Linux).unwrap();
        assert_eq!(target.target, "hoi4-agent-tools");
        let project = tempfile::tempdir().unwrap();
        let evidence = initialize_health(&project.path().canonicalize().unwrap(), &target).unwrap();
        assert_eq!(evidence.required_tools, target.required_tools);
        assert!(evidence.tool_count >= target.required_tools.len());
    }

    #[test]
    fn package_link_targets_must_remain_inside_the_verified_tree() {
        assert_eq!(
            contained_link_target("node_modules/.bin/semver", "../semver/bin/semver.js").unwrap(),
            "node_modules/semver/bin/semver.js"
        );
        for target in [
            "../../../escape",
            "/absolute",
            "C:\\escape",
            "../other/../../../../escape",
        ] {
            assert!(contained_link_target("node_modules/.bin/semver", target).is_err());
        }
    }

    #[cfg(unix)]
    #[test]
    fn only_exact_declared_internal_links_are_copied_and_reverified() {
        let directory = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(directory.path().join("node_modules/.bin")).unwrap();
        std::fs::create_dir_all(directory.path().join("node_modules/semver/bin")).unwrap();
        std::fs::write(
            directory.path().join("node_modules/semver/bin/semver.js"),
            b"verified target",
        )
        .unwrap();
        let relative = "node_modules/.bin/semver";
        let target = "../semver/bin/semver.js";
        std::os::unix::fs::symlink(target, directory.path().join(relative)).unwrap();
        assert!(read_installed_package_tree(directory.path()).is_err());
        let declared = [(relative.into(), target.into())].into_iter().collect();
        let tree = materialize_verified_package_tree_with_links(
            directory.path(),
            &declared,
            PrivateTreeLayout::Package,
            &[],
        )
        .unwrap();
        assert_eq!(tree.file_count, 2);
        verify_materialized_package_tree(&tree).unwrap();
        std::fs::remove_file(tree.root.join(relative)).unwrap();
        std::os::unix::fs::symlink("../outside", tree.root.join(relative)).unwrap();
        assert!(verify_materialized_package_tree(&tree).is_err());
        let missing = [("node_modules/.bin/missing".into(), target.into())]
            .into_iter()
            .collect();
        assert!(read_installed_package_tree_with_links(directory.path(), &missing).is_err());
    }

    fn native_scan_target(version: &str, tree: &str, files: u64) -> VerifiedMcpTarget {
        VerifiedMcpTarget {
            target: "hoi4-agent-tools.cmd".into(),
            package_name: "hoi4-agent-tools".into(),
            package_version: version.into(),
            package_integrity: "sha512-reviewed".into(),
            package_tree_sha256: tree.into(),
            package_file_count: files,
            runtime_entry: "dist/bin/stdio.js".into(),
            runtime_entry_sha256: "0".repeat(64),
            runtime_entry_size: 1,
            package_symlinks: BTreeMap::new(),
            required_tools: Vec::new(),
        }
    }

    #[test]
    fn loaded_native_files_block_only_a_replacement_of_a_package_that_does_not_match() {
        let temporary = tempfile::tempdir().unwrap();
        let root = temporary.path().join("hoi4-agent-tools");
        let newer = native_scan_target("3.8.1", &"a".repeat(64), 1);
        assert!(loaded_native_files_in(&root, &newer).unwrap().is_empty());

        let library = root.join("node_modules/@img/sharp-win32-x64/lib");
        std::fs::create_dir_all(&library).unwrap();
        std::fs::write(root.join("package.json"), r#"{"version":"3.6.0"}"#).unwrap();
        std::fs::write(library.join("libvips-42.dll"), b"image").unwrap();
        std::fs::write(library.join("sharp.node"), b"addon").unwrap();
        std::fs::write(library.join("notes.txt"), b"text").unwrap();
        assert!(loaded_native_files_in(&root, &newer).unwrap().is_empty());

        let (tree, count) = package_tree_identity(&read_installed_package_tree(&root).unwrap());
        let installed = native_scan_target("3.6.0", &tree, count);
        #[cfg(target_os = "windows")]
        let same_version_other_tree = native_scan_target("3.6.0", &"b".repeat(64), count);

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::fs::OpenOptionsExt;
            // An exclusive handle stands in for a loader mapping: both
            // refuse a second write handle with a sharing violation.
            let held = std::fs::OpenOptions::new()
                .read(true)
                .share_mode(0)
                .open(library.join("libvips-42.dll"))
                .unwrap();
            let expected = vec!["node_modules/@img/sharp-win32-x64/lib/libvips-42.dll".to_string()];
            assert_eq!(loaded_native_files_in(&root, &newer).unwrap(), expected);
            assert_eq!(
                loaded_native_files_in(&root, &same_version_other_tree).unwrap(),
                expected,
                "a same-version tree with stale files is still replaced"
            );
            drop(held);
        }
        assert!(
            loaded_native_files_in(&root, &installed)
                .unwrap()
                .is_empty(),
            "the exact reviewed tree is kept, so nothing is replaced"
        );
    }

    struct FakeTransport {
        sent: Arc<Mutex<Vec<Value>>>,
        responses: VecDeque<Value>,
    }

    impl JsonlTransport for FakeTransport {
        fn send(&mut self, value: &Value) -> Result<(), AppError> {
            self.sent.lock().unwrap().push(value.clone());
            Ok(())
        }

        fn receive(&mut self, _timeout: Duration) -> Result<Option<Value>, AppError> {
            Ok(self.responses.pop_front())
        }

        fn close(&mut self) {}
    }

    #[test]
    fn mcp_handshake_uses_json_rpc_protocol_version_and_initialized_notification() {
        let sent = Arc::new(Mutex::new(Vec::new()));
        let transport = FakeTransport {
            sent: sent.clone(),
            responses: VecDeque::from([
                json!({
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": {
                        "protocolVersion": MCP_PROTOCOL_VERSION,
                        "serverInfo": {"name": "hoi4-agent-tools", "version": "4.0.3"},
                        "capabilities": {"tools": {}}
                    }
                }),
                json!({"jsonrpc": "2.0", "id": 2, "result": {"tools": []}}),
            ]),
        };
        let mut protocol = McpProtocol::new(transport, Duration::from_secs(1));
        protocol.initialize().unwrap();
        protocol.request("tools/list", json!({})).unwrap();
        let sent = sent.lock().unwrap();
        assert_eq!(sent[0]["jsonrpc"], "2.0");
        assert_eq!(sent[0]["method"], "initialize");
        assert_eq!(sent[0]["params"]["protocolVersion"], MCP_PROTOCOL_VERSION);
        assert!(sent[0]["params"]["capabilities"].is_object());
        assert_eq!(sent[1]["method"], "notifications/initialized");
        assert_eq!(sent[2]["method"], "tools/list");
    }

    #[test]
    fn initialize_response_requires_server_and_capabilities() {
        let error = validate_initialize_result(&json!({
            "protocolVersion": "2025-11-25",
            "serverInfo": {"name": "hoi4-agent-tools", "version": "2.3.3"}
        }))
        .unwrap_err();
        assert!(error.to_string().contains("capabilities"));
        let error = validate_initialize_result(&json!({
            "protocolVersion": "2024-11-05",
            "serverInfo": {"name": "hoi4-agent-tools", "version": "4.0.3"},
            "capabilities": {"tools": {}}
        }))
        .unwrap_err();
        assert!(error.to_string().contains("unsupported protocol version"));
    }

    #[test]
    fn tools_list_is_bounded_and_structured() {
        let required = vec!["hoi4.tech_inspect".to_string()];
        assert_eq!(
            validate_tools_result(
                &json!({"tools": [{"name": "inspect"}, {"name": "hoi4.tech_inspect"}]}),
                &required,
            )
            .unwrap(),
            2
        );
        assert!(validate_tools_result(
            &json!({"tools": [{"description": "missing name"}]}),
            &required,
        )
        .is_err());
        assert!(
            validate_tools_result(&json!({"tools": [{"name": "inspect"}]}), &required)
                .unwrap_err()
                .to_string()
                .contains("hoi4.tech_inspect")
        );
    }

    #[test]
    #[ignore = "timing probe: set HOI4_TIME_PACKAGE to an installed MCP package directory"]
    fn time_package_tree_materialization() {
        let Some(root) = std::env::var_os("HOI4_TIME_PACKAGE") else {
            return;
        };
        let root = PathBuf::from(root);
        let started = std::time::Instant::now();
        let files = read_installed_package_tree_with_links(&root, &BTreeMap::new()).unwrap();
        eprintln!("read: {:?} ({} files)", started.elapsed(), files.len());
        let started = std::time::Instant::now();
        let identity = package_tree_identity(&files);
        eprintln!("identity: {:?} {}", started.elapsed(), identity.1);
        let started = std::time::Instant::now();
        let tree = materialize_verified_package_tree_with_links(
            &root,
            &BTreeMap::new(),
            PrivateTreeLayout::Package,
            &[],
        )
        .unwrap();
        eprintln!(
            "materialize total: {:?} {}",
            started.elapsed(),
            tree.file_count
        );
    }

    #[test]
    fn the_concurrent_private_copy_matches_a_large_nested_tree_byte_for_byte() {
        let installed = tempfile::tempdir().unwrap();
        for index in 0..400 {
            let directory =
                installed
                    .path()
                    .join(format!("d{}/e{}/f{}", index % 7, index % 13, index % 3));
            std::fs::create_dir_all(&directory).unwrap();
            std::fs::write(
                directory.join(format!("file{index}.js")),
                format!("export const value = {index};\n").repeat(1 + index % 5),
            )
            .unwrap();
        }
        std::fs::write(installed.path().join("package.json"), b"{}").unwrap();
        let expected =
            package_tree_identity(&read_installed_package_tree(installed.path()).unwrap());
        let tree = materialize_verified_package_tree(installed.path(), PrivateTreeLayout::Package)
            .unwrap();
        assert_eq!((tree.sha256.clone(), tree.file_count), expected);
        assert_eq!(tree.file_count, 401);
        assert!(tree
            .phase_seconds
            .iter()
            .all(|seconds| seconds.is_finite() && *seconds >= 0.0));
        verify_materialized_package_tree(&tree).unwrap();
        let sample = tree.root.join("d3/e3/f0/file3.js");
        assert_eq!(
            std::fs::read(sample).unwrap(),
            "export const value = 3;\n".repeat(4).into_bytes()
        );
    }

    #[test]
    fn package_tree_identity_detects_a_mutated_imported_module() {
        let package = tempfile::tempdir().unwrap();
        let bin = package.path().join("dist/bin");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::write(bin.join("stdio.js"), b"import '../core.js';\n").unwrap();
        let sibling = package.path().join("dist/core.js");
        std::fs::write(&sibling, b"export const value = 1;\n").unwrap();
        let before = package_tree_identity(&read_installed_package_tree(package.path()).unwrap());
        std::fs::write(&sibling, b"export const value = 2;\n").unwrap();
        let after = package_tree_identity(&read_installed_package_tree(package.path()).unwrap());
        assert_ne!(before, after);
    }

    #[test]
    fn package_reader_accepts_the_current_native_library_size_within_the_bound() {
        let package = tempfile::tempdir().unwrap();
        let native_library = package.path().join("libvips-42.dll");
        std::fs::File::create(&native_library)
            .unwrap()
            .set_len(18_406_400)
            .unwrap();
        let files = read_installed_package_tree(package.path()).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].1.len(), 18_406_400);
    }

    #[test]
    fn package_reader_rejects_a_file_above_the_bounded_limit() {
        let package = tempfile::tempdir().unwrap();
        std::fs::File::create(package.path().join("oversized.bin"))
            .unwrap()
            .set_len(MAX_PACKAGE_FILE_BYTES + 1)
            .unwrap();
        assert!(read_installed_package_tree(package.path()).is_err());
    }

    #[test]
    fn missing_optional_npm_lock_does_not_replace_full_tree_identity() {
        let prefix = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(prefix.path().join("node_modules")).unwrap();
        verify_optional_npm_lock_integrity(prefix.path(), "hoi4-agent-tools", "sha512-reviewed")
            .unwrap();

        std::fs::write(
            prefix.path().join("node_modules/.package-lock.json"),
            serde_json::to_vec(&json!({
                "packages": {
                    "node_modules/hoi4-agent-tools": {"integrity": "sha512-wrong"}
                }
            }))
            .unwrap(),
        )
        .unwrap();
        assert!(verify_optional_npm_lock_integrity(
            prefix.path(),
            "hoi4-agent-tools",
            "sha512-reviewed",
        )
        .unwrap_err()
        .to_string()
        .contains("registry integrity"));
    }

    #[test]
    fn verified_runtime_copy_is_immune_to_later_source_mutation() {
        let package = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(package.path().join("dist")).unwrap();
        let source = package.path().join("dist/index.js");
        std::fs::write(&source, b"export const value = 1;\n").unwrap();
        let verified =
            materialize_verified_package_tree(package.path(), PrivateTreeLayout::Package).unwrap();
        std::fs::write(&source, b"export const value = 2;\n").unwrap();
        assert_eq!(
            std::fs::read(verified.root.join("dist/index.js")).unwrap(),
            b"export const value = 1;\n"
        );
    }

    #[test]
    fn private_runtime_mutation_is_rejected_before_spawn() {
        let package = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(package.path().join("dist")).unwrap();
        std::fs::write(package.path().join("dist/index.js"), b"reviewed\n").unwrap();
        let verified =
            materialize_verified_package_tree(package.path(), PrivateTreeLayout::Package).unwrap();
        std::fs::write(verified.root.join("dist/index.js"), b"tampered\n").unwrap();
        assert!(verify_materialized_package_tree(&verified)
            .unwrap_err()
            .to_string()
            .contains("changed before execution"));
    }

    #[test]
    fn hoisted_dependency_tree_resolves_sibling_packages_under_real_node() {
        let installed = tempfile::tempdir().unwrap();
        write_hoisted_dependency_fixture(installed.path());
        let verified =
            materialize_verified_package_tree(installed.path(), PrivateTreeLayout::NodeModules)
                .unwrap();
        assert_eq!(verified.root.file_name().unwrap(), "node_modules");
        assert_eq!(
            verified.sha256,
            package_tree_sha256(installed.path()).unwrap()
        );
        verify_materialized_package_tree(&verified).unwrap();
        let output = run_fixture_entry(&safe_join(&verified.root, HOISTED_FIXTURE_ENTRY).unwrap());
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        assert_eq!(output.stdout, HOISTED_FIXTURE_OUTPUT.as_bytes());
    }

    #[test]
    fn hoisted_dependency_tree_is_unresolvable_under_a_package_directory() {
        // The pre-0.6.3 Meshy route copied a hoisted tree into `package/`,
        // where Node never looks up bare specifiers.
        let installed = tempfile::tempdir().unwrap();
        write_hoisted_dependency_fixture(installed.path());
        let verified =
            materialize_verified_package_tree(installed.path(), PrivateTreeLayout::Package)
                .unwrap();
        let output = run_fixture_entry(&safe_join(&verified.root, HOISTED_FIXTURE_ENTRY).unwrap());
        assert!(!output.status.success());
        assert!(String::from_utf8_lossy(&output.stderr).contains("ERR_MODULE_NOT_FOUND"));
    }

    #[test]
    fn package_injected_into_private_node_modules_is_rejected_before_spawn() {
        let installed = tempfile::tempdir().unwrap();
        write_hoisted_dependency_fixture(installed.path());
        let verified =
            materialize_verified_package_tree(installed.path(), PrivateTreeLayout::NodeModules)
                .unwrap();
        std::fs::create_dir_all(verified.root.join("injected")).unwrap();
        std::fs::write(verified.root.join("injected/index.js"), b"export {};\n").unwrap();
        assert!(verify_materialized_package_tree(&verified)
            .unwrap_err()
            .to_string()
            .contains("changed before execution"));
    }

    #[test]
    fn replaced_private_dependency_is_rejected_before_spawn() {
        let installed = tempfile::tempdir().unwrap();
        write_hoisted_dependency_fixture(installed.path());
        let verified =
            materialize_verified_package_tree(installed.path(), PrivateTreeLayout::NodeModules)
                .unwrap();
        std::fs::write(
            verified.root.join("sibling-dep/index.js"),
            b"export default \"tampered\";\n",
        )
        .unwrap();
        assert!(verify_materialized_package_tree(&verified)
            .unwrap_err()
            .to_string()
            .contains("changed before execution"));
    }

    #[test]
    fn required_tools_capability_is_not_optional() {
        let initialized = json!({
            "protocolVersion": MCP_PROTOCOL_VERSION,
            "serverInfo": {"name": "hoi4-agent-tools", "version": "4.0.3"},
            "capabilities": {}
        });
        assert!(require_tools_capability(&initialized)
            .unwrap_err()
            .to_string()
            .contains("required tools capability"));
    }

    #[test]
    fn running_server_must_advertise_the_reviewed_package_version() {
        let manifest: RemoteManifest = serde_json::from_slice(include_bytes!(
            "../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        let target = manifest_target(&manifest).unwrap();
        let mut initialized = json!({
            "protocolVersion": MCP_PROTOCOL_VERSION,
            "serverInfo": {
                "name": "hoi4-agent-tools",
                "version": target.package_version.clone()
            },
            "capabilities": {"tools": {}}
        });
        let evidence =
            validate_verified_initialize_result(&initialized, &target.package_version).unwrap();
        assert_eq!(evidence.server_version, target.package_version);
        initialized["serverInfo"]["version"] = json!("unreviewed-version");
        assert!(
            validate_verified_initialize_result(&initialized, &target.package_version)
                .unwrap_err()
                .to_string()
                .contains("reviewed package identity")
        );
    }

    #[test]
    fn manifest_target_binds_the_exact_public_package_and_its_declared_routes() {
        let manifest: RemoteManifest = serde_json::from_slice(include_bytes!(
            "../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        let target = manifest_target(&manifest).unwrap();
        assert_eq!(target.package_name, "hoi4-agent-tools");
        let declared = manifest
            .components
            .iter()
            .find(|component| component.id == COMPONENT_ID)
            .and_then(|component| {
                component
                    .validation
                    .iter()
                    .find(|rule| rule.id == HEALTH_RULE_ID)
            })
            .and_then(|rule| rule.parameters.get("required_tools"))
            .and_then(Value::as_array)
            .unwrap()
            .iter()
            .filter_map(Value::as_str)
            .map(ToOwned::to_owned)
            .collect::<Vec<_>>();
        assert!(!declared.is_empty());
        assert_eq!(target.required_tools, declared);
    }

    #[test]
    fn removed_compare_route_cannot_satisfy_current_technology_inspectors() {
        let manifest: RemoteManifest = serde_json::from_slice(include_bytes!(
            "../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        let target = manifest_target(&manifest).unwrap();
        let tools = target
            .required_tools
            .iter()
            .filter(|tool| !matches!(tool.as_str(), "hoi4.tech_inspect" | "hoi4.tech_render"))
            .map(|tool| json!({"name": tool}))
            .chain(std::iter::once(json!({"name": "hoi4.tech_compare"})))
            .collect::<Vec<_>>();
        let error = validate_tools_result(&json!({"tools": tools}), &target.required_tools)
            .unwrap_err()
            .to_string();
        assert!(error.contains("hoi4.tech_inspect"));
        assert!(error.contains("hoi4.tech_render"));
        assert!(!target
            .required_tools
            .iter()
            .any(|tool| tool == "hoi4.tech_compare"));
    }

    #[test]
    fn reviewed_plan_target_rejects_an_unreviewed_path() {
        let action = ExternalAction {
            id: format!("external.{COMPONENT_ID}.{HEALTH_RULE_ID}"),
            component_id: COMPONENT_ID.into(),
            platform: Platform::Windows,
            command_source: "repository_script".into(),
            executable: Some("manifest-declared executable".into()),
            arguments: vec!["hoi4-agent-tools.cmd".into()],
            working_directory: Some("<project_root>".into()),
            environment_names: vec![],
            network_access: "not_declared".into(),
            expected_writes: vec![],
            privilege: "not_declared".into(),
            rollback_boundary: "not_declared_by_source".into(),
            display_command: Some("Repository-declared validation target".into()),
            risk: "high".into(),
            requires_approval: true,
            contains_secret: false,
            verified_executable_sha256: None,
            verified_executable_size: None,
            verified_interpreter_sha256: None,
            verified_interpreter_size: None,
            verified_runtime_sha256: None,
            verified_runtime_size: None,
            verified_package_symlinks: Default::default(),
            verified_package_name: None,
            verified_package_version: None,
            verified_package_integrity: None,
            verified_package_tree_sha256: None,
            verified_package_file_count: None,
            verified_runtime_entry: None,
            required_tool_names: vec![],
        };
        assert!(reviewed_plan_target(std::slice::from_ref(&action)).is_err());
        let mut tampered = action;
        tampered.arguments = vec!["C:\\outside\\evil.cmd".into()];
        assert!(reviewed_plan_target(&[tampered]).is_err());
    }
}
