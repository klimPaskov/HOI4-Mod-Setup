//! Anonymous usage reports under the improvement loop contract
//! (hoi4-factory `docs/02-architecture/improvement-loop-contract.md`,
//! sections 1 to 3). Schema `usage-record/1`.
//!
//! One key, `share_usage_data` in `~/.hoi4-agent/settings.json`, beside
//! `install_id`. A missing key means no. Records wait in
//! `~/.hoi4-agent/usage-data/outbox.jsonl`, shared with the kit and the MCP
//! tools, and move to `sent.jsonl` once the store accepted them. The row
//! shapes match the shared Python library (`improvement/lib/usage_record.py`)
//! byte for byte in meaning, so either sender can send the other's records.
//!
//! Every function takes the folder explicitly, so tests never touch the real
//! home folder. The HTTP client here is blocking: call the senders from a
//! plain thread or `spawn_blocking`, never on the async runtime.

use chrono::{DateTime, NaiveDate, TimeDelta, Utc};
use regex::Regex;
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

pub const SCHEMA: &str = "usage-record/1";
pub const ENDPOINT: &str = "https://hoi4-improvement-loop.hoops-mccann-dev1-3892.workers.dev/v1/records";
pub const SETTING: &str = "share_usage_data";
pub const INSTALL_ID: &str = "install_id";
pub const MAX_RECORD_BYTES: usize = 4096;
pub const NOTE_MAX: usize = 160;
pub const OUTBOX_MAX_RECORDS: usize = 1000;
pub const OUTBOX_MAX_DAYS: i64 = 30;
pub const BATCH: usize = 50;
/// The longest a failed sender waits before the next start tries again.
pub const MAX_RETRY_WAIT_HOURS: i64 = 48;
pub const CLIENT_VERSION: &str = env!("CARGO_PKG_VERSION");

/// The contract's paragraph, word for word (section 2).
pub const CONSENT_PARAGRAPH: &str = "Help improve these tools. When this is on, the tools send short anonymous reports: the kind of task, whether it worked, which tool step failed with its error code, counts such as retries, your system and agent type, a random id you can reset, and sometimes one generic sentence about a feature you missed, shown to you first. They never send your prompts or conversations, your mod's files or names, file paths, account names or keys. Reports are kept for 180 days. You can turn this off at any time, and ~/.hoi4-agent/usage-data/sent.jsonl lists every report sent.";

const CLIENTS: &[&str] = &[
    "setup",
    "kit",
    "agent_tools",
    "imagegen",
    "live_tools",
    "chaosx",
];
const OS_VALUES: &[&str] = &["windows", "macos", "linux"];
const AGENT_CLIENTS: &[&str] = &["claude_code", "codex", "other", "none"];
const MODEL_FAMILIES: &[&str] = &["haiku", "sonnet", "opus", "fable", "gpt", "other", "none"];
const TASK_CATEGORIES: &[&str] = &[
    "country_setup",
    "focus_tree",
    "events",
    "decisions",
    "ideas",
    "technology",
    "characters",
    "map",
    "localisation",
    "interface",
    "graphics",
    "portraits",
    "units_3d",
    "ai",
    "balance",
    "compatibility",
    "crash_debug",
    "live_testing",
    "install_setup",
    "release",
    "explain",
    "other",
];
const REQUEST_SHAPES: &[&str] = &[
    "broad_idea",
    "detailed_spec",
    "fix",
    "question",
    "continue",
    "review",
];
const AUTONOMY: &[&str] = &["interactive", "balanced", "autonomous"];
const OUTCOMES: &[&str] = &[
    "worked",
    "worked_after_retry",
    "refused",
    "failed",
    "abandoned",
];
const CORRECTIONS: &[&str] = &[
    "ignored_instruction",
    "wrong_target",
    "too_many_questions",
    "stopped_early",
    "broke_mod",
    "other",
];
const COUNTS: &[&str] = &["tool_calls", "retries", "turns", "duration_s"];
const REQUIRED: &[&str] = &[
    "schema",
    "record_id",
    "install_id",
    "client",
    "client_version",
    "os",
    "agent_client",
    "model_family",
    "task_category",
    "request_shape",
    "autonomy",
    "outcome",
];
const OPTIONAL: &[&str] = &[
    "tools_used",
    "faults",
    "failed_checks",
    "corrections",
    "counts",
    "missing_capability",
    "note",
];

fn enums() -> [(&'static str, &'static [&'static str]); 8] {
    [
        ("client", CLIENTS),
        ("os", OS_VALUES),
        ("agent_client", AGENT_CLIENTS),
        ("model_family", MODEL_FAMILIES),
        ("task_category", TASK_CATEGORIES),
        ("request_shape", REQUEST_SHAPES),
        ("autonomy", AUTONOMY),
        ("outcome", OUTCOMES),
    ]
}

fn regex(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).expect("usage record pattern compiles"))
}

fn name_re() -> &'static Regex {
    static CELL: OnceLock<Regex> = OnceLock::new();
    regex(&CELL, r"^[A-Za-z0-9_:.-]{1,64}$")
}

fn uuid_re() -> &'static Regex {
    static CELL: OnceLock<Regex> = OnceLock::new();
    regex(
        &CELL,
        r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    )
}

fn version_re() -> &'static Regex {
    static CELL: OnceLock<Regex> = OnceLock::new();
    regex(
        &CELL,
        r"^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})(-[0-9A-Za-z.-]{1,32})?$",
    )
}

/// The pattern part of the note filter, the same rules the Worker runs. A
/// kit record in the shared outbox may carry a note the kit already checked
/// against the workspace; this repeats only the shape checks.
fn note_rules() -> &'static [Regex] {
    static CELL: OnceLock<Vec<Regex>> = OnceLock::new();
    CELL.get_or_init(|| {
        [
            r"[A-Za-z]:[\\/]|[A-Za-z0-9_][\\/][A-Za-z0-9_]|(^|\s)[\\/][A-Za-z0-9_]",
            r"\b[A-Za-z0-9_]+\.[A-Za-z]{2,5}\b",
            r"(?i)https?://|www\.|\b[A-Za-z0-9_-]+\.(com|org|net|io|dev|gg|app)\b",
            r"\S@\S+\.\S",
            r"(^|[^A-Za-z0-9_])@[A-Za-z0-9_]|<@",
            r"[0-9]{7,}",
            r"(^|[^A-Za-z0-9])(sk|pk|rk)-|\bgh[pousr]_|github_pat_|\bxox[a-z]-|\bAKIA|\beyJ",
        ]
        .iter()
        .map(|pattern| Regex::new(pattern).expect("note pattern compiles"))
        .collect()
    })
}

fn secret_run_re() -> &'static Regex {
    static CELL: OnceLock<Regex> = OnceLock::new();
    regex(&CELL, r"[A-Za-z0-9_+/=-]{20,}")
}

/// Whether a note has a path, file name, link, email, handle, long number or
/// token shape.
pub fn note_has_pattern(text: &str) -> bool {
    note_rules().iter().any(|rule| rule.is_match(text))
        || secret_run_re().find_iter(text).any(|run| {
            let run = run.as_str();
            run.chars().any(|c| c.is_ascii_alphabetic()) && run.chars().any(|c| c.is_ascii_digit())
        })
}

fn is_name(value: &Value) -> bool {
    value.as_str().is_some_and(|text| name_re().is_match(text))
}

fn is_count(value: &Value) -> bool {
    // A JSON float (1.5) is neither u64 nor i64, and a bool is its own type.
    value.as_u64().is_some_and(|number| number <= 1_000_000)
}

/// Every way the record breaks `usage-record/1`. Empty means valid.
pub fn validate(record: &Value) -> Vec<String> {
    let Some(object) = record.as_object() else {
        return vec!["the record is not an object".into()];
    };
    let mut problems = Vec::new();
    for key in object.keys() {
        if !REQUIRED.contains(&key.as_str()) && !OPTIONAL.contains(&key.as_str()) {
            problems.push(format!("unknown field {key}"));
        }
    }
    for key in REQUIRED {
        if !object.contains_key(*key) {
            problems.push(format!("missing field {key}"));
        }
    }
    if let Some(schema) = object.get("schema") {
        if schema != SCHEMA {
            problems.push("schema is not usage-record/1".into());
        }
    }
    for key in ["record_id", "install_id"] {
        if let Some(value) = object.get(key) {
            if !value.as_str().is_some_and(|text| uuid_re().is_match(text)) {
                problems.push(format!("{key} is not a random UUID"));
            }
        }
    }
    if let Some(value) = object.get("client_version") {
        if !value
            .as_str()
            .is_some_and(|text| version_re().is_match(text))
        {
            problems.push("client_version is not a version".into());
        }
    }
    for (key, allowed) in enums() {
        if let Some(value) = object.get(key) {
            if !value.as_str().is_some_and(|text| allowed.contains(&text)) {
                problems.push(format!("{key} is not one of the fixed values"));
            }
        }
    }
    for (key, limit) in [("tools_used", 30usize), ("failed_checks", 10)] {
        if let Some(value) = object.get(key) {
            let ok = value
                .as_array()
                .is_some_and(|items| items.len() <= limit && items.iter().all(is_name));
            if !ok {
                problems.push(format!("{key} must be a list of at most {limit} names"));
            }
        }
    }
    if let Some(value) = object.get("faults") {
        match value.as_array() {
            Some(faults) if faults.len() <= 10 => {
                for fault in faults {
                    let ok = fault.as_object().is_some_and(|fault| {
                        fault.len() == 2
                            && fault.get("tool").is_some_and(is_name)
                            && fault.get("code").is_some_and(is_name)
                    });
                    if !ok {
                        problems.push("a fault must hold only a tool name and a code".into());
                    }
                }
            }
            _ => problems.push("faults must be a list of at most 10".into()),
        }
    }
    for (key, allowed) in [("corrections", CORRECTIONS), ("counts", COUNTS)] {
        if let Some(value) = object.get(key) {
            let Some(map) = value.as_object() else {
                problems.push(format!("{key} must be an object"));
                continue;
            };
            for (name, number) in map {
                if !allowed.contains(&name.as_str()) {
                    problems.push(format!("{key} has an unknown kind {name}"));
                } else if !is_count(number) {
                    problems.push(format!("{key}.{name} must be a whole number from 0"));
                }
            }
        }
    }
    if let Some(value) = object.get("missing_capability") {
        if !value.is_boolean() {
            problems.push("missing_capability must be true or false".into());
        }
    }
    if let Some(value) = object.get("note") {
        match value.as_str() {
            Some(note) if (1..=NOTE_MAX).contains(&note.chars().count()) => {
                if note_has_pattern(note) {
                    problems.push("note holds a path, name, link or token shape".into());
                }
            }
            _ => problems.push(format!("note must be text of 1 to {NOTE_MAX} characters")),
        }
    }
    if !serde_json::to_vec(record).is_ok_and(|bytes| bytes.len() <= MAX_RECORD_BYTES) {
        problems.push(format!("the record is over {MAX_RECORD_BYTES} bytes"));
    }
    problems
}

/// `~/.hoi4-agent` of the person running the app.
pub fn agent_home() -> Option<PathBuf> {
    let variable = if cfg!(target_os = "windows") {
        "USERPROFILE"
    } else {
        "HOME"
    };
    std::env::var_os(variable)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .map(|home| home.join(".hoi4-agent"))
}

fn settings_path(home: &Path) -> PathBuf {
    home.join("settings.json")
}

fn data_dir(home: &Path) -> PathBuf {
    home.join("usage-data")
}

pub fn outbox_path(home: &Path) -> PathBuf {
    data_dir(home).join("outbox.jsonl")
}

pub fn sent_path(home: &Path) -> PathBuf {
    data_dir(home).join("sent.jsonl")
}

fn retry_path(home: &Path) -> PathBuf {
    data_dir(home).join("setup-retry.json")
}

/// The settings object. `Ok(empty)` without a file; an error when the file
/// is not a JSON object, so a write never replaces what another tool keeps.
fn read_settings(home: &Path) -> Result<Map<String, Value>, String> {
    let text = match fs::read_to_string(settings_path(home)) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(_) => return Err("the settings file could not be read".into()),
    };
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Ok(Map::new());
    }
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(object)) => Ok(object),
        _ => {
            Err("~/.hoi4-agent/settings.json is not a JSON object, so it was left as it is".into())
        }
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "the settings folder is not available".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|_| "the settings folder could not be created".to_string())?;
    let temporary = path.with_extension("tmp");
    fs::write(&temporary, bytes)
        .map_err(|_| "the settings file could not be written".to_string())?;
    fs::rename(&temporary, path).map_err(|_| "the settings file could not be saved".to_string())
}

/// Merge the given keys into the settings file and keep every other key.
fn merge_settings(home: &Path, entries: &[(&str, Value)]) -> Result<Map<String, Value>, String> {
    let mut settings = read_settings(home)?;
    for (key, value) in entries {
        settings.insert((*key).to_owned(), value.clone());
    }
    let mut text = serde_json::to_string_pretty(&Value::Object(settings.clone()))
        .map_err(|_| "the settings could not be encoded".to_string())?;
    text.push('\n');
    write_atomic(&settings_path(home), text.as_bytes())?;
    Ok(settings)
}

/// `Some(true)` or `Some(false)` once the user answered; `None` when the key
/// is missing or not a boolean, which means no.
pub fn consent(home: &Path) -> Option<bool> {
    read_settings(home)
        .ok()
        .and_then(|settings| settings.get(SETTING).and_then(Value::as_bool))
}

pub fn install_id(home: &Path) -> Option<String> {
    read_settings(home).ok().and_then(|settings| {
        settings
            .get(INSTALL_ID)
            .and_then(Value::as_str)
            .filter(|id| uuid_re().is_match(id))
            .map(str::to_owned)
    })
}

fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn remove_file(path: &Path) {
    let _ = fs::remove_file(path);
}

/// Record the user's answer, which the UI calls only once the user confirmed.
/// Yes makes an install id when there is none. No empties the outbox.
pub fn set_consent(home: &Path, share: bool) -> Result<UsageStatus, String> {
    let mut entries = vec![(SETTING, Value::Bool(share))];
    if share && install_id(home).is_none() {
        entries.push((INSTALL_ID, Value::String(new_id())));
    }
    merge_settings(home, &entries)?;
    if !share {
        remove_file(&outbox_path(home));
        remove_file(&retry_path(home));
    }
    Ok(status(home))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct UsageStatus {
    pub share_usage_data: Option<bool>,
    pub install_id: Option<String>,
    pub pending: usize,
    pub sent: usize,
    pub sent_file: String,
}

pub fn status(home: &Path) -> UsageStatus {
    UsageStatus {
        share_usage_data: consent(home),
        install_id: install_id(home),
        pending: read_rows(&outbox_path(home)).len(),
        sent: read_rows(&sent_path(home)).len(),
        sent_file: "~/.hoi4-agent/usage-data/sent.jsonl".into(),
    }
}

fn read_rows(path: &Path) -> Vec<Map<String, Value>> {
    let Ok(text) = fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|line| match serde_json::from_str::<Value>(line) {
            Ok(Value::Object(row)) => Some(row),
            _ => None,
        })
        .collect()
}

fn write_rows(path: &Path, rows: &[Map<String, Value>]) -> Result<(), String> {
    let mut text = String::new();
    for row in rows {
        text.push_str(
            &serde_json::to_string(row).map_err(|_| "a record could not be encoded".to_string())?,
        );
        text.push('\n');
    }
    write_atomic(path, text.as_bytes())
}

fn day(date: NaiveDate) -> String {
    date.format("%Y-%m-%d").to_string()
}

/// Keep at most 1,000 records from the last 30 days, dropping the oldest.
pub fn trim(rows: Vec<Map<String, Value>>, today: NaiveDate) -> Vec<Map<String, Value>> {
    let oldest = today
        .checked_sub_signed(TimeDelta::days(OUTBOX_MAX_DAYS))
        .map(day)
        .unwrap_or_default();
    let mut rows = rows
        .into_iter()
        .filter(|row| {
            row.get("queued")
                .and_then(Value::as_str)
                .is_some_and(|queued| queued >= oldest.as_str())
                && row.get("record").is_some_and(Value::is_object)
        })
        .collect::<Vec<_>>();
    if rows.len() > OUTBOX_MAX_RECORDS {
        let excess = rows.len() - OUTBOX_MAX_RECORDS;
        rows.drain(..excess);
    }
    rows
}

/// Append the record to the outbox when the key is `true` at write time and
/// the record is valid. Returns whether it was written.
pub fn emit(home: &Path, record: &Value, today: NaiveDate) -> Result<bool, String> {
    if consent(home) != Some(true) || !validate(record).is_empty() {
        return Ok(false);
    }
    let mut row = Map::new();
    row.insert("queued".into(), Value::String(day(today)));
    row.insert("record".into(), record.clone());
    let mut rows = read_rows(&outbox_path(home));
    rows.push(row);
    write_rows(&outbox_path(home), &trim(rows, today))?;
    Ok(true)
}

/// Which setup run a record describes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SetupRun {
    Install,
    Update,
    Repair,
}

impl SetupRun {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "install" => Some(Self::Install),
            "update" => Some(Self::Update),
            "repair" => Some(Self::Repair),
            _ => None,
        }
    }

    /// The fixed `request_shape` of each run: a new setup is the wizard's
    /// detailed choices, an update continues an install, a repair fixes one.
    fn request_shape(self) -> &'static str {
        match self {
            Self::Install => "detailed_spec",
            Self::Update => "continue",
            Self::Repair => "fix",
        }
    }
}

pub fn current_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

/// The record's `agent_client` for the coding environment Setup configured
/// first. Any client other than Claude Code and Codex is `other`.
pub fn agent_client(primary_environment: &str) -> &'static str {
    match primary_environment {
        "claude_code" => "claude_code",
        "codex" => "codex",
        "" | "none" => "none",
        _ => "other",
    }
}

/// One record for one setup run, built from fixed values only: no path, no
/// name and no mod content. `outcome` must be one of the contract's values.
pub fn setup_run_record(
    install_id: &str,
    run: SetupRun,
    outcome: &str,
    primary_environment: &str,
    retries: u64,
    duration_s: u64,
) -> Value {
    json!({
        "schema": SCHEMA,
        "record_id": new_id(),
        "install_id": install_id,
        "client": "setup",
        "client_version": CLIENT_VERSION,
        "os": current_os(),
        "agent_client": agent_client(primary_environment),
        "model_family": "none",
        "task_category": "install_setup",
        "request_shape": run.request_shape(),
        "autonomy": "interactive",
        "outcome": outcome,
        "counts": {
            "retries": retries.min(1_000_000),
            "duration_s": duration_s.min(1_000_000),
        },
    })
}

/// Queue the record of one setup run. Nothing is built or written unless the
/// key is `true`.
pub fn emit_setup_run(
    home: &Path,
    run: SetupRun,
    outcome: &str,
    primary_environment: &str,
    retries: u64,
    duration_s: u64,
    today: NaiveDate,
) -> Result<bool, String> {
    if consent(home) != Some(true) {
        return Ok(false);
    }
    let Some(id) = install_id(home) else {
        return Ok(false);
    };
    let record = setup_run_record(&id, run, outcome, primary_environment, retries, duration_s);
    emit(home, &record, today)
}

/// How the sender reaches the store. The real one is [`HttpTransport`].
pub trait Transport {
    /// POST a JSON body. Returns the status (0 when unreachable) and the
    /// parsed answer (`{}` when it is not JSON).
    fn post(&self, url: &str, body: &[u8]) -> (u16, Value);
    fn delete(&self, url: &str) -> (u16, Value);
}

/// A blocking HTTP client. Build, use and drop it off the async runtime.
pub struct HttpTransport {
    client: Option<reqwest::blocking::Client>,
}

impl HttpTransport {
    pub fn new() -> Self {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(format!("hoi4-usage-record/{CLIENT_VERSION}"))
            .build()
            .ok();
        Self { client }
    }

    fn answer(result: reqwest::Result<reqwest::blocking::Response>) -> (u16, Value) {
        match result {
            Ok(response) => {
                let status = response.status().as_u16();
                let body = response
                    .bytes()
                    .ok()
                    .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
                    .unwrap_or_else(|| json!({}));
                (status, body)
            }
            Err(_) => (0, json!({})),
        }
    }
}

impl Default for HttpTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl Transport for HttpTransport {
    fn post(&self, url: &str, body: &[u8]) -> (u16, Value) {
        let Some(client) = &self.client else {
            return (0, json!({}));
        };
        Self::answer(
            client
                .post(url)
                .header("content-type", "application/json")
                .body(body.to_vec())
                .send(),
        )
    }

    fn delete(&self, url: &str) -> (u16, Value) {
        let Some(client) = &self.client else {
            return (0, json!({}));
        };
        Self::answer(client.delete(url).send())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SendResult {
    pub sent: usize,
    pub refused: usize,
    pub kept: usize,
    /// `off`, `ok`, `waiting`, `store unavailable (<status>)` or `store unreachable`.
    pub status: String,
}

/// Post the outbox in batches of 50. Accepted records move to `sent.jsonl`.
/// Records the store refused, or that fail the schema here, are dropped,
/// because they would be refused again. When the store is down the outbox
/// stays as it is. The key is read again first: off empties the outbox.
pub fn send(
    home: &Path,
    endpoint: &str,
    transport: &dyn Transport,
    today: NaiveDate,
) -> SendResult {
    let mut result = SendResult {
        sent: 0,
        refused: 0,
        kept: 0,
        status: "off".into(),
    };
    if consent(home) != Some(true) {
        remove_file(&outbox_path(home));
        return result;
    }
    result.status = "ok".into();
    let mut rows = Vec::new();
    for row in trim(read_rows(&outbox_path(home)), today) {
        if validate(&row["record"]).is_empty() {
            rows.push(row);
        } else {
            result.refused += 1;
        }
    }
    let mut kept: Vec<Map<String, Value>> = Vec::new();
    let mut sent: Vec<Map<String, Value>> = Vec::new();
    for batch in rows.chunks(BATCH) {
        if !kept.is_empty() {
            kept.extend(batch.iter().cloned());
            continue;
        }
        let records = batch
            .iter()
            .map(|row| row["record"].clone())
            .collect::<Vec<_>>();
        let body = serde_json::to_vec(&records).unwrap_or_default();
        let (code, answer) = transport.post(endpoint, &body);
        if code != 200 {
            result.status = if code == 0 {
                "store unreachable".into()
            } else {
                format!("store unavailable ({code})")
            };
            kept.extend(batch.iter().cloned());
            continue;
        }
        let refused = answer
            .get("refused")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| item.get("index").and_then(Value::as_u64))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        for (index, row) in batch.iter().enumerate() {
            if refused.contains(&(index as u64)) {
                result.refused += 1;
            } else {
                let mut entry = Map::new();
                entry.insert("record".into(), row["record"].clone());
                entry.insert("sent".into(), Value::String(day(today)));
                sent.push(entry);
            }
        }
    }
    if !sent.is_empty() {
        let appended = fs::create_dir_all(data_dir(home)).is_ok()
            && fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(sent_path(home))
                .and_then(|mut file| {
                    for row in &sent {
                        let line = serde_json::to_string(row).unwrap_or_default();
                        writeln!(file, "{line}")?;
                    }
                    Ok(())
                })
                .is_ok();
        if !appended {
            // Keep them in the outbox rather than lose the list of what was sent.
            result.status = "the sent list could not be written".into();
        }
    }
    if write_rows(&outbox_path(home), &kept).is_err() && result.status == "ok" {
        result.status = "the outbox could not be written".into();
    }
    result.sent = sent.len();
    result.kept = kept.len();
    result
}

/// The wait before the next try after `failures` failed sends in a row:
/// 1, 2, 4, ... hours, at most 48.
pub fn retry_wait(failures: u32) -> TimeDelta {
    let hours = 1i64 << failures.saturating_sub(1).min(6);
    TimeDelta::hours(hours.min(MAX_RETRY_WAIT_HOURS))
}

fn read_retry(home: &Path) -> (u32, Option<DateTime<Utc>>) {
    let value = fs::read_to_string(retry_path(home))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .unwrap_or(Value::Null);
    let failures = value
        .get("failures")
        .and_then(Value::as_u64)
        .map_or(0, |count| count.min(64) as u32);
    let next = value
        .get("next_try")
        .and_then(Value::as_str)
        .and_then(|text| DateTime::parse_from_rfc3339(text).ok())
        .map(|time| time.with_timezone(&Utc));
    (failures, next)
}

/// The sender Setup runs once at each start: it reads the key, honours the
/// growing wait after a failure, sends, and records the next wait when the
/// store could not be reached. It never raises; run it on its own thread.
pub fn send_at_start(
    home: &Path,
    endpoint: &str,
    transport: &dyn Transport,
    now: DateTime<Utc>,
) -> SendResult {
    if consent(home) != Some(true) {
        remove_file(&outbox_path(home));
        remove_file(&retry_path(home));
        return SendResult {
            sent: 0,
            refused: 0,
            kept: 0,
            status: "off".into(),
        };
    }
    let (failures, next) = read_retry(home);
    if next.is_some_and(|next| now < next) {
        return SendResult {
            sent: 0,
            refused: 0,
            kept: read_rows(&outbox_path(home)).len(),
            status: "waiting".into(),
        };
    }
    if read_rows(&outbox_path(home)).is_empty() {
        remove_file(&retry_path(home));
        return SendResult {
            sent: 0,
            refused: 0,
            kept: 0,
            status: "ok".into(),
        };
    }
    let result = send(home, endpoint, transport, now.date_naive());
    if result.status.starts_with("store") {
        let failures = failures.saturating_add(1);
        let state = json!({
            "failures": failures,
            "next_try": (now + retry_wait(failures)).to_rfc3339(),
        });
        let _ = write_atomic(&retry_path(home), state.to_string().as_bytes());
    } else {
        remove_file(&retry_path(home));
    }
    result
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ResetResult {
    /// Whether the store confirmed it deleted the old id's records. `None`
    /// when there was no old id.
    pub old_deleted: Option<bool>,
    pub install_id: String,
}

/// Empty the outbox, ask the store to delete the old id's records, then make
/// a new id.
pub fn reset(
    home: &Path,
    endpoint: &str,
    transport: &dyn Transport,
) -> Result<ResetResult, String> {
    let old = install_id(home);
    remove_file(&outbox_path(home));
    remove_file(&retry_path(home));
    let old_deleted = old.map(|old| {
        let (code, _) = transport.delete(&format!("{endpoint}?install_id={old}"));
        (200..300).contains(&code)
    });
    let id = new_id();
    merge_settings(home, &[(INSTALL_ID, Value::String(id.clone()))])?;
    Ok(ResetResult {
        old_deleted,
        install_id: id,
    })
}

/// The list of every report sent, newest last, at most `max_bytes` of it.
pub fn sent_text(home: &Path, max_bytes: usize) -> String {
    let text = fs::read_to_string(sent_path(home)).unwrap_or_default();
    if text.len() <= max_bytes {
        return text;
    }
    let mut start = text.len() - max_bytes;
    while !text.is_char_boundary(start) {
        start += 1;
    }
    let tail = &text[start..];
    tail.find('\n')
        .map_or(tail, |line| &tail[line + 1..])
        .to_owned()
}

#[cfg(test)]
#[path = "usage_data_tests.rs"]
mod tests;
