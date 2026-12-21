//! The Node runtime that plan building and the MCP client registration need.
//!
//! The plan builder writes an MCP registration whose launch command is the
//! host's Node runtime followed by the installed package entry. On Linux that
//! command was always `/usr/bin/node` plus the per-user npm prefix, found
//! implicitly. A server cannot rely on that, so the runtime is a value the
//! caller supplies and the core verifies, instead of a discovery the core
//! performs.

use crate::models::Platform;
use crate::AppError;
use std::path::{Path, PathBuf};

/// The publisher the core requires for a native Node runtime.
pub const NODE_PUBLISHER: &str = "OpenJS Foundation";

/// A verified native Node runtime and the npm prefix its packages live in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NodeRuntime {
    executable: PathBuf,
    npm_prefix: PathBuf,
}

impl NodeRuntime {
    /// Verify `executable` and bind it with the npm prefix that holds the
    /// installed MCP package.
    ///
    /// Both paths must be absolute and free of symlinks. The executable is
    /// canonicalized and must pass the same publisher verification the
    /// desktop applies on Linux and macOS (`OpenJS Foundation`). The prefix is not
    /// created or read here.
    pub fn new(
        executable: impl AsRef<Path>,
        npm_prefix: impl AsRef<Path>,
    ) -> Result<Self, AppError> {
        let executable = executable.as_ref();
        let npm_prefix = npm_prefix.as_ref();
        if !executable.is_absolute() || !npm_prefix.is_absolute() {
            return Err(AppError::InvalidInput(
                "the Node runtime and npm prefix must be absolute paths".into(),
            ));
        }
        if crate::security::path_has_link_component(npm_prefix)
            || npm_prefix
                .components()
                .any(|part| matches!(part, std::path::Component::ParentDir))
        {
            return Err(AppError::PathSecurity(
                "the npm prefix must not contain links or traversal".into(),
            ));
        }
        Self::verified(executable, npm_prefix.to_path_buf())
    }

    fn verified(executable: &Path, npm_prefix: PathBuf) -> Result<Self, AppError> {
        let executable = std::fs::canonicalize(executable).map_err(|_| {
            AppError::Process("the trusted native Node runtime is unavailable".into())
        })?;
        crate::process::validate_executable_publisher(&executable, NODE_PUBLISHER)?;
        Ok(Self {
            executable,
            npm_prefix,
        })
    }

    /// A runtime that skips publisher verification, so tests that plan a
    /// Linux MCP registration need no distro-owned Node on the machine. Only
    /// compiled for tests: production code cannot reach it.
    #[cfg(test)]
    pub(crate) fn unverified_for_tests(
        executable: impl Into<PathBuf>,
        npm_prefix: impl Into<PathBuf>,
    ) -> Self {
        Self {
            executable: executable.into(),
            npm_prefix: npm_prefix.into(),
        }
    }

    /// The runtime the desktop uses on Linux: `/usr/bin/node` and the
    /// per-user npm prefix under the XDG data directory.
    pub fn linux_system() -> Result<Self, AppError> {
        Self::linux_system_at(
            Path::new("/usr/bin/node"),
            crate::paths::linux_npm_prefix()?,
        )
    }

    /// With no file at the system path at all, the registration still names
    /// that fixed path, as the macOS route names its private Node before the
    /// bootstrap installs it. The plan can then be reviewed: its requirement
    /// row shows Node.js as missing, and the installation is refused before
    /// any change (`ensure_mcp_node_supported`). Setup never starts the path
    /// without verifying its publisher. A file that is there is verified now.
    fn linux_system_at(executable: &Path, npm_prefix: PathBuf) -> Result<Self, AppError> {
        if std::fs::symlink_metadata(executable).is_err() {
            return Ok(Self {
                executable: executable.to_path_buf(),
                npm_prefix,
            });
        }
        let runtime = Self::verified(executable, PathBuf::new())?;
        Ok(Self {
            npm_prefix,
            ..runtime
        })
    }

    /// The runtime the desktop registers on macOS: the official Node.js
    /// binary the kit bootstrap installs at `<prefix>/node/bin/node`, and that
    /// same prefix.
    ///
    /// A plan is built before the bootstrap runs, so the binary may not exist
    /// yet and is not read here: the registration only names this fixed path.
    /// Setup never starts it without `crate::mcp::initialize_health`'s check of
    /// the Node.js Foundation Developer ID signature.
    pub fn macos_private() -> Result<Self, AppError> {
        let npm_prefix = crate::paths::macos_npm_prefix()?;
        if crate::security::path_has_link_component(&npm_prefix) {
            return Err(AppError::PathSecurity(
                "the npm prefix must not contain links or traversal".into(),
            ));
        }
        Ok(Self {
            executable: npm_prefix.join("node/bin/node"),
            npm_prefix,
        })
    }

    /// The runtime the desktop uses on `platform`, or `None` where the
    /// registration starts npm's own wrapper (Windows).
    pub fn desktop(platform: Platform) -> Result<Option<Self>, AppError> {
        match platform {
            Platform::Linux => Self::linux_system().map(Some),
            Platform::Macos => Self::macos_private().map(Some),
            _ => Ok(None),
        }
    }

    pub fn executable(&self) -> &Path {
        &self.executable
    }

    pub fn npm_prefix(&self) -> &Path {
        &self.npm_prefix
    }
}

/// The command and arguments a coding client uses to start the installed
/// MCP package. The Linux and macOS routes use a Node runtime: `node` is the
/// verified runtime and the argument is the package entry under its npm
/// prefix. Windows launches the package's own target.
pub fn mcp_client_launch(
    target: &crate::mcp::VerifiedMcpTarget,
    platform: Platform,
    node: Option<&NodeRuntime>,
) -> Result<(String, Vec<String>), AppError> {
    if crate::mcp::launches_with_node(platform) {
        let node = node.ok_or_else(|| {
            AppError::Process("the trusted native Node runtime is unavailable".into())
        })?;
        let entry = node
            .npm_prefix()
            .join("lib/node_modules")
            .join(&target.package_name)
            .join(&target.runtime_entry);
        Ok((
            node.executable().display().to_string(),
            vec![entry.display().to_string()],
        ))
    } else if platform == Platform::Windows && Platform::current() == Platform::Windows {
        let prefix = crate::paths::windows_npm_prefix()?;
        // The same Node.js the review names and the runtime starts. With none
        // installed yet (the bootstrap installs one) or none supported, the
        // registration keeps npm's wrapper, which the review already reports.
        match crate::mcp::resolve_windows_node() {
            Ok(node) => Ok(windows_node_launch(target, &node, &prefix)),
            Err(_) => Ok(windows_wrapper_launch(target, &prefix)),
        }
    } else {
        Ok((target.target.clone(), vec![]))
    }
}

/// The Windows registration that names npm's wrapper under the npm prefix.
/// It is written when no supported Node.js existed at review: the bootstrap
/// then installs one, which the wrapper finds. Readiness accepts it, and an
/// update writes the `node.exe` form (`carry_setup_mcp_launch`).
pub(crate) fn windows_wrapper_launch(
    target: &crate::mcp::VerifiedMcpTarget,
    npm_prefix: &Path,
) -> (String, Vec<String>) {
    (
        crate::paths::user_facing_path(&npm_prefix.join(&target.target)),
        vec![],
    )
}

/// The Windows registration that names the resolved `node.exe` and the
/// package's reviewed entry script under the npm prefix, so a client cannot
/// start another Node.js through npm's wrapper (which runs the first `node`
/// on Path). The wrapper passes no other arguments.
pub(crate) fn windows_node_launch(
    target: &crate::mcp::VerifiedMcpTarget,
    node: &Path,
    npm_prefix: &Path,
) -> (String, Vec<String>) {
    let mut entry = npm_prefix.join("node_modules").join(&target.package_name);
    for part in target.runtime_entry.split('/') {
        entry.push(part);
    }
    (
        crate::paths::user_facing_path(node),
        vec![crate::paths::user_facing_path(&entry)],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_windows_registration_names_node_and_the_entry_script() {
        let (command, arguments) = windows_node_launch(
            &target(),
            Path::new("C:/Program Files/nodejs/node.exe"),
            Path::new("C:/Users/u/AppData/Roaming/npm"),
        );
        assert!(command.ends_with("node.exe"));
        assert!(command.contains("nodejs"));
        assert_eq!(arguments.len(), 1);
        let entry = arguments[0].replace('\\', "/");
        assert_eq!(
            entry,
            "C:/Users/u/AppData/Roaming/npm/node_modules/hoi4-agent-tools/dist/index.js"
        );
    }

    #[test]
    fn a_relative_runtime_or_prefix_is_refused() {
        assert!(NodeRuntime::new("node", "/opt/npm").is_err());
        assert!(NodeRuntime::new("/usr/bin/node", "npm").is_err());
    }

    fn target() -> crate::mcp::VerifiedMcpTarget {
        crate::mcp::VerifiedMcpTarget {
            target: "hoi4-agent-tools".into(),
            package_name: "hoi4-agent-tools".into(),
            package_version: "1.0.0".into(),
            package_integrity: String::new(),
            package_tree_sha256: String::new(),
            package_file_count: 0,
            runtime_entry: "dist/index.js".into(),
            runtime_entry_sha256: String::new(),
            runtime_entry_size: 0,
            package_symlinks: Default::default(),
            required_tools: vec![],
        }
    }

    #[test]
    fn the_linux_launch_uses_only_the_runtime_it_is_given() {
        let runtime = NodeRuntime {
            executable: PathBuf::from("/opt/node/bin/node"),
            npm_prefix: PathBuf::from("/srv/npm"),
        };
        let (command, arguments) =
            mcp_client_launch(&target(), Platform::Linux, Some(&runtime)).unwrap();
        assert_eq!(command, runtime.executable().display().to_string());
        let entry = Path::new("/srv/npm")
            .join("lib/node_modules")
            .join("hoi4-agent-tools")
            .join("dist/index.js");
        assert_eq!(arguments, vec![entry.display().to_string()]);
        // macOS launches the same way with the runtime it is given.
        let (command, arguments) =
            mcp_client_launch(&target(), Platform::Macos, Some(&runtime)).unwrap();
        assert_eq!(command, runtime.executable().display().to_string());
        assert_eq!(arguments, vec![entry.display().to_string()]);
        // There is no discovery to fall back on.
        assert!(mcp_client_launch(&target(), Platform::Linux, None).is_err());
        assert!(mcp_client_launch(&target(), Platform::Macos, None).is_err());
    }

    #[test]
    fn a_linux_plan_names_the_system_node_path_when_no_node_is_installed() {
        // Issue 226: the review must show Node.js as missing and the install
        // refuse with the next step, so a plan cannot fail first because
        // /usr/bin/node is absent.
        let directory = tempfile::tempdir().unwrap();
        let missing = directory.path().join("usr-bin-node");
        let prefix = directory.path().join("npm");
        let runtime = NodeRuntime::linux_system_at(&missing, prefix.clone()).unwrap();
        assert_eq!(runtime.executable(), missing.as_path());
        assert_eq!(runtime.npm_prefix(), prefix.as_path());
        // A file that is present is still verified before it is named.
        let present = directory.path().join("node");
        std::fs::write(&present, b"not a distro node").unwrap();
        assert!(NodeRuntime::linux_system_at(&present, prefix).is_err());
    }

    #[test]
    fn a_missing_runtime_is_refused_before_any_publisher_check() {
        let directory = tempfile::tempdir().unwrap();
        let error = NodeRuntime::new(directory.path().join("missing-node"), directory.path())
            .unwrap_err()
            .to_string();
        assert!(error.contains("trusted native Node runtime is unavailable"));
    }
}
