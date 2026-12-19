//! The small JSON settings files the HOI4 agent tools share.
//!
//! Two files use the same shape, a flat JSON object that several programs
//! write keys into:
//!
//! - the project's `.hoi4-agent/settings.json`, which holds
//!   `report_tool_faults_automatically` (D-395). The kit reads it in
//!   `.tools/report_fault.py`, where only an exact JSON `false` turns automatic
//!   fault reports off.
//! - the user's `~/.hoi4-agent/settings.json`, which holds `share_usage_data`
//!   and `install_id` (improvement loop contract, section 2).
//!
//! Setup only ever merges its own key into such a file. Every other key stays
//! exactly as it was, and a file that is not a JSON object is never rewritten.

use serde_json::{Map, Value};

/// The project settings file, relative to the mod folder.
pub const PROJECT_SETTINGS_PATH: &str = ".hoi4-agent/settings.json";
/// The component that owns the project settings file in the install lock.
pub const PROJECT_SETTINGS_COMPONENT_ID: &str = "project.agent_settings";
/// Whether the agent files a tool fault upstream without asking first.
pub const REPORT_TOOL_FAULTS_KEY: &str = "report_tool_faults_automatically";
/// The kit's own fault report log. Setup never reads or writes it.
pub const FAULT_REPORT_LOG_PATH: &str = ".hoi4-agent/fault-reports.jsonl";

/// The checkbox sentence, shared by the desktop app and the web edition.
pub const REPORT_TOOL_FAULTS_SENTENCE: &str = "Report tool faults: when a tool fails at something that should work, your agent files an issue on that tool's GitHub page from your account, with no mod content, and tells you what it filed. Untick to be asked first.";

/// The object in an existing settings file. `Some(empty)` when there is no
/// file, `None` when the file is not a JSON object, which Setup leaves alone.
pub fn settings_object(existing: Option<&str>) -> Option<Map<String, Value>> {
    let Some(text) = existing else {
        return Some(Map::new());
    };
    let text = text.trim_start_matches('\u{feff}');
    if text.trim().is_empty() {
        return Some(Map::new());
    }
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(object)) => Some(object),
        _ => None,
    }
}

/// The file with `key` set to `value` and every other key kept. `None` when
/// the file already holds that value, or when it is not a JSON object.
pub fn merged_settings(existing: Option<&str>, key: &str, value: Value) -> Option<String> {
    let mut object = settings_object(existing)?;
    if existing.is_some() && object.get(key) == Some(&value) {
        return None;
    }
    object.insert(key.to_owned(), value);
    Some(settings_text(&object))
}

/// The text Setup writes: pretty JSON with a final newline.
pub fn settings_text(object: &Map<String, Value>) -> String {
    let mut text = serde_json::to_string_pretty(&Value::Object(object.clone()))
        .unwrap_or_else(|_| "{}".into());
    text.push('\n');
    text
}

/// The project settings file with the user's choice merged in, or `None` when
/// nothing needs to change.
pub fn project_settings_content(
    existing: Option<&str>,
    report_tool_faults: bool,
) -> Option<String> {
    merged_settings(
        existing,
        REPORT_TOOL_FAULTS_KEY,
        Value::Bool(report_tool_faults),
    )
}

/// What the project file says, read the way the kit reads it: only an exact
/// JSON `false` turns automatic reports off.
pub fn report_tool_faults(existing: Option<&str>) -> bool {
    settings_object(existing).and_then(|object| object.get(REPORT_TOOL_FAULTS_KEY).cloned())
        != Some(Value::Bool(false))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_file_holds_only_the_choice() {
        let text = project_settings_content(None, true).unwrap();
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(
            value,
            serde_json::json!({ "report_tool_faults_automatically": true })
        );
        assert!(text.ends_with('\n'));
        let text = project_settings_content(None, false).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&text).unwrap(),
            serde_json::json!({ "report_tool_faults_automatically": false })
        );
    }

    #[test]
    fn other_keys_are_kept() {
        let existing = "{\"preview_port\": 8123, \"nested\": {\"a\": [1, 2]}}";
        let text = project_settings_content(Some(existing), false).unwrap();
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["preview_port"], 8123);
        assert_eq!(value["nested"]["a"], serde_json::json!([1, 2]));
        assert_eq!(value[REPORT_TOOL_FAULTS_KEY], false);
    }

    #[test]
    fn an_unchanged_value_and_a_broken_file_are_left_alone() {
        assert_eq!(
            project_settings_content(Some("{\"report_tool_faults_automatically\": true}"), true),
            None
        );
        assert_eq!(project_settings_content(Some("not json"), true), None);
        assert_eq!(project_settings_content(Some("[1, 2]"), false), None);
        assert!(project_settings_content(Some("\u{feff}{}"), true).is_some());
    }

    #[test]
    fn only_an_exact_false_turns_reports_off() {
        assert!(report_tool_faults(None));
        assert!(report_tool_faults(Some("{}")));
        assert!(report_tool_faults(Some(
            "{\"report_tool_faults_automatically\": \"false\"}"
        )));
        assert!(report_tool_faults(Some(
            "{\"report_tool_faults_automatically\": 0}"
        )));
        assert!(!report_tool_faults(Some(
            "{\"report_tool_faults_automatically\": false}"
        )));
    }
}
