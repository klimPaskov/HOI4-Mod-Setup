//! Programs Setup installs by itself when this computer has none it can use.
//!
//! Windows: the official installers of Git and Python, pinned by version, size
//! and SHA-256. The publisher's signature is checked before the start, and
//! both install for the current user. winget is not used: it can be missing or
//! broken, and one way for every computer is the way that is tested.
//! macOS: Apple's Command Line Tools, which hold Git and Python. Apple's own
//! window asks for them.
//! Linux: the package manager, started through pkexec, whose own window asks
//! for the password. Setup never sees it.
//!
//! What exists already is never changed. A Python that Setup cannot use stays
//! where it is, and the right one goes beside it.

use crate::models::Platform;
use crate::AppError;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tool {
    Git,
    Python,
    Node,
}

/// What Setup installs, for the review page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Offer {
    pub name: String,
    /// Why the mod needs it, in one sentence.
    pub reason: &'static str,
    pub source: &'static str,
    /// Who is asked for what while it installs, or that nobody is asked.
    pub permission: &'static str,
}

struct WindowsInstaller {
    name: &'static str,
    source: &'static str,
    url: &'static str,
    size: u64,
    sha256: &'static str,
    publisher: &'static str,
    arguments: &'static [&'static str],
    /// The argument that names the folder, and the folder under %LOCALAPPDATA%.
    /// These are the installers' own defaults, said out loud because Setup looks there afterwards.
    folder: (&'static str, &'static str),
}

const WINDOWS_GIT: WindowsInstaller = WindowsInstaller {
    name: "Git 2.56.1",
    source: "gitforwindows.org",
    url: "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/Git-2.56.1.2-64-bit.exe",
    size: 75_244_576,
    sha256: "4666c08263a3d9e2b2631cc27a4b4b4fac67ce9815470b8fe10219dc09bd8b1f",
    publisher: "Johannes Schindelin",
    arguments: &[
        "/VERYSILENT",
        "/SUPPRESSMSGBOXES",
        "/NORESTART",
        "/NOCANCEL",
        "/SP-",
        "/CURRENTUSER",
    ],
    folder: ("/DIR=", "Programs\\Git"),
};

/// 3.13.17 is the last 3.13 with an installer on python.org.
const WINDOWS_PYTHON: WindowsInstaller = WindowsInstaller {
    name: "Python 3.13.17",
    source: "python.org",
    url: "https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe",
    size: 29_941_280,
    sha256: "5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190",
    publisher: "Python Software Foundation",
    arguments: &[
        "/quiet",
        "InstallAllUsers=0",
        "PrependPath=1",
        "Include_launcher=1",
        "InstallLauncherAllUsers=0",
        "Include_test=0",
        "Shortcuts=0",
    ],
    folder: ("TargetDir=", "Programs\\Python\\Python313"),
};

/// The official Node.js that goes beside one Setup cannot use. The same build
/// the kit's bootstrap installs when there is none at all.
const WINDOWS_NODE_NAME: &str = "Node.js 24.22.0";
const WINDOWS_NODE_URL: &str = "https://nodejs.org/dist/v24.22.0/node-v24.22.0-win-x64.zip";
const WINDOWS_NODE_SHA256: &str =
    "f9683a19877e12a9b167305c8db71040d812876359de21f0d2e97c3f321f80c3";
const WINDOWS_NODE_MAX_BYTES: u64 = 80 * 1024 * 1024;

/// Where it goes. HOI4 Agent Tools is registered with this full path, so the
/// PATH and the user's own Node.js stay as they are.
pub fn windows_node_folder() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Programs\\nodejs"))
}

const INSTALLER_TIMEOUT: Duration = Duration::from_secs(20 * 60);
/// Apple's download takes long on a slow connection.
const APPLE_TIMEOUT: Duration = Duration::from_secs(60 * 60);

/// NodeSource's signing key, shipped with the app, so that the package manager
/// checks every Node.js package against it.
const NODESOURCE_KEY: &str = include_str!("../resources/nodesource.asc");

fn windows_installer(tool: Tool) -> Option<&'static WindowsInstaller> {
    match tool {
        Tool::Git => Some(&WINDOWS_GIT),
        Tool::Python => Some(&WINDOWS_PYTHON),
        // An archive, not an installer: `install_windows_node`.
        Tool::Node => None,
    }
}

/// The package managers whose package names are known here.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PackageManager {
    Apt,
    Dnf,
    Pacman,
    Zypper,
}

impl PackageManager {
    fn detect() -> Option<Self> {
        [
            ("/usr/bin/apt-get", Self::Apt),
            ("/usr/bin/dnf", Self::Dnf),
            ("/usr/bin/pacman", Self::Pacman),
            ("/usr/bin/zypper", Self::Zypper),
        ]
        .into_iter()
        .find_map(|(path, manager)| Path::new(path).is_file().then_some(manager))
    }

    fn command(self, tool: Tool) -> String {
        let package = match (tool, self) {
            (Tool::Git, _) => "git",
            (Tool::Python, Self::Pacman) => "python",
            (Tool::Python, _) => "python3",
            (Tool::Node, _) => "nodejs",
        };
        match self {
            Self::Apt => format!("sudo apt-get install -y {package}"),
            Self::Dnf => format!("sudo dnf install -y {package}"),
            Self::Pacman => format!("sudo pacman -S --needed {package}"),
            Self::Zypper => format!("sudo zypper install {package}"),
        }
    }

    /// The commands that install the tools, or `None` when this manager has no
    /// package for one of them. Every word is fixed here.
    fn script(self, tools: &[Tool]) -> Option<String> {
        let node = tools.contains(&Tool::Node);
        if node && self != Self::Apt {
            return None;
        }
        let packages = tools
            .iter()
            .map(|tool| match (tool, self) {
                (Tool::Git, _) => "git",
                (Tool::Python, Self::Pacman) => "python",
                (Tool::Python, _) => "python3",
                (Tool::Node, _) => "nodejs",
            })
            .collect::<Vec<_>>()
            .join(" ");
        Some(match self {
            Self::Apt => {
                let nodesource = if node {
                    format!(
                        "install -d -m 0755 /etc/apt/keyrings\ncat > /etc/apt/keyrings/nodesource.asc <<'KEY'\n{}\nKEY\nchmod 0644 /etc/apt/keyrings/nodesource.asc\necho 'deb [signed-by=/etc/apt/keyrings/nodesource.asc] https://deb.nodesource.com/node_24.x nodistro main' > /etc/apt/sources.list.d/nodesource.list\nprintf 'Package: nodejs\\nPin: origin deb.nodesource.com\\nPin-Priority: 600\\n' > /etc/apt/preferences.d/nodesource\n",
                        NODESOURCE_KEY.trim()
                    )
                } else {
                    String::new()
                };
                format!("set -e\nexport DEBIAN_FRONTEND=noninteractive\n{nodesource}apt-get update || true\napt-get install -y {packages}\n")
            }
            Self::Dnf => format!("dnf install -y {packages}\n"),
            Self::Pacman => format!("pacman -S --needed --noconfirm {packages}\n"),
            Self::Zypper => format!("zypper --non-interactive install {packages}\n"),
        })
    }
}

const PKEXEC: &str = "/usr/bin/pkexec";

fn reason(tool: Tool) -> &'static str {
    match tool {
        Tool::Git => "It keeps the history of your mod, so changes can be undone.",
        Tool::Python => "HOI4 Agent Tools is set up with it.",
        Tool::Node => "HOI4 Agent Tools runs on it.",
    }
}

/// What Setup can install here for a missing tool, or `None` when the user has
/// to do it.
pub fn offer(tool: Tool) -> Option<Offer> {
    match Platform::current() {
        Platform::Windows if tool == Tool::Node => windows_node_folder()
            .filter(|folder| std::fs::symlink_metadata(folder).is_err())
            .map(|_| Offer {
                name: WINDOWS_NODE_NAME.into(),
                reason: reason(tool),
                source: "nodejs.org",
                permission: "Only for your Windows user. The Node.js you have stays as it is.",
            }),
        Platform::Windows => windows_installer(tool).map(|installer| Offer {
            name: installer.name.into(),
            reason: reason(tool),
            source: installer.source,
            permission: "Only for your Windows user, without administrator rights.",
        }),
        Platform::Macos if tool != Tool::Node => Some(Offer {
            name: if tool == Tool::Git { "Git" } else { "Python" }.into(),
            reason: reason(tool),
            source: "Apple's Command Line Tools",
            permission: "Apple's own window opens. Choose Install there.",
        }),
        Platform::Linux => {
            let manager = PackageManager::detect()?;
            manager.script(&[tool])?;
            Path::new(PKEXEC).is_file().then_some(())?;
            Some(Offer {
                name: match tool {
                    Tool::Git => "Git",
                    Tool::Python => "Python",
                    Tool::Node => "Node.js 24",
                }
                .into(),
                reason: reason(tool),
                source: if tool == Tool::Node {
                    "NodeSource"
                } else {
                    "your system's packages"
                },
                permission: "Your system asks for your password.",
            })
        }
        _ => None,
    }
}

/// The command a user can run in a terminal instead, on Linux.
pub fn manual_command(tool: Tool) -> Option<String> {
    if Platform::current() != Platform::Linux || tool == Tool::Node {
        return None;
    }
    PackageManager::detect().map(|manager| manager.command(tool))
}

/// Install the tools. Nothing in a mod is touched. `report` gets one line for
/// each thing that happens.
pub fn install(tools: &[Tool], report: &dyn Fn(String)) -> Result<(), AppError> {
    if tools.is_empty() {
        return Ok(());
    }
    match Platform::current() {
        Platform::Windows => {
            for tool in tools {
                match windows_installer(*tool) {
                    Some(installer) => install_windows(installer, report)?,
                    None => install_windows_node(report)?,
                }
            }
            join_windows_path(tools.contains(&Tool::Python));
            Ok(())
        }
        Platform::Macos => install_apple_tools(report),
        Platform::Linux => install_packages(tools, report),
        _ => Err(AppError::UnsupportedPlatform(
            "Setup cannot install programs on this system".into(),
        )),
    }
}

fn install_windows(installer: &WindowsInstaller, report: &dyn Fn(String)) -> Result<(), AppError> {
    report(format!(
        "Downloading {} ({} MB)",
        installer.name,
        installer.size / 1_000_000
    ));
    let bytes = download(installer.url, Some(installer.size), installer.size)?;
    if crate::security::sha256_bytes(&bytes) != installer.sha256 {
        return Err(AppError::Source(format!(
            "the download of {} is not the expected file",
            installer.name
        )));
    }
    let folder = tempfile::Builder::new()
        .prefix("hoi4-setup-program-")
        .tempdir()?;
    // The full path without short names and links, in the usual form: an
    // installer that starts itself again may not understand the verbatim one.
    let file = PathBuf::from(crate::paths::user_facing_path(&std::fs::canonicalize(
        folder.path(),
    )?))
    .join("installer.exe");
    std::fs::write(&file, &bytes)?;
    drop(bytes);
    if crate::process::verified_executable_sha256(&file, installer.publisher)? != installer.sha256 {
        return Err(AppError::Process(format!(
            "the installer of {} changed before its start",
            installer.name
        )));
    }
    report(format!("Installing {}", installer.name));
    let mut command = Command::new(&file);
    command.args(installer.arguments);
    let (argument, folder) = installer.folder;
    let local = std::env::var_os("LOCALAPPDATA")
        .ok_or_else(|| AppError::Process("Windows names no folder for programs".into()))?;
    let mut target = std::ffi::OsString::from(argument);
    target.push(PathBuf::from(local).join(folder));
    command.arg(target);
    let code = run(command, INSTALLER_TIMEOUT)?;
    // 3010 and 1641: installed, Windows wants a restart for something else.
    if matches!(code, Some(0 | 3010 | 1641)) {
        return Ok(());
    }
    Err(AppError::Process(match code {
        Some(1602 | 2 | 5) => format!("the installation of {} was cancelled", installer.name),
        Some(code) => format!("the installer of {} ended with code {code}", installer.name),
        None => format!("the installer of {} did not finish", installer.name),
    }))
}

fn install_windows_node(report: &dyn Fn(String)) -> Result<(), AppError> {
    let folder = windows_node_folder()
        .ok_or_else(|| AppError::Process("Windows names no folder for programs".into()))?;
    let parent = folder
        .parent()
        .ok_or_else(|| AppError::Process("Windows names no folder for programs".into()))?;
    report(format!("Downloading {WINDOWS_NODE_NAME}"));
    let bytes = download(WINDOWS_NODE_URL, None, WINDOWS_NODE_MAX_BYTES)?;
    if crate::security::sha256_bytes(&bytes) != WINDOWS_NODE_SHA256 {
        return Err(AppError::Source(format!(
            "the download of {WINDOWS_NODE_NAME} is not the expected file"
        )));
    }
    report(format!("Installing {WINDOWS_NODE_NAME}"));
    std::fs::create_dir_all(parent)?;
    // Beside the target, so that the finished folder appears in one step.
    let staging = tempfile::Builder::new()
        .prefix("hoi4-setup-node-")
        .tempdir_in(parent)?;
    let ready = staging.path().join("nodejs");
    unpack_single_folder(&bytes, &ready)?;
    let node = std::fs::canonicalize(&ready)?.join("node.exe");
    crate::process::validate_executable_publisher(&node, "OpenJS Foundation")?;
    std::fs::rename(&ready, &folder)?;
    Ok(())
}

/// Unpack an archive that holds one top folder, without that folder. The reader
/// refuses links and unsafe names.
fn unpack_single_folder(bytes: &[u8], target: &Path) -> Result<(), AppError> {
    for file in crate::release_install::extract_all_zip(bytes)? {
        let inside = file
            .archive_path
            .split_once('/')
            .map(|(_, inside)| inside)
            .filter(|inside| !inside.is_empty())
            .ok_or_else(|| AppError::Source("the archive has another layout".into()))?;
        let path = target.join(inside);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&path, &file.bytes)?;
    }
    Ok(())
}

/// Only the hosts of the pinned files, and GitHub's storage behind them.
fn redirect_allowed(url: &reqwest::Url, previous: usize) -> bool {
    crate::release_install::release_redirect_allowed(url, previous)
        || (previous < 4
            && url.scheme() == "https"
            && url.port().is_none()
            && matches!(url.host_str(), Some("www.python.org" | "nodejs.org")))
}

fn download(url: &str, size: Option<u64>, limit: u64) -> Result<Vec<u8>, AppError> {
    use std::io::Read;
    let failed = |_: reqwest::Error| {
        AppError::Source("the download did not work, check your internet connection".into())
    };
    let response = reqwest::blocking::Client::builder()
        .user_agent("HOI4-Mod-Setup/0.1")
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(20 * 60))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if redirect_allowed(attempt.url(), attempt.previous().len()) {
                attempt.follow()
            } else {
                attempt.error("the download left the allowed hosts")
            }
        }))
        .build()
        .map_err(failed)?
        .get(url)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(failed)?;
    let mut bytes = Vec::new();
    response
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| AppError::Source("the download was cut off".into()))?;
    let length = bytes.len() as u64;
    if length > limit || size.is_some_and(|size| length != size) {
        return Err(AppError::Source(
            "the download ended early or has another size".into(),
        ));
    }
    Ok(bytes)
}

/// Start a program without a window and wait for it. `None` when it ran out of
/// time and was stopped.
fn run(mut command: Command, timeout: Duration) -> Result<Option<i32>, AppError> {
    command.stdout(Stdio::null()).stderr(Stdio::null());
    run_to_end(command, timeout)
}

/// The end of what a program wrote, short enough for the diagnostics.
fn last_words(said: &mut std::fs::File) -> String {
    use std::io::{Read, Seek, SeekFrom};
    let mut bytes = Vec::new();
    let length = said.metadata().map_or(0, |metadata| metadata.len());
    let _ = said.seek(SeekFrom::Start(length.saturating_sub(1500)));
    let _ = said.read_to_end(&mut bytes);
    String::from_utf8_lossy(&bytes).trim().to_owned()
}

fn run_to_end(mut command: Command, timeout: Duration) -> Result<Option<i32>, AppError> {
    crate::process::configure_child_no_console_window(&mut command);
    let mut child = command.stdin(Stdio::null()).spawn()?;
    let started = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(Some(status.code().unwrap_or(-1)));
        }
        if started.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Ok(None);
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// The folders of Git for Windows: for one user, then for the computer.
pub fn windows_git_folders() -> Vec<PathBuf> {
    [
        ("LOCALAPPDATA", "Programs/Git/cmd"),
        ("ProgramFiles", "Git/cmd"),
        ("ProgramW6432", "Git/cmd"),
    ]
    .into_iter()
    .filter_map(|(variable, folder)| Some(PathBuf::from(std::env::var_os(variable)?).join(folder)))
    .filter(|folder| folder.join("git.exe").is_file())
    .collect()
}

/// An installer changes PATH for programs that start later. This process, and
/// a coding client it starts, get the new folders here.
fn join_windows_path(python: bool) {
    let mut folders = windows_git_folders();
    if let Some(local) = std::env::var_os("LOCALAPPDATA").filter(|_| python) {
        let folder = PathBuf::from(local).join(WINDOWS_PYTHON.folder.1);
        folders.push(folder.join("Scripts"));
        folders.push(folder);
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    let known = std::env::split_paths(&path).collect::<Vec<_>>();
    folders.retain(|folder| !known.contains(folder));
    if let Ok(joined) = std::env::join_paths(folders.into_iter().chain(known)) {
        std::env::set_var("PATH", joined);
    }
}

const APPLE_FOLDER: &str = "/Library/Developer/CommandLineTools";

/// Whether the developer folder macOS uses holds a real Git. `/usr/bin/git`
/// exists on every Mac, but without the tools it only opens Apple's window.
pub fn apple_tools_ready() -> bool {
    let selected = Command::new("/usr/bin/xcode-select")
        .arg("-p")
        .stdin(Stdio::null())
        .output()
        .ok()
        .filter(|output| output.status.success())
        .map(|output| PathBuf::from(String::from_utf8_lossy(&output.stdout).trim().to_owned()));
    selected.is_some_and(|folder| folder.join("usr/bin/git").is_file())
}

fn install_apple_tools(report: &dyn Fn(String)) -> Result<(), AppError> {
    report("Apple's window is open. Choose Install there".into());
    let mut request = Command::new("/usr/bin/xcode-select");
    request.arg("--install");
    run(request, Duration::from_secs(60))?;
    let started = Instant::now();
    let mut window_seen = Instant::now();
    loop {
        if Path::new(APPLE_FOLDER).join("usr/bin/git").is_file() && apple_tools_ready() {
            return Ok(());
        }
        let mut window = Command::new("/usr/bin/pgrep");
        window.args(["-f", "Install Command Line Developer Tools"]);
        if run(window, Duration::from_secs(10))? == Some(0) {
            window_seen = Instant::now();
        }
        if window_seen.elapsed() > Duration::from_secs(60) {
            return Err(AppError::Process(
                "Apple's window was closed before its tools were installed".into(),
            ));
        }
        if started.elapsed() > APPLE_TIMEOUT {
            return Err(AppError::Process(
                "Apple's tools were not installed within an hour".into(),
            ));
        }
        std::thread::sleep(Duration::from_secs(3));
    }
}

fn install_packages(tools: &[Tool], report: &dyn Fn(String)) -> Result<(), AppError> {
    let script = PackageManager::detect()
        .and_then(|manager| manager.script(tools))
        .ok_or_else(|| {
            AppError::UnsupportedPlatform("no known package manager has these programs".into())
        })?;
    report("Your system asks for your password, then it installs the programs".into());
    // What the package manager says goes to a file, so that the diagnostics can
    // name the reason. A pipe that nobody empties would stop it.
    let mut said = tempfile::tempfile()?;
    let mut command = Command::new(PKEXEC);
    command
        .args(["/bin/sh", "-c", &script])
        .stdout(said.try_clone()?)
        .stderr(said.try_clone()?);
    let ended = run_to_end(command, INSTALLER_TIMEOUT)?;
    if ended != Some(0) {
        crate::paths::record_diagnostic("programs", &last_words(&mut said));
    }
    match ended {
        Some(0) => Ok(()),
        // pkexec: 126 when the window was closed, 127 when no right was given.
        Some(126 | 127) => Err(AppError::Process(
            "your system did not give permission to install programs".into(),
        )),
        code => Err(AppError::Process(format!(
            "your system's package manager could not install the programs (code {})",
            code.unwrap_or(-1)
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_windows_installers_are_pinned_official_files() {
        for (tool, host) in [(Tool::Git, "github.com"), (Tool::Python, "www.python.org")] {
            let installer = windows_installer(tool).unwrap();
            let url = reqwest::Url::parse(installer.url).unwrap();
            assert_eq!(url.host_str(), Some(host));
            assert!(redirect_allowed(&url, 0));
            assert_eq!(installer.sha256.len(), 64);
        }
        assert!(windows_installer(Tool::Node).is_none());
        for url in [
            "https://python.org.example/a.exe",
            "http://www.python.org/a.exe",
        ] {
            assert!(!redirect_allowed(&reqwest::Url::parse(url).unwrap(), 0));
        }
    }

    #[test]
    fn an_archive_is_unpacked_without_its_top_folder() {
        use hoi4_setup_core::zip::{write_zip, ZipEntry};
        let archive = |path: &str| {
            write_zip(&[ZipEntry {
                path: path.into(),
                bytes: b"node".to_vec(),
            }])
            .unwrap()
        };
        let folder = tempfile::tempdir().unwrap();
        let target = folder.path().join("nodejs");
        unpack_single_folder(&archive("node-v24/bin/node.exe"), &target).unwrap();
        assert_eq!(std::fs::read(target.join("bin/node.exe")).unwrap(), b"node");
        assert!(unpack_single_folder(&archive("top-level.exe"), &target).is_err());
    }

    #[test]
    fn each_package_manager_gets_its_own_names() {
        use PackageManager::*;
        let both = [Tool::Git, Tool::Python];
        assert!(Apt
            .script(&both)
            .unwrap()
            .ends_with("apt-get install -y git python3\n"));
        assert_eq!(
            Pacman.script(&both).unwrap(),
            "pacman -S --needed --noconfirm git python\n"
        );
        assert!(!Apt.script(&both).unwrap().contains("nodesource"));
        let node = Apt.script(&[Tool::Node]).unwrap();
        assert!(node.contains("BEGIN PGP PUBLIC KEY BLOCK") && node.contains("node_24.x"));
        for manager in [Dnf, Pacman, Zypper] {
            assert!(manager.script(&[Tool::Node]).is_none());
        }
    }

    /// Runs only where a test machine asks for it: it installs real programs.
    #[test]
    #[ignore = "installs Git and Python on this computer: only on a disposable machine"]
    fn a_clean_computer_gets_git_and_python() {
        if std::env::var("GITHUB_ACTIONS").is_err() {
            return;
        }
        install(&[Tool::Git, Tool::Python], &|line| eprintln!("{line}")).unwrap();
        crate::git::find_git_executable().unwrap();
    }
}
