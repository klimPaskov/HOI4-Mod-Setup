//! Signing in to the HOI4 account with Discord, Google or GitHub (desktop app).
//!
//! The account server's app flow (RFC 8252 with PKCE, RFC 7636):
//!
//! 1. [`PendingSignIn::begin`] binds a one-shot listener on `127.0.0.1` with a
//!    random port and makes a PKCE verifier and a random `state`. The page gets
//!    the redirect address (which carries the `state`) and the S256 challenge.
//! 2. The page asks the account server for the provider's page
//!    (`POST /auth/{provider}/start`). [`check_provider_url`] accepts only the
//!    provider's own HTTPS address before the system browser opens it.
//! 3. The provider sends the browser to the account server, which redirects to
//!    the loopback address with a single-use hand-over code, or with
//!    `error=<provider>_<reason>`. [`wait_for_redirect`] accepts requests until
//!    the one for this sign-in arrives, answers the browser with a small page,
//!    and closes the port.
//! 4. The page redeems the hand-over code with the verifier
//!    (`POST /auth/handoff`), which answers the same session as an email
//!    sign-in.
//!
//! The hand-over code is useless without the verifier, which only this app
//! holds, so another program that reads the redirect gains nothing. Neither the
//! code nor the verifier is ever logged or written to disk.

use crate::AppError;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// How long the loopback address waits for the browser: the server keeps a
/// started sign-in for ten minutes too.
pub const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(600);
/// The only path the loopback listener answers.
pub const CALLBACK_PATH: &str = "/hoi4-agentic-setup/signed-in";
const MAX_REQUEST_BYTES: usize = 8 * 1024;
const MAX_HANDOFF_CHARS: usize = 128;
const MAX_REASON_CHARS: usize = 64;
const MAX_PROVIDER_URL_CHARS: usize = 4096;
const READ_TIMEOUT: Duration = Duration::from_secs(5);

/// A sign-in provider the account server offers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Provider {
    Discord,
    Google,
    GitHub,
}

impl Provider {
    pub fn from_slug(slug: &str) -> Option<Self> {
        match slug {
            "discord" => Some(Self::Discord),
            "google" => Some(Self::Google),
            "github" => Some(Self::GitHub),
            _ => None,
        }
    }

    /// The server's path segment.
    pub fn slug(self) -> &'static str {
        match self {
            Self::Discord => "discord",
            Self::Google => "google",
            Self::GitHub => "github",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Discord => "Discord",
            Self::Google => "Google",
            Self::GitHub => "GitHub",
        }
    }

    /// The provider's own sign-in host, the only one the browser is sent to.
    fn authorize_host(self) -> &'static str {
        match self {
            Self::Discord => "discord.com",
            Self::Google => "accounts.google.com",
            Self::GitHub => "github.com",
        }
    }
}

/// The PKCE S256 challenge of a verifier: base64url(SHA-256), 43 characters.
pub fn code_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

/// Base64url text from `count` random v4 UUIDs (122 random bits each, from the
/// operating system's generator).
fn random_text(count: usize) -> String {
    let mut bytes = Vec::with_capacity(count * 16);
    for _ in 0..count {
        bytes.extend_from_slice(uuid::Uuid::new_v4().as_bytes());
    }
    URL_SAFE_NO_PAD.encode(bytes)
}

/// How a sign-in ended. It goes to the page as JSON.
#[derive(Serialize, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Outcome {
    /// The server's hand-over code and the verifier that redeems it.
    SignedIn {
        handoff: String,
        code_verifier: String,
    },
    /// The server reported `error=<reason>`, such as `discord_denied`.
    Failed {
        reason: String,
    },
    Cancelled,
    TimedOut,
}

// Written by hand so a debug print never shows the code or the verifier.
impl std::fmt::Debug for Outcome {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::SignedIn { .. } => formatter.write_str("SignedIn { .. }"),
            Self::Failed { reason } => write!(formatter, "Failed {{ reason: {reason:?} }}"),
            Self::Cancelled => formatter.write_str("Cancelled"),
            Self::TimedOut => formatter.write_str("TimedOut"),
        }
    }
}

/// A sign-in in progress: the loopback listener and the secrets only this app
/// holds. Deliberately not `Debug`.
pub struct PendingSignIn {
    provider: Provider,
    listener: TcpListener,
    port: u16,
    verifier: String,
    state: String,
}

impl PendingSignIn {
    pub fn begin(provider: Provider) -> Result<Self, AppError> {
        let unavailable = || AppError::Process("sign-in could not open a local address".into());
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|_| unavailable())?;
        let port = listener.local_addr().map_err(|_| unavailable())?.port();
        Ok(Self {
            provider,
            listener,
            port,
            // 48 bytes: a 64 character verifier, inside RFC 7636's 43 to 128.
            verifier: random_text(3),
            state: random_text(2),
        })
    }

    pub fn provider(&self) -> Provider {
        self.provider
    }

    /// The address the account server sends the browser back to.
    pub fn redirect_uri(&self) -> String {
        format!(
            "http://127.0.0.1:{}{CALLBACK_PATH}?state={}",
            self.port, self.state
        )
    }

    pub fn code_challenge(&self) -> String {
        code_challenge(&self.verifier)
    }

    /// Wait for the browser, then close the port. The verifier leaves only with
    /// a hand-over code.
    pub fn wait(self, timeout: Duration, cancelled: &AtomicBool) -> Result<Outcome, AppError> {
        let end = wait_for_redirect(&self.listener, self.port, &self.state, timeout, cancelled)?;
        drop(self.listener);
        Ok(match end {
            WaitEnd::Callback(Callback::Handoff(handoff)) => Outcome::SignedIn {
                handoff,
                code_verifier: self.verifier,
            },
            WaitEnd::Callback(Callback::Failed(reason)) => Outcome::Failed { reason },
            WaitEnd::Cancelled => Outcome::Cancelled,
            WaitEnd::TimedOut => Outcome::TimedOut,
        })
    }
}

/// Accepts the account server's answer for `provider` only when it is the
/// provider's own HTTPS sign-in page, so a changed server address cannot make
/// the app open any other page. The characters are limited to those a
/// form-encoded URL uses, so no system opener reads a part of it as an option.
pub fn check_provider_url(provider: Provider, url: &str) -> Result<String, AppError> {
    let refused = || {
        AppError::InvalidInput(format!(
            "the account server did not return a {} sign-in page",
            provider.label()
        ))
    };
    if url.is_empty()
        || url.len() > MAX_PROVIDER_URL_CHARS
        || !url
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-._~:/?&=%+".contains(&byte))
    {
        return Err(refused());
    }
    let parsed = reqwest::Url::parse(url).map_err(|_| refused())?;
    let own = parsed.scheme() == "https"
        && parsed.host_str() == Some(provider.authorize_host())
        && parsed.port().is_none()
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.fragment().is_none();
    if own {
        Ok(parsed.to_string())
    } else {
        Err(refused())
    }
}

/// What the matching redirect carried.
#[derive(PartialEq, Eq)]
pub(crate) enum Callback {
    Handoff(String),
    Failed(String),
}

// Written by hand so a debug print never shows the code.
impl std::fmt::Debug for Callback {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Handoff(_) => formatter.write_str("Handoff(..)"),
            Self::Failed(reason) => write!(formatter, "Failed({reason:?})"),
        }
    }
}

/// One loopback request, sorted.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Request {
    /// Another path or method (a favicon fetch): 404, keep waiting.
    Ignored,
    /// The callback path without this sign-in's state, or for another host:
    /// 400, keep waiting. Only the real redirect ends the wait.
    Rejected,
    /// The redirect for this sign-in. It ends the wait.
    Done(Callback),
}

pub(crate) enum WaitEnd {
    Callback(Callback),
    Cancelled,
    TimedOut,
}

/// Compare without stopping at the first difference.
fn same(left: &str, right: &str) -> bool {
    left.len() == right.len()
        && left
            .bytes()
            .zip(right.bytes())
            .fold(0u8, |acc, (a, b)| acc | (a ^ b))
            == 0
}

/// Sorts a request head (request line and headers) for the listener on `port`.
pub(crate) fn parse_request(head: &str, port: u16, state: &str) -> Request {
    let mut lines = head.split("\r\n");
    let mut parts = lines.next().unwrap_or_default().split(' ');
    let (Some("GET"), Some(target), Some(version)) = (parts.next(), parts.next(), parts.next())
    else {
        return Request::Ignored;
    };
    if !target.starts_with('/') || !version.starts_with("HTTP/1.") || parts.next().is_some() {
        return Request::Ignored;
    }
    let Ok(url) = reqwest::Url::parse(&format!("http://127.0.0.1:{port}{target}")) else {
        return Request::Ignored;
    };
    if url.path() != CALLBACK_PATH {
        return Request::Ignored;
    }
    // The browser names the address it was redirected to. Anything else is a
    // page on another name that resolves here (DNS rebinding) or a forgery.
    let expected_host = format!("127.0.0.1:{port}");
    let hosts: Vec<&str> = lines
        .filter_map(|line| line.split_once(':'))
        .filter(|(name, _)| name.trim().eq_ignore_ascii_case("host"))
        .map(|(_, value)| value.trim())
        .collect();
    if hosts.len() != 1 || hosts[0] != expected_host {
        return Request::Rejected;
    }
    let pairs: Vec<(String, String)> = url.query_pairs().into_owned().collect();
    let only = |name: &str| -> Result<Option<String>, ()> {
        let mut found = pairs.iter().filter(|(key, _)| key == name);
        let first = found.next().map(|(_, value)| value.clone());
        if found.next().is_some() {
            Err(())
        } else {
            Ok(first)
        }
    };
    let (Ok(Some(presented)), Ok(handoff), Ok(error)) =
        (only("state"), only("handoff"), only("error"))
    else {
        return Request::Rejected;
    };
    if !same(&presented, state) {
        return Request::Rejected;
    }
    match (handoff, error) {
        (_, Some(reason)) => Request::Done(Callback::Failed(clean_reason(&reason))),
        (Some(handoff), None) if valid_handoff(&handoff) => {
            Request::Done(Callback::Handoff(handoff))
        }
        _ => Request::Done(Callback::Failed("bad_response".into())),
    }
}

fn valid_handoff(code: &str) -> bool {
    !code.is_empty()
        && code.len() <= MAX_HANDOFF_CHARS
        && code
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~'))
}

/// The server's reason, such as `discord_denied`, or `unknown` for any text
/// that is not a reason code. It is shown only through the app's own words.
fn clean_reason(reason: &str) -> String {
    let code = !reason.is_empty()
        && reason.len() <= MAX_REASON_CHARS
        && reason
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
    if code {
        reason.to_owned()
    } else {
        "unknown".into()
    }
}

/// Accept loopback requests until the redirect for this sign-in arrives, the
/// person cancels, or the time runs out.
pub(crate) fn wait_for_redirect(
    listener: &TcpListener,
    port: u16,
    state: &str,
    timeout: Duration,
    cancelled: &AtomicBool,
) -> Result<WaitEnd, AppError> {
    listener
        .set_nonblocking(true)
        .map_err(|_| AppError::Process("sign-in could not wait for the browser".into()))?;
    let deadline = Instant::now() + timeout;
    loop {
        if cancelled.load(Ordering::SeqCst) {
            return Ok(WaitEnd::Cancelled);
        }
        if Instant::now() >= deadline {
            return Ok(WaitEnd::TimedOut);
        }
        match listener.accept() {
            Ok((stream, peer)) => {
                // The listener is bound to 127.0.0.1, so this holds; it is
                // checked anyway because the answer ends a sign-in.
                if !peer.ip().is_loopback() {
                    continue;
                }
                if let Some(callback) = answer(stream, port, state) {
                    return Ok(WaitEnd::Callback(callback));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
            Err(_) => {
                return Err(AppError::Process(
                    "sign-in could not wait for the browser".into(),
                ))
            }
        }
    }
}

/// Read one request head and answer it. `Some` only for this sign-in's
/// redirect.
fn answer(mut stream: TcpStream, port: u16, state: &str) -> Option<Callback> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    let mut buffer = vec![0; MAX_REQUEST_BYTES];
    let mut read = 0;
    while read < buffer.len() {
        match stream.read(&mut buffer[read..]) {
            Ok(0) => break,
            Ok(count) => {
                read += count;
                if buffer[..read]
                    .windows(4)
                    .any(|window| window == b"\r\n\r\n")
                {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let head = String::from_utf8_lossy(&buffer[..read]);
    let head = head.split("\r\n\r\n").next().unwrap_or_default();
    let request = parse_request(head, port, state);
    let (status, page) = match &request {
        Request::Ignored => ("404 Not Found", None),
        Request::Rejected => ("400 Bad Request", Some(Page::NotThisSignIn)),
        Request::Done(Callback::Handoff(_)) => ("200 OK", Some(Page::SignedIn)),
        Request::Done(Callback::Failed(_)) => ("200 OK", Some(Page::NotFinished)),
    };
    let body = page.map_or_else(|| "Not found.".to_owned(), Page::html);
    let content_type = if page.is_some() {
        "text/html; charset=utf-8"
    } else {
        "text/plain; charset=utf-8"
    };
    let _ = stream.write_all(
        format!(
            "HTTP/1.1 {status}\r\ncontent-type: {content_type}\r\ncontent-length: {}\r\ncache-control: no-store\r\nreferrer-policy: no-referrer\r\nx-content-type-options: nosniff\r\ncontent-security-policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\nconnection: close\r\n\r\n{body}",
            body.len()
        )
        .as_bytes(),
    );
    let _ = stream.flush();
    match request {
        Request::Done(callback) => Some(callback),
        _ => None,
    }
}

/// The page the browser shows at the end. It never contains the code.
#[derive(Clone, Copy)]
enum Page {
    SignedIn,
    NotFinished,
    NotThisSignIn,
}

impl Page {
    fn html(self) -> String {
        let (mark, title, text) = match self {
            Self::SignedIn => (
                "\u{2713}",
                "You are signed in",
                "You can close this tab and go back to HOI4 Agentic Setup.",
            ),
            Self::NotFinished => (
                "!",
                "Sign-in did not finish",
                "Go back to HOI4 Agentic Setup to see why, then try again.",
            ),
            Self::NotThisSignIn => (
                "!",
                "This link is not for this sign-in",
                "Start the sign-in again from HOI4 Agentic Setup.",
            ),
        };
        let tone = if matches!(self, Self::SignedIn) {
            "#48d39a"
        } else {
            "#e9b54e"
        };
        format!(
            "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>{title} - HOI4 Agentic Setup</title><style>\
             html,body{{height:100%;margin:0}}body{{display:grid;place-items:center;background:#080c14;color:#e8edf6;font:15px/1.5 system-ui,-apple-system,\"Segoe UI\",sans-serif}}\
             main{{width:min(420px,calc(100% - 32px));padding:32px 28px;border:1px solid #26344a;border-radius:14px;background:#131d2d;box-shadow:0 24px 64px rgba(0,0,0,.5);text-align:center}}\
             .mark{{display:inline-grid;place-items:center;width:48px;height:48px;border-radius:50%;border:2px solid {tone};color:{tone};font-size:24px;font-weight:700}}\
             h1{{margin:16px 0 8px;color:#f0f4fc;font-size:22px}}p{{margin:0;color:#cfd8e6}}small{{display:block;margin-top:20px;color:#8a98ad}}\
             </style></head><body><main><span class=\"mark\" aria-hidden=\"true\">{mark}</span><h1>{title}</h1><p>{text}</p><small>HOI4 Agentic Setup</small></main></body></html>"
        )
    }
}

#[cfg(feature = "desktop")]
pub(crate) mod desktop {
    use super::{check_provider_url, Outcome, PendingSignIn, Provider, SIGN_IN_TIMEOUT};
    use crate::models::Platform;
    use crate::process::ProcessSpec;
    use crate::security::sha256_file;
    use serde::Serialize;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex, OnceLock};

    /// The one sign-in in progress. A new one cancels the old one.
    struct Active {
        attempt: String,
        cancelled: Arc<AtomicBool>,
        provider: Provider,
        pending: Option<PendingSignIn>,
    }

    fn active() -> &'static Mutex<Option<Active>> {
        static ACTIVE: OnceLock<Mutex<Option<Active>>> = OnceLock::new();
        ACTIVE.get_or_init(|| Mutex::new(None))
    }

    const UNAVAILABLE: &str = "Sign-in is not available right now. Try again.";
    const STALE: &str = "This sign-in was replaced or has ended. Start again.";

    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Begun {
        attempt: String,
        redirect_uri: String,
        code_challenge: String,
    }

    /// Opens the loopback address and answers what the page sends to
    /// `POST /auth/{provider}/start`.
    #[tauri::command(async)]
    pub fn account_social_begin(provider: String) -> Result<Begun, String> {
        let provider = Provider::from_slug(&provider)
            .ok_or_else(|| "That sign-in provider is not available.".to_string())?;
        let pending = PendingSignIn::begin(provider)
            .map_err(|_| "Sign-in could not open a local address on this computer.".to_string())?;
        let begun = Begun {
            attempt: uuid::Uuid::new_v4().simple().to_string(),
            redirect_uri: pending.redirect_uri(),
            code_challenge: pending.code_challenge(),
        };
        let mut slot = active().lock().map_err(|_| UNAVAILABLE.to_string())?;
        if let Some(previous) = slot.take() {
            previous.cancelled.store(true, Ordering::SeqCst);
        }
        *slot = Some(Active {
            attempt: begun.attempt.clone(),
            cancelled: Arc::new(AtomicBool::new(false)),
            provider,
            pending: Some(pending),
        });
        Ok(begun)
    }

    /// Opens the provider's page, which the account server returned, in the
    /// system browser.
    #[tauri::command(async)]
    pub fn account_social_open(attempt: String, url: String) -> Result<(), String> {
        let provider = {
            let slot = active().lock().map_err(|_| UNAVAILABLE.to_string())?;
            match slot.as_ref() {
                Some(current) if current.attempt == attempt => current.provider,
                _ => return Err(STALE.into()),
            }
        };
        let url = check_provider_url(provider, &url).map_err(|_| {
            format!(
                "The account server did not return a {} sign-in page.",
                provider.label()
            )
        })?;
        open_in_system_browser(url)
            .map_err(|_| "The browser could not be opened. Use Copy link instead.".to_string())
    }

    /// Waits for the browser to come back, at most ten minutes.
    #[tauri::command(async)]
    pub async fn account_social_wait(attempt: String) -> Result<Outcome, String> {
        let (pending, cancelled) = {
            let mut slot = active().lock().map_err(|_| UNAVAILABLE.to_string())?;
            match slot.as_mut() {
                Some(current) if current.attempt == attempt => match current.pending.take() {
                    Some(pending) => (pending, current.cancelled.clone()),
                    None => return Err("This sign-in is already waiting.".into()),
                },
                _ => return Err(STALE.into()),
            }
        };
        let flag = cancelled.clone();
        let outcome =
            tauri::async_runtime::spawn_blocking(move || pending.wait(SIGN_IN_TIMEOUT, &flag))
                .await
                .map_err(|_| UNAVAILABLE.to_string())?
                .map_err(|_| "Sign-in could not wait for the browser. Try again.".to_string());
        if let Ok(mut slot) = active().lock() {
            if slot
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(&current.cancelled, &cancelled))
            {
                *slot = None;
            }
        }
        outcome
    }

    /// Stops the sign-in in progress, if any, and closes its port.
    #[tauri::command(async)]
    pub fn account_social_cancel() -> Result<(), String> {
        if let Some(current) = active().lock().map_err(|_| UNAVAILABLE.to_string())?.take() {
            current.cancelled.store(true, Ordering::SeqCst);
        }
        Ok(())
    }

    /// The system's own opener (Explorer on Windows, `open` on macOS,
    /// `xdg-open` on Linux) with the URL as one argument, never a shell.
    fn open_in_system_browser(url: String) -> Result<(), crate::AppError> {
        let executable = crate::process::system_browser_executable().ok_or_else(|| {
            crate::AppError::Process("no supported system-browser opener is available".into())
        })?;
        let spec = ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some(sha256_file(&executable)?),
            args: vec![url],
            cwd: None,
            platform: Platform::current(),
            environment_names: Vec::new(),
            timeout_seconds: 10,
            max_output_bytes: 1,
        };
        spec.spawn_detached(&[executable])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PORT: u16 = 41234;

    fn head(target: &str) -> String {
        format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nUser-Agent: test")
    }

    #[test]
    fn the_challenge_is_the_rfc_7636_s256_of_the_verifier() {
        assert_eq!(
            code_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
        let pending = PendingSignIn::begin(Provider::Discord).unwrap();
        let challenge = pending.code_challenge();
        assert_eq!(challenge.len(), 43);
        assert!(challenge
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
        // The server accepts verifiers of 43 to 128 unreserved characters.
        assert!((43..=128).contains(&pending.verifier.len()));
        assert!(pending
            .verifier
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
        assert_eq!(challenge, code_challenge(&pending.verifier));
        let other = PendingSignIn::begin(Provider::Discord).unwrap();
        assert_ne!(pending.verifier, other.verifier);
        assert_ne!(pending.state, other.state);
    }

    #[test]
    fn the_redirect_is_this_loopback_listener_with_the_state_and_never_the_verifier() {
        let pending = PendingSignIn::begin(Provider::GitHub).unwrap();
        let redirect = pending.redirect_uri();
        let url = reqwest::Url::parse(&redirect).unwrap();
        assert_eq!(url.scheme(), "http");
        assert_eq!(url.host_str(), Some("127.0.0.1"));
        assert_eq!(
            url.port(),
            Some(pending.listener.local_addr().unwrap().port())
        );
        assert_eq!(url.path(), CALLBACK_PATH);
        assert_eq!(
            url.query_pairs().into_owned().collect::<Vec<_>>(),
            vec![("state".to_owned(), pending.state.clone())]
        );
        assert!(!redirect.contains(&pending.verifier));
        assert!(pending.listener.local_addr().unwrap().ip().is_loopback());
        assert_eq!(pending.provider(), Provider::GitHub);
    }

    #[test]
    fn a_valid_redirect_carries_the_handoff() {
        assert_eq!(
            parse_request(
                &head(&format!("{CALLBACK_PATH}?state=s1&handoff=Abc-_123")),
                PORT,
                "s1"
            ),
            Request::Done(Callback::Handoff("Abc-_123".into()))
        );
    }

    #[test]
    fn other_paths_and_methods_are_ignored() {
        for line in [
            head("/favicon.ico"),
            head("/"),
            head(&format!("{CALLBACK_PATH}/x?state=s1&handoff=a")),
            format!("POST {CALLBACK_PATH}?state=s1&handoff=a HTTP/1.1\r\nHost: 127.0.0.1:{PORT}"),
            format!("GET http://evil.test{CALLBACK_PATH}?state=s1&handoff=a HTTP/1.1"),
            String::new(),
            "garbage".into(),
        ] {
            assert_eq!(parse_request(&line, PORT, "s1"), Request::Ignored, "{line}");
        }
    }

    #[test]
    fn a_wrong_state_another_host_or_repeated_parameters_are_rejected() {
        let rejected = [
            head(&format!("{CALLBACK_PATH}?state=other&handoff=a")),
            head(&format!("{CALLBACK_PATH}?handoff=a")),
            head(&format!("{CALLBACK_PATH}?state=s1&state=s1&handoff=a")),
            head(&format!("{CALLBACK_PATH}?state=s1&handoff=a&handoff=b")),
            format!("GET {CALLBACK_PATH}?state=s1&handoff=a HTTP/1.1\r\nHost: rebind.example:{PORT}"),
            format!("GET {CALLBACK_PATH}?state=s1&handoff=a HTTP/1.1"),
            format!(
                "GET {CALLBACK_PATH}?state=s1&handoff=a HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nHost: evil"
            ),
        ];
        for line in rejected {
            assert_eq!(
                parse_request(&line, PORT, "s1"),
                Request::Rejected,
                "{line}"
            );
        }
    }

    #[test]
    fn the_error_parameter_ends_the_sign_in_with_a_clean_reason() {
        assert_eq!(
            parse_request(
                &head(&format!("{CALLBACK_PATH}?state=s1&error=discord_denied")),
                PORT,
                "s1"
            ),
            Request::Done(Callback::Failed("discord_denied".into()))
        );
        // An error wins over a handoff, and text that is not a reason code is not passed on.
        assert_eq!(
            parse_request(
                &head(&format!(
                    "{CALLBACK_PATH}?state=s1&handoff=a&error=%3Cscript%3E"
                )),
                PORT,
                "s1"
            ),
            Request::Done(Callback::Failed("unknown".into()))
        );
        // Neither a handoff nor an error, or a malformed handoff: the server's answer was unusable.
        for target in [
            format!("{CALLBACK_PATH}?state=s1"),
            format!("{CALLBACK_PATH}?state=s1&handoff="),
            format!("{CALLBACK_PATH}?state=s1&handoff=a%20b"),
            format!("{CALLBACK_PATH}?state=s1&handoff={}", "a".repeat(129)),
        ] {
            assert_eq!(
                parse_request(&head(&target), PORT, "s1"),
                Request::Done(Callback::Failed("bad_response".into())),
                "{target}"
            );
        }
    }

    #[test]
    fn only_the_provider_own_https_page_is_opened() {
        let ok = [
            (Provider::Discord, "https://discord.com/oauth2/authorize?client_id=1&redirect_uri=https%3A%2F%2Fapi.hoi4factory.app%2Fapi%2Fv1%2Fauth%2Fdiscord%2Fcallback&scope=identify+email&state=x"),
            (Provider::Google, "https://accounts.google.com/o/oauth2/v2/auth?client_id=1.apps.googleusercontent.com&scope=openid+email+profile"),
            (Provider::GitHub, "https://github.com/login/oauth/authorize?client_id=Ov23&state=x&code_challenge=y&code_challenge_method=S256"),
        ];
        for (provider, url) in ok {
            assert_eq!(check_provider_url(provider, url).unwrap(), url);
        }
        let refused = [
            (
                Provider::Discord,
                "https://github.com/login/oauth/authorize",
            ),
            (Provider::Discord, "http://discord.com/oauth2/authorize"),
            (
                Provider::Discord,
                "https://discord.com.evil.test/oauth2/authorize",
            ),
            (
                Provider::Discord,
                "https://user@discord.com/oauth2/authorize",
            ),
            (
                Provider::Discord,
                "https://discord.com:8443/oauth2/authorize",
            ),
            (Provider::Discord, "https://discord.com/oauth2/authorize#x"),
            (Provider::Google, "https://accounts.google.com/auth?a=1,2"),
            (Provider::Google, "https://accounts.google.com/auth?a=\"x\""),
            (Provider::Google, "https://accounts.google.com/auth a"),
            (Provider::GitHub, "file:///C:/Windows/System32"),
            (Provider::GitHub, "C:\\Windows"),
            (Provider::GitHub, "--help"),
            (Provider::GitHub, ""),
        ];
        for (provider, url) in refused {
            assert!(check_provider_url(provider, url).is_err(), "{url}");
        }
        assert!(check_provider_url(
            Provider::GitHub,
            &format!("https://github.com/{}", "a".repeat(5000))
        )
        .is_err());
    }

    #[test]
    fn providers_have_the_server_slugs() {
        for (slug, provider) in [
            ("discord", Provider::Discord),
            ("google", Provider::Google),
            ("github", Provider::GitHub),
        ] {
            assert_eq!(Provider::from_slug(slug), Some(provider));
        }
        assert_eq!(Provider::from_slug("GitHub"), None);
        assert_eq!(Provider::from_slug("apple"), None);
    }

    fn send(port: u16, target: &str) -> std::io::Result<String> {
        let mut stream = TcpStream::connect(("127.0.0.1", port))?;
        stream.write_all(
            format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n").as_bytes(),
        )?;
        let mut reply = String::new();
        stream.read_to_string(&mut reply)?;
        Ok(reply)
    }

    #[test]
    fn the_listener_answers_the_browser_ends_once_and_refuses_a_replay() {
        let pending = PendingSignIn::begin(Provider::Google).unwrap();
        let port = pending.port;
        let state = pending.state.clone();
        let verifier = pending.verifier.clone();
        let browser = std::thread::spawn(move || {
            let favicon = send(port, "/favicon.ico").unwrap();
            let forged = send(port, &format!("{CALLBACK_PATH}?state=forged&handoff=evil")).unwrap();
            let real = send(
                port,
                &format!("{CALLBACK_PATH}?state={state}&handoff=the-code"),
            )
            .unwrap();
            // The port is closed after the redirect, so the same request cannot be used again.
            std::thread::sleep(Duration::from_millis(300));
            let replay = send(
                port,
                &format!("{CALLBACK_PATH}?state={state}&handoff=the-code"),
            );
            let replay_refused = !matches!(replay, Ok(reply) if !reply.is_empty());
            (favicon, forged, real, replay_refused)
        });
        let cancelled = AtomicBool::new(false);
        let outcome = pending.wait(Duration::from_secs(20), &cancelled).unwrap();
        assert_eq!(
            outcome,
            Outcome::SignedIn {
                handoff: "the-code".into(),
                code_verifier: verifier
            }
        );
        assert_eq!(format!("{outcome:?}"), "SignedIn { .. }");
        let (favicon, forged, real, replay_refused) = browser.join().unwrap();
        assert!(favicon.starts_with("HTTP/1.1 404"));
        assert!(forged.starts_with("HTTP/1.1 400"));
        assert!(forged.contains("not for this sign-in"));
        assert!(real.starts_with("HTTP/1.1 200"));
        assert!(real.contains("You are signed in"));
        assert!(real.contains("content-security-policy: default-src 'none'"));
        assert!(!real.contains("the-code"));
        assert!(replay_refused);
    }

    #[test]
    fn a_failed_redirect_answers_an_error_page_and_reports_the_reason() {
        let pending = PendingSignIn::begin(Provider::Discord).unwrap();
        let port = pending.port;
        let state = pending.state.clone();
        let browser = std::thread::spawn(move || {
            send(
                port,
                &format!("{CALLBACK_PATH}?state={state}&error=discord_already_linked"),
            )
            .unwrap()
        });
        let cancelled = AtomicBool::new(false);
        let outcome = pending.wait(Duration::from_secs(20), &cancelled).unwrap();
        assert_eq!(
            outcome,
            Outcome::Failed {
                reason: "discord_already_linked".into()
            }
        );
        let page = browser.join().unwrap();
        assert!(page.contains("Sign-in did not finish"));
        let json = serde_json::to_value(&outcome).unwrap();
        assert_eq!(json["status"], "failed");
        assert_eq!(json["reason"], "discord_already_linked");
    }

    #[test]
    fn waiting_stops_on_cancel_and_on_timeout() {
        let pending = PendingSignIn::begin(Provider::GitHub).unwrap();
        let cancelled = AtomicBool::new(true);
        assert_eq!(
            pending.wait(Duration::from_secs(20), &cancelled).unwrap(),
            Outcome::Cancelled
        );
        let pending = PendingSignIn::begin(Provider::GitHub).unwrap();
        let port = pending.port;
        let cancelled = AtomicBool::new(false);
        let started = Instant::now();
        let outcome = pending
            .wait(Duration::from_millis(300), &cancelled)
            .unwrap();
        assert_eq!(outcome, Outcome::TimedOut);
        assert!(started.elapsed() >= Duration::from_millis(300));
        assert_eq!(
            serde_json::to_value(&outcome).unwrap(),
            serde_json::json!({ "status": "timed_out" })
        );
        // The listener is gone with the sign-in.
        if let Ok(reply) = send(port, CALLBACK_PATH) {
            assert!(reply.is_empty());
        }
        assert_eq!(SIGN_IN_TIMEOUT, Duration::from_secs(600));
    }

    #[test]
    fn a_cancel_from_another_thread_ends_the_wait() {
        let pending = PendingSignIn::begin(Provider::Discord).unwrap();
        let cancelled = std::sync::Arc::new(AtomicBool::new(false));
        let flag = cancelled.clone();
        let waiter = std::thread::spawn(move || pending.wait(Duration::from_secs(30), &flag));
        std::thread::sleep(Duration::from_millis(200));
        cancelled.store(true, Ordering::SeqCst);
        assert_eq!(waiter.join().unwrap().unwrap(), Outcome::Cancelled);
    }

    /// The live contract with the public account server, run by
    /// `.github/workflows/account-social-probe.yml`: each provider's start
    /// accepts this listener's redirect and challenge and answers the
    /// provider's own page, which the app would open. Nobody signs in.
    #[test]
    #[ignore = "live: reaches the public account server"]
    fn live_account_server_answers_each_provider_page_for_this_listener() {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap();
        for provider in [Provider::Discord, Provider::Google, Provider::GitHub] {
            let pending = PendingSignIn::begin(provider).unwrap();
            let response = client
                .post(format!(
                    "https://api.hoi4factory.app/api/v1/auth/{}/start",
                    provider.slug()
                ))
                .json(&serde_json::json!({
                    "redirect_uri": pending.redirect_uri(),
                    "code_challenge": pending.code_challenge(),
                    "code_challenge_method": "S256",
                }))
                .send()
                .unwrap();
            let status = response.status();
            assert!(status.is_success(), "{}: HTTP {status}", provider.label());
            let answer: serde_json::Value = response.json().unwrap();
            assert_eq!(answer["expires_in"], 600);
            let url = answer["url"].as_str().unwrap();
            check_provider_url(provider, url).unwrap();
            assert!(!url.contains(&pending.verifier));
            println!(
                "{}: start accepted, provider page checked",
                provider.label()
            );
        }
    }
}
