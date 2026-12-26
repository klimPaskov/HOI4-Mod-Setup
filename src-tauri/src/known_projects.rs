//! The mods this computer's Setup knows, for the Home page.
//!
//! The list is not kept anywhere: it is read each time from the install
//! journals of every Setup version and from the lock files in the game's own
//! mod folder, so a mod set up long ago appears without having been recorded.
//! The app's data folder only adds when a mod was last opened and which ones
//! the person took off the list. Nothing here writes into a mod.

use crate::models::TransactionJournal;
use crate::paths::{
    application_data_root, hoi4_user_mod_directory, user_facing_path, validate_project_root,
};
use crate::security::path_has_link_component;
use crate::AppError;
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const STORE_FILE: &str = "known-projects.json";
const LOCK_FILE: &str = ".hoi4-mod-setup/install.lock.json";
const MAX_COVER_BYTES: u64 = 8 * 1024 * 1024;
const MAX_TEXT_BYTES: u64 = 16 * 1024 * 1024;
static STORE_WRITES: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InterruptedSetup {
    pub transaction_id: String,
    pub state: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct KnownProject {
    pub project_root: String,
    pub shown_path: String,
    pub name: String,
    pub last_used: Option<String>,
    pub clients: Vec<String>,
    pub primary_client: Option<String>,
    /// `ready`, `interrupted` or `missing`.
    pub state: String,
    pub interrupted: Option<InterruptedSetup>,
    pub source_commit: Option<String>,
}

/// What the app itself remembers. A damaged file costs the dates, never the list.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Store {
    #[serde(default)]
    used: BTreeMap<String, UsedProject>,
    #[serde(default)]
    forgotten: BTreeSet<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct UsedProject {
    root: String,
    at: String,
}

#[derive(Default)]
struct Found {
    root: PathBuf,
    journal: Option<TransactionJournal>,
    interrupted: Option<TransactionJournal>,
}

/// One key per folder: Windows paths differ in case and in their `\\?\` prefix.
fn key(root: &Path) -> String {
    let shown = user_facing_path(root);
    let shown = shown.trim_end_matches(['/', '\\']);
    if cfg!(target_os = "windows") {
        shown.replace('/', "\\").to_lowercase()
    } else {
        shown.to_owned()
    }
}

fn read_store(app_root: &Path) -> Store {
    read_bounded(&app_root.join(STORE_FILE), MAX_TEXT_BYTES)
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn change_store(app_root: &Path, change: impl FnOnce(&mut Store)) -> Result<(), AppError> {
    let _guard = STORE_WRITES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut store = read_store(app_root);
    change(&mut store);
    crate::security::atomic_write(
        &app_root.join(STORE_FILE),
        &serde_json::to_vec_pretty(&store)?,
    )
}

/// The bytes of a regular file no larger than `limit`. Links are not followed.
fn read_bounded(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let metadata = std::fs::symlink_metadata(path).ok()?;
    if !metadata.is_file() || metadata.len() > limit || path_has_link_component(path) {
        return None;
    }
    std::fs::read(path).ok()
}

fn descriptor(root: &Path) -> Option<crate::models::Descriptor> {
    let bytes = read_bounded(&root.join("descriptor.mod"), MAX_TEXT_BYTES)?;
    crate::descriptors::parse_descriptor(&bytes).ok()
}

fn folder_name(root: &Path) -> String {
    root.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| user_facing_path(root))
}

fn time(value: &str) -> Option<chrono::DateTime<chrono::Utc>> {
    chrono::DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|value| value.with_timezone(&chrono::Utc))
}

fn newer(left: &TransactionJournal, right: Option<&TransactionJournal>) -> bool {
    right.is_none_or(|right| time(&left.updated_at) > time(&right.updated_at))
}

/// Every mod of the journals and of the game's mod folder, newest first.
pub fn list(app_root: &Path, mod_directory: Option<&Path>) -> Vec<KnownProject> {
    let store = read_store(app_root);
    let mut found: BTreeMap<String, Found> = BTreeMap::new();
    for journal in crate::transaction::readable_journals(app_root) {
        let root = PathBuf::from(&journal.project_root);
        if journal.project_root.is_empty() || !root.is_absolute() {
            continue;
        }
        let entry = found.entry(key(&root)).or_default();
        entry.root = root;
        if !crate::transaction::transaction_state_is_terminal(&journal.state)
            && newer(&journal, entry.interrupted.as_ref())
        {
            entry.interrupted = Some(journal.clone());
        }
        if newer(&journal, entry.journal.as_ref()) {
            entry.journal = Some(journal);
        }
    }
    for root in mod_directory
        .and_then(|directory| std::fs::read_dir(directory).ok())
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.join(LOCK_FILE).is_file())
    {
        found.entry(key(&root)).or_default().root = root;
    }
    for (project, used) in &store.used {
        found.entry(project.clone()).or_insert_with(|| Found {
            root: PathBuf::from(&used.root),
            ..Found::default()
        });
    }

    let mut projects: Vec<KnownProject> = found
        .into_iter()
        .filter(|(project, _)| !store.forgotten.contains(project))
        .filter_map(|(project, found)| describe(found, store.used.get(&project)))
        .collect();
    projects.sort_by(|left, right| {
        let at = |project: &KnownProject| project.last_used.as_deref().and_then(time);
        at(right)
            .cmp(&at(left))
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });
    projects
}

/// `None` for a folder without a finished or stoppable setup, such as one that was
/// rolled back, and for a deleted folder this list never showed as opened.
fn describe(found: Found, used: Option<&UsedProject>) -> Option<KnownProject> {
    let root = &found.root;
    // Every command refuses a path through a link, so a row for it could do nothing.
    if path_has_link_component(root) {
        return None;
    }
    let lock = read_bounded(&root.join(LOCK_FILE), MAX_TEXT_BYTES)
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .and_then(|value| crate::migrations::migrate_lock(value).ok());
    let state = if found.interrupted.is_some() {
        "interrupted"
    } else if root.join(LOCK_FILE).is_file() {
        "ready"
    } else if used.is_some() && !root.is_dir() {
        "missing"
    } else {
        return None;
    };
    let (primary_client, others) = match (&lock, &found.journal) {
        (Some(lock), _) => (
            Some(lock.primary_coding_environment.clone()),
            lock.additional_coding_environments.clone(),
        ),
        (None, Some(journal)) => (
            Some(journal.primary_coding_environment.clone()),
            journal.additional_coding_environments.clone(),
        ),
        (None, None) => (None, Vec::new()),
    };
    let mut clients: Vec<String> = Vec::new();
    for client in primary_client.iter().cloned().chain(others) {
        if !client.is_empty() && !clients.contains(&client) {
            clients.push(client);
        }
    }
    let last_used = [
        used.map(|used| used.at.clone()),
        lock.as_ref().and_then(|lock| lock.updated_at.clone()),
        lock.as_ref().map(|lock| lock.installed_at.clone()),
        found
            .journal
            .as_ref()
            .map(|journal| journal.updated_at.clone()),
    ]
    .into_iter()
    .flatten()
    .filter(|value| time(value).is_some())
    .max_by_key(|value| time(value));
    let shown_path = user_facing_path(root);
    Some(KnownProject {
        name: descriptor(root)
            .and_then(|descriptor| descriptor.fields.get("name").cloned())
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| folder_name(root)),
        project_root: shown_path.clone(),
        shown_path,
        last_used,
        clients,
        primary_client: primary_client.filter(|client| !client.is_empty()),
        state: state.into(),
        interrupted: found.interrupted.map(|journal| InterruptedSetup {
            transaction_id: journal.transaction_id.to_string(),
            state: journal.state,
        }),
        source_commit: lock
            .map(|lock| lock.source.revision)
            .filter(|revision| !revision.is_empty()),
    })
}

/// The mod's own picture as a data address, or `None`. Only a mod Setup set up is read.
pub fn cover(root: &Path) -> Option<String> {
    let (root, _) = validate_project_root(root).ok()?;
    if !root.join(LOCK_FILE).is_file() {
        return None;
    }
    let named = descriptor(&root)
        .and_then(|descriptor| descriptor.fields.get("picture").cloned())
        .filter(|name| {
            Path::new(name).file_name().and_then(|name| name.to_str()) == Some(name.as_str())
        });
    for name in named.iter().map(String::as_str).chain(["thumbnail.png"]) {
        let Some(bytes) = read_bounded(&root.join(name), MAX_COVER_BYTES) else {
            continue;
        };
        let kind = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "png"
        } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
            "jpeg"
        } else {
            continue;
        };
        let text = base64::engine::general_purpose::STANDARD.encode(bytes);
        return Some(format!("data:image/{kind};base64,{text}"));
    }
    None
}

pub fn remember(app_root: &Path, root: &Path) -> Result<(), AppError> {
    let (root, _) = validate_project_root(root)?;
    let project = key(&root);
    change_store(app_root, |store| {
        store.forgotten.remove(&project);
        store.used.insert(
            project,
            UsedProject {
                root: user_facing_path(&root),
                at: chrono::Utc::now().to_rfc3339(),
            },
        );
    })
}

pub fn forget(app_root: &Path, root: &Path) -> Result<(), AppError> {
    let project = key(root);
    change_store(app_root, |store| {
        store.used.remove(&project);
        store.forgotten.insert(project);
    })
}

#[tauri::command(async)]
pub fn known_projects() -> Result<Vec<KnownProject>, String> {
    let app_root = application_data_root().map_err(|error| error.to_string())?;
    // Without the game there is no mod folder, and the journals still answer.
    let mods = hoi4_user_mod_directory().ok();
    Ok(list(&app_root, mods.as_deref()))
}

#[tauri::command(async)]
pub fn known_project_cover(project_root: String) -> Option<String> {
    cover(Path::new(&project_root))
}

#[tauri::command(async)]
pub fn remember_project_use(project_root: String) -> Result<(), String> {
    let app_root = application_data_root().map_err(|error| error.to_string())?;
    remember(&app_root, Path::new(&project_root)).map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn forget_project(project_root: String) -> Result<(), String> {
    let app_root = application_data_root().map_err(|error| error.to_string())?;
    forget(&app_root, Path::new(&project_root)).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A real folder without links in its path, which macOS temp folders have.
    fn folder() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = PathBuf::from(user_facing_path(&dir.path().canonicalize().unwrap()));
        (dir, root)
    }

    fn set_up_mod(root: &Path, name: &str, installed_at: &str) {
        std::fs::create_dir_all(root.join(".hoi4-mod-setup")).unwrap();
        std::fs::write(root.join("descriptor.mod"), format!("name=\"{name}\"\n")).unwrap();
        // The fields every lock since 1.0 has, without the ones later versions added.
        let lock = json!({
            "schema_version": "1.0.0",
            "project_id": "example_mod",
            "installed_at": installed_at,
            "source": {"repository": "https://github.com/hoopsmc/hoi4-agentic-modding", "mode": "latest",
                       "revision": "0123456789abcdef0123456789abcdef01234567", "manifest_sha256": "00"},
            "components": [], "files": [], "merge_choices": [], "optional_workflows": {}, "local_modifications": []
        });
        std::fs::write(root.join(LOCK_FILE), lock.to_string()).unwrap();
    }

    fn write_journal(app: &Path, root: &Path, state: &str, updated_at: &str) -> String {
        let id = uuid::Uuid::new_v4().to_string();
        let directory = app.join("transactions").join(&id);
        std::fs::create_dir_all(&directory).unwrap();
        let journal = json!({
            "schema_version": "1.0.0", "transaction_id": id, "project_id": "example_mod",
            "project_root": root, "primary_coding_environment": "codex", "state": state,
            "created_at": updated_at, "updated_at": updated_at, "last_checkpoint": "staging",
            "stages": [], "operations": [],
            "recovery": {"resume_allowed": true, "rollback_allowed": false, "discard_staging_allowed": true,
                         "project_apply_started": false, "recommended_action": "resume"}
        });
        std::fs::write(directory.join("journal.json"), journal.to_string()).unwrap();
        id
    }

    #[test]
    fn mods_of_every_version_appear_without_having_been_recorded() {
        let (_keep, base) = folder();
        let (app, mods) = (base.join("app"), base.join("mod"));
        let elsewhere = base.join("elsewhere");
        set_up_mod(&mods.join("old"), "Old Mod", "2026-10-01T10:00:00Z");
        set_up_mod(&elsewhere, "Away From The Game", "2026-12-01T10:00:00Z");
        write_journal(&app, &elsewhere, "completed", "2026-12-01T10:00:00Z");
        std::fs::create_dir_all(mods.join("not_ours")).unwrap();

        let projects = list(&app, Some(&mods));
        let names: Vec<_> = projects
            .iter()
            .map(|project| project.name.as_str())
            .collect();
        assert_eq!(names, ["Away From The Game", "Old Mod"]);
        assert!(projects.iter().all(|project| project.state == "ready"));
        assert_eq!(projects[1].primary_client.as_deref(), Some("codex"));
        assert!(projects[1].source_commit.is_some());
    }

    #[test]
    fn a_stopped_setup_is_offered_and_an_undone_one_is_not() {
        let (_keep, base) = folder();
        let app = base.join("app");
        let id = write_journal(
            &app,
            &base.join("stopped"),
            "staging",
            "2026-12-20T10:00:00Z",
        );
        write_journal(
            &app,
            &base.join("undone"),
            "rolled_back",
            "2026-12-21T10:00:00Z",
        );
        write_journal(
            &app,
            &base.join("deleted"),
            "completed",
            "2026-12-22T10:00:00Z",
        );
        std::fs::create_dir_all(app.join("transactions/broken")).unwrap();
        std::fs::write(app.join("transactions/broken/journal.json"), "not json").unwrap();

        let projects = list(&app, None);
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "stopped");
        assert_eq!(projects[0].state, "interrupted");
        assert_eq!(projects[0].interrupted.as_ref().unwrap().transaction_id, id);
    }

    #[test]
    fn opening_forgetting_and_losing_a_mod_change_only_the_list() {
        let (_keep, base) = folder();
        let (app, mods) = (base.join("app"), base.join("mod"));
        let (first, second) = (mods.join("first"), mods.join("second"));
        set_up_mod(&first, "First", "2026-10-01T10:00:00Z");
        set_up_mod(&second, "Second", "2026-11-01T10:00:00Z");
        remember(&app, &first).unwrap();
        assert_eq!(list(&app, Some(&mods))[0].name, "First");

        forget(&app, &second).unwrap();
        assert_eq!(list(&app, Some(&mods)).len(), 1);
        assert!(second.join(LOCK_FILE).is_file());
        remember(&app, &second).unwrap();
        assert_eq!(list(&app, Some(&mods)).len(), 2);

        std::fs::rename(&first, base.join("moved")).unwrap();
        let lost = list(&app, Some(&mods));
        assert_eq!(
            lost.iter()
                .find(|project| project.name == "first")
                .unwrap()
                .state,
            "missing"
        );

        std::fs::write(app.join(STORE_FILE), "damaged").unwrap();
        assert_eq!(list(&app, Some(&mods)).len(), 1);
    }

    #[test]
    fn the_cover_is_a_real_picture_of_a_mod_setup_knows() {
        let (_keep, base) = folder();
        let root = base.join("mod");
        set_up_mod(&root, "Covered", "2026-10-01T10:00:00Z");
        assert_eq!(cover(&root), None);
        std::fs::write(root.join("thumbnail.png"), b"not a picture").unwrap();
        assert_eq!(cover(&root), None);
        std::fs::write(root.join("thumbnail.png"), b"\x89PNG\r\n\x1a\nrest").unwrap();
        assert!(cover(&root).unwrap().starts_with("data:image/png;base64,"));
        std::fs::remove_file(root.join(LOCK_FILE)).unwrap();
        assert_eq!(cover(&root), None);
    }
}
