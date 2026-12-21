//! Which coding clients this computer already has, so setup can pre-select
//! them instead of asking.
//!
//! A client counts as found when one of its files exists: its command in a
//! `PATH` folder or in a folder its official installer writes to (many of
//! those, such as `~/.local/bin`, are often missing from `PATH`), its desktop
//! app in a standard install folder, its extension in a VS Code-style editor,
//! or, on Windows, an entry in the per-user or per-machine uninstall list
//! whose install folder or icon still exists. Detection only looks at files
//! and registry values. It never runs a client: running and signature-checking
//! stays with the commands that use it (for example
//! `claude_code::verified_executable_path`).

use crate::coding_environment::{CLAUDE_CODE, CODEX, CURSOR, GEMINI_CLI, OPENCODE, QODER};
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

const ANTIGRAVITY: &str = "antigravity";
const GROK_BUILD: &str = "grok_build";
const GITHUB_COPILOT: &str = "github_copilot";
const QWEN_CODE: &str = "qwen_code";
const KILO_CODE: &str = "kilo_code";
const KIRO: &str = "kiro";
const DEVIN_DESKTOP: &str = "devin_desktop";
const AUGMENT: &str = "augment";
const CLINE: &str = "cline";
const CONTINUE: &str = "continue";
const AIDER: &str = "aider";

/// Coding environment ids with the command names their official installers
/// create, in the order setup prefers a primary client. Every client the app
/// can install is listed, so none is offered that detection can never find.
pub const CLIENT_COMMANDS: [(&str, &[&str]); 17] = [
    (CLAUDE_CODE, &["claude"]),
    (CODEX, &["codex"]),
    (CURSOR, &["cursor", "cursor-agent"]),
    (GEMINI_CLI, &["gemini"]),
    (OPENCODE, &["opencode"]),
    (QODER, &["qoder", "qodercli"]),
    // `agy` is the Antigravity CLI; the desktop app and the IDE install the
    // `antigravity` and `antigravity-ide` launchers on Linux.
    (ANTIGRAVITY, &["agy", "antigravity", "antigravity-ide"]),
    (GROK_BUILD, &["grok"]),
    (GITHUB_COPILOT, &["copilot"]),
    (QWEN_CODE, &["qwen"]),
    (KILO_CODE, &["kilo", "kilocode"]),
    (KIRO, &["kiro", "kiro-cli"]),
    // Devin Desktop is the renamed Windsurf editor and keeps its launcher.
    (DEVIN_DESKTOP, &["windsurf"]),
    (AUGMENT, &["auggie"]),
    (CLINE, &["cline"]),
    (CONTINUE, &["cn"]),
    (AIDER, &["aider"]),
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

/// Extensions checked in installer folders. Those folders hold only what the
/// installers put there, so every platform's forms are accepted: a test can
/// then lay out a Windows computer on any system.
const INSTALLED_COMMAND_EXTENSIONS: [&str; 5] = ["", ".exe", ".cmd", ".bat", ".com"];

fn absolute_folders(path: Option<&OsStr>) -> Vec<PathBuf> {
    path.map(|path| {
        std::env::split_paths(path)
            .filter(|folder| folder.is_absolute())
            .collect()
    })
    .unwrap_or_default()
}

/// The coding environment ids whose command exists in one of the `PATH`
/// folders, in `CLIENT_COMMANDS` order and without duplicates.
pub fn detect_on_path(path: Option<&OsStr>, pathext: Option<&OsStr>) -> Vec<&'static str> {
    let folders = absolute_folders(path);
    if folders.is_empty() {
        return Vec::new();
    }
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

/// Whether a command file exists at `stem` (a folder joined with the command
/// name) under any of the installer extensions.
fn installed_command_exists(stem: &Path) -> bool {
    let Some(name) = stem.file_name().and_then(OsStr::to_str) else {
        return false;
    };
    INSTALLED_COMMAND_EXTENSIONS
        .iter()
        .any(|extension| stem.with_file_name(format!("{name}{extension}")).is_file())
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
    /// The client's terminal command: on `PATH` or in a folder its official
    /// installer writes to, which may itself be missing from `PATH`.
    pub terminal: bool,
    /// The client's desktop application in a standard location, the extension
    /// inside an installed editor, or an uninstall entry on Windows.
    pub desktop_app: bool,
}

/// One program in the Windows uninstall list (`HKCU` or `HKLM`
/// `...\CurrentVersion\Uninstall`).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct UninstallEntry {
    pub display_name: String,
    pub display_icon: Option<String>,
    pub install_location: Option<String>,
}

impl UninstallEntry {
    /// The entry's install folder or icon file, when it still exists. An
    /// entry left behind by an uninstall points at nothing and is ignored.
    fn existing_location(&self) -> Option<PathBuf> {
        let folder = self
            .install_location
            .as_deref()
            .map(unquoted_path)
            .filter(|folder| folder.is_absolute() && folder.exists());
        folder.or_else(|| {
            self.display_icon
                .as_deref()
                .map(icon_file)
                .filter(|file| file.is_absolute() && file.is_file())
        })
    }
}

fn unquoted_path(value: &str) -> PathBuf {
    PathBuf::from(value.trim().trim_matches('"'))
}

/// The file of a `DisplayIcon` value such as `"C:\App\App.exe",0`.
fn icon_file(value: &str) -> PathBuf {
    let value = value.trim();
    let file = match value.rsplit_once(',') {
        Some((file, index)) => {
            let index = index.trim();
            let digits = index.strip_prefix('-').unwrap_or(index);
            if !digits.is_empty() && digits.chars().all(|c| c.is_ascii_digit()) {
                file
            } else {
                value
            }
        }
        None => value,
    };
    unquoted_path(file)
}

/// Whether an uninstall entry's name is the product `name`: the same name,
/// or the name followed by a scope such as ` (User)` or a version number.
/// `Claude Code` is therefore not the `Claude` desktop app.
fn display_name_matches(display_name: &str, name: &str) -> bool {
    let display_name = display_name.trim();
    let Some(head) = display_name.get(..name.len()) else {
        return false;
    };
    if !head.eq_ignore_ascii_case(name) {
        return false;
    }
    let rest = &display_name[name.len()..];
    rest.is_empty()
        || rest.starts_with(" (")
        || rest
            .strip_prefix(' ')
            .is_some_and(|version| version.starts_with(|c: char| c.is_ascii_digit()))
}

/// Folders a client can be installed in. Injected so tests never read the
/// real computer: a root left empty is not searched.
#[derive(Debug, Clone, Default)]
pub struct DesktopRoots {
    /// `%LOCALAPPDATA%` on Windows.
    pub local_app_data: Option<PathBuf>,
    /// `%USERPROFILE%` on Windows, `$HOME` elsewhere.
    pub home: Option<PathBuf>,
    /// `/Applications` and `~/Applications` on macOS.
    pub applications: Vec<PathBuf>,
    /// `%APPDATA%` on Windows: npm's global command folder and VS Code's
    /// user data live there.
    pub app_data: Option<PathBuf>,
    /// The Program Files folders on Windows.
    pub program_files: Vec<PathBuf>,
    /// `/` on macOS and Linux, for `/usr/local/bin`, `/opt` and `/usr/share`.
    pub system_root: Option<PathBuf>,
    /// npm's configured global prefix (`NPM_CONFIG_PREFIX`), when set.
    pub npm_prefix: Option<PathBuf>,
    /// The Windows uninstall list.
    pub uninstall_entries: Vec<UninstallEntry>,
}

impl DesktopRoots {
    pub fn current() -> Self {
        let absolute = |name: &str| {
            std::env::var_os(name)
                .map(PathBuf::from)
                .filter(|path| path.is_absolute())
        };
        let home = if cfg!(windows) {
            absolute("USERPROFILE")
        } else {
            absolute("HOME")
        };
        let mut applications = Vec::new();
        if cfg!(target_os = "macos") {
            applications.push(PathBuf::from("/Applications"));
            if let Some(home) = &home {
                applications.push(home.join("Applications"));
            }
        }
        let mut program_files = Vec::new();
        if cfg!(windows) {
            for name in ["ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"] {
                if let Some(folder) = absolute(name) {
                    if !program_files.contains(&folder) {
                        program_files.push(folder);
                    }
                }
            }
        }
        Self {
            local_app_data: absolute("LOCALAPPDATA"),
            home,
            applications,
            app_data: absolute("APPDATA"),
            program_files,
            system_root: (!cfg!(windows)).then(|| PathBuf::from("/")),
            npm_prefix: absolute("NPM_CONFIG_PREFIX").or_else(|| absolute("npm_config_prefix")),
            uninstall_entries: uninstall_entries(),
        }
    }
}

#[cfg(windows)]
fn uninstall_entries() -> Vec<UninstallEntry> {
    registry::uninstall_entries()
}

#[cfg(not(windows))]
fn uninstall_entries() -> Vec<UninstallEntry> {
    Vec::new()
}

/// `base` joined with a `/`-separated relative path, one component at a time
/// so the result uses the platform's separator.
fn under(base: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .fold(base.to_path_buf(), |path, part| path.join(part))
}

/// Folders that installers and package managers put commands in for every
/// client: the native installers' `~/.local/bin`, npm's global folders, the
/// WinGet links folder, Homebrew and the system prefixes.
fn installer_command_folders(roots: &DesktopRoots) -> Vec<PathBuf> {
    let mut folders = Vec::new();
    if let Some(home) = roots.home.as_deref() {
        for relative in [
            ".local/bin",
            ".npm-global/bin",
            ".volta/bin",
            ".bun/bin",
            "scoop/shims",
            "Library/pnpm",
            ".local/share/pnpm",
        ] {
            folders.push(under(home, relative));
        }
    }
    if let Some(roaming) = roots.app_data.as_deref() {
        folders.push(roaming.join("npm"));
    }
    if let Some(local) = roots.local_app_data.as_deref() {
        for relative in ["Microsoft/WinGet/Links", "pnpm", "Volta/bin"] {
            folders.push(under(local, relative));
        }
    }
    if let Some(prefix) = roots.npm_prefix.as_deref() {
        // npm puts commands in the prefix itself on Windows, in `bin` elsewhere.
        folders.push(prefix.to_path_buf());
        folders.push(prefix.join("bin"));
    }
    if let Some(system) = roots.system_root.as_deref() {
        for relative in [
            "usr/local/bin",
            "opt/homebrew/bin",
            "home/linuxbrew/.linuxbrew/bin",
            "opt/local/bin",
            "usr/bin",
            "snap/bin",
        ] {
            folders.push(under(system, relative));
        }
    }
    folders
}

/// One file or folder that shows a client's terminal command.
enum TerminalProbe {
    /// A command file: the stem with any installer extension.
    Command(PathBuf),
    /// A folder only that client's CLI installer creates.
    Folder(PathBuf),
}

impl TerminalProbe {
    fn found(&self) -> bool {
        match self {
            Self::Command(stem) => installed_command_exists(stem),
            Self::Folder(folder) => folder.is_dir(),
        }
    }
}

/// The client-specific places to look, on top of the shared command folders.
#[derive(Default)]
struct Probes {
    terminal: Vec<TerminalProbe>,
    /// App bundles, install folders and app executables: anything existing.
    desktop: Vec<PathBuf>,
}

impl Probes {
    fn command(&mut self, base: Option<&Path>, relative: &str) {
        if let Some(base) = base {
            self.terminal
                .push(TerminalProbe::Command(under(base, relative)));
        }
    }

    fn cli_folder(&mut self, base: Option<&Path>, relative: &str) {
        if let Some(base) = base {
            self.terminal
                .push(TerminalProbe::Folder(under(base, relative)));
        }
    }

    fn app(&mut self, base: Option<&Path>, relative: &str) {
        if let Some(base) = base {
            self.desktop.push(under(base, relative));
        }
    }

    fn apps(&mut self, bases: &[PathBuf], relative: &str) {
        for base in bases {
            self.desktop.push(under(base, relative));
        }
    }
}

/// Each vendor's documented install locations for one client, on Windows,
/// macOS and Linux. Roots that do not exist on this system are empty, so every
/// list can be checked everywhere.
fn client_probes(id: &str, roots: &DesktopRoots) -> Probes {
    let home = roots.home.as_deref();
    let local = roots.local_app_data.as_deref();
    let roaming = roots.app_data.as_deref();
    let system = roots.system_root.as_deref();
    let applications = roots.applications.as_slice();
    let program_files = roots.program_files.as_slice();
    let mut probes = Probes::default();
    match id {
        CLAUDE_CODE => {
            // The native installer's launcher is in `~/.local/bin` (shared);
            // the older local npm install keeps one in `~/.claude/local`.
            probes.command(home, ".claude/local/claude");
            probes.command(home, ".claude/local/node_modules/.bin/claude");
            // Claude Code is also a tab of the Claude desktop app.
            probes.apps(applications, "Claude.app");
            probes.app(local, "AnthropicClaude");
            probes.app(local, "Programs/Claude");
        }
        CODEX => {
            probes.command(local, "Programs/OpenAI/Codex/bin/codex");
            probes.command(home, ".codex/bin/codex");
            probes.apps(applications, "Codex.app");
            probes.app(local, "OpenAI/Codex/bin");
            probes.app(local, "Programs/OpenAI/Codex");
        }
        CURSOR => {
            // The Cursor CLI: `%LOCALAPPDATA%\cursor-agent` on Windows,
            // `~/.local/bin/cursor-agent` elsewhere (shared).
            probes.command(local, "cursor-agent/cursor-agent");
            probes.app(local, "Programs/cursor/Cursor.exe");
            probes.apps(program_files, "cursor/Cursor.exe");
            probes.apps(applications, "Cursor.app");
            probes.app(system, "usr/share/cursor");
            probes.app(system, "opt/Cursor");
            probes.app(system, "opt/cursor");
        }
        OPENCODE => {
            probes.command(home, ".opencode/bin/opencode");
            probes.app(local, "Programs/opencode-desktop");
            probes.apps(applications, "OpenCode.app");
        }
        QODER => {
            // Qoder CLI's installer keeps its binary in `~/.qoder/bin`.
            probes.command(home, ".qoder/bin/qodercli/qodercli");
            probes.command(home, ".qoder/bin/qodercli");
            probes.app(local, "Programs/Qoder/Qoder.exe");
            probes.app(local, "Programs/Qoder IDE");
            probes.apps(program_files, "Qoder/Qoder.exe");
            probes.apps(applications, "Qoder.app");
            probes.app(system, "usr/share/qoder");
            probes.app(system, "opt/Qoder");
        }
        ANTIGRAVITY => {
            // The `agy` CLI: `%LOCALAPPDATA%\agy\bin` on Windows,
            // `~/.local/bin` elsewhere (shared).
            probes.command(local, "agy/bin/agy");
            // The Antigravity app and the standalone Antigravity IDE install
            // per user on Windows, without a command on PATH.
            probes.app(local, "Programs/antigravity/Antigravity.exe");
            probes.app(local, "Programs/Antigravity IDE");
            probes.apps(program_files, "Antigravity/Antigravity.exe");
            probes.apps(program_files, "Antigravity IDE");
            probes.apps(applications, "Antigravity.app");
            probes.apps(applications, "Antigravity IDE.app");
            probes.app(system, "usr/share/antigravity");
            probes.app(system, "opt/Antigravity");
            probes.app(system, "opt/antigravity");
            probes.app(home, ".local/share/antigravity");
        }
        GROK_BUILD => {
            // The Grok Build TUI keeps `grok` in `~/.grok/bin` and links it
            // from `~/.local/bin` (shared).
            probes.command(home, ".grok/bin/grok");
            probes.apps(applications, "Grok Build.app");
        }
        GITHUB_COPILOT => {
            // VS Code's Copilot Chat keeps a `copilot` shim for the CLI.
            let shim = "User/globalStorage/github.copilot-chat/copilotCli";
            probes.cli_folder(roaming, &format!("Code/{shim}"));
            probes.cli_folder(home, &format!("Library/Application Support/Code/{shim}"));
            probes.cli_folder(home, &format!(".config/Code/{shim}"));
            // Copilot Chat ships with VS Code.
            probes.app(local, "Programs/Microsoft VS Code/Code.exe");
            probes.apps(program_files, "Microsoft VS Code/Code.exe");
            probes.apps(applications, "Visual Studio Code.app");
            probes.app(system, "usr/share/code");
            probes.app(system, "snap/code");
            probes.app(system, "opt/visual-studio-code");
        }
        QWEN_CODE => {
            // The standalone installer: `%LOCALAPPDATA%\qwen-code\bin` on
            // Windows, `~/.local/bin` elsewhere (shared).
            probes.command(local, "qwen-code/bin/qwen");
        }
        KIRO => {
            probes.cli_folder(local, "Kiro-Cli");
            probes.app(local, "Programs/Kiro/Kiro.exe");
            probes.apps(program_files, "Kiro/Kiro.exe");
            probes.apps(applications, "Kiro.app");
            probes.app(system, "usr/share/kiro");
            probes.app(system, "opt/Kiro");
        }
        DEVIN_DESKTOP => {
            probes.app(local, "Programs/Devin");
            probes.app(local, "Programs/Windsurf");
            probes.apps(program_files, "Devin");
            probes.apps(program_files, "Windsurf");
            probes.apps(applications, "Devin.app");
            probes.apps(applications, "Windsurf.app");
            probes.app(system, "usr/share/windsurf");
            probes.app(system, "opt/Windsurf");
        }
        _ => {}
    }
    probes
}

/// Commands that start the editor a client lives in. Found, they show the
/// client's app rather than its terminal command.
fn editor_commands(id: &str) -> &'static [&'static str] {
    match id {
        GITHUB_COPILOT => &["code", "code-insiders"],
        _ => &[],
    }
}

/// Extension ids (lowercase) that put a client inside a VS Code-style editor.
fn editor_extensions(id: &str) -> &'static [&'static str] {
    match id {
        GITHUB_COPILOT => &["github.copilot-chat", "github.copilot"],
        KILO_CODE => &["kilocode.kilo-code"],
        CLINE => &["saoudrizwan.claude-dev"],
        CONTINUE => &["continue.continue"],
        AUGMENT => &["augment.vscode-augment"],
        _ => &[],
    }
}

/// The per-user extension folders of VS Code and the editors built on it.
const EDITOR_EXTENSION_FOLDERS: [&str; 7] = [
    ".vscode/extensions",
    ".vscode-insiders/extensions",
    ".vscode-oss/extensions",
    ".cursor/extensions",
    ".windsurf/extensions",
    ".kiro/extensions",
    ".antigravity/extensions",
];

/// Bounds every folder listing so a huge folder cannot stall detection.
const MAX_LISTED_ENTRIES: usize = 4096;

/// The lowercase names of the extension folders installed in any editor.
fn installed_editor_extensions(home: Option<&Path>) -> Vec<String> {
    let Some(home) = home else {
        return Vec::new();
    };
    EDITOR_EXTENSION_FOLDERS
        .iter()
        .filter_map(|relative| std::fs::read_dir(under(home, relative)).ok())
        .flat_map(|entries| entries.take(MAX_LISTED_ENTRIES).filter_map(Result::ok))
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.file_name().to_string_lossy().to_ascii_lowercase())
        .collect()
}

/// Whether `<extension id>-<version>` is among the installed folders.
fn has_extension(installed: &[String], extension_id: &str) -> bool {
    installed.iter().any(|name| {
        name.strip_prefix(extension_id)
            .and_then(|rest| rest.strip_prefix('-'))
            .is_some_and(|version| version.starts_with(|c: char| c.is_ascii_digit()))
    })
}

/// Cursor's Linux AppImage, usually kept in `~/Applications`.
fn appimage_found(id: &str, home: Option<&Path>) -> bool {
    let (CURSOR, Some(home)) = (id, home) else {
        return false;
    };
    let Ok(entries) = std::fs::read_dir(home.join("Applications")) else {
        return false;
    };
    entries
        .take(MAX_LISTED_ENTRIES)
        .filter_map(Result::ok)
        .any(|entry| {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            name.starts_with("cursor") && name.ends_with(".appimage") && entry.path().is_file()
        })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Found {
    Terminal,
    Desktop,
}

/// Uninstall-list names of each client, and what an entry shows.
fn uninstall_names(id: &str) -> &'static [(&'static str, Found)] {
    match id {
        CLAUDE_CODE => &[("Claude", Found::Desktop), ("Claude Code", Found::Terminal)],
        CODEX => &[("Codex", Found::Desktop)],
        CURSOR => &[("Cursor", Found::Desktop)],
        OPENCODE => &[("OpenCode", Found::Desktop)],
        QODER => &[("Qoder", Found::Desktop), ("Qoder IDE", Found::Desktop)],
        ANTIGRAVITY => &[
            ("Antigravity", Found::Desktop),
            ("Antigravity IDE", Found::Desktop),
        ],
        GROK_BUILD => &[("Grok Build", Found::Desktop)],
        GITHUB_COPILOT => &[
            ("Microsoft Visual Studio Code", Found::Desktop),
            ("Microsoft Visual Studio Code Insiders", Found::Desktop),
        ],
        KIRO => &[("Kiro", Found::Desktop)],
        DEVIN_DESKTOP => &[
            ("Devin", Found::Desktop),
            ("Devin Desktop", Found::Desktop),
            ("Windsurf", Found::Desktop),
        ],
        _ => &[],
    }
}

fn uninstall_entry_found(id: &str, entries: &[UninstallEntry], found: Found) -> bool {
    uninstall_names(id)
        .iter()
        .filter(|(_, kind)| *kind == found)
        .any(|(name, _)| {
            entries.iter().any(|entry| {
                display_name_matches(&entry.display_name, name)
                    && entry.existing_location().is_some()
            })
        })
}

fn commands_of(id: &str) -> &'static [&'static str] {
    CLIENT_COMMANDS
        .iter()
        .find(|(client, _)| *client == id)
        .map(|(_, commands)| *commands)
        .unwrap_or(&[])
}

fn any_installed_command(folders: &[PathBuf], commands: &[&str]) -> bool {
    commands.iter().any(|command| {
        folders
            .iter()
            .any(|folder| installed_command_exists(&folder.join(command)))
    })
}

/// Whether the client's terminal command exists in a folder its official
/// installer or a package manager writes to, whether or not it is on `PATH`.
pub fn installed_command_found(id: &str, roots: &DesktopRoots) -> bool {
    any_installed_command(&installer_command_folders(roots), commands_of(id))
        || client_probes(id, roots)
            .terminal
            .iter()
            .any(TerminalProbe::found)
        || uninstall_entry_found(id, &roots.uninstall_entries, Found::Terminal)
}

/// Whether the client's desktop application exists in a standard location,
/// it is installed in an editor, or Windows lists it as installed.
pub fn desktop_app_exists(id: &str, roots: &DesktopRoots) -> bool {
    desktop_app_found(
        id,
        roots,
        &installed_editor_extensions(roots.home.as_deref()),
    )
}

fn desktop_app_found(id: &str, roots: &DesktopRoots, extensions: &[String]) -> bool {
    client_probes(id, roots)
        .desktop
        .iter()
        .any(|candidate| candidate.exists())
        || appimage_found(id, roots.home.as_deref())
        || editor_extensions(id)
            .iter()
            .any(|extension| has_extension(extensions, extension))
        || any_installed_command(&installer_command_folders(roots), editor_commands(id))
        || uninstall_entry_found(id, &roots.uninstall_entries, Found::Desktop)
}

/// Every known client and where it was found, in `CLIENT_COMMANDS` order. Only
/// clients found somewhere are listed.
pub fn detect_presence(
    path: Option<&OsStr>,
    pathext: Option<&OsStr>,
    roots: &DesktopRoots,
) -> Vec<ClientPresence> {
    let on_path = detect_on_path(path, pathext);
    let path_folders = absolute_folders(path);
    let extensions = command_extensions(pathext);
    let installed_extensions = installed_editor_extensions(roots.home.as_deref());
    CLIENT_COMMANDS
        .iter()
        .map(|(id, _)| {
            let editor_on_path = editor_commands(id).iter().any(|command| {
                path_folders
                    .iter()
                    .any(|folder| command_exists(folder, command, &extensions))
            });
            ClientPresence {
                id,
                terminal: on_path.contains(id) || installed_command_found(id, roots),
                desktop_app: editor_on_path || desktop_app_found(id, roots, &installed_extensions),
            }
        })
        .filter(|presence| presence.terminal || presence.desktop_app)
        .collect()
}

/// `PATH` followed by the folders detection searches for this client's
/// command, so a start finds the same command detection reported even when
/// its folder is missing from `PATH`. `PATH` entries keep their priority.
pub fn command_search_path(
    id: &str,
    path: Option<&OsStr>,
    roots: &DesktopRoots,
) -> Option<OsString> {
    let mut folders = absolute_folders(path);
    folders.extend(installer_command_folders(roots));
    folders.extend(
        client_probes(id, roots)
            .terminal
            .iter()
            .filter_map(|probe| match probe {
                TerminalProbe::Command(stem) => stem.parent().map(Path::to_path_buf),
                TerminalProbe::Folder(_) => None,
            }),
    );
    let mut unique: Vec<PathBuf> = Vec::new();
    for folder in folders {
        // A folder holding the list separator cannot be joined; skip it.
        if !unique.contains(&folder) && std::env::join_paths([&folder]).is_ok() {
            unique.push(folder);
        }
    }
    if unique.is_empty() {
        return None;
    }
    std::env::join_paths(unique).ok()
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

/// Reads the Windows uninstall list without changing it.
#[cfg(windows)]
mod registry {
    use super::UninstallEntry;
    use windows_sys::Win32::Foundation::{ERROR_NO_MORE_ITEMS, ERROR_SUCCESS};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
        HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY, RRF_RT_REG_SZ,
    };

    const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    /// Bounds the walk so a damaged hive cannot stall detection.
    const MAX_SUBKEYS: u32 = 4096;
    /// The longest value read, in bytes. Names and paths are far shorter.
    const MAX_VALUE_BYTES: u32 = 32 * 1024;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// The per-user list and both views of the per-machine list.
    pub fn uninstall_entries() -> Vec<UninstallEntry> {
        let mut entries = Vec::new();
        for (root, view) in [
            (HKEY_CURRENT_USER, 0),
            (HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY),
            (HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY),
        ] {
            read_list(root, view, &mut entries);
        }
        entries
    }

    fn read_list(root: HKEY, view: u32, entries: &mut Vec<UninstallEntry>) {
        let path = wide(UNINSTALL_KEY);
        let mut key: HKEY = std::ptr::null_mut();
        // SAFETY: `path` is NUL-terminated and `key` receives the handle.
        let status = unsafe { RegOpenKeyExW(root, path.as_ptr(), 0, KEY_READ | view, &mut key) };
        if status != ERROR_SUCCESS {
            return;
        }
        for index in 0..MAX_SUBKEYS {
            let mut name = [0_u16; 256];
            let mut length = name.len() as u32;
            // SAFETY: `name` holds `length` UTF-16 units; the optional
            // outputs are null.
            let status = unsafe {
                RegEnumKeyExW(
                    key,
                    index,
                    name.as_mut_ptr(),
                    &mut length,
                    std::ptr::null(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            };
            if status == ERROR_NO_MORE_ITEMS {
                break;
            }
            if status != ERROR_SUCCESS {
                continue;
            }
            let mut subkey = name[..(length as usize).min(name.len())].to_vec();
            subkey.push(0);
            let Some(display_name) = read_string(key, &subkey, "DisplayName") else {
                continue;
            };
            entries.push(UninstallEntry {
                display_name,
                display_icon: read_string(key, &subkey, "DisplayIcon"),
                install_location: read_string(key, &subkey, "InstallLocation"),
            });
        }
        // SAFETY: `key` was opened above and is closed once.
        unsafe { RegCloseKey(key) };
    }

    /// A string value of `subkey` (NUL-terminated), expanded when it holds
    /// environment variables.
    fn read_string(key: HKEY, subkey: &[u16], value: &str) -> Option<String> {
        let value = wide(value);
        let mut size = 0_u32;
        // SAFETY: both names are NUL-terminated; a null buffer asks for the
        // size only.
        let status = unsafe {
            RegGetValueW(
                key,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut size,
            )
        };
        if status != ERROR_SUCCESS || size == 0 || size > MAX_VALUE_BYTES {
            return None;
        }
        let mut buffer = vec![0_u16; (size as usize).div_ceil(2)];
        let mut size = (buffer.len() * 2) as u32;
        // SAFETY: `buffer` holds `size` bytes.
        let status = unsafe {
            RegGetValueW(
                key,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }
        let units = (size as usize / 2).min(buffer.len());
        let text = String::from_utf16_lossy(&buffer[..units]);
        let text = text.trim_end_matches('\0').trim();
        (!text.is_empty()).then(|| text.to_owned())
    }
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
            ..DesktopRoots::default()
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
            ..DesktopRoots::default()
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
            ..DesktopRoots::default()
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
            ..DesktopRoots::default()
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

    // A whole fake computer under one temporary folder. `Local`, `Roaming`,
    // `home` and `Program Files` stand for %LOCALAPPDATA%, %APPDATA%,
    // %USERPROFILE% (or $HOME) and the Program Files folder; `root` stands for
    // `/` on macOS and Linux.
    fn fake_computer(base: &Path) -> DesktopRoots {
        for folder in [
            "Local",
            "Roaming",
            "home",
            "Program Files",
            "Applications",
            "root",
        ] {
            fs::create_dir_all(base.join(folder)).unwrap();
        }
        DesktopRoots {
            local_app_data: Some(base.join("Local")),
            home: Some(base.join("home")),
            applications: vec![base.join("Applications")],
            app_data: Some(base.join("Roaming")),
            program_files: vec![base.join("Program Files")],
            system_root: Some(base.join("root")),
            npm_prefix: None,
            uninstall_entries: Vec::new(),
        }
    }

    fn put_file(base: &Path, relative: &str) -> PathBuf {
        let file = under(base, relative);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, b"").unwrap();
        file
    }

    fn put_folder(base: &Path, relative: &str) -> PathBuf {
        let folder = under(base, relative);
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    fn presence(id: &'static str, terminal: bool, desktop_app: bool) -> ClientPresence {
        ClientPresence {
            id,
            terminal,
            desktop_app,
        }
    }

    const TERMINAL: (bool, bool) = (true, false);
    const APP: (bool, bool) = (false, true);

    /// Every documented install location, one per fake computer: the file
    /// or folder (a trailing `/`), the client it shows, and where it counts.
    const LOCATIONS: &[(&str, &str, (bool, bool))] = &[
        // Claude Code
        ("home/.local/bin/claude.exe", CLAUDE_CODE, TERMINAL),
        ("home/.local/bin/claude", CLAUDE_CODE, TERMINAL),
        ("home/.claude/local/claude", CLAUDE_CODE, TERMINAL),
        ("Roaming/npm/claude.cmd", CLAUDE_CODE, TERMINAL),
        ("home/.npm-global/bin/claude", CLAUDE_CODE, TERMINAL),
        ("root/opt/homebrew/bin/claude", CLAUDE_CODE, TERMINAL),
        ("root/usr/local/bin/claude", CLAUDE_CODE, TERMINAL),
        (
            "Local/Microsoft/WinGet/Links/claude.exe",
            CLAUDE_CODE,
            TERMINAL,
        ),
        ("Applications/Claude.app/", CLAUDE_CODE, APP),
        ("Local/AnthropicClaude/", CLAUDE_CODE, APP),
        ("Local/Programs/Claude/", CLAUDE_CODE, APP),
        // Codex
        (
            "Local/Programs/OpenAI/Codex/bin/codex.exe",
            CODEX,
            (true, true),
        ),
        ("home/.codex/bin/codex", CODEX, TERMINAL),
        ("Roaming/npm/codex.cmd", CODEX, TERMINAL),
        ("Applications/Codex.app/", CODEX, APP),
        ("Local/OpenAI/Codex/bin/", CODEX, APP),
        // Cursor
        ("Local/Programs/cursor/Cursor.exe", CURSOR, APP),
        ("Program Files/cursor/Cursor.exe", CURSOR, APP),
        ("Applications/Cursor.app/", CURSOR, APP),
        ("root/usr/share/cursor/", CURSOR, APP),
        ("root/opt/Cursor/", CURSOR, APP),
        (
            "home/Applications/Cursor-2.1.0-x86_64.AppImage",
            CURSOR,
            APP,
        ),
        ("Local/cursor-agent/cursor-agent.cmd", CURSOR, TERMINAL),
        ("home/.local/bin/cursor-agent", CURSOR, TERMINAL),
        ("root/usr/bin/cursor", CURSOR, TERMINAL),
        // Gemini CLI
        ("Roaming/npm/gemini.cmd", GEMINI_CLI, TERMINAL),
        ("home/.npm-global/bin/gemini", GEMINI_CLI, TERMINAL),
        ("root/opt/homebrew/bin/gemini", GEMINI_CLI, TERMINAL),
        (
            "root/home/linuxbrew/.linuxbrew/bin/gemini",
            GEMINI_CLI,
            TERMINAL,
        ),
        // OpenCode
        ("home/.opencode/bin/opencode", OPENCODE, TERMINAL),
        ("home/.opencode/bin/opencode.exe", OPENCODE, TERMINAL),
        ("Roaming/npm/opencode.cmd", OPENCODE, TERMINAL),
        ("home/scoop/shims/opencode.exe", OPENCODE, TERMINAL),
        ("Local/Programs/opencode-desktop/", OPENCODE, APP),
        ("Applications/OpenCode.app/", OPENCODE, APP),
        // Qoder
        ("Local/Programs/Qoder/Qoder.exe", QODER, APP),
        ("Local/Programs/Qoder IDE/", QODER, APP),
        ("Program Files/Qoder/Qoder.exe", QODER, APP),
        ("Applications/Qoder.app/", QODER, APP),
        ("root/usr/share/qoder/", QODER, APP),
        ("root/opt/Qoder/", QODER, APP),
        ("home/.qoder/bin/qodercli/qodercli.exe", QODER, TERMINAL),
        ("home/.local/bin/qodercli", QODER, TERMINAL),
        ("Roaming/npm/qodercli.cmd", QODER, TERMINAL),
        // Antigravity
        (
            "Local/Programs/antigravity/Antigravity.exe",
            ANTIGRAVITY,
            APP,
        ),
        ("Local/Programs/Antigravity IDE/", ANTIGRAVITY, APP),
        (
            "Program Files/Antigravity/Antigravity.exe",
            ANTIGRAVITY,
            APP,
        ),
        ("Applications/Antigravity.app/", ANTIGRAVITY, APP),
        ("Applications/Antigravity IDE.app/", ANTIGRAVITY, APP),
        ("root/usr/share/antigravity/", ANTIGRAVITY, APP),
        ("root/opt/Antigravity/", ANTIGRAVITY, APP),
        ("root/opt/antigravity/", ANTIGRAVITY, APP),
        ("home/.local/share/antigravity/", ANTIGRAVITY, APP),
        ("root/usr/local/bin/antigravity", ANTIGRAVITY, TERMINAL),
        ("root/usr/local/bin/antigravity-ide", ANTIGRAVITY, TERMINAL),
        ("Local/agy/bin/agy.exe", ANTIGRAVITY, TERMINAL),
        ("home/.local/bin/agy", ANTIGRAVITY, TERMINAL),
        // Grok Build
        ("home/.grok/bin/grok.exe", GROK_BUILD, TERMINAL),
        ("home/.grok/bin/grok", GROK_BUILD, TERMINAL),
        ("home/.local/bin/grok", GROK_BUILD, TERMINAL),
        ("Applications/Grok Build.app/", GROK_BUILD, APP),
        // GitHub Copilot
        ("home/.local/bin/copilot", GITHUB_COPILOT, TERMINAL),
        (
            "Local/Microsoft/WinGet/Links/copilot.exe",
            GITHUB_COPILOT,
            TERMINAL,
        ),
        ("Roaming/npm/copilot.cmd", GITHUB_COPILOT, TERMINAL),
        ("root/opt/homebrew/bin/copilot", GITHUB_COPILOT, TERMINAL),
        (
            "Roaming/Code/User/globalStorage/github.copilot-chat/copilotCli/",
            GITHUB_COPILOT,
            TERMINAL,
        ),
        (
            "home/.config/Code/User/globalStorage/github.copilot-chat/copilotCli/",
            GITHUB_COPILOT,
            TERMINAL,
        ),
        (
            "Local/Programs/Microsoft VS Code/Code.exe",
            GITHUB_COPILOT,
            APP,
        ),
        (
            "Program Files/Microsoft VS Code/Code.exe",
            GITHUB_COPILOT,
            APP,
        ),
        ("Applications/Visual Studio Code.app/", GITHUB_COPILOT, APP),
        ("root/usr/share/code/", GITHUB_COPILOT, APP),
        ("root/usr/bin/code", GITHUB_COPILOT, APP),
        (
            "home/.vscode/extensions/github.copilot-chat-0.41.0/",
            GITHUB_COPILOT,
            APP,
        ),
        // Qwen Code
        ("Local/qwen-code/bin/qwen.cmd", QWEN_CODE, TERMINAL),
        ("home/.local/bin/qwen", QWEN_CODE, TERMINAL),
        ("Roaming/npm/qwen.cmd", QWEN_CODE, TERMINAL),
        ("root/opt/homebrew/bin/qwen", QWEN_CODE, TERMINAL),
        // Kilo Code
        ("Roaming/npm/kilo.cmd", KILO_CODE, TERMINAL),
        ("home/.npm-global/bin/kilocode", KILO_CODE, TERMINAL),
        (
            "home/.vscode/extensions/kilocode.kilo-code-5.2.0/",
            KILO_CODE,
            APP,
        ),
        // Kiro
        ("Local/Programs/Kiro/Kiro.exe", KIRO, APP),
        ("Program Files/Kiro/Kiro.exe", KIRO, APP),
        ("Applications/Kiro.app/", KIRO, APP),
        ("root/usr/share/kiro/", KIRO, APP),
        ("root/opt/Kiro/", KIRO, APP),
        ("home/.local/bin/kiro-cli", KIRO, TERMINAL),
        ("Local/Kiro-Cli/", KIRO, TERMINAL),
        ("root/usr/bin/kiro", KIRO, TERMINAL),
        // Devin Desktop (formerly Windsurf)
        ("Local/Programs/Devin/", DEVIN_DESKTOP, APP),
        ("Local/Programs/Windsurf/", DEVIN_DESKTOP, APP),
        ("Program Files/Devin/", DEVIN_DESKTOP, APP),
        ("Applications/Devin.app/", DEVIN_DESKTOP, APP),
        ("Applications/Windsurf.app/", DEVIN_DESKTOP, APP),
        ("root/usr/share/windsurf/", DEVIN_DESKTOP, APP),
        ("root/usr/bin/windsurf", DEVIN_DESKTOP, TERMINAL),
        // Augment
        ("Roaming/npm/auggie.cmd", AUGMENT, TERMINAL),
        ("home/.npm-global/bin/auggie", AUGMENT, TERMINAL),
        (
            "home/.vscode/extensions/augment.vscode-augment-0.600.0/",
            AUGMENT,
            APP,
        ),
        // Cline
        ("Roaming/npm/cline.cmd", CLINE, TERMINAL),
        ("root/usr/local/bin/cline", CLINE, TERMINAL),
        (
            "home/.vscode/extensions/saoudrizwan.claude-dev-3.40.0/",
            CLINE,
            APP,
        ),
        (
            "home/.cursor/extensions/saoudrizwan.claude-dev-3.40.0/",
            CLINE,
            APP,
        ),
        // Continue
        ("Roaming/npm/cn.cmd", CONTINUE, TERMINAL),
        (
            "home/.vscode/extensions/continue.continue-1.3.0/",
            CONTINUE,
            APP,
        ),
        // Aider
        ("home/.local/bin/aider.exe", AIDER, TERMINAL),
        ("home/.local/bin/aider", AIDER, TERMINAL),
        ("root/usr/local/bin/aider", AIDER, TERMINAL),
    ];

    #[test]
    fn every_documented_install_location_finds_exactly_its_client() {
        for (relative, id, (terminal, desktop_app)) in LOCATIONS {
            let base = tempfile::tempdir().unwrap();
            let roots = fake_computer(base.path());
            match relative.strip_suffix('/') {
                Some(folder) => put_folder(base.path(), folder),
                None => put_file(base.path(), relative),
            };
            assert_eq!(
                detect_presence(None, None, &roots),
                vec![presence(id, *terminal, *desktop_app)],
                "{relative}"
            );
        }
    }

    #[test]
    fn every_client_the_app_can_install_is_detected() {
        for client in crate::coding_environment::NATIVE_CLIENTS {
            assert!(
                CLIENT_COMMANDS.iter().any(|(id, _)| *id == client.id),
                "{} has no detection",
                client.id
            );
            assert!(
                LOCATIONS.iter().any(|(_, id, _)| *id == client.id),
                "{} has no location test",
                client.id
            );
        }
        for (id, commands) in CLIENT_COMMANDS {
            assert!(!commands.is_empty(), "{id}");
            assert!(
                crate::coding_environment::NATIVE_CLIENTS
                    .iter()
                    .any(|client| client.id == id),
                "{id} is not a client"
            );
        }
    }

    #[test]
    fn an_empty_fake_computer_has_no_client() {
        let base = tempfile::tempdir().unwrap();
        let roots = fake_computer(base.path());
        put_folder(base.path(), "home/.local/bin");
        put_folder(base.path(), "Roaming/npm");
        put_folder(base.path(), "Local/Programs");
        put_folder(base.path(), "home/.vscode/extensions");
        assert!(detect_presence(None, None, &roots).is_empty());
    }

    /// The layout of a real Windows computer: Claude Code from the native
    /// installer in %USERPROFILE%\.local\bin (not on PATH), the Antigravity
    /// app per user in %LOCALAPPDATA%\Programs\antigravity without a command,
    /// Cursor and Qoder per user, and Codex whose folder is on PATH.
    #[test]
    fn the_native_claude_code_and_a_per_user_antigravity_are_found_off_path() {
        let base = tempfile::tempdir().unwrap();
        let roots = fake_computer(base.path());
        put_file(base.path(), "home/.local/bin/claude.exe");
        put_file(base.path(), "Local/Programs/antigravity/Antigravity.exe");
        put_file(base.path(), "Local/Programs/cursor/Cursor.exe");
        put_file(base.path(), "Local/Programs/Qoder/Qoder.exe");
        put_folder(base.path(), "Local/Programs/Qoder IDE");
        let codex_bin = put_file(base.path(), "Local/Programs/OpenAI/Codex/bin/codex.exe");
        let npm = base.path().join("Roaming").join("npm");
        let path = path_of(&[npm.as_path(), codex_bin.parent().unwrap()]);
        let found = detect_presence(Some(&path), Some(OsStr::new(".EXE;.CMD")), &roots);
        assert_eq!(
            found,
            vec![
                presence(CLAUDE_CODE, true, false),
                presence(CODEX, true, true),
                presence(CURSOR, false, true),
                presence(QODER, false, true),
                presence(ANTIGRAVITY, false, true),
            ]
        );
        // PATH alone, as before, missed both.
        let on_path = detect_on_path(Some(&path), Some(OsStr::new(".EXE;.CMD")));
        assert!(!on_path.contains(&CLAUDE_CODE));
        assert!(!on_path.contains(&ANTIGRAVITY));
    }

    #[test]
    fn an_uninstall_entry_finds_an_app_in_a_custom_folder() {
        let base = tempfile::tempdir().unwrap();
        let mut roots = fake_computer(base.path());
        let exe = put_file(base.path(), "Tools/AG/Antigravity.exe");
        roots.uninstall_entries = vec![UninstallEntry {
            display_name: "Antigravity".into(),
            display_icon: Some(format!("\"{}\",0", exe.display())),
            install_location: None,
        }];
        assert_eq!(
            detect_presence(None, None, &roots),
            vec![presence(ANTIGRAVITY, false, true)]
        );
        roots.uninstall_entries = vec![UninstallEntry {
            display_name: "Cursor (User)".into(),
            display_icon: None,
            install_location: Some(base.path().join("Tools").display().to_string()),
        }];
        assert_eq!(
            detect_presence(None, None, &roots),
            vec![presence(CURSOR, false, true)]
        );
        roots.uninstall_entries = vec![UninstallEntry {
            display_name: "Claude Code".into(),
            display_icon: Some(exe.display().to_string()),
            install_location: None,
        }];
        assert_eq!(
            detect_presence(None, None, &roots),
            vec![presence(CLAUDE_CODE, true, false)]
        );
    }

    #[test]
    fn a_stale_or_unrelated_uninstall_entry_finds_nothing() {
        let base = tempfile::tempdir().unwrap();
        let mut roots = fake_computer(base.path());
        let missing = base.path().join("Gone").join("Antigravity.exe");
        let exe = put_file(base.path(), "Tools/Other.exe");
        roots.uninstall_entries = vec![
            UninstallEntry {
                display_name: "Antigravity".into(),
                display_icon: Some(missing.display().to_string()),
                install_location: Some(base.path().join("Gone").display().to_string()),
            },
            UninstallEntry {
                display_name: "Antigravity Toolkit".into(),
                display_icon: Some(exe.display().to_string()),
                install_location: None,
            },
            UninstallEntry {
                display_name: "Cursorial".into(),
                display_icon: Some(exe.display().to_string()),
                install_location: None,
            },
        ];
        assert!(detect_presence(None, None, &roots).is_empty());
    }

    #[test]
    fn uninstall_names_match_the_product_scope_and_version_only() {
        assert!(display_name_matches("Antigravity", "Antigravity"));
        assert!(display_name_matches("antigravity", "Antigravity"));
        assert!(display_name_matches("Antigravity 2.42.0", "Antigravity"));
        assert!(display_name_matches("Cursor (User)", "Cursor"));
        assert!(display_name_matches(
            "Microsoft Visual Studio Code (User)",
            "Microsoft Visual Studio Code"
        ));
        assert!(!display_name_matches("Claude Code", "Claude"));
        assert!(!display_name_matches("Antigravity IDE", "Antigravity"));
        assert!(!display_name_matches("Kiro", "Kiro CLI"));
        assert!(!display_name_matches("Cursorial", "Cursor"));
    }

    #[test]
    fn icon_values_lose_their_quotes_and_index() {
        let file = std::env::temp_dir().join("App.exe");
        let text = file.display().to_string();
        assert_eq!(icon_file(&format!("\"{text}\",0")), file);
        assert_eq!(icon_file(&format!("{text},-101")), file);
        assert_eq!(icon_file(&text), file);
        assert_eq!(icon_file(&format!(" \"{text}\" ")), file);
    }

    #[test]
    fn an_editor_extension_needs_its_exact_id_and_a_version() {
        let installed = [
            "github.copilot-chat-0.41.0".to_string(),
            "saoudrizwan.claude-dev-nightly".to_string(),
        ];
        assert!(has_extension(&installed, "github.copilot-chat"));
        assert!(!has_extension(&installed, "github.copilot"));
        assert!(!has_extension(&installed, "saoudrizwan.claude-dev"));
        // A file named like an extension is not one.
        let base = tempfile::tempdir().unwrap();
        let roots = fake_computer(base.path());
        put_file(
            base.path(),
            "home/.vscode/extensions/continue.continue-1.3.0",
        );
        assert!(detect_presence(None, None, &roots).is_empty());
    }

    #[test]
    fn the_npm_prefix_from_the_environment_is_searched() {
        let base = tempfile::tempdir().unwrap();
        let mut roots = fake_computer(base.path());
        roots.npm_prefix = Some(base.path().join("npm-prefix"));
        put_file(base.path(), "npm-prefix/bin/qwen");
        put_file(base.path(), "npm-prefix/auggie.cmd");
        assert_eq!(
            detect_presence(None, None, &roots),
            vec![
                presence(QWEN_CODE, true, false),
                presence(AUGMENT, true, false)
            ]
        );
    }

    #[test]
    fn the_start_search_path_keeps_path_first_and_adds_the_installer_folders() {
        let base = tempfile::tempdir().unwrap();
        let roots = fake_computer(base.path());
        let first = put_folder(base.path(), "first");
        let path = path_of(&[first.as_path()]);
        let search = command_search_path(GEMINI_CLI, Some(&path), &roots).unwrap();
        let folders: Vec<PathBuf> = std::env::split_paths(&search).collect();
        assert_eq!(folders.first(), Some(&first));
        assert!(folders.contains(&base.path().join("Roaming").join("npm")));
        assert!(folders.contains(&under(base.path(), "home/.local/bin")));
        let qwen = command_search_path(QWEN_CODE, None, &roots).unwrap();
        assert!(std::env::split_paths(&qwen)
            .any(|folder| folder == under(base.path(), "Local/qwen-code/bin")));
    }

    /// Detection and the start button agree: an official Gemini CLI that
    /// detection finds in npm's folder, off PATH, is the one that starts.
    #[test]
    fn a_gemini_cli_found_off_path_is_the_one_that_starts() {
        let base = tempfile::tempdir().unwrap();
        let roots = fake_computer(base.path());
        let package = put_folder(base.path(), "Roaming/npm/node_modules/@google/gemini-cli");
        fs::write(
            package.join("package.json"),
            br#"{"name":"@google/gemini-cli"}"#,
        )
        .unwrap();
        let command = if cfg!(windows) {
            put_file(base.path(), "Roaming/npm/gemini.cmd")
        } else {
            put_file(base.path(), "Roaming/npm/gemini")
        };
        let elsewhere = put_folder(base.path(), "elsewhere");
        let path = path_of(&[elsewhere.as_path()]);
        let pathext = Some(OsStr::new(".EXE;.CMD"));
        assert_eq!(
            detect_presence(Some(&path), pathext, &roots),
            vec![presence(GEMINI_CLI, true, false)]
        );
        assert!(crate::agent_launch::find_gemini_executable(Some(&path), pathext).is_none());
        let search = command_search_path(GEMINI_CLI, Some(&path), &roots);
        assert_eq!(
            crate::agent_launch::find_gemini_executable(search.as_deref(), pathext),
            Some(command)
        );
    }
}
