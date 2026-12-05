//! The two-level check of the Tripo MCP route.
//!
//! Level one: Setup itself sends an unauthenticated `initialize` request to
//! Tripo's server. A 401 that names the OAuth resource metadata proves the
//! server is reachable from this computer, nothing more.
//!
//! Level two: the client's own read-only `mcp list` command, where one
//! exists, says whether the client has signed in. The token stays in the
//! client: Setup never reads it and never opens the sign-in page itself.

use crate::models::Platform;
use crate::AppError;
use hoi4_setup_core::tripo_mcp::{self, ListState};
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

const PROBE_TIMEOUT: Duration = Duration::from_secs(15);
const LIST_TIMEOUT_SECONDS: u64 = 60;
const MAX_LIST_OUTPUT_BYTES: usize = 256 * 1024;
const MAX_PROBE_BODY_BYTES: u64 = 64 * 1024;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Reachability {
    pub reachable: bool,
    pub detail: String,
}

/// Send the unauthenticated `initialize` request to `url`.
pub fn probe(url: &str) -> Reachability {
    let failed = |detail: String| Reachability {
        reachable: false,
        detail,
    };
    let client = match reqwest::blocking::Client::builder()
        .timeout(PROBE_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
    {
        Ok(client) => client,
        Err(_) => return failed("Setup could not prepare the network check.".into()),
    };
    let body = tripo_mcp::initialize_request(env!("CARGO_PKG_VERSION")).to_string();
    let response = match client
        .post(url)
        .header("content-type", "application/json")
        .header("accept", "application/json, text/event-stream")
        .body(body)
        .send()
    {
        Ok(response) => response,
        Err(error) if error.is_timeout() => {
            return failed("Tripo's server did not answer in time.".into())
        }
        Err(_) => return failed("Tripo's server could not be reached from this computer.".into()),
    };
    let status = response.status().as_u16();
    let header = response
        .headers()
        .get(reqwest::header::WWW_AUTHENTICATE)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    // Drain a bounded part of the body so the connection closes cleanly.
    let mut sink = Vec::new();
    let _ = response.take(MAX_PROBE_BODY_BYTES).read_to_end(&mut sink);
    if tripo_mcp::reachable(status, header.as_deref()) {
        Reachability {
            reachable: true,
            detail: "Tripo's server answered and asks for sign-in, as expected.".into(),
        }
    } else {
        failed(format!(
            "Tripo's server gave an unexpected answer (HTTP {status}). The network or the server may be down."
        ))
    }
}

/// What one client's own list command said.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ClientCheck {
    pub client_id: String,
    /// `connected`, `needs_authentication`, `pending_approval`, `failed`,
    /// `listed`, `not_found`, `unavailable` (the program could not run) or
    /// `manual` (the client has no command; the user confirms in its MCP page).
    pub state: String,
    pub detail: String,
}

/// The client program and arguments of its read-only list command.
fn list_command(client_id: &str) -> Option<&'static [&'static str]> {
    match client_id {
        "claude_code" | "codex" | "gemini_cli" => Some(&["mcp", "list"]),
        _ => None,
    }
}

fn client_executable(client_id: &str) -> Result<PathBuf, AppError> {
    match client_id {
        "claude_code" => crate::claude_code::verified_executable_path(),
        "codex" => crate::codex::find_codex_executable()
            .ok_or_else(|| AppError::Process("Codex was not found".into())),
        "gemini_cli" => crate::process::find_path_executable(if cfg!(windows) {
            &["gemini.cmd", "gemini.exe"]
        } else {
            &["gemini"]
        }),
        _ => Err(AppError::Process("this client has no list command".into())),
    }
}

/// Turn a list result into the state the page shows.
pub fn client_check_from_output(client_id: &str, output: Option<&str>) -> ClientCheck {
    let (state, detail) = match output {
        None => (
            "unavailable",
            "The client's program could not be run from Setup. Check in the client itself.",
        ),
        Some(output) => match tripo_mcp::parse_list_output(output) {
            ListState::Connected => ("connected", "Connected."),
            ListState::NeedsAuthentication => (
                "needs_authentication",
                "Needs authentication. Sign in with the line above.",
            ),
            ListState::PendingApproval => (
                "pending_approval",
                "Pending approval. Approve the project's servers in an interactive session first.",
            ),
            ListState::Failed => ("failed", "Listed, but not connected."),
            ListState::Listed => (
                "listed",
                "Listed. Sign in with the line above if you have not yet.",
            ),
            ListState::NotFound => (
                "not_found",
                "Not found. Setup adds the entry when you install or repair with the MCP route.",
            ),
        },
    };
    ClientCheck {
        client_id: client_id.into(),
        state: state.into(),
        detail: detail.into(),
    }
}

fn run_list(client_id: &str, args: &[&str], project_root: &Path) -> Option<String> {
    let executable = client_executable(client_id).ok()?;
    let spec = crate::process::ProcessSpec {
        executable: executable.clone(),
        executable_sha256: None,
        args: args.iter().map(|arg| (*arg).to_owned()).collect(),
        cwd: Some(project_root.to_path_buf()),
        platform: Platform::current(),
        environment_names: Vec::new(),
        timeout_seconds: LIST_TIMEOUT_SECONDS,
        max_output_bytes: MAX_LIST_OUTPUT_BYTES,
    };
    let extra = [
        ("DISABLE_AUTOUPDATER".to_owned(), "1".into()),
        ("NO_COLOR".to_owned(), "1".into()),
    ];
    let result = spec
        .run_reviewed_tool(&[executable], &extra, None, None, false)
        .ok()?;
    if result.timed_out {
        return None;
    }
    Some(format!("{}\n{}", result.stdout, result.stderr))
}

/// Check each selected client that Setup writes a `tripo` entry for.
pub fn check_clients(project_root: Option<&Path>, client_ids: &[String]) -> Vec<ClientCheck> {
    client_ids
        .iter()
        .filter(|id| tripo_mcp::client_supported(id))
        .map(|id| match (list_command(id), project_root) {
            (Some(args), Some(root)) => {
                client_check_from_output(id, run_list(id, args, root).as_deref())
            }
            (Some(_), None) => client_check_from_output(id, Some("")),
            (None, _) => ClientCheck {
                client_id: id.clone(),
                state: "manual".into(),
                detail: "Open the MCP page and press Authenticate, then come back.".into(),
            },
        })
        .collect()
}

/// Which selected supported clients already have a `tripo` entry in the
/// project, read from their project MCP files.
pub fn configured_clients(project_root: &Path, client_ids: &[String]) -> Vec<String> {
    client_ids
        .iter()
        .filter(|id| {
            let Some((path, _)) = tripo_mcp::config_path(id) else {
                return false;
            };
            crate::flatten::read_bounded_regular_file_no_follow_under_root(
                project_root,
                path,
                crate::native_mcp::MAX_CONFIG_BYTES as u64,
            )
            .is_ok_and(|bytes| tripo_mcp::declares_entry(id, &bytes))
        })
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;

    /// A one-request HTTP server that answers with `response` and returns
    /// the request it read.
    fn fake_server(response: &'static str) -> (String, std::thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/mcp", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            let mut length = 0usize;
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 {
                    break;
                }
                if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = value.trim().parse().unwrap();
                }
                request.push_str(&line);
                if line == "\r\n" {
                    break;
                }
            }
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            request.push_str(&String::from_utf8(body).unwrap());
            let mut stream = stream;
            stream.write_all(response.as_bytes()).unwrap();
            stream.flush().unwrap();
            request
        });
        (url, handle)
    }

    #[test]
    fn a_401_naming_resource_metadata_passes() {
        let (url, server) = fake_server(
            "HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Bearer resource_metadata=\"https://msapi.tripo3d.ai/.well-known/oauth-protected-resource/mcp\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
        let result = probe(&url);
        assert!(result.reachable, "{result:?}");
        let request = server.join().unwrap();
        assert!(request.starts_with("POST /mcp HTTP/1.1"), "{request}");
        assert!(request.contains("\"method\":\"initialize\""), "{request}");
        assert!(request.contains("\"name\":\"hoi4-mod-setup\""), "{request}");
        // The check sends no token or key of any kind.
        assert!(
            !request.to_ascii_lowercase().contains("authorization:"),
            "{request}"
        );
    }

    #[test]
    fn other_answers_fail() {
        for response in [
            "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            "HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Bearer realm=\"x\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}",
            "HTTP/1.1 503 Service Unavailable\r\nWWW-Authenticate: Bearer resource_metadata=\"x\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:9/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        ] {
            let (url, server) = fake_server(response);
            let result = probe(&url);
            assert!(!result.reachable, "{response}");
            assert!(result.detail.contains("HTTP"), "{result:?}");
            server.join().unwrap();
        }
    }

    #[test]
    fn a_closed_port_fails_without_waiting_for_the_timeout() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/mcp", listener.local_addr().unwrap());
        drop(listener);
        let started = std::time::Instant::now();
        let result = probe(&url);
        assert!(!result.reachable);
        assert!(started.elapsed() < PROBE_TIMEOUT);
    }

    #[test]
    fn list_results_become_page_states() {
        assert_eq!(
            client_check_from_output(
                "claude_code",
                Some("tripo: https://msapi.tripo3d.ai/mcp (HTTP) - \u{2713} Connected")
            )
            .state,
            "connected"
        );
        assert_eq!(
            client_check_from_output(
                "claude_code",
                Some("tripo: https://msapi.tripo3d.ai/mcp (HTTP) - Needs authentication")
            )
            .state,
            "needs_authentication"
        );
        assert_eq!(
            client_check_from_output("codex", Some("")).state,
            "not_found"
        );
        assert_eq!(
            client_check_from_output("gemini_cli", None).state,
            "unavailable"
        );
    }

    #[test]
    fn clients_without_a_list_command_ask_the_user_and_unsupported_ones_are_skipped() {
        let checks = check_clients(
            None,
            &[
                "cursor".into(),
                "antigravity".into(),
                "kiro".into(),
                "qoder".into(),
                "github_copilot".into(),
                "aider".into(),
            ],
        );
        assert_eq!(
            checks
                .iter()
                .map(|check| check.client_id.as_str())
                .collect::<Vec<_>>(),
            ["cursor", "antigravity", "kiro"]
        );
        assert!(checks.iter().all(|check| check.state == "manual"
            && check.detail == "Open the MCP page and press Authenticate, then come back."));
        // Without a project folder the list command is not run.
        assert_eq!(
            check_clients(None, &["claude_code".into()])[0].state,
            "not_found"
        );
    }

    #[test]
    fn configured_clients_are_read_from_the_project_files() {
        let root = tempfile::tempdir().unwrap();
        std::fs::write(
            root.path().join(".mcp.json"),
            tripo_mcp::set_entry("claude_code", b"{}", true).unwrap(),
        )
        .unwrap();
        std::fs::create_dir_all(root.path().join(".codex")).unwrap();
        std::fs::write(root.path().join(".codex/config.toml"), b"model = 'x'\n").unwrap();
        let configured = configured_clients(
            root.path(),
            &[
                "claude_code".into(),
                "codex".into(),
                "cursor".into(),
                "qoder".into(),
            ],
        );
        assert_eq!(configured, ["claude_code"]);
    }
}
