//! The optional, experimental HOI4 Script Extender component.
//!
//! The extender is a separate MIT project: one library, `winmm.dll`, that the
//! game loads from its own folder. Setup downloads one pinned release and puts
//! this one file beside `hoi4.exe`. It never replaces a file of another tool or
//! of the game, and it removes only the file it put there. The licence, the
//! notice and a record of the installation stay in a per-user folder, where the
//! extender also writes its log.
//!
//! Adding the Windows release is the one line in [`PINS`].

use crate::accelerator::{
    check_game, pin_for, status_for, validate_pin, verify_release_of, AcceleratorPin,
    AcceleratorStatus, ReleaseShape, MAX_ZIP_BYTES,
};
use crate::game_files::{self, InGame};
use crate::release_install::ReleaseDownloader;
use crate::safe_fs::RootedDir;
use crate::AppError;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const RELEASE_REPOSITORY: &str = "hoopsmc/hoi4-script-extender";
/// The folder under `%LOCALAPPDATA%` with the record, the licence and the log.
pub const USER_FOLDER_NAME: &str = "hoi4-script-extender";
pub const LIBRARY: &str = "winmm.dll";
const VERSION_FILE: &str = "installed.json";
const LOG_FILE: &str = "hse.log";
const KEPT_TEXTS: [&str; 2] = ["LICENSE", "NOTICE"];
const SHAPE: ReleaseShape = ReleaseShape {
    label: "script extender",
    project: "hoi4-script-extender",
    manifest: "extender.json",
    required: &[LIBRARY, "LICENSE", "NOTICE"],
};

/// The verified releases. Empty until a release was proven in the game.
pub const PINS: &[AcceleratorPin] = &[AcceleratorPin {
    platform: crate::accelerator::WINDOWS_X64,
    version: "0.1.0",
    zip_sha256: "663bf3d82deea557963774f9f2ef1d37e35956c52451e4a9a770609e0047748f",
    game_builds: &[(
        "1.20.3.0.ffbb (02c5), Steam open beta, Windows",
        "63fe9050f21c9a7f2f1c32a75aa456fbe191899883e8d98e2e13180740417c29",
    )],
}];

#[derive(Debug, Serialize, Deserialize)]
struct Installed {
    version: String,
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError::Source(format!("script extender: {}", message.into()))
}

fn user_folder(local_app_data: &Path) -> PathBuf {
    local_app_data.join(USER_FOLDER_NAME)
}

fn installed_version(folder: &Path) -> Option<String> {
    let bytes = RootedDir::open_read(folder)
        .ok()?
        .read_file(VERSION_FILE)
        .ok()?;
    serde_json::from_slice::<Installed>(&bytes)
        .ok()
        .map(|installed| installed.version)
}

pub fn status(local_app_data: Option<&Path>, pins: &[AcceleratorPin]) -> AcceleratorStatus {
    let mut status = status_for(pins, std::env::consts::OS, std::env::consts::ARCH);
    if let Some(folder) = local_app_data.map(user_folder) {
        let state = game_files::state(&folder);
        status.installed_version = installed_version(&folder);
        status.in_game = state != InGame::Off;
        status.needs_repair = status.installed_version.is_some() && state != InGame::On;
        let pin = pin_for(pins, std::env::consts::OS, std::env::consts::ARCH);
        status.game = check_game(&folder, pin);
    }
    status
}

pub fn shipped_pin() -> Option<AcceleratorPin> {
    pin_for(PINS, std::env::consts::OS, std::env::consts::ARCH)
}

pub fn download_url(pin: &AcceleratorPin) -> String {
    format!(
        "https://github.com/{RELEASE_REPOSITORY}/releases/download/v{0}/hoi4-script-extender-{0}-{1}.zip",
        pin.version, pin.platform
    )
}

/// This copy of the extender is from its own installer or from a hand, not from Setup.
fn another_copy(folder: &Path, game_dir: &Path) -> bool {
    !game_files::is_ours(folder, game_dir, LIBRARY)
        && game_files::carries(game_dir, LIBRARY, &["HOI4 Script Extender ", "hse_present"])
}

/// It is in the game, whoever put it there.
pub fn is_in(local_app_data: &Path, game_dir: &Path) -> bool {
    let folder = user_folder(local_app_data);
    game_files::state(&folder) != InGame::Off || another_copy(&folder, game_dir)
}

/// Download the pinned release, verify it and put the library beside the game.
/// Also the repair and the update.
pub fn install(
    local_app_data: &Path,
    game_dir: &Path,
    pin: &AcceleratorPin,
    downloader: &dyn ReleaseDownloader,
) -> Result<String, AppError> {
    validate_pin(pin)?;
    let folder = user_folder(local_app_data);
    if another_copy(&folder, game_dir) {
        return Err(invalid(
            "your game folder has another copy of it, from its own installer or copied by hand. Remove it with that installer or delete winmm.dll in the game folder, then try again",
        ));
    }
    let zip = downloader.download(&download_url(pin), MAX_ZIP_BYTES)?;
    let release = verify_release_of(&zip, pin, &SHAPE)?;
    drop(zip);
    let file = |name: &str| {
        release
            .files
            .iter()
            .find(|(path, _)| path == name)
            .cloned()
            .ok_or_else(|| invalid(format!("{name} is missing from the release")))
    };
    let library = file(LIBRARY)?;
    std::fs::create_dir_all(&folder).map_err(AppError::Io)?;
    let placed =
        game_files::put_in(&folder, game_dir, &[library], &[], &pin.builds()).and_then(|()| {
            let user = RootedDir::open(&folder)?;
            for name in KEPT_TEXTS {
                user.write_atomic(name, &file(name)?.1)?;
            }
            let installed = Installed {
                version: release.version.clone(),
            };
            let json = serde_json::to_vec_pretty(&installed)
                .map_err(|error| invalid(format!("record: {error}")))?;
            user.write_atomic(VERSION_FILE, &json)
        });
    if let Err(error) = placed {
        // Goes only when empty, so an earlier installation keeps its record.
        let _ = std::fs::remove_dir(&folder);
        return Err(error);
    }
    Ok(release.version)
}

/// Remove everything Setup and the extender wrote. `false` when nothing was installed.
/// `game_dir` is where the game is now, when it was found.
pub fn remove(local_app_data: &Path, game_dir: Option<&Path>) -> Result<bool, AppError> {
    let folder = user_folder(local_app_data);
    if let Some(game_dir) = game_dir {
        game_files::follow_moved_game(&folder, game_dir)?;
    }
    let in_game = game_files::take_out(&folder)?;
    if !in_game && installed_version(&folder).is_none() {
        return Ok(false);
    }
    let user = RootedDir::open(&folder)?;
    for name in [LOG_FILE, KEPT_TEXTS[0], KEPT_TEXTS[1], VERSION_FILE] {
        if user.exists(name)? {
            user.remove_file(name)?;
        }
    }
    drop(user);
    // The folder goes only when empty.
    let _ = std::fs::remove_dir(&folder);
    if game_dir.is_some_and(|game_dir| another_copy(&folder, game_dir)) {
        return Err(invalid(
            "Setup removed its part, but another copy of it is still in your game folder. Remove it with its own installer or delete winmm.dll there",
        ));
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::accelerator::WINDOWS_X64;
    use hoi4_setup_core::zip::{write_zip, ZipEntry};
    use sha2::{Digest, Sha256};

    const GAME: (&str, &str) = (
        "1.20.3.0.ffbb (02c5)",
        "0000000000000000000000000000000000000000000000000000000000000000",
    );

    fn sha256_hex(bytes: &[u8]) -> String {
        hex::encode(Sha256::digest(bytes))
    }

    struct Fake(Vec<u8>);
    impl ReleaseDownloader for Fake {
        fn download(&self, url: &str, _limit: u64) -> Result<Vec<u8>, AppError> {
            assert!(url.starts_with("https://github.com/hoopsmc/hoi4-script-extender/releases/"));
            Ok(self.0.clone())
        }
    }

    fn release(version: &'static str, library: &[u8]) -> (Fake, AcceleratorPin) {
        let files: [(&str, &[u8]); 3] = [
            (LIBRARY, library),
            ("LICENSE", b"MIT"),
            ("NOTICE", b"notice"),
        ];
        let listed = files
            .iter()
            .map(|(path, bytes)| serde_json::json!({"path": path, "sha256": sha256_hex(bytes)}))
            .collect::<Vec<_>>();
        let manifest = serde_json::to_vec(&serde_json::json!({
            "name": "hoi4-script-extender", "version": version, "platform": WINDOWS_X64,
            "commit": "0123456789abcdef0123456789abcdef01234567", "files": listed,
            "game_builds": [{"name": GAME.0, "sha256": GAME.1}]
        }))
        .unwrap();
        let mut entries = files
            .iter()
            .map(|(path, bytes)| ZipEntry {
                path: (*path).into(),
                bytes: bytes.to_vec(),
            })
            .collect::<Vec<_>>();
        entries.push(ZipEntry {
            path: "extender.json".into(),
            bytes: manifest,
        });
        let zip = write_zip(&entries).unwrap();
        let pin = AcceleratorPin {
            platform: WINDOWS_X64,
            version,
            zip_sha256: Box::leak(sha256_hex(&zip).into_boxed_str()),
            game_builds: &[GAME],
        };
        (Fake(zip), pin)
    }

    #[test]
    fn the_shipped_pins_are_valid() {
        for pin in PINS {
            validate_pin(pin).unwrap();
        }
    }

    #[test]
    fn install_repair_update_and_remove_touch_only_our_file() {
        let base = tempfile::tempdir().unwrap();
        let game = tempfile::tempdir().unwrap();
        let (base, game) = (base.path(), game.path());
        let library = game.join(LIBRARY);
        let (first, pin) = release("0.1.0", b"one");

        assert!(install(base, game, &pin, &first).is_err(), "no game here");
        std::fs::write(game.join("hoi4.exe"), b"game").unwrap();

        std::fs::write(&library, b"another tool").unwrap();
        assert!(install(base, game, &pin, &first).is_err());
        assert_eq!(std::fs::read(&library).unwrap(), b"another tool");
        assert_eq!(std::fs::read_dir(base).unwrap().count(), 0);
        std::fs::write(&library, b"HOI4 Script Extender 0.1.0 hse_present").unwrap();
        let error = install(base, game, &pin, &first).unwrap_err().to_string();
        assert!(error.contains("its own installer"), "{error}");
        assert!(is_in(base, game));
        std::fs::remove_file(&library).unwrap();
        assert!(!is_in(base, game));

        assert_eq!(install(base, game, &pin, &first).unwrap(), "0.1.0");
        let now = status(Some(base), &[]);
        assert_eq!(now.installed_version.as_deref(), Some("0.1.0"));
        assert!(!now.needs_repair);
        let game_now = now.game.unwrap();
        assert_ne!(game_now.fit, crate::game_files::GameFit::Fits);
        assert_eq!(game_now.made_for, "1.20.3");

        std::fs::remove_file(&library).unwrap();
        assert!(status(Some(base), &[]).needs_repair);
        install(base, game, &pin, &first).unwrap();
        assert!(!status(Some(base), &[]).needs_repair);

        let (second, newer) = release("0.2.0", b"two");
        install(base, game, &newer, &second).unwrap();
        assert_eq!(std::fs::read(&library).unwrap(), b"two");

        std::fs::write(base.join(USER_FOLDER_NAME).join(LOG_FILE), b"log").unwrap();
        assert!(remove(base, Some(game)).unwrap());
        assert!(!library.exists() && game.join("hoi4.exe").exists());
        assert!(!base.join(USER_FOLDER_NAME).exists());
        assert!(!remove(base, Some(game)).unwrap());

        // A newer copy by hand over Setup's file: named, never replaced, and no removal that claims too much.
        install(base, game, &pin, &first).unwrap();
        std::fs::write(&library, b"HOI4 Script Extender 0.3.0 hse_present").unwrap();
        assert!(status(Some(base), &[]).needs_repair);
        assert!(install(base, game, &newer, &second).is_err());
        assert!(status(Some(base), &[]).installed_version.is_some());
        let error = remove(base, Some(game)).unwrap_err().to_string();
        assert!(error.contains("delete winmm.dll"), "{error}");
        assert!(library.exists() && !base.join(USER_FOLDER_NAME).exists());
    }

    /// The real release from GitHub into a copy of the real game, without a window. Run by hand:
    /// EXTENDER_GAME_COPY (never Steam's own folder), EXTENDER_BASE (empty), and for a trial of an
    /// unpinned release EXTENDER_VERSION, EXTENDER_ZIP, EXTENDER_BUILD, EXTENDER_GAME.
    #[test]
    #[ignore = "needs a copy of the real game"]
    fn a_real_installation_into_a_copy_of_the_game() {
        let set = |name: &str| std::env::var(name).ok();
        let leak = |name: &str| -> &'static str { Box::leak(set(name).unwrap().into_boxed_str()) };
        let (game, base) = (PathBuf::from(leak("EXTENDER_GAME_COPY")), PathBuf::from(leak("EXTENDER_BASE")));
        assert!(!game.to_string_lossy().to_lowercase().contains("steamapps"), "a copy, never the game itself");
        let pin = if set("EXTENDER_VERSION").is_some() {
            AcceleratorPin {
                platform: WINDOWS_X64,
                version: leak("EXTENDER_VERSION"),
                zip_sha256: leak("EXTENDER_ZIP"),
                game_builds: Box::leak(Box::new([(leak("EXTENDER_BUILD"), leak("EXTENDER_GAME"))])),
            }
        } else {
            PINS[0]
        };
        println!("pin {pin:?}");
        struct UpTo(crate::release_install::HttpReleaseDownloader);
        impl ReleaseDownloader for UpTo {
            fn download(&self, url: &str, limit: u64) -> Result<Vec<u8>, AppError> {
                self.0.download_up_to(url, limit)
            }
        }
        let http = UpTo(crate::release_install::HttpReleaseDownloader::new().unwrap());
        for round in 1..=2 {
            assert_eq!(install(&base, &game, &pin, &http).unwrap(), pin.version);
            let now = status(Some(&base), &[pin]);
            println!("round {round}: {} {:?}", sha256_hex(&std::fs::read(game.join(LIBRARY)).unwrap()), now.game);
            assert!(now.in_game && !now.needs_repair);
            assert_eq!(now.game.unwrap().fit, crate::game_files::GameFit::Fits);
            if round == 1 {
                assert!(remove(&base, Some(&game)).unwrap());
                assert!(!game.join(LIBRARY).exists() && !base.join(USER_FOLDER_NAME).exists());
                println!("removed, nothing left");
            }
        }
    }

    #[test]
    fn removal_leaves_a_file_that_another_tool_put_in_its_place() {
        let base = tempfile::tempdir().unwrap();
        let game = tempfile::tempdir().unwrap();
        std::fs::write(game.path().join("hoi4.exe"), b"game").unwrap();
        let (download, pin) = release("0.1.0", b"one");
        install(base.path(), game.path(), &pin, &download).unwrap();
        std::fs::write(game.path().join(LIBRARY), b"another tool").unwrap();
        assert!(remove(base.path(), Some(game.path())).unwrap());
        assert_eq!(
            std::fs::read(game.path().join(LIBRARY)).unwrap(),
            b"another tool"
        );
    }
}
