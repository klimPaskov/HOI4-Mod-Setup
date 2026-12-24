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

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Record {
    game_dir: String,
    /// File name to the SHA-256 Setup wrote.
    files: BTreeMap<String, String>,
    /// Files and folders the component writes there by itself.
    written: Vec<String>,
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

/// Put `files` beside the game. An earlier set of this component goes first.
/// When anything fails, nothing of the new set stays.
pub fn put_in(
    user_folder: &Path,
    game_dir: &Path,
    files: &[(String, Vec<u8>)],
    written: &[String],
) -> Result<(), AppError> {
    let names = || files.iter().map(|(name, _)| name.as_str());
    check_names(names().chain(written.iter().map(String::as_str)))?;
    let game = RootedDir::open(game_dir)?;
    if !game.exists(GAME_PROGRAM)? {
        return Err(refused(
            "Hearts of Iron IV was not found in the game folder",
        ));
    }
    take_out(user_folder)?;
    for name in names().chain(written.iter().map(String::as_str)) {
        if game.exists(name)? {
            return Err(refused(format!(
                "the game folder already has {name} from another tool. Setup left it as it is"
            )));
        }
    }
    let next = Record {
        game_dir: game_dir.to_string_lossy().into_owned(),
        files: files
            .iter()
            .map(|(name, bytes)| (name.clone(), hex::encode(Sha256::digest(bytes))))
            .collect(),
        written: written.to_vec(),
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
        put_in(user, game, &set(b"one"), &written).unwrap();
        assert_eq!(state(user), InGame::On);
        // The component's own files and an edited setting are no obstacle.
        std::fs::write(game.join("speed.log"), b"log").unwrap();
        std::fs::create_dir(game.join("speed_cache")).unwrap();
        std::fs::write(game.join("speed_cache/a.bin"), b"a").unwrap();
        std::fs::write(game.join("speed.ini"), b"on=0").unwrap();
        assert_eq!(state(user), InGame::On);
        put_in(user, game, &set(b"two"), &written).unwrap();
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
        assert!(put_in(user, game, &set(b"one"), &[]).is_err());
        assert_eq!(left_in(game), [GAME_PROGRAM, "version.dll"]);
        assert_eq!(state(user), InGame::Off);
        std::fs::remove_file(&library).unwrap();
        put_in(user, game, &set(b"one"), &[]).unwrap();
        std::fs::write(&library, b"other").unwrap();
        assert_eq!(state(user), InGame::Damaged);
        assert!(take_out(user).unwrap());
        assert_eq!(std::fs::read(&library).unwrap(), b"other");
        assert_eq!(left_in(game), [GAME_PROGRAM, "version.dll"]);
    }

    #[test]
    fn only_plain_names_beside_a_game_are_accepted() {
        let user = tempfile::tempdir().unwrap();
        let empty = tempfile::tempdir().unwrap();
        assert!(put_in(user.path(), empty.path(), &set(b"one"), &[]).is_err());
        assert!(left_in(empty.path()).is_empty());
        for name in ["", "../a.dll", "a/b.dll", "C:a.dll", "HOI4.exe", ".", "a."] {
            assert!(check_names([name]).is_err(), "{name}");
        }
        assert!(check_names(["a.dll", "A.dll"]).is_err());
        assert!(check_names(["a.dll", "b_1-2.ini"]).is_ok());
    }
}
