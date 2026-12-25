//! The optional, experimental HOI4 Engine Accelerator component.
//!
//! The accelerator is a separate MIT project that makes the game simulate
//! faster for testing. Setup downloads one pinned release, keeps it in a
//! per-user folder and, while it is switched on, places the files that the
//! release names beside `hoi4.exe` ([`crate::game_files`]). Setup never runs
//! anything from the archive and starts no process.
//!
//! The pin holds a version and the SHA-256 of the release zip per platform. A
//! platform with no pin is "not available yet". Adding the Windows pin is the
//! one line in [`PINS`].

use crate::game_files::{self, GameBuild, GameCheck, InGame};
use crate::release_install::{extract_all_zip, ReleaseDownloader};
use crate::safe_fs::RootedDir;
use crate::AppError;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

pub const RELEASE_REPOSITORY: &str = "hoopsmc/hoi4-engine-accelerator";
pub const SOURCE_URL: &str = "https://github.com/hoopsmc/hoi4-engine-accelerator";
pub const LICENSE_URL: &str =
    "https://github.com/hoopsmc/hoi4-engine-accelerator/blob/main/LICENSE";
/// The folder under `%LOCALAPPDATA%` that holds every installed version.
pub const INSTALL_ROOT_NAME: &str = "hoi4-engine-accelerator";
pub const CURRENT_FILE: &str = "current.json";
pub const MANIFEST_FILE: &str = "accelerator.json";
/// The platform key of the only build that exists.
pub const WINDOWS_X64: &str = "windows-x64";
/// A release zip larger than this is refused.
pub const MAX_ZIP_BYTES: u64 = 64 * 1024 * 1024;
/// Files a release must carry.
const REQUIRED_FILES: [&str; 3] = [LOADER, "LICENSE", "NOTICE"];
/// The library that the game loads from its own folder.
const LOADER: &str = "version.dll";
const MAX_FILES: usize = 256;

/// One pinned release for one platform.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AcceleratorPin {
    pub platform: &'static str,
    pub version: &'static str,
    /// SHA-256 of the release zip, 64 lowercase hex digits.
    pub zip_sha256: &'static str,
    /// Name and SHA-256 of every `hoi4.exe` it works with, as in the release's manifest.
    pub game_builds: &'static [(&'static str, &'static str)],
}

impl AcceleratorPin {
    pub(crate) fn builds(&self) -> Vec<GameBuild> {
        let build = |&(name, sha256): &(&str, &str)| GameBuild {
            name: name.into(),
            sha256: sha256.into(),
        };
        self.game_builds.iter().map(build).collect()
    }
}

/// The verified releases. Empty until a release exists and has been checked.
pub const PINS: &[AcceleratorPin] = &[];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AcceleratorStatus {
    /// The component can be chosen on this system.
    pub available: bool,
    /// "Not available yet for Windows", or empty when available.
    pub reason: String,
    pub version: Option<String>,
    /// The version installed on this computer, if any.
    pub installed_version: Option<String>,
    /// Its files are in the game folder.
    pub in_game: bool,
    /// Switched on, but a file in the game folder is gone or changed.
    pub needs_repair: bool,
    /// The installed game against what this release is made for.
    pub game: Option<GameCheck>,
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError::Source(format!("engine accelerator: {}", message.into()))
}

pub fn valid_version(value: &str) -> bool {
    let parts = value.split('.').collect::<Vec<_>>();
    parts.len() == 3
        && parts.iter().all(|part| {
            !part.is_empty()
                && part.len() <= 6
                && part.bytes().all(|byte| byte.is_ascii_digit())
                && (part.len() == 1 || !part.starts_with('0'))
        })
}

fn is_hex(value: &str, length: usize) -> bool {
    value.len() == length
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

/// A pin is usable only with a plain version, a known platform and a full hash.
pub fn validate_pin(pin: &AcceleratorPin) -> Result<(), AppError> {
    if pin.platform != WINDOWS_X64 {
        return Err(invalid(format!("unknown platform {:?}", pin.platform)));
    }
    if !valid_version(pin.version) {
        return Err(invalid("the pinned version is not major.minor.patch"));
    }
    if !is_hex(pin.zip_sha256, 64) {
        return Err(invalid("the pinned SHA-256 is not 64 lowercase hex digits"));
    }
    if !game_files::valid_builds(pin.game_builds.iter().copied()) {
        return Err(invalid("the pin does not name the game it works with"));
    }
    Ok(())
}

/// The platform key of a host, or `None` where no build exists.
pub fn host_platform(os: &str, arch: &str) -> Option<&'static str> {
    match (os, arch) {
        ("windows", "x86_64") => Some(WINDOWS_X64),
        _ => None,
    }
}

fn system_name(os: &str) -> &'static str {
    match os {
        "windows" => "Windows",
        "macos" => "macOS",
        "linux" => "Linux",
        _ => "this system",
    }
}

/// What the entry shows. Unpinned, or pinned for another platform, means not
/// available.
pub fn status_for(pins: &[AcceleratorPin], os: &str, arch: &str) -> AcceleratorStatus {
    let pin = host_platform(os, arch).and_then(|platform| {
        pins.iter()
            .find(|pin| pin.platform == platform && validate_pin(pin).is_ok())
    });
    match pin {
        Some(pin) => AcceleratorStatus {
            available: true,
            reason: String::new(),
            version: Some(pin.version.to_owned()),
            installed_version: None,
            in_game: false,
            needs_repair: false,
            game: None,
        },
        None => AcceleratorStatus {
            available: false,
            reason: format!("Not available yet for {}", system_name(os)),
            version: None,
            installed_version: None,
            in_game: false,
            needs_repair: false,
            game: None,
        },
    }
}

pub fn pin_for(pins: &[AcceleratorPin], os: &str, arch: &str) -> Option<AcceleratorPin> {
    let platform = host_platform(os, arch)?;
    pins.iter()
        .find(|pin| pin.platform == platform && validate_pin(pin).is_ok())
        .copied()
}

pub fn asset_name(pin: &AcceleratorPin) -> String {
    format!(
        "hoi4-engine-accelerator-{}-{}.zip",
        pin.version, pin.platform
    )
}

pub fn download_url(pin: &AcceleratorPin) -> String {
    format!(
        "https://github.com/{RELEASE_REPOSITORY}/releases/download/v{}/{}",
        pin.version,
        asset_name(pin)
    )
}

fn sha256_hex(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

#[derive(Debug, Deserialize)]
struct Manifest {
    name: String,
    version: String,
    platform: String,
    commit: String,
    game_builds: Vec<GameBuild>,
    files: Vec<ManifestFile>,
    /// The files of the zip that belong beside `hoi4.exe`.
    #[serde(default)]
    game_files: Vec<String>,
    /// What the plugin writes there by itself, so that switching off removes it.
    #[serde(default)]
    written_files: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct ManifestFile {
    path: String,
    sha256: String,
}

/// A manifest path: relative, forward slashes, no traversal, no drive.
fn safe_manifest_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 512
        && !path.starts_with('/')
        && !path.contains('\\')
        && !path.contains('\0')
        && path.chars().nth(1).is_none_or(|c| c != ':')
        && path
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}

/// A release that passed every check, ready to write.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedRelease {
    pub version: String,
    pub files: Vec<(String, Vec<u8>)>,
}

/// What a release zip of one of our native components looks like.
pub(crate) struct ReleaseShape {
    /// Starts every error message.
    pub label: &'static str,
    pub project: &'static str,
    pub manifest: &'static str,
    pub required: &'static [&'static str],
}

const SHAPE: ReleaseShape = ReleaseShape {
    label: "engine accelerator",
    project: "hoi4-engine-accelerator",
    manifest: MANIFEST_FILE,
    required: &REQUIRED_FILES,
};

/// Check a downloaded zip against the pin and open it. Nothing is written.
pub fn verify_release(zip: &[u8], pin: &AcceleratorPin) -> Result<VerifiedRelease, AppError> {
    verify_release_of(zip, pin, &SHAPE)
}

pub(crate) fn verify_release_of(
    zip: &[u8],
    pin: &AcceleratorPin,
    shape: &ReleaseShape,
) -> Result<VerifiedRelease, AppError> {
    let invalid = |message: String| AppError::Source(format!("{}: {message}", shape.label));
    let manifest_file = shape.manifest;
    validate_pin(pin)?;
    if zip.len() as u64 > MAX_ZIP_BYTES {
        return Err(invalid("the release is larger than allowed".into()));
    }
    if sha256_hex(zip) != pin.zip_sha256 {
        return Err(invalid(
            "the download does not match the pinned SHA-256".into(),
        ));
    }
    let extracted = extract_all_zip(zip)?;
    if extracted.len() > MAX_FILES {
        return Err(invalid("the release holds too many files".into()));
    }
    let mut found: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut lowered = BTreeSet::new();
    for file in extracted {
        if !safe_manifest_path(&file.archive_path) {
            return Err(invalid(format!("unsafe file name {:?}", file.archive_path)));
        }
        if !lowered.insert(file.archive_path.to_lowercase()) {
            return Err(invalid(format!("{} appears twice", file.archive_path)));
        }
        found.insert(file.archive_path, file.bytes);
    }
    let manifest_bytes = found
        .remove(manifest_file)
        .ok_or_else(|| invalid(format!("{manifest_file} is missing")))?;
    let manifest: Manifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|error| invalid(format!("{manifest_file} is not valid: {error}")))?;
    if manifest.name != shape.project {
        return Err(invalid(format!("{manifest_file} names another project")));
    }
    if manifest.version != pin.version {
        return Err(invalid("the release version does not match the pin".into()));
    }
    if manifest.platform != pin.platform {
        return Err(invalid(
            "the release platform does not match the pin".into(),
        ));
    }
    if !is_hex(&manifest.commit, 40) {
        return Err(invalid("the release commit is not 40 hex digits".into()));
    }
    if manifest.game_builds != pin.builds() {
        return Err(invalid(
            "the release is made for another game than the pin says".into(),
        ));
    }
    let mut listed = BTreeSet::new();
    for entry in &manifest.files {
        if !safe_manifest_path(&entry.path) || entry.path == manifest_file {
            return Err(invalid(format!("unsafe listed path {:?}", entry.path)));
        }
        if !is_hex(&entry.sha256, 64) {
            return Err(invalid(format!("{} has no valid SHA-256", entry.path)));
        }
        if !listed.insert(entry.path.as_str()) {
            return Err(invalid(format!("{} is listed twice", entry.path)));
        }
        let bytes = found
            .get(&entry.path)
            .ok_or_else(|| invalid(format!("{} is listed but missing", entry.path)))?;
        if sha256_hex(bytes) != entry.sha256 {
            return Err(invalid(format!(
                "{} does not match {manifest_file}",
                entry.path
            )));
        }
    }
    if let Some(extra) = found.keys().find(|name| !listed.contains(name.as_str())) {
        return Err(invalid(format!("{extra} is in the zip but not listed")));
    }
    for required in shape.required {
        if !listed.contains(required) {
            return Err(invalid(format!("{required} is missing from the release")));
        }
    }
    let mut files = found.into_iter().collect::<Vec<_>>();
    files.push((manifest_file.to_owned(), manifest_bytes));
    Ok(VerifiedRelease {
        version: pin.version.to_owned(),
        files,
    })
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
struct CurrentFile {
    version: String,
    path: String,
}

pub fn install_root(local_app_data: &Path) -> PathBuf {
    local_app_data.join(INSTALL_ROOT_NAME)
}

fn current_file(local_app_data: &Path) -> Result<Option<CurrentFile>, AppError> {
    let root = install_root(local_app_data);
    if !root.is_dir() {
        return Ok(None);
    }
    let directory = RootedDir::open_read(&root)?;
    if !directory.exists(CURRENT_FILE)? {
        return Ok(None);
    }
    let bytes = directory.read_file(CURRENT_FILE)?;
    Ok(serde_json::from_slice(&bytes).ok())
}

/// The installed version, or `None` when nothing (valid) is installed.
pub fn installed_version(local_app_data: &Path) -> Option<String> {
    let current = current_file(local_app_data).ok().flatten()?;
    valid_version(&current.version).then_some(current.version)
}

/// Download the pinned release, verify it and install it. On any failed check
/// nothing is installed. Runs nothing from the archive.
pub fn install(
    local_app_data: &Path,
    pin: &AcceleratorPin,
    downloader: &dyn ReleaseDownloader,
) -> Result<String, AppError> {
    validate_pin(pin)?;
    let zip = downloader.download(&download_url(pin), MAX_ZIP_BYTES)?;
    let release = verify_release(&zip, pin)?;
    drop(zip);
    game_set(&release.files)?;
    let previous = installed_version(local_app_data).filter(|old| *old != release.version);
    std::fs::create_dir_all(install_root(local_app_data)).map_err(AppError::Io)?;
    let root = RootedDir::open(&install_root(local_app_data))?;
    if root.exists(&release.version)? {
        // A reinstall replaces the old copy of the same version.
        root.remove_tree(&release.version)?;
    }
    let written = (|| -> Result<(), AppError> {
        let folder = root.create_dir(&release.version)?;
        for (path, bytes) in &release.files {
            let written = match path.rsplit_once('/') {
                Some((parent, leaf)) => folder
                    .ensure_dir(parent)?
                    .write_atomic_noreplace(leaf, bytes)?,
                None => folder.write_atomic_noreplace(path, bytes)?,
            };
            if !written {
                return Err(invalid(format!("{path} was written twice")));
            }
        }
        let current = CurrentFile {
            version: release.version.clone(),
            path: install_root(local_app_data)
                .join(&release.version)
                .to_string_lossy()
                .into_owned(),
        };
        let json = serde_json::to_vec_pretty(&current)
            .map_err(|error| invalid(format!("current.json: {error}")))?;
        root.write_atomic(CURRENT_FILE, &json)
    })();
    if let Err(error) = written {
        let _ = root.remove_tree(&release.version);
        return Err(error);
    }
    if let Some(old) = previous {
        if root.exists(&old)? {
            root.remove_tree(&old)?;
        }
    }
    Ok(release.version)
}

type GameSet = (Vec<(String, Vec<u8>)>, Manifest);

/// What the release puts beside the game, and what the plugin writes there.
fn game_set(files: &[(String, Vec<u8>)]) -> Result<GameSet, AppError> {
    let bytes_of = |name: &str| {
        files
            .iter()
            .find(|(path, _)| path == name)
            .map(|(_, bytes)| bytes)
            .ok_or_else(|| invalid(format!("{name} is missing from the release")))
    };
    let manifest: Manifest = serde_json::from_slice(bytes_of(MANIFEST_FILE)?)
        .map_err(|error| invalid(format!("{MANIFEST_FILE} is not valid: {error}")))?;
    if !manifest.game_files.iter().any(|name| name == LOADER) {
        return Err(invalid(format!(
            "{MANIFEST_FILE} does not name {LOADER} for the game folder"
        )));
    }
    game_files::check_names(
        manifest
            .game_files
            .iter()
            .chain(&manifest.written_files)
            .map(String::as_str),
    )?;
    let set = manifest
        .game_files
        .iter()
        .map(|name| Ok((name.clone(), bytes_of(name)?.clone())))
        .collect::<Result<Vec<_>, AppError>>()?;
    for (name, bytes) in &set {
        let listed = manifest.files.iter().find(|file| file.path == *name);
        if listed.is_none_or(|file| file.sha256 != sha256_hex(bytes)) {
            return Err(invalid(format!("{name} is damaged. Install it again")));
        }
    }
    Ok((set, manifest))
}

/// This copy of the accelerator is from its own script or from a hand, not from Setup.
fn another_copy(local_app_data: &Path, game_dir: &Path) -> bool {
    !game_files::is_ours(&install_root(local_app_data), game_dir, LOADER)
        && game_files::carries(game_dir, LOADER, &["hoi4_perf_accel"])
}

/// Setup never takes over a copy that somebody else put into the game.
pub fn refuse_another_copy(local_app_data: &Path, game_dir: &Path) -> Result<(), AppError> {
    if another_copy(local_app_data, game_dir) {
        return Err(invalid(
            "your game folder has another copy of it, from its own Install.cmd or copied by hand. Remove it with its Uninstall.cmd or delete version.dll and hoi4_perf_accel.ini in the game folder, then try again",
        ));
    }
    Ok(())
}

/// Put the installed release beside the game. Also the repair.
pub fn switch_on(local_app_data: &Path, game_dir: &Path) -> Result<(), AppError> {
    refuse_another_copy(local_app_data, game_dir)?;
    let version =
        installed_version(local_app_data).ok_or_else(|| invalid("it is not installed"))?;
    let root = install_root(local_app_data);
    let folder = RootedDir::open_read(&root)?.open_dir(&version)?;
    let manifest = folder.read_file(MANIFEST_FILE)?;
    let listed: Manifest = serde_json::from_slice(&manifest)
        .map_err(|error| invalid(format!("{MANIFEST_FILE} is not valid: {error}")))?;
    let mut files = vec![(MANIFEST_FILE.to_owned(), manifest)];
    for name in listed.game_files {
        // Checked before it is read: the name goes into a path.
        game_files::check_names([name.as_str()])?;
        let bytes = folder.read_file(&name)?;
        files.push((name, bytes));
    }
    let (set, manifest) = game_set(&files)?;
    let (written, builds) = (&manifest.written_files, &manifest.game_builds);
    game_files::put_in(&root, game_dir, &set, written, builds)
}

fn take_out(local_app_data: &Path, game_dir: Option<&Path>) -> Result<bool, AppError> {
    let root = install_root(local_app_data);
    if let Some(game_dir) = game_dir {
        game_files::follow_moved_game(&root, game_dir)?;
    }
    game_files::take_out(&root)
}

/// "Off" would be wrong while another copy still works in the game.
fn nothing_left(local_app_data: &Path, game_dir: Option<&Path>) -> Result<(), AppError> {
    if game_dir.is_some_and(|game_dir| another_copy(local_app_data, game_dir)) {
        return Err(invalid(
            "Setup took its part out, but another copy of it is still in your game folder. Remove it with its own Uninstall.cmd or delete version.dll there",
        ));
    }
    Ok(())
}

/// Take it out of the game folder. The download stays for the next time.
/// `game_dir` is where the game is now, when it was found.
pub fn switch_off(local_app_data: &Path, game_dir: Option<&Path>) -> Result<bool, AppError> {
    let was_in = take_out(local_app_data, game_dir)?;
    nothing_left(local_app_data, game_dir)?;
    Ok(was_in)
}

/// It is in the game, whoever put it there.
pub fn is_in(local_app_data: &Path, game_dir: &Path) -> bool {
    game_files::state(&install_root(local_app_data)) != InGame::Off
        || another_copy(local_app_data, game_dir)
}

/// What a removal did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RemoveOutcome {
    Removed,
    NothingInstalled,
}

/// Take it out of the game, then remove the installed folder and
/// `current.json`, and nothing else. The folder
/// that `current.json` names must be a direct child of the install root.
pub fn remove(local_app_data: &Path, game_dir: Option<&Path>) -> Result<RemoveOutcome, AppError> {
    let root_path = install_root(local_app_data);
    if !root_path.exists() {
        return Ok(RemoveOutcome::NothingInstalled);
    }
    let canonical_root = root_path.canonicalize().map_err(AppError::Io)?;
    let canonical_base = local_app_data.canonicalize().map_err(AppError::Io)?;
    if canonical_root.parent() != Some(canonical_base.as_path())
        || canonical_root.file_name().and_then(|name| name.to_str()) != Some(INSTALL_ROOT_NAME)
    {
        return Err(AppError::PathSecurity(
            "the accelerator folder resolves outside the user data folder".into(),
        ));
    }
    let root = RootedDir::open(&root_path)?;
    let Some(current) = current_file(local_app_data)? else {
        return Ok(RemoveOutcome::NothingInstalled);
    };
    let target = PathBuf::from(&current.path);
    let resolved = target.canonicalize();
    let name = match &resolved {
        Ok(resolved) if resolved.parent() == Some(canonical_root.as_path()) => resolved
            .file_name()
            .and_then(|name| name.to_str())
            .map(str::to_owned),
        _ => None,
    };
    let name = name
        .filter(|name| valid_version(name) && *name == current.version)
        .ok_or_else(|| {
            AppError::PathSecurity(
                "current.json names a folder outside the accelerator folder".into(),
            )
        })?;
    take_out(local_app_data, game_dir)?;
    root.remove_tree(&name)?;
    root.remove_file(CURRENT_FILE)?;
    drop(root);
    // The root goes only when empty.
    let _ = std::fs::remove_dir(&root_path);
    nothing_left(local_app_data, game_dir)?;
    Ok(RemoveOutcome::Removed)
}

/// The release in the game folder decides, else the one that would be installed.
pub(crate) fn check_game(folder: &Path, pin: Option<AcceleratorPin>) -> Option<GameCheck> {
    game_files::check_recorded_game(folder).or_else(|| {
        let builds = pin?.builds();
        game_files::check_game(&game_files::game_folder().ok()?, &builds)
    })
}

pub fn status(local_app_data: Option<&Path>) -> AcceleratorStatus {
    let mut status = status_for(PINS, std::env::consts::OS, std::env::consts::ARCH);
    status.installed_version = local_app_data.and_then(installed_version);
    if let Some(base) = local_app_data {
        let state = game_files::state(&install_root(base));
        status.in_game = state != InGame::Off;
        status.needs_repair = state == InGame::Damaged;
        let pin = pin_for(PINS, std::env::consts::OS, std::env::consts::ARCH);
        status.game = check_game(&install_root(base), pin);
    }
    status
}

/// The per-user data folder the accelerator lives in. Windows only.
pub fn local_app_data() -> Option<PathBuf> {
    if !cfg!(target_os = "windows") {
        return None;
    }
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
}

#[cfg(test)]
mod tests {
    use super::*;
    use hoi4_setup_core::zip::{write_zip, ZipEntry};
    use std::cell::RefCell;

    /// The SHA-256 of `b"game"`.
    const GAME: (&str, &str) = (
        "1.20.3.0.ffbb (02c5)",
        "6ca5cab77e702c787b4c14b3d3bf26bad43da606be6eed04ab0b9720120ae081",
    );
    const COMMIT: &str = "0123456789abcdef0123456789abcdef01234567";

    fn entry(path: &str, bytes: &[u8]) -> ZipEntry {
        ZipEntry {
            path: path.into(),
            bytes: bytes.to_vec(),
        }
    }

    fn manifest(version: &str, platform: &str, files: &[(&str, &[u8])]) -> Vec<u8> {
        let listed = files
            .iter()
            .map(|(path, bytes)| serde_json::json!({"path": path, "sha256": sha256_hex(bytes)}))
            .collect::<Vec<_>>();
        serde_json::to_vec(&serde_json::json!({
            "name": "hoi4-engine-accelerator", "version": version, "platform": platform,
            "commit": COMMIT, "files": listed,
            "game_builds": [{"name": GAME.0, "sha256": GAME.1}],
            "game_files": ["version.dll", "speed.ini"], "written_files": ["speed.log"]
        }))
        .unwrap()
    }

    fn base_files() -> Vec<(&'static str, &'static [u8])> {
        vec![
            ("version.dll", b"dll-bytes"),
            ("speed.ini", b"plugin"),
            ("LICENSE", b"MIT"),
            ("NOTICE", b"notice"),
        ]
    }

    fn zip_of(files: &[(&str, &[u8])], manifest_bytes: &[u8]) -> Vec<u8> {
        let mut entries = files.iter().map(|(p, b)| entry(p, b)).collect::<Vec<_>>();
        entries.push(entry(MANIFEST_FILE, manifest_bytes));
        write_zip(&entries).unwrap()
    }

    fn good_zip() -> Vec<u8> {
        let files = base_files();
        zip_of(&files, &manifest("0.1.0", WINDOWS_X64, &files))
    }

    fn pin_of(zip: &[u8]) -> AcceleratorPin {
        AcceleratorPin {
            platform: WINDOWS_X64,
            version: "0.1.0",
            zip_sha256: Box::leak(sha256_hex(zip).into_boxed_str()),
            game_builds: &[GAME],
        }
    }

    struct Fake {
        bytes: Vec<u8>,
        urls: RefCell<Vec<String>>,
    }

    impl ReleaseDownloader for Fake {
        fn download(&self, url: &str, _size: u64) -> Result<Vec<u8>, AppError> {
            self.urls.borrow_mut().push(url.to_owned());
            Ok(self.bytes.clone())
        }
    }

    fn fake(bytes: Vec<u8>) -> Fake {
        Fake {
            bytes,
            urls: RefCell::new(Vec::new()),
        }
    }

    #[test]
    fn pin_parsing_accepts_a_plain_pin_and_refuses_a_loose_one() {
        let hash: &'static str = Box::leak("ab".repeat(32).into_boxed_str());
        let good = AcceleratorPin {
            platform: WINDOWS_X64,
            version: "1.20.3",
            zip_sha256: hash,
            game_builds: &[GAME],
        };
        assert!(validate_pin(&good).is_ok());
        let nameless = AcceleratorPin {
            game_builds: &[],
            ..good
        };
        assert!(validate_pin(&nameless).is_err());
        for version in ["1.2", "1.2.3.4", "v1.2.3", "01.2.3", "1.2.x", ""] {
            let pin = AcceleratorPin {
                version,
                zip_sha256: hash,
                ..good
            };
            assert!(validate_pin(&pin).is_err(), "{version}");
        }
        for sha in ["", "AB", &"AB".repeat(32), &"ab".repeat(31)] {
            let sha: &'static str = Box::leak(sha.to_owned().into_boxed_str());
            let pin = AcceleratorPin {
                zip_sha256: sha,
                ..good
            };
            assert!(validate_pin(&pin).is_err());
        }
        let other = AcceleratorPin {
            platform: "linux-x64",
            zip_sha256: hash,
            ..good
        };
        assert!(validate_pin(&other).is_err());
    }

    #[test]
    fn the_shipped_pin_list_is_valid() {
        for pin in PINS {
            validate_pin(pin).unwrap();
        }
    }

    #[test]
    fn unpinned_means_not_available_on_every_system() {
        for (os, name) in [
            ("windows", "Windows"),
            ("macos", "macOS"),
            ("linux", "Linux"),
        ] {
            let status = status_for(&[], os, "x86_64");
            assert!(!status.available);
            assert_eq!(status.reason, format!("Not available yet for {name}"));
        }
    }

    #[test]
    fn the_shipped_list_decides_the_shipped_status() {
        fn check(pins: &[AcceleratorPin]) {
            let expected = pins.iter().any(|pin| pin.platform == WINDOWS_X64);
            let here = host_platform(std::env::consts::OS, std::env::consts::ARCH).is_some();
            assert_eq!(status(None).available, expected && here);
        }
        check(PINS);
    }

    #[test]
    fn a_pinned_entry_is_selectable_on_windows_only() {
        let zip = good_zip();
        let pins = [pin_of(&zip)];
        let windows = status_for(&pins, "windows", "x86_64");
        assert!(windows.available);
        assert_eq!(windows.version.as_deref(), Some("0.1.0"));
        assert!(!status_for(&pins, "windows", "aarch64").available);
        assert!(!status_for(&pins, "macos", "aarch64").available);
        assert!(!status_for(&pins, "macos", "x86_64").available);
        assert!(!status_for(&pins, "linux", "x86_64").available);
        assert_eq!(
            status_for(&pins, "macos", "aarch64").reason,
            "Not available yet for macOS"
        );
    }

    #[test]
    fn the_download_url_follows_the_release_format() {
        let pin = pin_of(&good_zip());
        assert_eq!(
            download_url(&pin),
            "https://github.com/hoopsmc/hoi4-engine-accelerator/releases/download/v0.1.0/hoi4-engine-accelerator-0.1.0-windows-x64.zip"
        );
    }

    #[test]
    fn a_good_release_verifies() {
        let zip = good_zip();
        let release = verify_release(&zip, &pin_of(&zip)).unwrap();
        assert_eq!(release.files.len(), 5);
    }

    #[test]
    fn a_zip_hash_mismatch_is_refused_and_nothing_is_installed() {
        let zip = good_zip();
        let mut pin = pin_of(&zip);
        pin.zip_sha256 = Box::leak("0".repeat(64).into_boxed_str());
        assert!(verify_release(&zip, &pin).is_err());
        let base = tempfile::tempdir().unwrap();
        assert!(install(base.path(), &pin, &fake(zip)).is_err());
        assert!(!install_root(base.path()).exists());
    }

    #[test]
    fn traversal_and_unlisted_and_missing_files_are_refused() {
        let files = base_files();
        // Traversal name.
        let mut entries = files.iter().map(|(p, b)| entry(p, b)).collect::<Vec<_>>();
        entries.push(entry(
            MANIFEST_FILE,
            &manifest("0.1.0", WINDOWS_X64, &files),
        ));
        let mut bad = write_zip(&entries).unwrap();
        // Rewrite one stored name to a traversal of the same length.
        for at in 0..bad.len() - 6 {
            if &bad[at..at + 6] == b"NOTICE" {
                bad[at..at + 6].copy_from_slice(b"../..x");
            }
        }
        let error = verify_release(&bad, &pin_of(&bad)).unwrap_err().to_string();
        assert!(
            error.contains("unsafe entry name") || error.contains("unsafe"),
            "{error}"
        );
        // A file in the zip that accelerator.json does not list.
        let mut extra = files.clone();
        extra.push(("extra.dll", b"x"));
        let zip = zip_of(&extra, &manifest("0.1.0", WINDOWS_X64, &files));
        let error = verify_release(&zip, &pin_of(&zip)).unwrap_err().to_string();
        assert!(error.contains("not listed"), "{error}");
        // A listed file that is not in the zip.
        let mut listed = files.clone();
        listed.push(("gone.dll", b"x"));
        let zip = zip_of(&files, &manifest("0.1.0", WINDOWS_X64, &listed));
        assert!(verify_release(&zip, &pin_of(&zip)).is_err());
        // A listed path that climbs out.
        let climbing = [("../evil.dll", b"x".as_slice())];
        let zip = zip_of(&files, &manifest("0.1.0", WINDOWS_X64, &climbing));
        assert!(verify_release(&zip, &pin_of(&zip)).is_err());
    }

    #[test]
    fn a_symbolic_link_entry_is_refused() {
        let zip = good_zip();
        // Mark the first central entry as made on Unix with a symlink mode.
        let mut bad = zip.clone();
        let central = bad
            .windows(4)
            .position(|window| window == [0x50, 0x4b, 0x01, 0x02])
            .unwrap();
        bad[central + 5] = 3;
        let mode = 0o120_777u32 << 16;
        bad[central + 38..central + 42].copy_from_slice(&mode.to_le_bytes());
        let error = verify_release(&bad, &pin_of(&bad)).unwrap_err().to_string();
        assert!(error.contains("symbolic links"), "{error}");
    }

    #[test]
    fn a_file_hash_mismatch_against_the_manifest_is_refused() {
        let files = base_files();
        let mut tampered = files.clone();
        tampered[0] = ("version.dll", b"other-bytes");
        let zip = zip_of(&tampered, &manifest("0.1.0", WINDOWS_X64, &files));
        let error = verify_release(&zip, &pin_of(&zip)).unwrap_err().to_string();
        assert!(error.contains("does not match accelerator.json"), "{error}");
    }

    #[test]
    fn a_version_platform_or_game_that_differs_from_the_pin_is_refused() {
        let files = base_files();
        let zip = good_zip();
        let other = AcceleratorPin {
            game_builds: &[("1.20.4.0", GAME.1)],
            ..pin_of(&zip)
        };
        let error = verify_release(&zip, &other).unwrap_err().to_string();
        assert!(error.contains("another game"), "{error}");
        let zip = zip_of(&files, &manifest("0.2.0", WINDOWS_X64, &files));
        assert!(verify_release(&zip, &pin_of(&zip)).is_err());
        let zip = zip_of(&files, &manifest("0.1.0", "linux-x64", &files));
        assert!(verify_release(&zip, &pin_of(&zip)).is_err());
    }

    #[test]
    fn install_then_remove_leaves_nothing_behind() {
        let base = tempfile::tempdir().unwrap();
        let zip = good_zip();
        let pin = pin_of(&zip);
        let downloader = fake(zip);
        let version = install(base.path(), &pin, &downloader).unwrap();
        assert_eq!(version, "0.1.0");
        assert_eq!(downloader.urls.borrow().as_slice(), [download_url(&pin)]);
        let folder = install_root(base.path()).join("0.1.0");
        assert_eq!(
            std::fs::read(folder.join("version.dll")).unwrap(),
            b"dll-bytes"
        );
        assert_eq!(std::fs::read(folder.join("speed.ini")).unwrap(), b"plugin");
        assert!(folder.join(MANIFEST_FILE).is_file());
        let current: serde_json::Value = serde_json::from_slice(
            &std::fs::read(install_root(base.path()).join(CURRENT_FILE)).unwrap(),
        )
        .unwrap();
        assert_eq!(current["version"], "0.1.0");
        assert_eq!(current["path"], folder.to_string_lossy().as_ref());
        assert_eq!(installed_version(base.path()).as_deref(), Some("0.1.0"));
        // A second install replaces the folder without error.
        install(base.path(), &pin, &downloader).unwrap();
        assert_eq!(remove(base.path(), None).unwrap(), RemoveOutcome::Removed);
        assert!(!install_root(base.path()).exists());
        assert_eq!(std::fs::read_dir(base.path()).unwrap().count(), 0);
        assert_eq!(
            remove(base.path(), None).unwrap(),
            RemoveOutcome::NothingInstalled
        );
    }

    #[test]
    fn the_switch_and_an_update_and_the_removal_leave_only_the_game() {
        let base = tempfile::tempdir().unwrap();
        let game = tempfile::tempdir().unwrap();
        let (base, game) = (base.path(), game.path());
        std::fs::write(game.join("hoi4.exe"), b"game").unwrap();
        let count = |folder: &Path| std::fs::read_dir(folder).unwrap().count();
        let zip = good_zip();
        assert!(switch_on(base, game).is_err(), "nothing is installed");
        install(base, &pin_of(&zip), &fake(zip)).unwrap();
        assert_eq!(count(game), 1, "installing alone leaves the game as it is");
        switch_on(base, game).unwrap();
        let now = status(Some(base));
        assert!(now.in_game && !now.needs_repair);
        assert_eq!(now.game.unwrap().fit, game_files::GameFit::Fits);
        std::fs::write(game.join("speed.log"), b"log").unwrap();
        assert_eq!(count(game), 4);
        assert!(switch_off(base, Some(game)).unwrap());
        assert_eq!(count(game), 1);
        assert!(!status(Some(base)).in_game);
        // An update drops the older download.
        let mut files = base_files();
        files[0] = ("version.dll", b"newer");
        let zip = zip_of(&files, &manifest("0.2.0", WINDOWS_X64, &files));
        let pin = AcceleratorPin {
            version: "0.2.0",
            ..pin_of(&zip)
        };
        switch_on(base, game).unwrap();
        install(base, &pin, &fake(zip)).unwrap();
        switch_on(base, game).unwrap();
        assert_eq!(std::fs::read(game.join("version.dll")).unwrap(), b"newer");
        assert!(!install_root(base).join("0.1.0").exists());
        // A damaged download never reaches the game.
        std::fs::write(install_root(base).join("0.2.0/speed.ini"), b"x").unwrap();
        assert!(switch_on(base, game).is_err());
        assert_eq!(remove(base, Some(game)).unwrap(), RemoveOutcome::Removed);
        assert_eq!((count(game), count(base)), (1, 0));
    }

    #[test]
    fn a_copy_from_its_own_script_is_named_and_never_replaced() {
        let base = tempfile::tempdir().unwrap();
        let game = tempfile::tempdir().unwrap();
        let (base, game) = (base.path(), game.path());
        std::fs::write(game.join("hoi4.exe"), b"game").unwrap();
        let (library, own) = (game.join("version.dll"), b"x hoi4_perf_accel.ini x");
        let zip = good_zip();
        install(base, &pin_of(&zip), &fake(zip)).unwrap();
        assert!(!is_in(base, game));
        std::fs::write(&library, own).unwrap();
        assert!(is_in(base, game));
        let error = switch_on(base, game).unwrap_err().to_string();
        assert!(error.contains("Uninstall.cmd"), "{error}");
        assert_eq!(std::fs::read(&library).unwrap(), own);

        // Put over Setup's file: no switch and no removal that claims too much.
        std::fs::remove_file(&library).unwrap();
        switch_on(base, game).unwrap();
        std::fs::write(&library, own).unwrap();
        assert!(switch_off(base, Some(game)).is_err());
        let error = remove(base, Some(game)).unwrap_err().to_string();
        assert!(error.contains("delete version.dll"), "{error}");
        assert!(!install_root(base).exists());
        assert_eq!(std::fs::read(&library).unwrap(), own);
    }

    #[test]
    fn it_can_be_switched_off_after_steam_moved_the_game() {
        let base = tempfile::tempdir().unwrap();
        let drive = tempfile::tempdir().unwrap();
        let (base, old, new) = (
            base.path(),
            drive.path().join("old"),
            drive.path().join("new"),
        );
        std::fs::create_dir(&old).unwrap();
        std::fs::write(old.join("hoi4.exe"), b"game").unwrap();
        let zip = good_zip();
        install(base, &pin_of(&zip), &fake(zip)).unwrap();
        switch_on(base, &old).unwrap();
        std::fs::rename(&old, &new).unwrap();
        assert!(switch_off(base, Some(&new)).unwrap());
        assert_eq!(std::fs::read_dir(&new).unwrap().count(), 1);
    }

    #[test]
    fn a_release_that_names_no_files_for_the_game_is_refused() {
        let files = base_files();
        let text = String::from_utf8(manifest("0.1.0", WINDOWS_X64, &files)).unwrap();
        for (from, to) in [
            ("\"version.dll\",\"speed.ini\"", "\"speed.ini\""),
            ("speed.log", "../speed.log"),
            ("speed.log", "hoi4.exe"),
        ] {
            assert!(text.contains(from));
            let zip = zip_of(&files, text.replace(from, to).as_bytes());
            let base = tempfile::tempdir().unwrap();
            assert!(
                install(base.path(), &pin_of(&zip), &fake(zip)).is_err(),
                "{to}"
            );
            assert!(!install_root(base.path()).exists());
        }
    }

    #[test]
    fn removal_refuses_a_path_outside_the_root_and_deletes_nothing() {
        let base = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("keep.txt"), b"keep").unwrap();
        let root = install_root(base.path());
        std::fs::create_dir_all(&root).unwrap();
        for path in [
            outside.path().to_path_buf(),
            root.join("0.1.0").join(".."),
            base.path().to_path_buf(),
        ] {
            let current = serde_json::json!({"version": "0.1.0", "path": path});
            std::fs::write(root.join(CURRENT_FILE), current.to_string()).unwrap();
            assert!(remove(base.path(), None).is_err(), "{path:?}");
        }
        assert!(outside.path().join("keep.txt").is_file());
        assert!(root.join(CURRENT_FILE).is_file());
    }
}
