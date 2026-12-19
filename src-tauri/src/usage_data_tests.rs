use super::*;
use std::cell::RefCell;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;

/// The shared fixtures of the improvement loop (hoi4-factory
/// `improvement/tests/fixtures/records.json`), copied byte for byte.
const FIXTURES: &str = include_str!("../tests/fixtures/usage-records.json");

fn fixtures() -> Value {
    serde_json::from_str(FIXTURES).unwrap()
}

fn today() -> NaiveDate {
    NaiveDate::from_ymd_opt(2026, 12, 19).unwrap()
}

fn record_for(home: &Path) -> Value {
    setup_run_record(
        &install_id(home).unwrap_or_else(new_id),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        42,
    )
}

/// Answers every call with the given status and counts what it was sent.
struct Recorder {
    status: u16,
    answer: Value,
    posts: RefCell<Vec<Value>>,
    deletes: RefCell<Vec<String>>,
}

impl Recorder {
    fn new(status: u16) -> Self {
        Self {
            status,
            answer: json!({ "accepted": 1, "refused": [] }),
            posts: RefCell::new(Vec::new()),
            deletes: RefCell::new(Vec::new()),
        }
    }
}

impl Transport for Recorder {
    fn post(&self, _url: &str, body: &[u8]) -> (u16, Value) {
        self.posts
            .borrow_mut()
            .push(serde_json::from_slice(body).unwrap());
        (self.status, self.answer.clone())
    }

    fn delete(&self, url: &str) -> (u16, Value) {
        self.deletes.borrow_mut().push(url.to_owned());
        (self.status, json!({ "deleted": 3 }))
    }
}

#[test]
fn the_shared_valid_fixtures_pass() {
    for record in fixtures()["valid"].as_array().unwrap() {
        assert_eq!(validate(record), Vec::<String>::new(), "{record}");
    }
}

#[test]
fn the_shared_invalid_fixtures_fail() {
    let fixtures = fixtures();
    for case in fixtures["invalid"].as_array().unwrap() {
        let mut record = fixtures["valid"][0].clone();
        if let Some(patch) = case.get("patch").and_then(Value::as_object) {
            for (key, value) in patch {
                record[key] = value.clone();
            }
        }
        if let Some(key) = case.get("remove").and_then(Value::as_str) {
            record.as_object_mut().unwrap().remove(key);
        }
        assert!(!validate(&record).is_empty(), "{}", case["why"]);
    }
}

#[test]
fn the_shared_note_fixtures_follow_the_pattern_filter() {
    let fixtures = fixtures();
    for note in fixtures["notes_ok"].as_array().unwrap() {
        assert!(!note_has_pattern(note.as_str().unwrap()), "{note}");
    }
    for case in fixtures["notes_refused_by_pattern"].as_array().unwrap() {
        assert!(
            note_has_pattern(case["note"].as_str().unwrap()),
            "{}",
            case["why"]
        );
    }
}

#[test]
fn a_setup_record_is_valid_and_holds_only_fixed_values() {
    let home = tempfile::tempdir().unwrap();
    for run in [SetupRun::Install, SetupRun::Update, SetupRun::Repair] {
        for outcome in ["worked", "failed", "abandoned"] {
            let record = setup_run_record(&new_id(), run, outcome, "cursor", 2, 30);
            assert_eq!(validate(&record), Vec::<String>::new());
            assert_eq!(record["client"], "setup");
            assert_eq!(record["task_category"], "install_setup");
            assert_eq!(record["agent_client"], "other");
            assert!(record.get("note").is_none());
        }
    }
    let record = record_for(home.path());
    let keys = record
        .as_object()
        .unwrap()
        .keys()
        .cloned()
        .collect::<Vec<_>>();
    for key in &keys {
        assert!(REQUIRED.contains(&key.as_str()) || key == "counts", "{key}");
    }
    assert_eq!(agent_client("codex"), "codex");
    assert_eq!(agent_client(""), "none");
    assert_eq!(SetupRun::parse("repair"), Some(SetupRun::Repair));
    assert_eq!(SetupRun::parse("remove"), None);
}

#[test]
fn consent_merges_into_the_settings_and_keeps_other_keys() {
    let home = tempfile::tempdir().unwrap();
    fs::write(
        home.path().join("settings.json"),
        "{\"theme\": \"dark\", \"nested\": {\"a\": 1}}",
    )
    .unwrap();
    let status = set_consent(home.path(), true).unwrap();
    assert_eq!(status.share_usage_data, Some(true));
    let id = status.install_id.clone().unwrap();
    assert!(uuid_re().is_match(&id));
    let saved: Value =
        serde_json::from_str(&fs::read_to_string(home.path().join("settings.json")).unwrap())
            .unwrap();
    assert_eq!(saved["theme"], "dark");
    assert_eq!(saved["nested"]["a"], 1);
    assert_eq!(saved[SETTING], true);
    // Answering again keeps the id; turning it off keeps the id too.
    assert_eq!(
        set_consent(home.path(), true).unwrap().install_id,
        Some(id.clone())
    );
    let off = set_consent(home.path(), false).unwrap();
    assert_eq!(off.share_usage_data, Some(false));
    assert_eq!(off.install_id, Some(id));
}

#[test]
fn a_settings_file_that_is_not_an_object_is_never_replaced() {
    let home = tempfile::tempdir().unwrap();
    fs::write(home.path().join("settings.json"), "[1, 2]").unwrap();
    assert!(set_consent(home.path(), true).is_err());
    assert_eq!(
        fs::read_to_string(home.path().join("settings.json")).unwrap(),
        "[1, 2]"
    );
    assert_eq!(consent(home.path()), None);
}

#[test]
fn nothing_is_written_before_the_user_answered() {
    let home = tempfile::tempdir().unwrap();
    // A missing key means no: no settings file, no outbox, no request.
    assert_eq!(consent(home.path()), None);
    let record = record_for(home.path());
    assert!(!emit(home.path(), &record, today()).unwrap());
    assert!(!emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "codex",
        0,
        1,
        today()
    )
    .unwrap());
    assert!(!home.path().join("settings.json").exists());
    assert!(!outbox_path(home.path()).exists());
    let transport = Recorder::new(200);
    assert_eq!(
        send(home.path(), ENDPOINT, &transport, today()).status,
        "off"
    );
    assert!(transport.posts.borrow().is_empty());
}

#[test]
fn nothing_is_written_or_sent_when_off() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), false).unwrap();
    assert!(!emit_setup_run(
        home.path(),
        SetupRun::Update,
        "worked",
        "codex",
        0,
        1,
        today()
    )
    .unwrap());
    assert!(!outbox_path(home.path()).exists());
    // A record another tool queued before the switch is not sent either.
    fs::create_dir_all(data_dir(home.path())).unwrap();
    fs::write(
        outbox_path(home.path()),
        "{\"queued\":\"2026-12-19\",\"record\":{}}\n",
    )
    .unwrap();
    let transport = Recorder::new(200);
    let result = send_at_start(home.path(), ENDPOINT, &transport, Utc::now());
    assert_eq!(result.status, "off");
    assert!(transport.posts.borrow().is_empty());
    assert!(!outbox_path(home.path()).exists());
}

#[test]
fn turning_it_off_empties_the_outbox() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    assert!(emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        5,
        today()
    )
    .unwrap());
    assert_eq!(status(home.path()).pending, 1);
    set_consent(home.path(), false).unwrap();
    assert!(!outbox_path(home.path()).exists());
}

#[test]
fn an_invalid_record_is_never_queued() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    let mut record = record_for(home.path());
    record["note"] = json!("See C:\\Users\\someone\\mod");
    assert!(!emit(home.path(), &record, today()).unwrap());
    let mut record = record_for(home.path());
    record["outcome"] = json!("great");
    assert!(!emit(home.path(), &record, today()).unwrap());
    assert!(!outbox_path(home.path()).exists());
}

#[test]
fn the_outbox_keeps_at_most_1000_records_from_30_days() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    let old = today().checked_sub_signed(TimeDelta::days(31)).unwrap();
    let mut rows = Vec::new();
    rows.push(json!({ "queued": day(old), "record": record_for(home.path()) }));
    for _ in 0..1005 {
        rows.push(json!({ "queued": day(today()), "record": record_for(home.path()) }));
    }
    let text = rows
        .iter()
        .map(|row| format!("{row}\n"))
        .collect::<String>();
    fs::create_dir_all(data_dir(home.path())).unwrap();
    fs::write(outbox_path(home.path()), text).unwrap();
    let last = record_for(home.path());
    assert!(emit(home.path(), &last, today()).unwrap());
    let kept = read_rows(&outbox_path(home.path()));
    assert_eq!(kept.len(), OUTBOX_MAX_RECORDS);
    assert!(kept.iter().all(|row| row["queued"] == day(today())));
    assert_eq!(kept.last().unwrap()["record"], last);
}

#[test]
fn accepted_records_move_to_the_sent_list_and_a_failure_keeps_them() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    // The start-up sender trims by the real date, so queue on that date.
    let now = Utc::now();
    let queued_on = now.date_naive();
    emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        5,
        queued_on,
    )
    .unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Repair,
        "failed",
        "codex",
        1,
        9,
        queued_on,
    )
    .unwrap();

    let down = Recorder::new(503);
    let result = send_at_start(home.path(), ENDPOINT, &down, now);
    assert_eq!(result.status, "store unavailable (503)");
    assert_eq!(result.kept, 2);
    assert_eq!(status(home.path()).pending, 2);
    assert!(!sent_path(home.path()).exists());
    // The next start inside the wait does not try at all.
    let up = Recorder::new(200);
    assert_eq!(
        send_at_start(home.path(), ENDPOINT, &up, now + TimeDelta::minutes(30)).status,
        "waiting"
    );
    assert!(up.posts.borrow().is_empty());
    // After the wait it sends, and the waits grow with each failure.
    let result = send_at_start(home.path(), ENDPOINT, &up, now + TimeDelta::hours(2));
    assert_eq!(result.sent, 2);
    assert_eq!(up.posts.borrow().len(), 1);
    assert_eq!(up.posts.borrow()[0].as_array().unwrap().len(), 2);
    assert_eq!(status(home.path()).pending, 0);
    assert_eq!(status(home.path()).sent, 2);
    let listed = sent_text(home.path(), 1 << 20);
    assert_eq!(listed.lines().count(), 2);
    assert!(listed.contains("\"install_setup\""));
    assert!(retry_wait(1) < retry_wait(2) && retry_wait(2) < retry_wait(3));
    assert_eq!(retry_wait(30), TimeDelta::hours(MAX_RETRY_WAIT_HOURS));
}

#[test]
fn records_the_store_refuses_are_dropped() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        5,
        today(),
    )
    .unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Update,
        "worked",
        "claude_code",
        0,
        5,
        today(),
    )
    .unwrap();
    let mut store = Recorder::new(200);
    store.answer = json!({ "accepted": 1, "refused": [{ "index": 0, "problems": ["x"] }] });
    let result = send(home.path(), ENDPOINT, &store, today());
    assert_eq!((result.sent, result.refused, result.kept), (1, 1, 0));
    assert_eq!(status(home.path()).pending, 0);
}

#[test]
fn reset_empties_the_outbox_deletes_the_old_id_and_makes_a_new_one() {
    let home = tempfile::tempdir().unwrap();
    fs::write(home.path().join("settings.json"), "{\"keep\": true}").unwrap();
    let old = set_consent(home.path(), true).unwrap().install_id.unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        5,
        today(),
    )
    .unwrap();
    let store = Recorder::new(200);
    let result = reset(home.path(), ENDPOINT, &store).unwrap();
    assert_eq!(result.old_deleted, Some(true));
    assert_ne!(result.install_id, old);
    assert_eq!(install_id(home.path()), Some(result.install_id.clone()));
    assert_eq!(
        store.deletes.borrow().as_slice(),
        [format!("{ENDPOINT}?install_id={old}")]
    );
    assert!(!outbox_path(home.path()).exists());
    assert_eq!(consent(home.path()), Some(true));
    let saved: Value =
        serde_json::from_str(&fs::read_to_string(home.path().join("settings.json")).unwrap())
            .unwrap();
    assert_eq!(saved["keep"], true);
    // A store that does not answer still gets a new id here.
    let down = Recorder::new(0);
    let again = reset(home.path(), ENDPOINT, &down).unwrap();
    assert_eq!(again.old_deleted, Some(false));
    assert_ne!(again.install_id, result.install_id);
}

/// One request read off a socket: method, path, headers and body.
struct Seen {
    request_line: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

fn serve_once(listener: TcpListener, answer: &'static str) -> std::thread::JoinHandle<Seen> {
    std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        let mut reader = BufReader::new(stream);
        let mut request_line = String::new();
        reader.read_line(&mut request_line).unwrap();
        let mut headers = Vec::new();
        loop {
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            let line = line.trim_end().to_owned();
            if line.is_empty() {
                break;
            }
            let (name, value) = line.split_once(':').unwrap();
            headers.push((name.trim().to_ascii_lowercase(), value.trim().to_owned()));
        }
        let length = headers
            .iter()
            .find(|(name, _)| name == "content-length")
            .map_or(0, |(_, value)| value.parse::<usize>().unwrap());
        let mut body = vec![0; length];
        reader.read_exact(&mut body).unwrap();
        let response = format!(
            "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
            answer.len()
        );
        reader.get_mut().write_all(response.as_bytes()).unwrap();
        Seen {
            request_line: request_line.trim_end().to_owned(),
            headers,
            body,
        }
    })
}

#[test]
fn a_record_is_posted_in_the_exact_wire_format() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        12,
        today(),
    )
    .unwrap();
    let queued = read_rows(&outbox_path(home.path()))[0]["record"].clone();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let endpoint = format!("http://{}/v1/records", listener.local_addr().unwrap());
    let server = serve_once(listener, "{\"accepted\":1,\"refused\":[]}");
    let result = send(home.path(), &endpoint, &HttpTransport::new(), today());
    let seen = server.join().unwrap();
    assert_eq!(seen.request_line, "POST /v1/records HTTP/1.1");
    assert!(seen
        .headers
        .iter()
        .any(|(name, value)| name == "content-type" && value == "application/json"));
    let body: Value = serde_json::from_slice(&seen.body).unwrap();
    assert_eq!(body, Value::Array(vec![queued.clone()]));
    assert_eq!(validate(&body[0]), Vec::<String>::new());
    // Only the record's own fields travel: no wrapper, no queue date.
    assert!(body[0].get("queued").is_none());
    assert_eq!(result.sent, 1);
    assert_eq!(read_rows(&sent_path(home.path()))[0]["record"], queued);
}

#[test]
fn nothing_is_posted_when_off() {
    let home = tempfile::tempdir().unwrap();
    set_consent(home.path(), true).unwrap();
    emit_setup_run(
        home.path(),
        SetupRun::Install,
        "worked",
        "claude_code",
        0,
        12,
        today(),
    )
    .unwrap();
    // The sender reads the key again: switched off after the write, nothing goes.
    set_consent(home.path(), false).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let endpoint = format!("http://{}/v1/records", listener.local_addr().unwrap());
    let result = send(home.path(), &endpoint, &HttpTransport::new(), today());
    assert_eq!(result.status, "off");
    listener.set_nonblocking(true).unwrap();
    assert!(matches!(
        listener.accept(),
        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock
    ));
}
