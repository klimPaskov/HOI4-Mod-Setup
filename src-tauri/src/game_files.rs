//! Files that one of our own native components keeps beside `hoi4.exe`.
//!
//! Setup puts them there, records them in the component's user folder, and
//! takes out only what the record names. A file of the game or of another tool
//! is never replaced and never deleted.

use crate::safe_fs::RootedDir;
use crate::AppError;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

const RECORD_FILE: &str = "in-game.json";
const GAME_PROGRAM: &str = "hoi4.exe";

/// One `hoi4.exe` that a component works with. The name starts with the game's version number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameBuild {
    pub name: String,
    pub sha256: String,
}

/// How the installed game differs from what a component is made for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GameFit {
    Fits,
    Newer,
    Older,
    /// The same version number with other bytes, or a version Setup cannot read.
    OtherBuild,
}

/// The component stays off in a game that does not fit, whatever its files say.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GameCheck {
    pub fit: GameFit,
    /// The version of the installed game, such as "1.20.3".
    pub installed: Option<String>,
    pub made_for: String,
    /// That version exists only as an open beta, which most players do not have.
    pub open_beta: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Record {
    game_dir: String,
    /// File name to the SHA-256 Setup wrote.
    files: BTreeMap<String, String>,
    /// Files and folders the component writes there by itself.
    written: Vec<String>,
    /// The game files this release works with.
    #[serde(default)]
    builds: Vec<GameBuild>,
}

/// Whether a component's files are in the game folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InGame {
    Off,
    On,
    /// Recorded, but a file is gone or changed, for example after a game update.
    Damaged,
}

fn refused(message: impl Into<String>) -> AppError {
    AppError::Source(message.into())
}

/// One plain file name that Windows accepts and that is not the game's own program.
fn plain_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && !name.starts_with('.')
        && !name.ends_with('.')
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        && !name.eq_ignore_ascii_case(GAME_PROGRAM)
}

/// Every name is plain and none appears twice.
pub fn check_names<'a>(names: impl IntoIterator<Item = &'a str>) -> Result<(), AppError> {
    let mut seen = BTreeSet::new();
    for name in names {
        if !plain_name(name) || !seen.insert(name.to_lowercase()) {
            return Err(refused(format!("{name:?} cannot go into the game folder")));
        }
    }
    Ok(())
}

/// A library can be swapped for another tool's file of the same name, so its
/// bytes decide. Every other name belongs to the component alone.
fn is_library(name: &str) -> bool {
    name.to_lowercase().ends_with(".dll")
}

fn record(user: &RootedDir) -> Result<Option<Record>, AppError> {
    if !user.exists(RECORD_FILE)? {
        return Ok(None);
    }
    let record: Record = serde_json::from_slice(&user.read_file(RECORD_FILE)?)
        .map_err(|error| refused(format!("{RECORD_FILE} is damaged: {error}")))?;
    check_names(
        record
            .files
            .keys()
            .chain(&record.written)
            .map(String::as_str),
    )?;
    Ok(Some(record))
}

/// "1.20.3.0.ffbb (02c5), Steam" is [1, 20, 3]: a last 0 says nothing.
fn version_numbers(text: &str) -> Vec<u32> {
    let mut numbers = text
        .trim_start_matches('v')
        .split('.')
        .map_while(|part| part.parse().ok())
        .collect::<Vec<u32>>();
    while numbers.len() > 2 && numbers.last() == Some(&0) {
        numbers.pop();
    }
    numbers
}

fn dotted(numbers: &[u32]) -> String {
    let texts = numbers.iter().map(u32::to_string).collect::<Vec<_>>();
    texts.join(".")
}

/// The version number the game's own launcher shows, from the game folder.
fn launcher_version(game: &RootedDir) -> Option<Vec<u32>> {
    let text = String::from_utf8(game.read_file("launcher-settings.json").ok()?).ok()?;
    let settings: serde_json::Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let numbers = version_numbers(settings["rawVersion"].as_str()?);
    (numbers.len() > 1).then_some(numbers)
}

/// What a new mod's descriptor says for the game in this folder, such as "1.20.*".
pub fn descriptor_version(game_dir: &Path) -> Option<String> {
    let numbers = launcher_version(&RootedDir::open_read(game_dir).ok()?)?;
    Some(format!("{}.*", dotted(&numbers[..2])))
}

/// Compare the game in `game_dir` with the builds a component names.
/// `None` when there is nothing to compare.
pub fn check_game(game_dir: &Path, builds: &[GameBuild]) -> Option<GameCheck> {
    let game = RootedDir::open_read(game_dir).ok()?;
    let hash = game.hash_file(GAME_PROGRAM).ok()?;
    let newest_build = builds
        .iter()
        .max_by_key(|build| version_numbers(&build.name))?;
    let newest = version_numbers(&newest_build.name);
    let installed = launcher_version(&game);
    let fit = if builds.iter().any(|build| build.sha256 == hash) {
        GameFit::Fits
    } else {
        match installed.as_ref().map(|version| version.cmp(&newest)) {
            Some(std::cmp::Ordering::Greater) => GameFit::Newer,
            Some(std::cmp::Ordering::Less) => GameFit::Older,
            _ => GameFit::OtherBuild,
        }
    };
    Some(GameCheck {
        fit,
        installed: installed.as_deref().map(dotted),
        made_for: dotted(&newest),
        open_beta: newest_build.name.to_lowercase().contains("open beta"),
    })
}

/// The same for the release whose files are in the game folder now.
pub fn check_recorded_game(user_folder: &Path) -> Option<GameCheck> {
    let record = record(&RootedDir::open_read(user_folder).ok()?).ok()??;
    check_game(Path::new(&record.game_dir), &record.builds)
}

/// Every build has a readable version and a full SHA-256, and there is at least one.
pub fn valid_builds<'a>(builds: impl IntoIterator<Item = (&'a str, &'a str)>) -> bool {
    let mut any = false;
    for (name, sha256) in builds {
        any = true;
        if version_numbers(name).len() < 2
            || sha256.len() != 64
            || !sha256
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        {
            return false;
        }
    }
    any
}

pub fn state(user_folder: &Path) -> InGame {
    let Ok(Some(record)) = RootedDir::open_read(user_folder).and_then(|user| record(&user)) else {
        return InGame::Off;
    };
    let intact = RootedDir::open_read(Path::new(&record.game_dir)).is_ok_and(|game| {
        record.files.iter().all(|(name, sha256)| {
            if is_library(name) {
                game.hash_file(name).is_ok_and(|hash| hash == *sha256)
            } else {
                game.is_regular_file(name).unwrap_or(false)
            }
        })
    });
    if intact {
        InGame::On
    } else {
        InGame::Damaged
    }
}

/// Whether the file `name` beside the game holds every mark, whoever put it there.
pub fn carries(game_dir: &Path, name: &str, marks: &[&str]) -> bool {
    RootedDir::open_read(game_dir)
        .and_then(|game| game.read_file(name))
        .is_ok_and(|bytes| {
            marks.iter().all(|mark| {
                bytes
                    .windows(mark.len())
                    .any(|part| part == mark.as_bytes())
            })
        })
}

fn same_folder(one: &Path, other: &Path) -> bool {
    one == other
        || matches!((one.canonicalize(), other.canonicalize()), (Ok(one), Ok(other)) if one == other)
}

impl Record {
    /// Whether the file `name` beside this game is the one Setup or the component wrote.
    fn wrote(&self, game: &RootedDir, name: &str) -> bool {
        self.written.iter().any(|written| written == name)
            || self.files.get(name).is_some_and(|sha256| {
                !is_library(name) || game.hash_file(name).is_ok_and(|hash| hash == *sha256)
            })
    }
}

/// Whether Setup wrote the file `name` that is in this game folder now.
pub fn is_ours(user_folder: &Path, game_dir: &Path, name: &str) -> bool {
    let Ok(Some(record)) = RootedDir::open_read(user_folder).and_then(|user| record(&user)) else {
        return false;
    };
    RootedDir::open_read(game_dir).is_ok_and(|game| record.wrote(&game, name))
}

/// Steam can move the game to another drive, the files beside it included.
/// The record then follows, so that Setup still knows its own files.
pub fn follow_moved_game(user_folder: &Path, game_dir: &Path) -> Result<(), AppError> {
    if !user_folder.is_dir() {
        return Ok(());
    }
    let user = RootedDir::open(user_folder)?;
    let Some(mut record) = record(&user)? else {
        return Ok(());
    };
    let recorded = Path::new(&record.game_dir);
    if recorded.join(GAME_PROGRAM).exists() || same_folder(recorded, game_dir) {
        return Ok(());
    }
    let game = RootedDir::open_read(game_dir)?;
    if !record
        .files
        .keys()
        .any(|name| is_library(name) && record.wrote(&game, name))
    {
        return Ok(());
    }
    record.game_dir = game_dir.to_string_lossy().into_owned();
    let json =
        serde_json::to_vec_pretty(&record).map_err(|error| refused(format!("record: {error}")))?;
    user.write_atomic(RECORD_FILE, &json)
}

/// Put `files` beside the game. An earlier set of this component goes first.
/// When anything fails, nothing of the new set stays.
pub fn put_in(
    user_folder: &Path,
    game_dir: &Path,
    files: &[(String, Vec<u8>)],
    written: &[String],
    builds: &[GameBuild],
) -> Result<(), AppError> {
    let names = || files.iter().map(|(name, _)| name.as_str());
    check_names(names().chain(written.iter().map(String::as_str)))?;
    let game = RootedDir::open(game_dir)?;
    if !game.exists(GAME_PROGRAM)? {
        return Err(refused(
            "Hearts of Iron IV was not found in the game folder",
        ));
    }
    follow_moved_game(user_folder, game_dir)?;
    // Looked at before the earlier set goes, so that a refusal changes nothing.
    let earlier = if user_folder.is_dir() {
        record(&RootedDir::open(user_folder)?)?
    } else {
        None
    }
    .filter(|record| same_folder(Path::new(&record.game_dir), game_dir));
    for name in names().chain(written.iter().map(String::as_str)) {
        if game.exists(name)? && !earlier.as_ref().is_some_and(|set| set.wrote(&game, name)) {
            return Err(refused(format!(
                "the game folder already has {name} from another tool. Setup left it as it is"
            )));
        }
    }
    take_out(user_folder)?;
    let next = Record {
        game_dir: game_dir.to_string_lossy().into_owned(),
        files: files
            .iter()
            .map(|(name, bytes)| (name.clone(), hex::encode(Sha256::digest(bytes))))
            .collect(),
        written: written.to_vec(),
        builds: builds.to_vec(),
    };
    let json =
        serde_json::to_vec_pretty(&next).map_err(|error| refused(format!("record: {error}")))?;
    // The record comes first, so that a stop in between leaves nothing behind
    // that Setup does not know.
    RootedDir::open(user_folder)?.write_atomic(RECORD_FILE, &json)?;
    for (name, bytes) in files {
        let problem = match game.write_atomic_noreplace(name, bytes) {
            Ok(true) => continue,
            Ok(false) => refused(format!("{name} appeared in the game folder")),
            Err(error) => error,
        };
        take_out(user_folder)?;
        return Err(problem);
    }
    Ok(())
}

/// Take out everything the record names. `false` when nothing was in the game.
pub fn take_out(user_folder: &Path) -> Result<bool, AppError> {
    if !user_folder.is_dir() {
        return Ok(false);
    }
    let user = RootedDir::open(user_folder)?;
    let Some(record) = record(&user)? else {
        return Ok(false);
    };
    let folder = Path::new(&record.game_dir);
    if folder.is_dir() {
        let game = RootedDir::open(folder)?;
        let locked =
            |error: AppError| refused(format!("close Hearts of Iron IV and try again ({error})"));
        // Windows refuses to delete a library in use. Libraries go first, so
        // that a running game keeps a complete set.
        let (libraries, others): (Vec<_>, Vec<_>) =
            record.files.iter().partition(|(name, _)| is_library(name));
        for (name, sha256) in libraries {
            if game.exists(name)? {
                game.remove_file_if_hash(name, sha256).map_err(locked)?;
            }
        }
        for name in others
            .into_iter()
            .map(|(name, _)| name)
            .chain(&record.written)
        {
            if !game.exists(name)? {
                continue;
            }
            if game.is_directory(name)? {
                game.remove_tree(name).map_err(locked)?;
            } else {
                game.remove_file(name).map_err(locked)?;
            }
        }
    }
    user.remove_file(RECORD_FILE)?;
    Ok(true)
}

/// The folder of the installed game.
pub fn game_folder() -> Result<PathBuf, AppError> {
    let install = crate::paths::detect_game_install();
    if !install.detected {
        return Err(refused("Hearts of Iron IV was not found on this computer"));
    }
    Ok(PathBuf::from(install.game_dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game() -> tempfile::TempDir {
        let game = tempfile::tempdir().unwrap();
        std::fs::write(game.path().join(GAME_PROGRAM), b"game").unwrap();
        game
    }

    fn set(library: &[u8]) -> Vec<(String, Vec<u8>)> {
        vec![
            ("version.dll".into(), library.to_vec()),
            ("speed.ini".into(), b"on=1".to_vec()),
        ]
    }

    fn left_in(folder: &Path) -> Vec<String> {
        let mut names = std::fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        names.sort();
        names
    }

    #[test]
    fn on_update_and_off_leave_only_the_game() {
        let (user, game) = (tempfile::tempdir().unwrap(), game());
        let (user, game) = (user.path(), game.path());
        let written = ["speed.log".to_string(), "speed_cache".to_string()];
        assert_eq!(state(user), InGame::Off);
        put_in(user, game, &set(b"one"), &written, &[]).unwrap();
        assert_eq!(state(user), InGame::On);
        // The component's own files and an edited setting are no obstacle.
        std::fs::write(game.join("speed.log"), b"log").unwrap();
        std::fs::create_dir(game.join("speed_cache")).unwrap();
        std::fs::write(game.join("speed_cache/a.bin"), b"a").unwrap();
        std::fs::write(game.join("speed.ini"), b"on=0").unwrap();
        assert_eq!(state(user), InGame::On);
        put_in(user, game, &set(b"two"), &written, &[]).unwrap();
        assert_eq!(std::fs::read(game.join("version.dll")).unwrap(), b"two");
        assert!(!game.join("speed.log").exists());
        std::fs::remove_file(game.join("version.dll")).unwrap();
        assert_eq!(state(user), InGame::Damaged);
        assert!(take_out(user).unwrap());
        assert_eq!(left_in(game), [GAME_PROGRAM]);
        assert!(left_in(user).is_empty());
        assert!(!take_out(user).unwrap());
    }

    #[test]
    fn a_file_of_another_tool_is_never_replaced_or_removed() {
        let (user, game) = (tempfile::tempdir().unwrap(), game());
        let (user, game) = (user.path(), game.path());
        let library = game.join("version.dll");
        std::fs::write(&library, b"other").unwrap();
        assert!(put_in(user, game, &set(b"one"), &[], &[]).is_err());
        assert_eq!(left_in(game), [GAME_PROGRAM, "version.dll"]);
        assert_eq!(state(user), InGame::Off);
        std::fs::remove_file(&library).unwrap();
        put_in(user, game, &set(b"one"), &[], &[]).unwrap();
        std::fs::write(&library, b"other").unwrap();
        assert_eq!(state(user), InGame::Damaged);
        assert!(put_in(user, game, &set(b"two"), &[], &[]).is_err());
        assert_eq!(state(user), InGame::Damaged, "a refusal keeps the record");
        assert!(take_out(user).unwrap());
        assert_eq!(std::fs::read(&library).unwrap(), b"other");
        assert_eq!(left_in(game), [GAME_PROGRAM, "version.dll"]);
    }

    #[test]
    fn a_game_that_moved_to_another_drive_keeps_its_files_known() {
        let (user, old, new) = (tempfile::tempdir().unwrap(), game(), game());
        let (user, old, new) = (user.path(), old.path(), new.path());
        put_in(user, old, &set(b"one"), &[], &[]).unwrap();
        std::fs::write(new.join("version.dll"), b"one").unwrap();
        follow_moved_game(user, new).unwrap();
        assert!(old.join("version.dll").exists() && state(user) == InGame::On);
        for name in [GAME_PROGRAM, "version.dll", "speed.ini"] {
            std::fs::remove_file(old.join(name)).unwrap();
        }
        assert_eq!(state(user), InGame::Damaged);
        assert!(is_ours(user, new, "version.dll"));
        put_in(user, new, &set(b"two"), &[], &[]).unwrap();
        assert_eq!(std::fs::read(new.join("version.dll")).unwrap(), b"two");
        assert_eq!(state(user), InGame::On);
        assert!(take_out(user).unwrap());
        assert_eq!(left_in(new), [GAME_PROGRAM]);
    }

    #[test]
    fn the_installed_game_is_compared_with_what_the_release_is_made_for() {
        let (user, game) = (tempfile::tempdir().unwrap(), game());
        let (user, game) = (user.path(), game.path());
        let build = |name: &str, bytes: &[u8]| GameBuild {
            name: name.into(),
            sha256: hex::encode(Sha256::digest(bytes)),
        };
        let builds = [build("1.20.3.0.ffbb (02c5), Steam open beta", b"game")];
        assert_eq!(check_recorded_game(user), None, "nothing is in the game");
        assert_eq!(descriptor_version(game), None, "an unknown version");
        put_in(user, game, &set(b"one"), &[], &builds).unwrap();
        assert_eq!(check_recorded_game(user).unwrap().fit, GameFit::Fits);
        // Steam replaces the program and the component switches itself off.
        std::fs::write(game.join(GAME_PROGRAM), b"after an update").unwrap();
        for (version, fit) in [
            ("1.20.4.0", GameFit::Newer),
            ("1.21.0.0", GameFit::Newer),
            ("1.19.12.1", GameFit::Older),
            ("1.20.3.0", GameFit::OtherBuild),
            ("unknown", GameFit::OtherBuild),
        ] {
            let settings = format!("\u{feff}{{\"rawVersion\": \"{version}\"}}");
            std::fs::write(game.join("launcher-settings.json"), settings).unwrap();
            let check = check_recorded_game(user).unwrap();
            assert_eq!((check.fit, check.made_for.as_str()), (fit, "1.20.3"));
            assert_eq!(check.installed.is_none(), version == "unknown");
            assert!(check.open_beta);
            let descriptor = descriptor_version(game);
            assert_eq!(descriptor.is_none(), version == "unknown");
            assert!(version != "1.20.4.0" || descriptor.as_deref() == Some("1.20.*"));
        }
        assert_eq!(state(user), InGame::On, "its files are still complete");
        assert!(valid_builds([(
            builds[0].name.as_str(),
            builds[0].sha256.as_str()
        )]));
        assert!(!valid_builds([]) && !valid_builds([("1.20.3.0", "ab")]));
        assert!(!valid_builds([("open beta", builds[0].sha256.as_str())]));
    }

    #[test]
    fn only_plain_names_beside_a_game_are_accepted() {
        let user = tempfile::tempdir().unwrap();
        let empty = tempfile::tempdir().unwrap();
        assert!(put_in(user.path(), empty.path(), &set(b"one"), &[], &[]).is_err());
        assert!(left_in(empty.path()).is_empty());
        for name in ["", "../a.dll", "a/b.dll", "C:a.dll", "HOI4.exe", ".", "a."] {
            assert!(check_names([name]).is_err(), "{name}");
        }
        assert!(check_names(["a.dll", "A.dll"]).is_err());
        assert!(check_names(["a.dll", "b_1-2.ini"]).is_ok());
    }
}
