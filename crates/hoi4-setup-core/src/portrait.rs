//! The optional HOI4 portrait-production workflow: its verified upstream
//! revision, the components each provider installs, and the non-secret
//! settings persisted with a plan and lock. Provider credentials never enter
//! these settings.

use crate::models::PortraitPipelineConfig;
use crate::AppError;
use serde::Deserialize;

pub const PORTRAIT_REPOSITORY: &str = "https://github.com/hoops-mccann-dev/comfyui-hoi4-portraits";
pub const PORTRAIT_BRANCH: &str = "codex/portrait-pipeline";
pub const PORTRAIT_COMMIT: &str = "b47222a77f2f6454704530865aa1441fad48bdd3";

/// The portrait provider an earlier release offered and this one retired.
/// A saved choice of it reads as disabled.
pub const RETIRED_PROVIDER: &str = "cloud";

/// The component of the retired provider. A source manifest can still list
/// it. It is never offered, selected or installed.
pub const RETIRED_COMPONENT: &str = "workflow.portraits.cloud";

/// The client route id the retired provider registered. Every client
/// configuration Setup rewrites loses it.
pub const RETIRED_SERVER_ID: &str = "comfy_cloud_portraits";

/// True for a component of the retired provider: its own route and every
/// per-client copy of its skill.
pub fn is_retired_component_id(id: &str) -> bool {
    id == RETIRED_COMPONENT || id.ends_with(".portrait_cloud_skill")
}

/// True for a manifest component of the retired provider, or one that
/// depends on its route.
pub fn is_retired_component(component: &crate::models::ComponentDefinition) -> bool {
    is_retired_component_id(&component.id)
        || component
            .dependencies
            .iter()
            .any(|id| id == RETIRED_COMPONENT)
}

/// Removes the retired provider's components from a source manifest, so no
/// choice, selection or install sees them.
pub fn drop_retired_components(manifest: &mut crate::models::RemoteManifest) {
    manifest
        .components
        .retain(|component| !is_retired_component(component));
}

/// The portrait components every provider shares. A project that dropped the
/// retired Comfy Cloud route keeps them until it makes a portrait choice.
pub const SHARED_COMPONENT_IDS: [&str; 4] = [
    "workflow.portraits.core",
    "workflow.portraits.router",
    "workflow.portraits.subagent",
    "workflow.portraits.config",
];

/// The components an enabled provider installs, or `None` when disabled.
pub fn portrait_component_ids(provider: &str) -> Option<[&'static str; 4]> {
    let route = match provider {
        "local" => "workflow.portraits.local",
        "runpod" => "workflow.portraits.runpod",
        _ => return None,
    };
    Some([
        "workflow.portraits.core",
        route,
        "workflow.portraits.subagent",
        "workflow.portraits.config",
    ])
}

/// The user's portrait choice before validation.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortraitChoice {
    #[serde(default)]
    pub provider: String,
    #[serde(default)]
    pub preferred_workflow: Option<String>,
    #[serde(default)]
    pub local_comfyui_root: Option<String>,
    #[serde(default)]
    pub local_server_url: Option<String>,
    #[serde(default)]
    pub runpod_url: Option<String>,
    #[serde(default)]
    pub runpod_workspace: Option<String>,
    /// The retired Comfy Cloud route was dropped and its shared files are kept.
    #[serde(default)]
    pub portraits_kept_from_retired_cloud: bool,
}

/// An HTTPS address without credentials, query, or fragment.
pub fn is_plain_https_url(value: &str) -> bool {
    let Ok(url) = url::Url::parse(value) else {
        return false;
    };
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.host_str().is_some()
        && url.query().is_none()
        && url.fragment().is_none()
}

fn bounded(value: Option<&str>, label: &str) -> Result<String, AppError> {
    let value = value.unwrap_or_default().trim();
    if value.len() > 1024 || value.chars().any(char::is_control) {
        return Err(AppError::InvalidInput(format!(
            "{label} is not a valid setting"
        )));
    }
    if crate::text::redact_secrets(value, &[]) != value {
        return Err(AppError::Credential(format!(
            "{label} contains credential-shaped text"
        )));
    }
    Ok(value.to_owned())
}

/// Validate a portrait choice into the settings a plan and lock record.
pub fn portrait_config(
    choice: Option<&PortraitChoice>,
) -> Result<PortraitPipelineConfig, AppError> {
    let default = PortraitChoice::default();
    let choice = choice.unwrap_or(&default);
    let mut provider = choice.provider.trim().to_ascii_lowercase();
    // A choice saved by an earlier release can name the retired provider. It
    // reads as disabled, and the shared portrait files are kept until the
    // user makes a portrait choice.
    let mut kept = choice.portraits_kept_from_retired_cloud;
    if provider == RETIRED_PROVIDER {
        provider = "disabled".into();
        kept = true;
    }
    if provider.is_empty() {
        provider = "disabled".into();
    }
    kept = kept && provider == "disabled";
    if !matches!(provider.as_str(), "local" | "runpod" | "disabled") {
        return Err(AppError::InvalidInput(
            "portrait provider must be Local, RunPod, or Disabled".into(),
        ));
    }
    let enabled = provider != "disabled";
    let preferred_workflow = choice
        .preferred_workflow
        .as_deref()
        .unwrap_or("source")
        .trim()
        .to_ascii_lowercase();
    if !matches!(preferred_workflow.as_str(), "source" | "processing_only") {
        return Err(AppError::InvalidInput(
            "portrait workflow must be source or processing_only".into(),
        ));
    }
    let local_server_url = match choice.local_server_url.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_owned(),
        _ => "http://127.0.0.1:8188".into(),
    };
    if provider == "local" && !crate::image_generation::is_loopback_http_url(&local_server_url) {
        return Err(AppError::InvalidInput(
            "a local ComfyUI server must use a loopback address on this computer".into(),
        ));
    }
    let runpod_url = bounded(choice.runpod_url.as_deref(), "The RunPod address")?;
    if provider == "runpod" && !runpod_url.is_empty() && !is_plain_https_url(&runpod_url) {
        return Err(AppError::InvalidInput(
            "RunPod portrait URLs must use HTTPS without credentials or query data".into(),
        ));
    }
    let runpod_workspace =
        match bounded(choice.runpod_workspace.as_deref(), "The RunPod workspace")? {
            value if value.is_empty() => "/workspace/comfyui-hoi4-portraits".into(),
            value => value,
        };
    Ok(PortraitPipelineConfig {
        enabled,
        provider_status: match provider.as_str() {
            "local" => "needs_hardware",
            "runpod" => "needs_runpod",
            _ => "not_selected",
        }
        .into(),
        workflow_repository: PORTRAIT_REPOSITORY.into(),
        workflow_branch: PORTRAIT_BRANCH.into(),
        workflow_commit: PORTRAIT_COMMIT.into(),
        preferred_workflow,
        local_comfyui_root: bounded(choice.local_comfyui_root.as_deref(), "The ComfyUI folder")?,
        local_server_url,
        runpod_url,
        runpod_workspace,
        mcp_registered: false,
        portraits_kept_from_retired_cloud: kept,
        provider,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn providers_install_their_route_and_validate_addresses() {
        assert_eq!(
            portrait_component_ids("local").unwrap()[1],
            "workflow.portraits.local"
        );
        assert!(portrait_component_ids("disabled").is_none());
        let disabled = portrait_config(None).unwrap();
        assert!(!disabled.enabled && disabled.provider == "disabled");
        // The retired provider reads as disabled and is never installed.
        let retired = portrait_config(Some(&PortraitChoice {
            provider: "Cloud".into(),
            ..Default::default()
        }))
        .unwrap();
        assert!(!retired.enabled && retired.provider == "disabled" && !retired.mcp_registered);
        assert!(retired.portraits_kept_from_retired_cloud);
        // The flag lasts until an explicit provider choice.
        let again = portrait_config(Some(&PortraitChoice {
            provider: "disabled".into(),
            portraits_kept_from_retired_cloud: true,
            ..Default::default()
        }))
        .unwrap();
        assert!(again.portraits_kept_from_retired_cloud);
        let local = portrait_config(Some(&PortraitChoice {
            provider: "local".into(),
            portraits_kept_from_retired_cloud: true,
            ..Default::default()
        }))
        .unwrap();
        assert!(local.enabled && !local.portraits_kept_from_retired_cloud);
        assert!(portrait_component_ids("cloud").is_none());
        assert!(portrait_config(Some(&PortraitChoice {
            provider: "local".into(),
            local_server_url: Some("http://192.168.1.5:8188".into()),
            ..Default::default()
        }))
        .is_err());
        assert!(portrait_config(Some(&PortraitChoice {
            provider: "runpod".into(),
            runpod_url: Some("https://user:pass@pod.example".into()),
            ..Default::default()
        }))
        .is_err());
        assert!(portrait_config(Some(&PortraitChoice {
            provider: "midjourney".into(),
            ..Default::default()
        }))
        .is_err());
        assert!(is_plain_https_url("https://abc-8188.proxy.runpod.net"));
        assert!(!is_plain_https_url("http://abc.example"));
    }
}
