//! The ComfyUI route of hoi4-imagegen: a local ComfyUI server or ComfyUI on
//! RunPod. Setup only reads the state, records the route the user picks, and
//! runs the two steps the user presses (set up RunPod, make a test picture).
//! hoi4-imagegen owns the server, the RunPod endpoint and the RunPod key,
//! which it reads from the credential store itself. Every answer is schema 1
//! JSON. Fields Setup does not show are ignored, and every text is bounded and
//! redacted before the page shows it.

use crate::imagegen::{CliRunner, InstalledImagegen};
use crate::process::ProcessResult;
use crate::security::redact_secrets;
use crate::AppError;
use serde::{Deserialize, Serialize};

const STATUS_TIMEOUT_SECONDS: u64 = 60;
/// Creating or reusing the serverless endpoint.
const SETUP_TIMEOUT_SECONDS: u64 = 5 * 60;
/// One small picture, with a cold start on RunPod.
const TEST_TIMEOUT_SECONDS: u64 = 10 * 60;
const SCHEMA: u32 = 1;
const TEXT_LIMIT: usize = 400;
const LIST_LIMIT: usize = 50;

/// The vault field of the RunPod key (`RUNPOD_API_KEY`).
pub const RUNPOD_KEY_FIELD: &str = "runpod_api_key";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyStatus {
    pub schema: u32,
    /// `local`, `remote` or `none`.
    pub route: String,
    pub local: ComfyLocal,
    pub remote: ComfyRemote,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyLocal {
    #[serde(default)]
    pub endpoint: String,
    #[serde(default)]
    pub reachable: bool,
    #[serde(default)]
    pub missing: Vec<String>,
    #[serde(default)]
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyRemote {
    #[serde(default)]
    pub key_present: bool,
    /// `none`, `creating`, `ready`, `idle` or `error`.
    pub state: String,
    #[serde(default)]
    pub workers_running: u32,
    #[serde(default)]
    pub price_per_hour_usd: Option<f64>,
    #[serde(default)]
    pub verified_on_real_runpod: bool,
    #[serde(default)]
    pub message: String,
    /// What RunPod work has cost so far, and the cap hoi4-imagegen stops at.
    #[serde(default)]
    pub spent_usd: Option<f64>,
    #[serde(default)]
    pub cap_usd: Option<f64>,
}

/// A job `comfy stop` could not cancel.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyStopFailure {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub message: String,
}

/// `comfy stop --json`: cancels running jobs and lets the workers go.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyStop {
    pub schema: u32,
    pub ok: bool,
    #[serde(default)]
    pub cancelled: Vec<String>,
    #[serde(default)]
    pub failed: Vec<ComfyStopFailure>,
    #[serde(default)]
    pub workers_running: u32,
    /// Read from an error object or a plain string.
    #[serde(default, deserialize_with = "lenient_error")]
    pub error: Option<ComfyError>,
}

fn lenient_error<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<ComfyError>, D::Error> {
    Ok(match serde_json::Value::deserialize(deserializer)? {
        serde_json::Value::String(message) => Some(ComfyError {
            code: String::new(),
            message,
            next_step: String::new(),
        }),
        serde_json::Value::Null => None,
        other => serde_json::from_value(other).ok(),
    })
}

impl ComfyStop {
    /// A failed stop exits 1 and still answers with its JSON.
    fn parse(result: &ProcessResult) -> Option<Self> {
        let mut stop: Self = serde_json::from_value(json_answer(result)?).ok()?;
        if stop.schema != SCHEMA || (!stop.ok && stop.error.is_none() && stop.failed.is_empty()) {
            return None;
        }
        bound_list(&mut stop.cancelled);
        stop.failed.truncate(LIST_LIMIT);
        for job in stop.failed.iter_mut() {
            job.id = bound(&job.id);
            job.code = bound(&job.code);
            job.message = bound(&job.message);
        }
        if let Some(error) = stop.error.as_mut() {
            error.code = bound(&error.code);
            error.message = bound(&error.message);
            error.next_step = bound(&error.next_step);
        }
        Some(stop)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyTest {
    pub schema: u32,
    pub ok: bool,
    #[serde(default)]
    pub route: String,
    #[serde(default)]
    pub seconds: Option<f64>,
    #[serde(default)]
    pub cost_estimate: Option<ComfyCost>,
    #[serde(default)]
    pub error: Option<ComfyError>,
    #[serde(default)]
    pub notes: Vec<String>,
    #[serde(default)]
    pub verified_on_real_runpod: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyCost {
    #[serde(default)]
    pub usd_low: Option<f64>,
    #[serde(default)]
    pub usd_high: Option<f64>,
    #[serde(default)]
    pub price_per_hour_usd: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComfyError {
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub next_step: String,
}

fn bound(text: &str) -> String {
    redact_secrets(text.trim(), &[])
        .chars()
        .filter(|c| !c.is_control())
        .take(TEXT_LIMIT)
        .collect()
}

fn bound_list(items: &mut Vec<String>) {
    items.truncate(LIST_LIMIT);
    for item in items.iter_mut() {
        *item = bound(item);
    }
}

fn finite(value: &mut Option<f64>) {
    if value.is_some_and(|number| !number.is_finite() || number < 0.0) {
        *value = None;
    }
}

fn json_answer(result: &ProcessResult) -> Option<serde_json::Value> {
    if result.timed_out || result.stdout_truncated || result.status_code.is_none() {
        return None;
    }
    serde_json::from_str(result.stdout.trim()).ok()
}

/// The CLI's own words when a step fails without a JSON answer.
fn failure(step: &str, result: &ProcessResult) -> AppError {
    if result.timed_out {
        return AppError::Process(format!("hoi4-imagegen {step} did not finish in time"));
    }
    let text = bound(&format!(
        "{}\n{}",
        result.stdout.trim(),
        result.stderr.trim()
    ));
    AppError::Process(if text.is_empty() {
        format!("hoi4-imagegen {step} did not succeed")
    } else {
        format!("hoi4-imagegen {step} did not succeed: {text}")
    })
}

impl ComfyStatus {
    fn parse(result: &ProcessResult) -> Option<Self> {
        if result.status_code != Some(0) {
            return None;
        }
        let mut status: Self = serde_json::from_value(json_answer(result)?).ok()?;
        if status.schema != SCHEMA
            || !matches!(status.route.as_str(), "local" | "remote" | "none")
            || !matches!(
                status.remote.state.as_str(),
                "none" | "creating" | "ready" | "idle" | "error"
            )
        {
            return None;
        }
        status.local.endpoint = bound(&status.local.endpoint);
        status.local.message = bound(&status.local.message);
        bound_list(&mut status.local.missing);
        status.remote.message = bound(&status.remote.message);
        finite(&mut status.remote.price_per_hour_usd);
        finite(&mut status.remote.spent_usd);
        finite(&mut status.remote.cap_usd);
        Some(status)
    }
}

impl ComfyTest {
    /// A failed test exits nonzero and still answers with its error object.
    fn parse(result: &ProcessResult) -> Option<Self> {
        let mut test: Self = serde_json::from_value(json_answer(result)?).ok()?;
        if test.schema != SCHEMA || (!test.ok && test.error.is_none()) {
            return None;
        }
        finite(&mut test.seconds);
        if let Some(cost) = test.cost_estimate.as_mut() {
            finite(&mut cost.usd_low);
            finite(&mut cost.usd_high);
            finite(&mut cost.price_per_hour_usd);
        }
        if let Some(error) = test.error.as_mut() {
            error.code = bound(&error.code);
            error.message = bound(&error.message);
            error.next_step = bound(&error.next_step);
        }
        bound_list(&mut test.notes);
        Some(test)
    }
}

/// A local ComfyUI address: plain `http` or `https` with a host, nothing a
/// shell or an argument parser could read as an option.
pub fn local_endpoint_allowed(endpoint: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(endpoint) else {
        return false;
    };
    matches!(url.scheme(), "http" | "https")
        && url.host_str().is_some_and(|host| !host.is_empty())
        && url.username().is_empty()
        && url.password().is_none()
        && endpoint.len() <= 200
        && !endpoint.starts_with('-')
        && !endpoint
            .chars()
            .any(|c| c.is_whitespace() || c.is_control())
}

impl InstalledImagegen {
    /// `comfy status --json`, or `None` for a release without the command.
    pub fn comfy_status(&self, runner: &dyn CliRunner) -> Result<Option<ComfyStatus>, AppError> {
        let spec = self.spec(
            &["comfy", "status", "--json"],
            STATUS_TIMEOUT_SECONDS,
            Vec::new(),
        )?;
        Ok(ComfyStatus::parse(&runner.run(&spec, None)?))
    }

    /// `comfy use local --endpoint <url>` or `comfy use remote`, then the new
    /// status. It writes hoi4-imagegen's own settings and starts nothing.
    pub fn comfy_use(
        &self,
        runner: &dyn CliRunner,
        route: &str,
        endpoint: Option<&str>,
    ) -> Result<ComfyStatus, AppError> {
        let arguments: Vec<&str> = match (route, endpoint) {
            ("local", Some(endpoint)) => {
                if !local_endpoint_allowed(endpoint) {
                    return Err(AppError::InvalidInput(
                        "Type the ComfyUI address as http://host:port".into(),
                    ));
                }
                vec!["comfy", "use", "local", "--endpoint", endpoint]
            }
            ("local", None) => vec!["comfy", "use", "local"],
            ("remote", None) => vec!["comfy", "use", "remote"],
            _ => return Err(AppError::InvalidInput("unknown ComfyUI route".into())),
        };
        let spec = self.spec(&arguments, STATUS_TIMEOUT_SECONDS, Vec::new())?;
        let result = runner.run(&spec, None)?;
        if result.timed_out || result.status_code != Some(0) {
            return Err(failure("comfy use", &result));
        }
        self.comfy_status(runner)?.ok_or_else(|| {
            AppError::Process("hoi4-imagegen did not report its ComfyUI state".into())
        })
    }

    /// `comfy setup --json`: creates or reuses the RunPod endpoint with no
    /// idle workers, so nothing costs money while it waits. Then the status.
    pub fn comfy_setup(&self, runner: &dyn CliRunner) -> Result<ComfyStatus, AppError> {
        let spec = self.spec(
            &["comfy", "setup", "--json"],
            SETUP_TIMEOUT_SECONDS,
            Vec::new(),
        )?;
        let result = runner.run(&spec, None)?;
        if result.timed_out || result.status_code != Some(0) {
            return Err(failure("comfy setup", &result));
        }
        self.comfy_status(runner)?.ok_or_else(|| {
            AppError::Process("hoi4-imagegen did not report its ComfyUI state".into())
        })
    }

    /// `comfy test --json`: one small picture on the chosen route. On RunPod
    /// it costs worker time, so the page runs it only when the user presses Test.
    pub fn comfy_test(&self, runner: &dyn CliRunner) -> Result<ComfyTest, AppError> {
        let spec = self.spec(
            &["comfy", "test", "--json"],
            TEST_TIMEOUT_SECONDS,
            Vec::new(),
        )?;
        let result = runner.run(&spec, None)?;
        ComfyTest::parse(&result).ok_or_else(|| failure("comfy test", &result))
    }

    /// `comfy stop --json`: cancel running jobs and let the RunPod workers go.
    pub fn comfy_stop(&self, runner: &dyn CliRunner) -> Result<ComfyStop, AppError> {
        let spec = self.spec(
            &["comfy", "stop", "--json"],
            STATUS_TIMEOUT_SECONDS,
            Vec::new(),
        )?;
        let result = runner.run(&spec, None)?;
        ComfyStop::parse(&result).ok_or_else(|| failure("comfy stop", &result))
    }
}

/// `config set setup-keychain on --json`: on macOS hoi4-imagegen reads the keys
/// saved in Setup only once this is on, because macOS asks the user first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImagegenSetting {
    pub schema: u32,
    pub ok: bool,
    #[serde(default)]
    pub setting: String,
    #[serde(default)]
    pub value: String,
    /// `env`, `settings` or `default`. An environment variable wins.
    #[serde(default)]
    pub source: String,
}

impl InstalledImagegen {
    /// Let hoi4-imagegen, and the agent's MCP server, read the keys saved in
    /// Setup's credential store on macOS. Returns the setting now in force.
    pub fn allow_setup_keychain(
        &self,
        runner: &dyn CliRunner,
    ) -> Result<ImagegenSetting, AppError> {
        let spec = self.spec(
            &["config", "set", "setup-keychain", "on", "--json"],
            STATUS_TIMEOUT_SECONDS,
            Vec::new(),
        )?;
        let result = runner.run(&spec, None)?;
        let setting = (result.status_code == Some(0))
            .then(|| json_answer(&result))
            .flatten()
            .and_then(|value| serde_json::from_value::<ImagegenSetting>(value).ok())
            .filter(|setting| {
                setting.schema == SCHEMA && setting.ok && setting.setting == "setup-keychain"
            })
            .ok_or_else(|| failure("config set setup-keychain", &result))?;
        Ok(ImagegenSetting {
            value: bound(&setting.value),
            source: bound(&setting.source),
            ..setting
        })
    }
}
