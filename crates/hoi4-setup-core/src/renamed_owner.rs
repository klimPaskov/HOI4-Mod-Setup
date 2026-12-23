//! The GitHub account that publishes the kit and its tools was renamed twice
//! in December 2026. Locks, saved state and kit manifests written before that
//! name a former account.
//!
//! They are rewritten to the current name when they are read, before any check
//! runs. A former name is never requested: once an account is renamed,
//! somebody else can register the old name.
//!
//! The relay of the free assistant moved to its own address in the same month.
//! It is ours, so a lock that names an earlier address means the current one.

use crate::free_assistant::{free_assistant, FREE_PROVIDER_ID};
use crate::manifest::{SOURCE_NAME, SOURCE_OWNER};
use serde_json::Value;

pub const FORMER_OWNERS: [&str; 2] = ["klimPaskov", "hoops-mccann-dev"];

/// The repositories that moved with the account. Nothing else is rewritten.
const MOVED_REPOSITORIES: [&str; 6] = [
    SOURCE_NAME,
    "HOI4-Mod-Setup",
    "HOI4-Live-Tools",
    "hoi4-agent-tools",
    "hoi4-imagegen-mcp",
    "comfyui-hoi4-portraits",
];

/// The same for a project page, whose host name is the account name.
fn current_page(text: &str) -> Option<String> {
    let (host, path) = text.strip_prefix("https://")?.split_once('/')?;
    let account = host.strip_suffix(".github.io")?;
    let name = path.split('/').next()?;
    (FORMER_OWNERS
        .iter()
        .any(|former| account.eq_ignore_ascii_case(former))
        && MOVED_REPOSITORIES.contains(&name))
    .then(|| format!("https://{SOURCE_OWNER}.github.io/{path}"))
}

/// The current spelling of a former repository address, or `None` when the
/// text is not one.
fn current_address(text: &str) -> Option<String> {
    if let Some(page) = current_page(text) {
        return Some(page);
    }
    let (prefix, rest) = match text.strip_prefix("https://github.com/") {
        Some(rest) => ("https://github.com/", rest),
        None => ("", text),
    };
    let path = FORMER_OWNERS
        .iter()
        .find_map(|former| rest.strip_prefix(former)?.strip_prefix('/'))?;
    let (name, tail) = match path.split_once('/') {
        Some((name, tail)) => (name, Some(tail)),
        None => (path, None),
    };
    // `owner/name` alone is an identity. With a tail it could be any text.
    if !MOVED_REPOSITORIES.contains(&name) || (prefix.is_empty() && tail.is_some()) {
        return None;
    }
    Some(format!("{prefix}{SOURCE_OWNER}/{path}"))
}

/// Rewrite every former repository address inside a parsed document.
pub fn read_with_current_owner(value: &mut Value) {
    match value {
        Value::String(text) => {
            if let Some(current) = current_address(text) {
                *text = current;
            }
        }
        Value::Array(items) => items.iter_mut().for_each(read_with_current_owner),
        Value::Object(fields) => {
            fields.values_mut().for_each(read_with_current_owner);
            if fields.get("ai_provider").and_then(Value::as_str) == Some(FREE_PROVIDER_ID) {
                if let (Some(address), Some(relay)) =
                    (fields.get_mut("ai_endpoint"), free_assistant())
                {
                    *address = Value::String(relay.endpoint);
                }
            }
        }
        _ => {}
    }
}

/// The same for a kit manifest, whose `repository.owner` is a bare name.
pub fn read_manifest_with_current_owner(value: &mut Value) {
    read_with_current_owner(value);
    if let Some(owner) = value.pointer_mut("/repository/owner").filter(|owner| {
        owner
            .as_str()
            .is_some_and(|name| FORMER_OWNERS.contains(&name))
    }) {
        *owner = Value::String(SOURCE_OWNER.into());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::parse_manifest;
    use serde_json::json;

    #[test]
    fn only_the_moved_repositories_are_rewritten() {
        for former in FORMER_OWNERS {
            rewrites_only_the_moved_repositories(former);
        }
    }

    fn rewrites_only_the_moved_repositories(former: &str) {
        let page = former.to_ascii_lowercase();
        let mut value = json!({
            "source": {"repository": format!("{former}/Agentic-HOI4-Modding")},
            "urls": [
                format!("https://github.com/{former}/comfyui-hoi4-portraits"),
                format!("https://github.com/{former}/hoi4-imagegen-mcp/releases/download/v1.0.0/a.zip"),
                format!("https://{page}.github.io/Agentic-HOI4-Modding/")
            ],
            "kept": [
                format!("https://{page}.github.io/another-page/"),
                format!("https://{page}.github.io.evil.example/Agentic-HOI4-Modding/"),
                format!("https://github.com/{former}/another-repository"),
                format!("https://github.com/{former}-other/HOI4-Live-Tools"),
                format!("https://github.com.evil.example/{former}/HOI4-Live-Tools"),
                format!("http://github.com/{former}/HOI4-Live-Tools"),
                format!("{former}/HOI4-Live-Tools/notes.md"),
                former
            ]
        });
        let kept = value["kept"].clone();
        read_with_current_owner(&mut value);
        assert_eq!(
            value["source"]["repository"],
            format!("{SOURCE_OWNER}/{SOURCE_NAME}")
        );
        assert_eq!(value["urls"][0], crate::portrait::PORTRAIT_REPOSITORY);
        assert_eq!(
            value["urls"][1],
            format!(
                "https://github.com/{SOURCE_OWNER}/hoi4-imagegen-mcp/releases/download/v1.0.0/a.zip"
            )
        );
        assert_eq!(
            value["urls"][2],
            format!("https://{SOURCE_OWNER}.github.io/Agentic-HOI4-Modding/")
        );
        assert_eq!(value["kept"], kept);
    }

    #[test]
    fn a_lock_of_the_free_assistant_means_the_current_relay() {
        let earlier = "https://earlier-relay.example/v1/chat/completions";
        let mut lock = json!({"ai_provider": "free", "ai_endpoint": earlier});
        read_with_current_owner(&mut lock);
        assert_eq!(lock["ai_endpoint"], free_assistant().unwrap().endpoint);
        for provider in ["custom", "local", "openrouter"] {
            let mut lock = json!({"ai_provider": provider, "ai_endpoint": earlier});
            read_with_current_owner(&mut lock);
            assert_eq!(lock["ai_endpoint"], earlier, "{provider}");
        }
    }

    #[test]
    fn a_manifest_published_before_the_rename_still_reads() {
        let published = std::str::from_utf8(include_bytes!(
            "../../../docs/source-manifest/hoi4-mod-setup.manifest.json"
        ))
        .unwrap();
        // An author credit is a plain name, not an address, so it is no part of
        // the rename and stays as it was published.
        for name in FORMER_OWNERS {
            let author = format!("\"author\": \"{name}\"");
            let former = published
                .replace(SOURCE_OWNER, name)
                .replace(&author, &format!("\"author\": \"{SOURCE_OWNER}\""));
            assert_ne!(former, published);
            let manifest = parse_manifest(former.as_bytes(), None).unwrap();
            assert_eq!(manifest.repository.owner, SOURCE_OWNER);
            assert_eq!(
                serde_json::to_value(&manifest).unwrap(),
                serde_json::to_value(parse_manifest(published.as_bytes(), None).unwrap()).unwrap()
            );
        }
        let foreign = published.replace(SOURCE_OWNER, "somebody-else");
        assert!(parse_manifest(foreign.as_bytes(), None).is_err());
    }
}
