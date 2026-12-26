//! Tripo's own remote MCP server, the other Tripo route of the 3D workflow
//! beside its website, which is the default.
//!
//! Setup writes one `tripo` entry into the project MCP file of each selected
//! client that can sign in to a remote MCP server with OAuth, and removes it
//! on the Tripo website route. The entry holds only
//! the server address: no client id, header, key or callback port. The client
//! signs in and keeps its own token; Setup never reads it.
//!
//! The kit needs no field for the choice: with a `tripo` entry its agent uses
//! the MCP tools, without one it uses the website.

use crate::coding_environment;
use crate::native_mcp::{parse_json_lenient, McpFormat, MAX_CONFIG_BYTES};
use crate::AppError;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// The server name in every client configuration. The kit's route check and
/// its documentation use this name.
pub const SERVER_ID: &str = "tripo";

/// Tripo's Streamable HTTP MCP endpoint. Sign-in is OAuth 2.1 with dynamic
/// client registration, done by the client itself.
pub const SERVER_URL: &str = "https://msapi.tripo3d.ai/mcp";

/// The kit tool that unpacks a model the Tripo MCP returns. A kit whose 3D
/// workflow does not ship it has no MCP route, so Setup offers only the
/// website route for it. Mirrored in `src/tripo-route.ts`.
pub const KIT_MCP_ROUTE_FILE: &str = ".tools/3d_pipeline/tripo/mcp_fetch.py";

/// True when the kit's 3D workflow ships the Tripo MCP route.
pub fn kit_ships_route(manifest: &crate::models::RemoteManifest) -> bool {
    manifest
        .components
        .iter()
        .filter(|component| component.id == "workflow.3d")
        .flat_map(|component| component.expected_files.iter())
        .any(|file| file.path == KIT_MCP_ROUTE_FILE)
}

/// How one client declares a remote server in its project MCP file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EntryShape {
    /// Claude Code: `{"type": "http", "url": ...}`.
    TypedHttp,
    /// Cursor and Kiro: `{"url": ...}`.
    Url,
    /// Antigravity: `{"serverUrl": ...}`.
    ServerUrl,
    /// Gemini CLI: `{"httpUrl": ...}`. A plain `url` would mean SSE there.
    HttpUrl,
    /// Qwen Code: `{"httpUrl": ..., "oauth": {"enabled": true}}`.
    HttpUrlWithOauth,
    /// OpenCode and Kilo Code: `{"type": "remote", "url": ...}`.
    Remote,
    /// Codex and Grok Build: `[mcp_servers.tripo]` with `url`.
    TomlUrl,
}

/// The clients whose project MCP file gets a `tripo` entry, from Tripo's
/// install guide and each client's own MCP documentation. Every other client
/// (Qoder, GitHub Copilot, the clients set up by hand, and Aider) is offered
/// the website route.
const SUPPORTED: &[(&str, EntryShape)] = &[
    (coding_environment::CLAUDE_CODE, EntryShape::TypedHttp),
    (coding_environment::CODEX, EntryShape::TomlUrl),
    (coding_environment::CURSOR, EntryShape::Url),
    ("antigravity", EntryShape::ServerUrl),
    ("gemini_cli", EntryShape::HttpUrl),
    ("kiro", EntryShape::Url),
    ("qwen_code", EntryShape::HttpUrlWithOauth),
    (coding_environment::OPENCODE, EntryShape::Remote),
    ("kilo_code", EntryShape::Remote),
    ("grok_build", EntryShape::TomlUrl),
];

fn shape_for(client_id: &str) -> Option<EntryShape> {
    SUPPORTED
        .iter()
        .find(|(id, _)| *id == client_id)
        .map(|(_, shape)| *shape)
}

/// Whether Setup writes a `tripo` entry for this client.
pub fn client_supported(client_id: &str) -> bool {
    shape_for(client_id).is_some()
}

/// The ids of every client Setup writes a `tripo` entry for.
pub fn supported_client_ids() -> Vec<&'static str> {
    SUPPORTED.iter().map(|(id, _)| *id).collect()
}

/// The project MCP file and its format for a supported client.
pub fn config_path(client_id: &str) -> Option<(&'static str, McpFormat)> {
    shape_for(client_id)?;
    coding_environment::NATIVE_CLIENTS
        .iter()
        .find(|client| client.id == client_id)
        .and_then(|client| client.mcp)
        .map(|mcp| (mcp.path, mcp.format))
}

fn json_entry(shape: EntryShape) -> Value {
    match shape {
        EntryShape::TypedHttp => json!({"type": "http", "url": SERVER_URL}),
        EntryShape::Url | EntryShape::TomlUrl => json!({"url": SERVER_URL}),
        EntryShape::ServerUrl => json!({"serverUrl": SERVER_URL}),
        EntryShape::HttpUrl => json!({"httpUrl": SERVER_URL}),
        EntryShape::HttpUrlWithOauth => {
            json!({"httpUrl": SERVER_URL, "oauth": {"enabled": true}})
        }
        EntryShape::Remote => json!({"type": "remote", "url": SERVER_URL}),
    }
}

fn source_error(message: impl Into<String>) -> AppError {
    AppError::Source(message.into())
}

/// Keys an older Tripo entry carried that Tripo now asks to drop: the static
/// client id, the callback port and headers, in either spelling.
const DROPPED_KEYS: &[&str] = &[
    "clientId",
    "client_id",
    "callbackPort",
    "callback_port",
    "headers",
    "http_headers",
];

/// The address and transport keys Setup owns. Each is rewritten for the
/// client's shape, so a stale `url` (SSE on Gemini CLI) or `type` never stays.
const OWNED_KEYS: &[&str] = &["url", "httpUrl", "serverUrl", "type"];

/// The entry for `shape`, keeping every key of an existing entry the user or
/// the client added (a timeout, a tool filter, `trust`, `disabled`) except
/// the dropped and owned keys.
fn merged_entry(shape: EntryShape, existing: Option<&Value>) -> Value {
    let mut entry = existing
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for key in DROPPED_KEYS.iter().chain(OWNED_KEYS) {
        entry.remove(*key);
    }
    if let Some(oauth) = entry.get_mut("oauth").and_then(Value::as_object_mut) {
        for key in DROPPED_KEYS {
            oauth.remove(*key);
        }
    }
    if entry
        .get("oauth")
        .and_then(Value::as_object)
        .is_some_and(serde_json::Map::is_empty)
    {
        entry.remove("oauth");
    }
    if let Value::Object(required) = json_entry(shape) {
        for (key, value) in required {
            match (entry.get_mut(&key), value) {
                (Some(Value::Object(current)), Value::Object(fields)) => current.extend(fields),
                (_, value) => {
                    entry.insert(key, value);
                }
            }
        }
    }
    Value::Object(entry)
}

/// Parse a client MCP file into a JSON view. TOML is converted.
fn parse_view(format: McpFormat, bytes: &[u8]) -> Result<Value, AppError> {
    if format.is_toml() {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| source_error("client MCP configuration is not UTF-8"))?;
        let config: toml::Value = toml::from_str(text)
            .map_err(|error: toml::de::Error| source_error(error.to_string()))?;
        serde_json::to_value(config).map_err(AppError::from)
    } else if bytes.iter().all(u8::is_ascii_whitespace) {
        Ok(json!({}))
    } else {
        parse_json_lenient(bytes)
            .map_err(|error| source_error(format!("client MCP configuration: {error}")))
    }
}

/// Write (`enabled`) or remove the `tripo` entry in one client's MCP file.
/// A written entry keeps the keys of an older entry except a client id,
/// callback port or header, and gets the address and transport keys the
/// client needs. Every other server, key and value is kept. An unsupported
/// client's file is returned unchanged.
///
/// Like `native_mcp::retarget` and `native_mcp::remove_servers`, a changed
/// file is written again from its parsed values: JSONC and TOML comments,
/// the original key order and CRLF line endings are not preserved.
pub fn set_entry(client_id: &str, bytes: &[u8], enabled: bool) -> Result<Vec<u8>, AppError> {
    let (Some(shape), Some((_, format))) = (shape_for(client_id), config_path(client_id)) else {
        return Ok(bytes.to_vec());
    };
    if bytes.len() > MAX_CONFIG_BYTES {
        return Err(source_error("client MCP configuration is too large"));
    }
    if format.is_toml() {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| source_error("client MCP configuration is not UTF-8"))?;
        let mut config: toml::Value = toml::from_str(text)
            .map_err(|error: toml::de::Error| source_error(error.to_string()))?;
        let table = config
            .as_table_mut()
            .ok_or_else(|| source_error("client MCP configuration is not a TOML table"))?;
        let present = table
            .get(format.servers_key())
            .and_then(toml::Value::as_table)
            .is_some_and(|servers| servers.contains_key(SERVER_ID));
        if !enabled && !present {
            return Ok(bytes.to_vec());
        }
        let servers = table
            .entry(format.servers_key())
            .or_insert_with(|| toml::Value::Table(toml::map::Map::new()))
            .as_table_mut()
            .ok_or_else(|| source_error("client MCP servers are not a TOML table"))?;
        if enabled {
            let existing = servers
                .get(SERVER_ID)
                .map(|entry| serde_json::to_value(entry.clone()))
                .transpose()?;
            let entry: toml::Value =
                serde_json::from_value(merged_entry(shape, existing.as_ref()))?;
            servers.insert(SERVER_ID.into(), entry);
        } else {
            servers.remove(SERVER_ID);
            if servers.is_empty() {
                table.remove(format.servers_key());
            }
        }
        return toml::to_string_pretty(&config)
            .map(String::into_bytes)
            .map_err(|error| source_error(error.to_string()));
    }
    let mut config = parse_view(format, bytes)?;
    let root = config
        .as_object_mut()
        .ok_or_else(|| source_error("client MCP configuration is not a JSON object"))?;
    let present = root
        .get(format.servers_key())
        .and_then(Value::as_object)
        .is_some_and(|servers| servers.contains_key(SERVER_ID));
    if !enabled && !present {
        return Ok(bytes.to_vec());
    }
    let servers = root
        .entry(format.servers_key())
        .or_insert_with(|| Value::Object(serde_json::Map::new()))
        .as_object_mut()
        .ok_or_else(|| source_error("client MCP servers are not a JSON object"))?;
    if enabled {
        let entry = merged_entry(shape, servers.get(SERVER_ID));
        servers.insert(SERVER_ID.into(), entry);
    } else {
        servers.remove(SERVER_ID);
        if servers.is_empty() {
            root.remove(format.servers_key());
        }
    }
    serde_json::to_vec_pretty(&config).map_err(AppError::from)
}

/// Whether a client's MCP file holds a `tripo` entry. A missing or
/// unreadable file has none.
pub fn declares_entry(client_id: &str, bytes: &[u8]) -> bool {
    let Some((_, format)) = config_path(client_id) else {
        return false;
    };
    crate::native_mcp::declares_any(format, bytes, &[SERVER_ID.to_string()]).unwrap_or(false)
}

/// Apply the chosen Tripo route to one project file Setup installs. `route`
/// is `Some(true)` for the MCP route, `Some(false)` for the website route and
/// `None` to leave the file as it is. Only the MCP file of a selected,
/// supported client changes.
pub fn adapt_client_config(
    bytes: &[u8],
    destination: &str,
    coding_environments: &crate::models::CodingEnvironmentSelection,
    route: Option<bool>,
) -> Result<Vec<u8>, AppError> {
    let Some(enabled) = route else {
        return Ok(bytes.to_vec());
    };
    let Some((client, _)) = coding_environment::mcp_route_for_path(destination) else {
        return Ok(bytes.to_vec());
    };
    if !client_supported(client.id)
        || !coding_environment::selected_environment_ids(coding_environments)
            .iter()
            .any(|selected| selected == client.id)
    {
        return Ok(bytes.to_vec());
    }
    set_entry(client.id, bytes, enabled)
}

/// Whether `result` is the user's current file with only the Tripo route
/// applied, compared by value. Update and repair then applies a merged
/// client file without asking: the `tripo` entry is Setup's own, and every
/// other value is the user's, unchanged. Any other change keeps the review.
pub fn is_only_route_change(
    local: &[u8],
    result: &[u8],
    destination: &str,
    coding_environments: &crate::models::CodingEnvironmentSelection,
    route: Option<bool>,
) -> bool {
    if route.is_none() {
        return false;
    }
    let Some((_, mcp)) = coding_environment::mcp_route_for_path(destination) else {
        return false;
    };
    let Ok(routed) = adapt_client_config(local, destination, coding_environments, route) else {
        return false;
    };
    match (
        parse_view(mcp.format, local),
        parse_view(mcp.format, &routed),
        parse_view(mcp.format, result),
    ) {
        (Ok(before), Ok(routed), Ok(result)) => before != routed && routed == result,
        _ => false,
    }
}

/// What a client's own read-only `mcp list` command says about `tripo`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ListState {
    /// Signed in and connected.
    Connected,
    /// Listed, but the user still has to sign in.
    NeedsAuthentication,
    /// Claude Code lists a project server it has not approved yet.
    PendingApproval,
    /// Listed but not connected for another reason.
    Failed,
    /// Listed with a state this version does not recognise.
    Listed,
    /// No `tripo` line at all.
    NotFound,
}

/// Read the `tripo` line of `claude mcp list`, `codex mcp list` or
/// `gemini mcp list` output.
pub fn parse_list_output(output: &str) -> ListState {
    let Some(line) = output.lines().find(|line| {
        let trimmed = line.trim_start_matches(|character: char| {
            character.is_whitespace() || !character.is_ascii()
        });
        let name = trimmed
            .split(|character: char| character.is_whitespace() || character == ':')
            .next()
            .unwrap_or_default();
        name == SERVER_ID
    }) else {
        return ListState::NotFound;
    };
    let lower = line.to_ascii_lowercase();
    if lower.contains("needs authentication")
        || lower.contains("needs auth")
        || lower.contains("needs_auth")
        || lower.contains("not logged in")
        || lower.contains("unauthenticated")
        || lower.contains("not authenticated")
    {
        ListState::NeedsAuthentication
    } else if lower.contains("pending approval") || lower.contains("needs approval") {
        ListState::PendingApproval
    } else if lower.contains("disconnected")
        || lower.contains("not connected")
        || lower.contains("failed")
        || lower.contains("error")
        || lower.contains("disabled")
    {
        ListState::Failed
    } else if lower.contains("connected") || lower.contains("oauth") || lower.contains("logged in")
    {
        ListState::Connected
    } else {
        ListState::Listed
    }
}

/// Whether an unauthenticated `initialize` request reached Tripo's server:
/// it answers HTTP 401 with a `WWW-Authenticate` header that names the
/// OAuth `resource_metadata`. A server may send several such headers, so
/// every one is read. Anything else means the network or the server is down.
pub fn reachable(status: u16, www_authenticate: &[&str]) -> bool {
    status == 401
        && www_authenticate
            .iter()
            .any(|header| header.to_ascii_lowercase().contains("resource_metadata"))
}

/// The JSON-RPC `initialize` request of the reachability check.
pub fn initialize_request(app_version: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "hoi4-mod-setup", "version": app_version}
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CodingEnvironmentSelection, ExpectedFile, RemoteManifest};

    #[test]
    fn the_mcp_route_needs_the_kit_file_that_unpacks_mcp_models() {
        let mut manifest: RemoteManifest = serde_json::from_slice(include_bytes!(
            "../../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        let three_d = manifest
            .components
            .iter_mut()
            .find(|component| component.id == "workflow.3d")
            .expect("the fixture has the 3D workflow");
        three_d
            .expected_files
            .retain(|file| file.path != KIT_MCP_ROUTE_FILE);
        assert!(!kit_ships_route(&manifest));
        let three_d = manifest
            .components
            .iter_mut()
            .find(|component| component.id == "workflow.3d")
            .unwrap();
        three_d.expected_files.push(ExpectedFile {
            path: KIT_MCP_ROUTE_FILE.into(),
            ..serde_json::from_value(json!({"path": ""})).unwrap()
        });
        assert!(kit_ships_route(&manifest));
        // The file counts only under the 3D workflow.
        for component in &mut manifest.components {
            component
                .expected_files
                .retain(|file| file.path != KIT_MCP_ROUTE_FILE);
        }
        manifest.components[0]
            .expected_files
            .push(serde_json::from_value(json!({"path": KIT_MCP_ROUTE_FILE})).unwrap());
        assert_ne!(manifest.components[0].id, "workflow.3d");
        assert!(!kit_ships_route(&manifest));
    }

    fn sample(client_id: &str) -> Vec<u8> {
        let (_, format) = config_path(client_id).unwrap();
        match format {
            McpFormat::TomlMcpServers => b"# kept comment\nmodel = 'kept'\n[mcp_servers.custom]\ncommand = 'other'\n[mcp_servers.tripo]\nurl = 'https://old.example/mcp'\nclient_id = 'studio-codex'\ncallback_port = 3456\n".to_vec(),
            McpFormat::LocalCommandArray => br#"{
  // a JSONC comment
  "$schema": "kept",
  "mcp": {
    "custom": {"type": "local", "command": ["other"]},
    "tripo": {"type": "remote", "url": "https://old.example/mcp", "oauth": {"clientId": "studio-opencode", "callbackPort": 3456}},
  },
}"#
            .to_vec(),
            _ => br#"{
  // a JSONC comment
  "context": {"fileName": ["AGENTS.md"]},
  "mcpServers": {
    "custom": {"command": "other", "args": ["/* kept */"]},
    "tripo": {"url": "https://old.example/mcp", "clientId": "studio-claude-code", "callbackPort": 3456, "headers": {"X": "1"}},
  },
}"#
            .to_vec(),
        }
    }

    fn blank(format: McpFormat) -> &'static [u8] {
        if format.is_toml() {
            &b""[..]
        } else {
            &b"{}"[..]
        }
    }

    fn view(client_id: &str, bytes: &[u8]) -> Value {
        let (_, format) = config_path(client_id).unwrap();
        if format.is_toml() {
            serde_json::to_value(
                toml::from_str::<toml::Value>(std::str::from_utf8(bytes).unwrap()).unwrap(),
            )
            .unwrap()
        } else {
            serde_json::from_slice(bytes).unwrap()
        }
    }

    #[test]
    fn every_supported_client_gets_its_documented_entry_shape() {
        let expected = [
            (
                "claude_code",
                ".mcp.json",
                json!({"type": "http", "url": SERVER_URL}),
            ),
            ("codex", ".codex/config.toml", json!({"url": SERVER_URL})),
            ("cursor", ".cursor/mcp.json", json!({"url": SERVER_URL})),
            (
                "antigravity",
                ".agents/mcp_config.json",
                json!({"serverUrl": SERVER_URL}),
            ),
            (
                "gemini_cli",
                ".gemini/settings.json",
                json!({"httpUrl": SERVER_URL}),
            ),
            (
                "kiro",
                ".kiro/settings/mcp.json",
                json!({"url": SERVER_URL}),
            ),
            (
                "qwen_code",
                ".qwen/settings.json",
                json!({"httpUrl": SERVER_URL, "oauth": {"enabled": true}}),
            ),
            (
                "opencode",
                "opencode.json",
                json!({"type": "remote", "url": SERVER_URL}),
            ),
            (
                "kilo_code",
                ".kilo/kilo.json",
                json!({"type": "remote", "url": SERVER_URL}),
            ),
            (
                "grok_build",
                ".grok/config.toml",
                json!({"url": SERVER_URL}),
            ),
        ];
        assert_eq!(supported_client_ids().len(), expected.len());
        for (client, path, entry) in expected {
            let (actual_path, format) = config_path(client).unwrap();
            assert_eq!(actual_path, path, "{client}");
            let empty = blank(format);
            let written = set_entry(client, empty, true).unwrap();
            let value = view(client, &written);
            assert_eq!(value[format.servers_key()][SERVER_ID], entry, "{client}");
            assert!(declares_entry(client, &written), "{client}");
            // No client id, header, key or callback port is ever written.
            let text = String::from_utf8(written).unwrap().to_ascii_lowercase();
            for forbidden in ["client", "header", "key", "port", "token"] {
                assert!(!text.contains(forbidden), "{client}: {forbidden}");
            }
        }
        let codex = String::from_utf8(set_entry("codex", b"", true).unwrap()).unwrap();
        assert!(codex.contains("[mcp_servers.tripo]"), "{codex}");
        assert!(
            codex.contains(&format!("url = \"{SERVER_URL}\"")),
            "{codex}"
        );
    }

    #[test]
    fn writing_keeps_every_other_entry_and_replaces_an_old_entry_whole() {
        for client in supported_client_ids() {
            let (_, format) = config_path(client).unwrap();
            let before = view(client, &{
                // The comment-free view of the sample, for comparison.
                let bytes = sample(client);
                if format.is_toml() {
                    bytes
                } else {
                    serde_json::to_vec(&parse_json_lenient(&bytes).unwrap()).unwrap()
                }
            });
            let written = set_entry(client, &sample(client), true).unwrap();
            let after = view(client, &written);
            let mut expected = before.clone();
            expected[format.servers_key()][SERVER_ID] =
                view(client, &set_entry(client, blank(format), true).unwrap())
                    [format.servers_key()][SERVER_ID]
                    .clone();
            assert_eq!(after, expected, "{client}");
            let text = String::from_utf8(written.clone()).unwrap();
            assert!(!text.contains("old.example"), "{client}");
            assert!(!text.to_ascii_lowercase().contains("callback"), "{client}");
            assert!(!text.to_ascii_lowercase().contains("client"), "{client}");
            // The values that are kept, named one by one.
            let servers = after[format.servers_key()].as_object().unwrap();
            assert_eq!(
                servers.keys().collect::<Vec<_>>(),
                ["custom", SERVER_ID],
                "{client}"
            );
            match format {
                McpFormat::TomlMcpServers => {
                    assert_eq!(after["model"], "kept", "{client}");
                    assert_eq!(servers["custom"], json!({"command": "other"}), "{client}");
                }
                McpFormat::LocalCommandArray => {
                    assert_eq!(after["$schema"], "kept", "{client}");
                    assert_eq!(
                        servers["custom"],
                        json!({"type": "local", "command": ["other"]}),
                        "{client}"
                    );
                }
                _ => {
                    assert_eq!(
                        after["context"],
                        json!({"fileName": ["AGENTS.md"]}),
                        "{client}"
                    );
                    assert_eq!(
                        servers["custom"],
                        json!({"command": "other", "args": ["/* kept */"]}),
                        "{client}"
                    );
                }
            }
            // Not preserved, as with native_mcp::retarget and remove_servers:
            // the file is written again from its values, so JSONC and TOML
            // comments, the original key order and CRLF line endings go.
            assert!(!text.contains("a JSONC comment") && !text.contains("# kept comment"));
            // Writing twice changes nothing.
            assert_eq!(
                set_entry(client, &written, true).unwrap(),
                written,
                "{client}"
            );
        }
    }

    #[test]
    fn removal_deletes_only_the_tripo_entry() {
        for client in supported_client_ids() {
            let (_, format) = config_path(client).unwrap();
            let removed = set_entry(client, &sample(client), false).unwrap();
            assert!(!declares_entry(client, &removed), "{client}");
            let value = view(client, &removed);
            let servers = value[format.servers_key()].as_object().unwrap();
            assert_eq!(servers.keys().collect::<Vec<_>>(), ["custom"], "{client}");
            assert!(
                String::from_utf8(removed).unwrap().contains("kept"),
                "{client}"
            );
            // A file with no entry is returned byte for byte.
            let empty: &[u8] = if format.is_toml() {
                b"model = 'x'\n"
            } else {
                b"{\"a\": 1}"
            };
            assert_eq!(set_entry(client, empty, false).unwrap(), empty, "{client}");
            // A file that held only the entry keeps no empty server table.
            let only = set_entry(client, blank(format), true).unwrap();
            let emptied = set_entry(client, &only, false).unwrap();
            assert!(
                crate::native_mcp::is_empty(format, &emptied).unwrap(),
                "{client}"
            );
        }
    }

    #[test]
    fn unsupported_clients_and_other_files_are_never_changed() {
        let selection = CodingEnvironmentSelection {
            primary: "claude_code".into(),
            additional: vec!["qoder".into(), "github_copilot".into(), "codex".into()],
        };
        for path in [
            ".qoder/mcp.json",
            ".vscode/mcp.json",
            "AGENTS.md",
            ".claude/settings.json",
        ] {
            let bytes = b"{\"mcpServers\": {}}";
            assert_eq!(
                adapt_client_config(bytes, path, &selection, Some(true)).unwrap(),
                bytes,
                "{path}"
            );
        }
        for client in [
            "qoder",
            "github_copilot",
            "aider",
            "cline",
            "continue",
            "augment",
            "devin_desktop",
            "unknown",
        ] {
            assert!(!client_supported(client), "{client}");
            assert_eq!(set_entry(client, b"{}", true).unwrap(), b"{}");
        }
        // A supported client that is not selected keeps its file.
        assert_eq!(
            adapt_client_config(b"{}", ".cursor/mcp.json", &selection, Some(true)).unwrap(),
            b"{}"
        );
        // No route choice leaves the file as it is.
        assert_eq!(
            adapt_client_config(&sample("claude_code"), ".mcp.json", &selection, None).unwrap(),
            sample("claude_code")
        );
        let written = adapt_client_config(b"{}", ".mcp.json", &selection, Some(true)).unwrap();
        assert!(declares_entry("claude_code", &written));
        let written =
            adapt_client_config(b"", ".codex/config.toml", &selection, Some(true)).unwrap();
        assert!(declares_entry("codex", &written));
        let removed =
            adapt_client_config(&written, ".codex/config.toml", &selection, Some(false)).unwrap();
        assert!(!declares_entry("codex", &removed));
        assert!(set_entry("claude_code", b"[1]", true).is_err());
        assert!(set_entry("codex", b"[unclosed", true).is_err());
    }

    #[test]
    fn list_output_is_read_per_client() {
        let claude = "Checking MCP server health...\n\nhoi4_agent_tools: node entry.js - \u{2713} Connected\ntripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{2713} Connected\n";
        assert_eq!(parse_list_output(claude), ListState::Connected);
        assert_eq!(
            parse_list_output(
                "tripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{26a0} Needs authentication"
            ),
            ListState::NeedsAuthentication
        );
        assert_eq!(
            parse_list_output(
                "tripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{26a0} Pending approval"
            ),
            ListState::PendingApproval
        );
        assert_eq!(
            parse_list_output(
                "tripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{2717} Failed to connect"
            ),
            ListState::Failed
        );
        let codex = "Name   Url                            Bearer Token Env Var  Status   Auth\ntripo  https://msapi.tripo3d.ai/mcp  -                     enabled  OAuth\n";
        assert_eq!(parse_list_output(codex), ListState::Connected);
        let codex_out = "Name   Url                            Bearer Token Env Var  Status   Auth\ntripo  https://msapi.tripo3d.ai/mcp  -                     enabled  Not logged in\n";
        assert_eq!(parse_list_output(codex_out), ListState::NeedsAuthentication);
        assert_eq!(
            parse_list_output("Configured MCP servers:\n\n\u{2713} tripo: https://msapi.tripo3d.ai/mcp (http) - Connected"),
            ListState::Connected
        );
        assert_eq!(
            parse_list_output("\u{2717} tripo: https://msapi.tripo3d.ai/mcp (http) - Disconnected"),
            ListState::Failed
        );
        assert_eq!(
            parse_list_output("tripo  https://msapi.tripo3d.ai/mcp"),
            ListState::Listed
        );
        assert_eq!(
            parse_list_output("No MCP servers configured."),
            ListState::NotFound
        );
        // A server whose name only starts with tripo is not the entry.
        assert_eq!(
            parse_list_output(
                "tripo_old: https://x (HTTP) - \u{2713} Connected\nmy-tripo: y - Connected"
            ),
            ListState::NotFound
        );
        assert_eq!(parse_list_output(""), ListState::NotFound);
    }

    #[test]
    fn reachability_needs_a_401_naming_resource_metadata() {
        let header = "Bearer resource_metadata=\"https://msapi.tripo3d.ai/.well-known/oauth-protected-resource/mcp\"";
        assert!(reachable(401, &[header]));
        assert!(reachable(401, &["Bearer Resource_Metadata=\"x\""]));
        // The metadata may come in a second header.
        assert!(reachable(401, &["Basic realm=\"x\"", header]));
        assert!(!reachable(401, &[]));
        assert!(!reachable(401, &["Bearer realm=\"tripo\""]));
        assert!(!reachable(200, &[header]));
        assert!(!reachable(503, &[header]));
        let request = initialize_request("1.0.0");
        assert_eq!(request["method"], "initialize");
        assert_eq!(request["params"]["protocolVersion"], "2025-06-18");
        assert_eq!(request["params"]["clientInfo"]["name"], "hoi4-mod-setup");
    }

    #[test]
    fn not_connected_is_never_read_as_connected() {
        assert_eq!(
            parse_list_output(
                "tripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{2717} Not connected"
            ),
            ListState::Failed
        );
        assert_eq!(
            parse_list_output(
                "tripo  https://msapi.tripo3d.ai/mcp  not connected, needs authentication"
            ),
            ListState::NeedsAuthentication
        );
    }

    #[test]
    fn a_rewritten_entry_keeps_the_user_keys_and_drops_only_the_old_sign_in_keys() {
        let codex = b"[mcp_servers.tripo]\nurl = 'https://old.example/mcp'\nclient_id = 'studio-codex'\ncallback_port = 3456\nstartup_timeout_sec = 60\nenabled_tools = ['tripo_get_model_task']\nenabled = false\n";
        let written = view("codex", &set_entry("codex", codex, true).unwrap());
        assert_eq!(
            written["mcp_servers"]["tripo"],
            json!({"url": SERVER_URL, "startup_timeout_sec": 60, "enabled_tools": ["tripo_get_model_task"], "enabled": false})
        );
        let gemini = br#"{"mcpServers": {"tripo": {"url": "https://old.example/sse", "trust": true, "timeout": 90000, "headers": {"Authorization": "x"}, "disabled": true}}}"#;
        let written = view(
            "gemini_cli",
            &set_entry("gemini_cli", gemini, true).unwrap(),
        );
        assert_eq!(
            written["mcpServers"]["tripo"],
            json!({"httpUrl": SERVER_URL, "trust": true, "timeout": 90000, "disabled": true})
        );
        let qwen = br#"{"mcpServers": {"tripo": {"httpUrl": "https://old.example/mcp", "oauth": {"enabled": false, "clientId": "x", "callbackPort": 1, "scopes": ["a"]}}}}"#;
        let written = view("qwen_code", &set_entry("qwen_code", qwen, true).unwrap());
        assert_eq!(
            written["mcpServers"]["tripo"],
            json!({"httpUrl": SERVER_URL, "oauth": {"enabled": true, "scopes": ["a"]}})
        );
        let claude = br#"{"mcpServers": {"tripo": {"type": "sse", "url": "https://old.example/mcp", "clientId": "studio-claude-code", "oauth": {"clientId": "y", "callbackPort": 2}}}}"#;
        let written = view(
            "claude_code",
            &set_entry("claude_code", claude, true).unwrap(),
        );
        assert_eq!(
            written["mcpServers"]["tripo"],
            json!({"type": "http", "url": SERVER_URL})
        );
    }

    #[test]
    fn only_a_route_change_is_applied_without_review() {
        let selection = CodingEnvironmentSelection {
            primary: "claude_code".into(),
            additional: vec!["codex".into()],
        };
        // The user's own file: their server, formatted their way.
        let local = b"{\n  \"mcpServers\": { \"mine\": {\"command\": \"x\"},\n  \"tripo\": {\"type\": \"http\", \"url\": \"https://msapi.tripo3d.ai/mcp\"} }\n}\n";
        let removed = adapt_client_config(local, ".mcp.json", &selection, Some(false)).unwrap();
        assert!(is_only_route_change(
            local,
            &removed,
            ".mcp.json",
            &selection,
            Some(false)
        ));
        // Writing the entry that is already there is no change at all.
        let same = adapt_client_config(local, ".mcp.json", &selection, Some(true)).unwrap();
        assert!(!is_only_route_change(
            local,
            &same,
            ".mcp.json",
            &selection,
            Some(true)
        ));
        // Any other change keeps the review.
        let mut other: Value = serde_json::from_slice(&removed).unwrap();
        other["mcpServers"]["hoi4_agent_tools"] = json!({"command": "new"});
        let other = serde_json::to_vec(&other).unwrap();
        assert!(!is_only_route_change(
            local,
            &other,
            ".mcp.json",
            &selection,
            Some(false)
        ));
        // No route choice, or a file that is not a client MCP file.
        assert!(!is_only_route_change(
            local,
            &removed,
            ".mcp.json",
            &selection,
            None
        ));
        assert!(!is_only_route_change(
            local,
            &removed,
            "AGENTS.md",
            &selection,
            Some(false)
        ));
        // TOML, compared by value.
        let codex = b"model = 'x'\n";
        let added =
            adapt_client_config(codex, ".codex/config.toml", &selection, Some(true)).unwrap();
        assert!(is_only_route_change(
            codex,
            &added,
            ".codex/config.toml",
            &selection,
            Some(true)
        ));
    }
}
