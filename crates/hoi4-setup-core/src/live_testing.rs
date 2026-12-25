use crate::models::{
    LiveTestingSelection, LockComponent, ManifestPlatform, Platform, RemoteManifest,
};
use crate::AppError;
use serde_json::{json, Value};

/// The providers this release offers.
const OFFERED: &[&str] = &["hoi4_live_tools", "none"];

/// Live testing options that earlier releases offered and this one does not,
/// each with the client route it registered. Project states, plans and locks
/// from those releases still name them. They are read, never offered again,
/// and every update drops the selection and removes the route it registered
/// from the client configuration files Setup manages.
const RETIRED: &[(&str, &str)] = &[("clausewitz_mcp", "clausewitz_linux")];

/// True for a provider that an earlier release recorded and this one retired.
pub fn is_retired(provider: &str) -> bool {
    RETIRED.iter().any(|(id, _)| *id == provider)
}

/// The provider ids earlier releases recorded and this one retired.
pub fn retired_provider_ids() -> impl Iterator<Item = &'static str> {
    RETIRED.iter().map(|(id, _)| *id)
}

/// The client route ids a retired option registered. Every client
/// configuration Setup rewrites loses them.
pub fn retired_server_ids() -> impl Iterator<Item = &'static str> {
    RETIRED.iter().map(|(_, server)| *server)
}

/// The route id a retired provider registered, if the provider is retired.
pub fn retired_server_id(provider: &str) -> Option<&'static str> {
    RETIRED
        .iter()
        .find(|(id, _)| *id == provider)
        .map(|(_, server)| *server)
}

/// A recorded selection of a retired provider becomes "none". Everything else
/// is returned unchanged.
pub fn normalize(selection: &LiveTestingSelection) -> LiveTestingSelection {
    if is_retired(&selection.provider) {
        LiveTestingSelection::default()
    } else {
        selection.clone()
    }
}

pub fn legacy_selection(components: &[LockComponent]) -> LiveTestingSelection {
    LiveTestingSelection {
        provider: if components.iter().any(|c| {
            c.id == "workflow.live_tools"
                && !matches!(
                    c.state.as_str(),
                    "removed" | "not_selected" | "unsupported_platform"
                )
        }) {
            "hoi4_live_tools"
        } else {
            "none"
        }
        .into(),
    }
}

/// Platforms with a reviewed HOI4 Live Tools installer route.
pub fn live_tools_supported(platform: Platform) -> bool {
    matches!(
        platform,
        Platform::Windows | Platform::Macos | Platform::Linux
    )
}

/// The kit's installer component says with this capability that its pinned
/// HOI4 Live Tools release runs on Linux. The kit must not list Linux as a
/// platform instead, because every Setup takes the newest package: up to 1.0.4
/// it would offer the tools on Linux and then refuse the plan, or refuse the
/// whole package when a catalog lists it.
const LINUX_CAPABILITY: &str = "linux x64";

/// Gives HOI4 Live Tools its Linux route when the kit announces it with
/// [`LINUX_CAPABILITY`], so every screen and the plan treat Linux like the
/// systems the package lists.
pub fn offer_announced_linux(manifest: &mut RemoteManifest) {
    if !manifest.components.iter().any(|component| {
        component.id == "mcp.hoi4_live.bootstrap"
            && component.capabilities.iter().any(|c| c == LINUX_CAPABILITY)
    }) {
        return;
    }
    for component in manifest.components.iter_mut().filter(|component| {
        matches!(
            component.id.as_str(),
            "workflow.live_tools" | "mcp.hoi4_live.bootstrap"
        ) || component.id.ends_with(".live_tools_skill")
    }) {
        if !component.platforms.contains(&ManifestPlatform::Linux) {
            component.platforms.push(ManifestPlatform::Linux);
        }
        for rule in component
            .validation
            .iter_mut()
            .filter(|rule| rule.id == "live.bootstrap")
        {
            let pins = rule
                .parameters
                .entry("platform_pins".to_string())
                .or_insert_with(|| json!({}));
            pins["linux"] = json!({
                "expected_writes": ["~/.local/share/hoi4-live-tools/**", "~/.local/bin/hoi4-live"],
                "network_access": "Required to download the pinned HOI4 Live Tools release archive (checked against the pinned SHA-256 and size) and its Linux runtime from https://github.com.",
            });
        }
    }
    if let Some(row) = manifest
        .live_testing
        .as_mut()
        .and_then(|catalog| catalog["providers"].as_array_mut())
        .and_then(|rows| rows.iter_mut().find(|row| row["id"] == "hoi4_live_tools"))
    {
        row["supported_platforms"] = json!(["windows", "macos", "linux"]);
    }
}

/// What the clients start: the launcher HOI4 Live Tools' installer writes for
/// the current user, `%LOCALAPPDATA%\hoi4-live-tools\app\hoi4-live-tools.cmd`
/// on Windows and
/// `~/Library/Application Support/hoi4-live-tools/app/hoi4-live-tools` on
/// macOS. On Linux it is the native runtime itself, in
/// `~/.local/share/hoi4-live-tools/native`.
pub fn live_tools_launcher(platform: Platform) -> Result<std::path::PathBuf, AppError> {
    let absolute = |name: &str| {
        std::env::var_os(name)
            .map(std::path::PathBuf::from)
            .filter(|path| path.is_absolute())
            .ok_or_else(|| {
                AppError::InvalidInput(format!(
                    "an absolute {name} is required for HOI4 Live Tools"
                ))
            })
    };
    match platform {
        Platform::Windows => {
            Ok(absolute("LOCALAPPDATA")?.join("hoi4-live-tools/app/hoi4-live-tools.cmd"))
        }
        Platform::Macos => Ok(absolute("HOME")?
            .join("Library/Application Support/hoi4-live-tools/app/hoi4-live-tools")),
        // The same folder rule as the installer's default_prefix.
        Platform::Linux => Ok(absolute("XDG_DATA_HOME")
            .or_else(|_| absolute("HOME").map(|home| home.join(".local/share")))?
            .join("hoi4-live-tools/native/hoi4-live-native")),
        _ => Err(AppError::InvalidInput(
            "HOI4 Live Tools supports Windows, macOS and Linux".into(),
        )),
    }
}

pub fn validate(selection: &LiveTestingSelection, platform: Platform) -> Result<(), AppError> {
    let invalid = |message: &str| AppError::InvalidInput(message.into());
    if !OFFERED.contains(&selection.provider.as_str()) {
        return Err(invalid("unknown live testing provider"));
    }
    if selection.provider == "hoi4_live_tools" && !live_tools_supported(platform) {
        return Err(invalid("HOI4 Live Tools supports Windows, macOS and Linux"));
    }
    Ok(())
}

pub fn from_state(
    state: &Value,
    manifest: &RemoteManifest,
    requested: &[String],
    platform: Platform,
) -> Result<LiveTestingSelection, AppError> {
    let enabled = requested
        .iter()
        .any(|id| id == "workflow.live_testing" || id == "workflow.live_tools");
    let value = state
        .get("live_testing")
        .or_else(|| state.get("liveTesting"));
    let mut selection: LiveTestingSelection = if let Some(value) = value.filter(|v| !v.is_null()) {
        serde_json::from_value(value.clone())
            .map_err(|e| AppError::InvalidInput(format!("invalid live testing settings: {e}")))?
    } else if requested.iter().any(|id| id == "workflow.live_tools") {
        LiveTestingSelection {
            provider: "hoi4_live_tools".into(),
        }
    } else {
        Default::default()
    };
    // A state written by an earlier release can name a retired provider. The
    // update drops it instead of failing.
    selection = normalize(&selection);
    if !enabled {
        selection.provider = "none".into();
    }
    validate(&selection, platform)?;
    if selection.provider == "hoi4_live_tools"
        && manifest.components.iter().any(|component| {
            component.id == "workflow.live_tools"
                && !component.platforms.iter().any(|p| p.supports(platform))
        })
    {
        return Err(AppError::UnsupportedPlatform(
            "this setup package has no HOI4 Live Tools for this computer. Set live testing to Off"
                .into(),
        ));
    }
    if selection.provider != "none"
        && manifest.live_testing.as_ref().is_some_and(|catalog| {
            !catalog["providers"]
                .as_array()
                .is_some_and(|rows| rows.iter().any(|row| row["id"] == selection.provider))
        })
    {
        return Err(AppError::Source(
            "selected live testing provider is absent from the verified catalog".into(),
        ));
    }
    Ok(selection)
}

pub fn components(
    requested: &mut Vec<String>,
    selection: &LiveTestingSelection,
    manifest: &RemoteManifest,
) -> Result<(), AppError> {
    let legacy = manifest.live_testing.is_none();
    requested.retain(|id| {
        !matches!(
            id.as_str(),
            "workflow.live_testing" | "workflow.live_tools" | "mcp.hoi4_live.bootstrap"
        )
    });
    let ids: &[&str] = match selection.provider.as_str() {
        "hoi4_live_tools" if legacy => &["workflow.live_tools"],
        "hoi4_live_tools" => &["workflow.live_testing", "workflow.live_tools"],
        _ => &[],
    };
    for id in ids {
        if !manifest.components.iter().any(|c| c.id == *id) {
            return Err(AppError::Source(format!(
                "live testing component is missing from verified manifest: {id}"
            )));
        }
        requested.push((*id).into());
    }
    Ok(())
}

pub fn route(
    selection: &LiveTestingSelection,
    platform: Platform,
) -> Result<Option<(&'static str, Value)>, AppError> {
    route_with(selection, platform, live_tools_launcher)
}

fn route_with(
    selection: &LiveTestingSelection,
    platform: Platform,
    launcher: impl FnOnce(Platform) -> Result<std::path::PathBuf, AppError>,
) -> Result<Option<(&'static str, Value)>, AppError> {
    let selection = normalize(selection);
    validate(&selection, platform)?;
    if selection.provider != "hoi4_live_tools" {
        return Ok(None);
    }
    let command = launcher(platform)?;
    // On Linux the runtime connects to the game that `hoi4-live start` runs.
    let args = match (platform, command.ancestors().nth(2)) {
        (Platform::Linux, Some(prefix)) => {
            json!(["--connect", prefix.join("run/current").to_string_lossy()])
        }
        _ => json!([]),
    };
    let command = command.to_string_lossy().into_owned();
    Ok(Some((
        "hoi4-live",
        // HOI4 Live Tools starts in its play mode, where every test tool refuses.
        // In a mod it is there for testing.
        json!({"command":command,"args":args,"cwd":".","env":{"HOI4_TEST_MODE":"1"}}),
    )))
}

pub fn adapt_config(
    bytes: &[u8],
    destination: &str,
    selection: &LiveTestingSelection,
    platform: Platform,
) -> Result<Vec<u8>, AppError> {
    adapt_config_with(bytes, destination, selection, platform, live_tools_launcher)
}

fn adapt_config_with(
    bytes: &[u8],
    destination: &str,
    selection: &LiveTestingSelection,
    platform: Platform,
    launcher: impl FnOnce(Platform) -> Result<std::path::PathBuf, AppError>,
) -> Result<Vec<u8>, AppError> {
    // Live routes go only to clients whose MCP file supports a working
    // directory and whose adapter the registry marks as route-capable.
    let Some((client, mcp)) = crate::coding_environment::mcp_route_for_path(destination)
        .filter(|(client, _)| client.image_and_live_routes)
    else {
        return Ok(bytes.to_vec());
    };
    let selected = route_with(selection, platform, launcher)?;
    if mcp.format.is_toml() {
        let text = std::str::from_utf8(bytes).map_err(|e| AppError::Source(e.to_string()))?;
        let mut config: toml::Value =
            toml::from_str(text).map_err(|e: toml::de::Error| AppError::Source(e.to_string()))?;
        let root = config
            .as_table_mut()
            .ok_or_else(|| AppError::Source("Codex configuration must be a table".into()))?;
        let routes = root
            .entry("mcp_servers")
            .or_insert_with(|| toml::Value::Table(Default::default()))
            .as_table_mut()
            .ok_or_else(|| AppError::Source("MCP routes must be a table".into()))?;
        for retired in retired_server_ids() {
            routes.remove(retired);
        }
        routes.remove("hoi4-live");
        if let Some((id, route)) = selected {
            let mut fields = toml::map::Map::new();
            fields.insert(
                "command".into(),
                toml::Value::String(route["command"].as_str().unwrap().into()),
            );
            fields.insert(
                "args".into(),
                toml::Value::Array(
                    route["args"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|v| toml::Value::String(v.as_str().unwrap().into()))
                        .collect(),
                ),
            );
            if client.id == crate::coding_environment::CODEX {
                fields.insert("enabled".into(), toml::Value::Boolean(true));
            }
            fields.insert(
                "env".into(),
                toml::Value::try_from(&route["env"])
                    .map_err(|e| AppError::Source(e.to_string()))?,
            );
            fields.insert("startup_timeout_sec".into(), toml::Value::Integer(30));
            fields.insert("tool_timeout_sec".into(), toml::Value::Integer(1800));
            routes.insert(id.into(), toml::Value::Table(fields));
        }
        if routes.is_empty() {
            root.remove("mcp_servers");
        }
        return toml::to_string_pretty(&config)
            .map(String::into_bytes)
            .map_err(|e| AppError::Source(e.to_string()));
    }
    let mut config: Value = crate::native_mcp::parse_json_lenient(bytes)
        .map_err(|e| AppError::Source(e.to_string()))?;
    let root = config
        .as_object_mut()
        .ok_or_else(|| AppError::Source("client configuration must be an object".into()))?;
    let key = mcp.format.servers_key();
    let routes = root
        .entry(key)
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .ok_or_else(|| AppError::Source("MCP routes must be an object".into()))?;
    for retired in retired_server_ids() {
        routes.remove(retired);
    }
    routes.remove("hoi4-live");
    if let Some((id, mut route)) = selected {
        match mcp.format {
            crate::native_mcp::McpFormat::LocalCommandArray => {
                let mut command = vec![route["command"].clone()];
                command.extend(route["args"].as_array().unwrap().clone());
                route = json!({
                    "type": "local",
                    "command": command,
                    "enabled": true,
                    "environment": route["env"],
                });
            }
            crate::native_mcp::McpFormat::VscodeServers => {
                if let Some(fields) = route.as_object_mut() {
                    fields.insert("type".into(), json!("stdio"));
                    if fields.contains_key("cwd") {
                        fields.insert("cwd".into(), json!("${workspaceFolder}"));
                    }
                }
            }
            _ => {}
        }
        routes.insert(id.into(), route);
    }
    if routes.is_empty() {
        root.remove(key);
    }
    serde_json::to_vec_pretty(&config).map_err(|e| AppError::Source(e.to_string()))
}

pub fn guidance(
    bytes: &[u8],
    manifest: &RemoteManifest,
    selection: &LiveTestingSelection,
) -> Result<Vec<u8>, AppError> {
    const START: &str = "<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:START -->";
    const END: &str = "<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:END -->";
    let start_count = bytes
        .windows(START.len())
        .filter(|w| *w == START.as_bytes())
        .count();
    let end_count = bytes
        .windows(END.len())
        .filter(|w| *w == END.as_bytes())
        .count();
    if start_count == 0 && end_count == 0 {
        return Ok(bytes.to_vec());
    }
    if start_count != 1 || end_count != 1 {
        return Err(AppError::Source(
            "live testing guidance requires exactly one complete marker block".into(),
        ));
    }
    let selection = normalize(selection);
    let text = std::str::from_utf8(bytes).map_err(|e| AppError::Source(e.to_string()))?;
    let start = text.find(START).unwrap() + START.len();
    let end = text[start..].find(END).map(|i| start + i).ok_or_else(|| {
        AppError::Source("live testing guidance marker is missing its end".into())
    })?;
    let row = manifest
        .live_testing
        .as_ref()
        .and_then(|c| c["providers"].as_array())
        .and_then(|rows| rows.iter().find(|r| r["id"] == selection.provider));
    let mut content = row
        .and_then(|r| r["guidance"].as_array())
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();
    if selection.provider == "none" {
        content = "Live testing is manual; no live MCP provider is registered.".into();
    }
    Ok(format!("{}\n{}\n{}", &text[..start], content, &text[end..]).into_bytes())
}

/// Checks the live testing catalog of a source manifest.
///
/// Three shapes are read. A manifest from before the catalog existed or from
/// which the catalog was removed has none, and HOI4 Live Tools is then
/// offered by its own component. A catalog lists HOI4 Live Tools and the
/// manual choice, and may also list providers this release does not offer
/// (a source built for an earlier release still does). Those rows are
/// ignored here and removed by [`drop_unoffered_providers`].
pub fn validate_catalog(manifest: &RemoteManifest) -> Result<(), AppError> {
    let Some(catalog) = manifest.live_testing.as_ref() else {
        return Ok(());
    };
    let invalid =
        |message: &str| AppError::Source(format!("invalid live testing catalog: {message}"));
    let rows = catalog["providers"]
        .as_array()
        .ok_or_else(|| invalid("providers"))?;
    let mut seen = std::collections::HashSet::new();
    // Native Linux live testing arrived with format 5 and applies to every
    // later format.
    let native_linux = manifest
        .schema_version
        .split('.')
        .next()
        .and_then(|major| major.parse::<u64>().ok())
        .is_some_and(|major| major >= 5);
    let platforms = if native_linux {
        json!(["windows", "macos", "linux"])
    } else {
        json!(["windows", "macos"])
    };
    for row in rows {
        let id = row["id"].as_str().ok_or_else(|| invalid("provider ID"))?;
        if !seen.insert(id) {
            return Err(invalid("duplicate provider"));
        }
        let expected = match id {
            "hoi4_live_tools" => (
                "local_install",
                Some("hoi4-live"),
                Some("workflow.live_tools"),
            ),
            "none" => ("manual", None, None),
            // Not offered by this release. Ignored.
            _ => continue,
        };
        let route = &row["route"];
        if route["kind"] != expected.0
            || route["server_id"].as_str() != expected.1
            || route["component_id"].as_str() != expected.2
        {
            return Err(invalid("provider route identity"));
        }
        if id == "none"
            && (route["source_repository"] != Value::Null
                || route["source_revision"] != Value::Null
                || row["supported_platforms"] != platforms)
        {
            return Err(invalid(
                "manual provider cannot declare an executable source",
            ));
        }
        if let Some(component) = expected.2 {
            if !manifest.components.iter().any(|c| c.id == component) {
                return Err(invalid("missing provider component"));
            }
        }
        if id == "hoi4_live_tools"
            && ((row["supported_platforms"] != json!(["windows"])
                && row["supported_platforms"] != json!(["windows", "macos"])
                && row["supported_platforms"] != json!(["windows", "macos", "linux"]))
                || route["source_repository"] != "hoopsmc/HOI4-Live-Tools")
        {
            return Err(invalid(
                "HOI4 Live Tools declares Windows, then macOS, then Linux, from its own repository",
            ));
        }
        if id == "hoi4_live_tools" {
            let action = manifest
                .components
                .iter()
                .find(|component| component.id == "workflow.live_tools")
                .and_then(|component| {
                    component
                        .validation
                        .iter()
                        .find(|rule| rule.id == "live.bootstrap" && rule.kind == "command")
                })
                .ok_or_else(|| {
                    invalid("LiveTools local installation requires reviewed bootstrap evidence")
                })?;
            let version = action
                .parameters
                .get("release_version")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let segments = version.split('.').collect::<Vec<_>>();
            let expected_pin = format!("v{version}");
            let expected_url = format!("https://github.com/hoopsmc/HOI4-Live-Tools/releases/download/{expected_pin}/hoi4-live-tools-{version}.zip");
            if version.len() > 64
                || segments.len() != 3
                || segments.iter().any(|segment| {
                    segment.is_empty() || !segment.bytes().all(|byte| byte.is_ascii_digit())
                })
                || route["source_revision"].as_str() != Some(expected_pin.as_str())
                || action.parameters.get("release_url").and_then(Value::as_str)
                    != Some(expected_url.as_str())
            {
                return Err(invalid(
                    "LiveTools bootstrap must match the catalog repository and release pin",
                ));
            }
        }
    }
    if !OFFERED.iter().all(|id| seen.contains(id)) {
        return Err(invalid(
            "HOI4 Live Tools and the manual choice are required",
        ));
    }
    Ok(())
}

/// Removes the catalog rows of providers this release does not offer, so the
/// choice list and every selection check see only the offered ones.
pub fn drop_unoffered_providers(manifest: &mut RemoteManifest) {
    let Some(catalog) = manifest.live_testing.as_mut() else {
        return;
    };
    if let Some(rows) = catalog["providers"].as_array_mut() {
        rows.retain(|row| row["id"].as_str().is_some_and(|id| OFFERED.contains(&id)));
    }
    if !catalog["default_provider"]
        .as_str()
        .is_some_and(|id| OFFERED.contains(&id))
    {
        catalog["default_provider"] = json!("none");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn retired() -> &'static str {
        RETIRED[0].0
    }

    fn live_tools() -> LiveTestingSelection {
        LiveTestingSelection {
            provider: "hoi4_live_tools".into(),
        }
    }

    fn fake_launcher(platform: Platform) -> Result<std::path::PathBuf, AppError> {
        Ok(match platform {
            Platform::Windows => std::path::PathBuf::from("C:/live/hoi4-live-tools.cmd"),
            _ => std::path::PathBuf::from("/live/hoi4-live-tools"),
        })
    }

    #[test]
    fn only_live_tools_and_none_are_offered() {
        assert!(validate(&live_tools(), Platform::Windows).is_ok());
        assert!(validate(&LiveTestingSelection::default(), Platform::Linux).is_ok());
        assert_eq!(LiveTestingSelection::default().provider, "none");
        assert!(validate(
            &LiveTestingSelection {
                provider: retired().into()
            },
            Platform::Windows
        )
        .is_err());
        assert!(validate(
            &LiveTestingSelection {
                provider: "invented".into()
            },
            Platform::Windows
        )
        .is_err());
        assert!(route(&LiveTestingSelection::default(), Platform::Windows)
            .unwrap()
            .is_none());
    }

    #[test]
    fn a_retired_selection_is_read_and_becomes_none() {
        let old = json!({
            "provider": retired(),
            "linux_ready": true,
            "wsl_distribution": "Ubuntu",
            "ssh_host": "hoi4-linux"
        });
        let read: LiveTestingSelection = serde_json::from_value(old).unwrap();
        assert!(is_retired(&read.provider));
        assert_eq!(normalize(&read), LiveTestingSelection::default());
        // Planning with it neither fails nor registers a route.
        assert!(route(&read, Platform::Windows).unwrap().is_none());
        assert!(route(&read, Platform::Linux).unwrap().is_none());
        // Only the provider is written back.
        assert_eq!(
            serde_json::to_value(normalize(&read)).unwrap(),
            json!({"provider": "none"})
        );
        // Unknown keys are still refused.
        assert!(serde_json::from_value::<LiveTestingSelection>(
            json!({"provider":"none","command":"evil"})
        )
        .is_err());
    }

    #[test]
    fn an_update_removes_the_route_a_retired_option_registered() {
        let server = retired_server_id(retired()).unwrap();
        assert_eq!(retired_server_id("hoi4_live_tools"), None);
        let old_selection = LiveTestingSelection {
            provider: retired().into(),
        };
        for platform in [Platform::Windows, Platform::Macos, Platform::Linux] {
            let routes = crate::coding_environment::NATIVE_CLIENTS
                .iter()
                .filter(|client| client.image_and_live_routes)
                .filter_map(|client| client.mcp)
                .collect::<Vec<_>>();
            assert!(routes.len() >= 10);
            for mcp in routes {
                let bytes = if mcp.format.is_toml() {
                    format!("[mcp_servers.unrelated]\ncommand = 'safe'\n[mcp_servers.{server}]\ncommand = 'old'\n").into_bytes()
                } else {
                    let key = mcp.format.servers_key();
                    serde_json::to_vec(&json!({key:{"unrelated":{"command":"safe"},server:{"command":"old"}},"custom_setting":42})).unwrap()
                };
                let cleaned = String::from_utf8(
                    adapt_config_with(&bytes, mcp.path, &old_selection, platform, fake_launcher)
                        .unwrap(),
                )
                .unwrap();
                assert!(!cleaned.contains(server), "{}", mcp.path);
                assert!(cleaned.contains("unrelated"), "{}", mcp.path);
            }
        }
    }

    #[test]
    fn every_coding_client_preserves_unrelated_routes_during_provider_change() {
        for platform in [Platform::Windows, Platform::Macos] {
            let routes = crate::coding_environment::NATIVE_CLIENTS
                .iter()
                .filter(|client| client.image_and_live_routes)
                .filter_map(|client| client.mcp.map(|mcp| (client.id, mcp)))
                .collect::<Vec<_>>();
            assert!(routes.len() >= 10);
            for (client, mcp) in routes {
                let destination = mcp.path;
                let bytes = if mcp.format.is_toml() {
                    b"[mcp_servers.unrelated]\ncommand = 'safe'\n[mcp_servers.hoi4-live]\ncommand = 'old'\n".to_vec()
                } else {
                    let key = mcp.format.servers_key();
                    serde_json::to_vec(&json!({key:{"unrelated":{"command":"safe"},"hoi4-live":{"command":"old"}},"custom_setting":42})).unwrap()
                };
                let configured =
                    adapt_config_with(&bytes, destination, &live_tools(), platform, fake_launcher)
                        .unwrap();
                let text = String::from_utf8(configured.clone()).unwrap();
                assert!(text.contains("hoi4-live"), "{destination}");
                assert!(
                    !text.contains("'old'") && !text.contains("\"old\""),
                    "{destination}"
                );
                assert!(text.contains("unrelated"));
                if destination.ends_with(".toml") {
                    let parsed: toml::Value = toml::from_str(&text).unwrap();
                    assert_eq!(
                        parsed["mcp_servers"]["hoi4-live"]["startup_timeout_sec"].as_integer(),
                        Some(30)
                    );
                    assert_eq!(
                        parsed["mcp_servers"]["hoi4-live"]["tool_timeout_sec"].as_integer(),
                        Some(1800)
                    );
                    assert_eq!(
                        parsed["mcp_servers"]["hoi4-live"].get("enabled").is_some(),
                        client == crate::coding_environment::CODEX,
                        "{client}"
                    );
                }
                let entry: Value = if mcp.format.is_toml() {
                    serde_json::to_value(toml::from_str::<toml::Value>(&text).unwrap()).unwrap()
                } else {
                    serde_json::from_str(&text).unwrap()
                };
                let entry = &entry[mcp.format.servers_key()]["hoi4-live"];
                let environment = entry.get("env").or_else(|| entry.get("environment"));
                assert_eq!(
                    environment,
                    Some(&json!({"HOI4_TEST_MODE": "1"})),
                    "{destination}"
                );
                if mcp.format == crate::native_mcp::McpFormat::VscodeServers {
                    let parsed: Value = serde_json::from_str(&text).unwrap();
                    assert_eq!(parsed["servers"]["hoi4-live"]["type"], "stdio");
                }
                let cleared = adapt_config_with(
                    &configured,
                    destination,
                    &Default::default(),
                    platform,
                    fake_launcher,
                )
                .unwrap();
                let text = String::from_utf8(cleared).unwrap();
                assert!(!text.contains("hoi4-live"));
                assert!(text.contains("unrelated"));
            }
        }
    }

    #[test]
    fn clients_without_a_working_directory_never_receive_live_routes() {
        for path in [
            ".kiro/settings/mcp.json",
            ".kilo/kilo.json",
            ".opencode/mcp.json",
        ] {
            let bytes = br#"{"mcpServers":{"hoi4-live":{"command":"old"}}}"#.to_vec();
            assert_eq!(
                adapt_config_with(
                    &bytes,
                    path,
                    &live_tools(),
                    Platform::Windows,
                    fake_launcher
                )
                .unwrap(),
                bytes,
                "{path}"
            );
        }
    }

    #[test]
    fn malformed_settings_and_arbitrary_providers_are_rejected() {
        let invented = LiveTestingSelection {
            provider: "invented".into(),
        };
        assert!(validate(&invented, Platform::Windows).is_err());
        assert!(adapt_config_with(
            b"{\"mcpServers\":[]}",
            ".qoder/mcp.json",
            &live_tools(),
            Platform::Windows,
            fake_launcher
        )
        .is_err());
    }

    #[test]
    fn live_tools_is_offered_on_the_three_systems_only() {
        for platform in [Platform::Windows, Platform::Macos, Platform::Linux] {
            assert!(validate(&live_tools(), platform).is_ok());
        }
        assert!(validate(&live_tools(), Platform::Unsupported).is_err());
        assert!(live_tools_launcher(Platform::Unsupported).is_err());
    }

    #[test]
    fn linux_needs_the_word_of_the_package_and_connects_to_the_started_game() {
        let mut manifest = manifest();
        let wanted = ["workflow.live_tools".to_string()];
        let choose = |manifest: &RemoteManifest| {
            from_state(
                &json!({"live_testing":{"provider":"hoi4_live_tools"}}),
                manifest,
                &wanted,
                Platform::Linux,
            )
        };
        offer_announced_linux(&mut manifest);
        assert!(choose(&manifest).is_err(), "a package without the word");
        manifest
            .components
            .iter_mut()
            .find(|component| component.id == "mcp.hoi4_live.bootstrap")
            .unwrap()
            .capabilities
            .push(LINUX_CAPABILITY.into());
        offer_announced_linux(&mut manifest);
        assert_eq!(choose(&manifest).unwrap(), live_tools());
        validate_catalog(&manifest).unwrap();
        let rule = manifest
            .components
            .iter()
            .find(|component| component.id == "workflow.live_tools")
            .unwrap()
            .validation
            .iter()
            .find(|rule| rule.id == "live.bootstrap")
            .unwrap();
        assert_eq!(
            rule.parameters["platform_pins"]["linux"]["expected_writes"][0],
            "~/.local/share/hoi4-live-tools/**"
        );

        let (_, route) = route_with(&live_tools(), Platform::Linux, |_| {
            Ok("/data/hoi4-live-tools/native/hoi4-live-native".into())
        })
        .unwrap()
        .unwrap();
        assert_eq!(route["args"][0], "--connect");
        assert_eq!(
            route["args"][1].as_str().unwrap().replace('\\', "/"),
            "/data/hoi4-live-tools/run/current"
        );
    }

    #[test]
    fn the_live_tools_route_starts_the_installed_launcher() {
        let (id, windows) = route_with(&live_tools(), Platform::Windows, fake_launcher)
            .unwrap()
            .unwrap();
        assert_eq!(id, "hoi4-live");
        assert_eq!(windows["command"], "C:/live/hoi4-live-tools.cmd");
        assert_eq!(windows["args"], json!([]));
        assert_eq!(windows["cwd"], ".");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_live_tools_route_starts_the_installed_posix_launcher() {
        let home = std::path::PathBuf::from(std::env::var_os("HOME").unwrap());
        let (id, route) = route(&live_tools(), Platform::Macos).unwrap().unwrap();
        assert_eq!(id, "hoi4-live");
        assert_eq!(
            route["command"],
            home.join("Library/Application Support/hoi4-live-tools/app/hoi4-live-tools")
                .to_string_lossy()
                .as_ref()
        );
        assert_eq!(route["args"], json!([]));
    }

    #[test]
    fn selection_roundtrip_and_legacy_component_restore_are_explicit() {
        let selection = live_tools();
        assert_eq!(
            serde_json::from_slice::<LiveTestingSelection>(
                &serde_json::to_vec(&selection).unwrap()
            )
            .unwrap(),
            selection
        );
        let component: LockComponent = serde_json::from_value(
            json!({"id":"workflow.live_tools","version":null,"state":"installed"}),
        )
        .unwrap();
        assert_eq!(legacy_selection(&[component]).provider, "hoi4_live_tools");
        assert_eq!(legacy_selection(&[]).provider, "none");
    }
}
#[cfg(test)]
mod selection_tests {
    use super::*;

    /// The retired provider row, as a source built for an earlier release
    /// still lists it.
    fn retired_row() -> Value {
        json!({
            "id": RETIRED[0].0,
            "supported_game_version": "1.19.2",
            "supported_platforms": ["windows", "macos", "linux"],
            "guidance": ["Retired."],
            "route": {
                "kind": "external_stdio",
                "server_id": RETIRED[0].1,
                "component_id": "workflow.live_testing",
                "source_repository": "someone/retired",
                "source_revision": "0000000000000000000000000000000000000000"
            }
        })
    }

    fn base_manifest() -> RemoteManifest {
        let mut manifest: RemoteManifest = serde_json::from_slice(include_bytes!(
            "../../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        if !manifest
            .components
            .iter()
            .any(|c| c.id == "workflow.live_testing")
        {
            let mut common = manifest
                .components
                .iter()
                .find(|c| c.id == "workflow.live_tools")
                .unwrap()
                .clone();
            common.id = "workflow.live_testing".into();
            manifest.components.push(common);
        }
        manifest
    }

    fn offered_rows() -> Vec<Value> {
        vec![
            json!({"id":"hoi4_live_tools","supported_platforms":["windows"],"route":{"kind":"local_install","server_id":"hoi4-live","component_id":"workflow.live_tools","source_repository":"hoopsmc/HOI4-Live-Tools","source_revision":"v1.1.0"}}),
            json!({"id":"none","supported_platforms":["windows","macos","linux"],"route":{"kind":"manual","server_id":null,"component_id":null,"source_repository":null,"source_revision":null}}),
        ]
    }

    /// The catalog of a source that lists only what this release offers.
    fn manifest() -> RemoteManifest {
        let mut manifest = base_manifest();
        manifest.live_testing = Some(json!({"default_provider":"none","providers":offered_rows()}));
        manifest
    }

    /// The catalog of a source built for an earlier release: three rows,
    /// the retired one first and the default.
    fn manifest_with_retired_row() -> RemoteManifest {
        let mut manifest = base_manifest();
        let mut rows = vec![retired_row()];
        rows.extend(offered_rows());
        manifest.live_testing = Some(json!({"default_provider":RETIRED[0].0,"providers":rows}));
        manifest
    }

    /// A source from which the catalog was removed.
    fn manifest_without_catalog() -> RemoteManifest {
        let mut manifest = base_manifest();
        manifest.live_testing = None;
        manifest
    }

    #[test]
    fn maintenance_selection_swaps_closure_and_none_removes_only_live_components() {
        let manifest = manifest();
        let mut requested = vec![
            "core.agents".into(),
            "workflow.live_testing".into(),
            "workflow.live_tools".into(),
            "mcp.hoi4_live.bootstrap".into(),
        ];
        let live_tools = from_state(
            &json!({"live_testing":{"provider":"hoi4_live_tools"}}),
            &manifest,
            &requested,
            Platform::Windows,
        )
        .unwrap();
        components(&mut requested, &live_tools, &manifest).unwrap();
        assert_eq!(
            requested,
            vec![
                "core.agents",
                "workflow.live_testing",
                "workflow.live_tools"
            ]
        );
        let none = from_state(
            &json!({"live_testing":{"provider":"none"}}),
            &manifest,
            &requested,
            Platform::Windows,
        )
        .unwrap();
        components(&mut requested, &none, &manifest).unwrap();
        assert_eq!(requested, vec!["core.agents"]);
        assert!(from_state(
            &json!({"live_testing":{"provider":"unknown"}}),
            &manifest,
            &["workflow.live_testing".into()],
            Platform::Windows
        )
        .is_err());
    }

    #[test]
    fn a_state_that_names_the_retired_option_updates_to_none_without_an_error() {
        let old_state = json!({"live_testing":{
            "provider": RETIRED[0].0,
            "linux_ready": true,
            "wsl_distribution": "Ubuntu",
            "ssh_host": ""
        }});
        for platform in [Platform::Windows, Platform::Macos, Platform::Linux] {
            for manifest in [
                manifest(),
                manifest_with_retired_row(),
                manifest_without_catalog(),
            ] {
                // The old selection had the live testing component selected.
                let mut requested = vec![
                    "core.agents".into(),
                    "workflow.live_testing".into(),
                    "mcp.hoi4_live.bootstrap".into(),
                ];
                let selection = from_state(&old_state, &manifest, &requested, platform).unwrap();
                assert_eq!(selection, LiveTestingSelection::default());
                components(&mut requested, &selection, &manifest).unwrap();
                assert_eq!(requested, vec!["core.agents"]);
            }
        }
    }

    #[test]
    fn the_present_source_catalog_with_the_retired_row_is_read_and_offers_two_choices() {
        let mut manifest = manifest_with_retired_row();
        validate_catalog(&manifest).unwrap();
        drop_unoffered_providers(&mut manifest);
        let catalog = manifest.live_testing.as_ref().unwrap();
        let ids = catalog["providers"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| row["id"].as_str().unwrap())
            .collect::<Vec<_>>();
        assert_eq!(ids, ["hoi4_live_tools", "none"]);
        assert_eq!(catalog["default_provider"], "none");
        validate_catalog(&manifest).unwrap();
    }

    #[test]
    fn a_source_without_a_catalog_installs_live_tools_by_its_component() {
        let manifest = manifest_without_catalog();
        validate_catalog(&manifest).unwrap();
        let mut requested = vec!["core.agents".into()];
        components(&mut requested, &live_tools_selection(), &manifest).unwrap();
        assert_eq!(requested, vec!["core.agents", "workflow.live_tools"]);
        let mut none_requested = vec!["core.agents".into(), "workflow.live_tools".into()];
        components(&mut none_requested, &Default::default(), &manifest).unwrap();
        assert_eq!(none_requested, vec!["core.agents"]);
    }

    fn live_tools_selection() -> LiveTestingSelection {
        LiveTestingSelection {
            provider: "hoi4_live_tools".into(),
        }
    }

    #[test]
    fn catalog_rejects_repository_route_pin_and_platform_drift() {
        for (provider, pointer, value) in [
            (
                0,
                "/route/source_repository",
                json!("other/HOI4-Live-Tools"),
            ),
            (0, "/route/source_revision", json!("latest")),
            (0, "/supported_platforms", json!(["windows", "linux"])),
            (0, "/supported_platforms", json!(["macos"])),
            (1, "/route/source_repository", json!("other/manual")),
        ] {
            let mut manifest = manifest();
            *manifest.live_testing.as_mut().unwrap()["providers"][provider]
                .pointer_mut(pointer)
                .unwrap_or_else(|| panic!("missing fixture {pointer}")) = value;
            assert!(validate_catalog(&manifest).is_err(), "{pointer}");
        }
        let mut missing = manifest();
        missing.live_testing.as_mut().unwrap()["providers"]
            .as_array_mut()
            .unwrap()
            .remove(0);
        assert!(validate_catalog(&missing).is_err());
    }

    #[test]
    fn guidance_rejects_incomplete_duplicate_and_reversed_blocks() {
        let manifest = manifest();
        let start = "<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:START -->";
        let end = "<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:END -->";
        for text in [
            start.to_string(),
            end.to_string(),
            format!("{start}{start}{end}"),
            format!("{start}{end}{end}"),
            format!("{end}{start}"),
        ] {
            assert!(guidance(text.as_bytes(), &manifest, &Default::default()).is_err());
        }
    }

    #[test]
    fn guidance_follows_the_selected_offered_provider() {
        let manifest = manifest();
        validate_catalog(&manifest).unwrap();
        let source = b"Before\n<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:START -->\nold\n<!-- HOI4_MOD_SETUP:LIVE_TESTING_PROVIDER:END -->\nAfter";
        let guided =
            String::from_utf8(guidance(source, &manifest, &Default::default()).unwrap()).unwrap();
        assert!(guided.contains("Live testing is manual"));
        assert!(guided.starts_with("Before"));
        assert!(guided.ends_with("After"));
        // A recorded retired selection gets the manual text, not an error.
        let retired = LiveTestingSelection {
            provider: RETIRED[0].0.into(),
        };
        let guided = String::from_utf8(guidance(source, &manifest, &retired).unwrap()).unwrap();
        assert!(guided.contains("Live testing is manual"));
    }
}
