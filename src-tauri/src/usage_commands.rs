//! Desktop commands for the "Help improve these tools" setting. The work is
//! in [`crate::usage_data`]; every command runs it on a blocking thread,
//! because the sender's HTTP client is blocking and must be built and dropped
//! off the async runtime.

use crate::usage_data::{self, ResetResult, SetupRun, UsageStatus};
use std::path::PathBuf;

fn home() -> Result<PathBuf, String> {
    usage_data::agent_home().ok_or_else(|| "Your home folder could not be found.".to_string())
}

async fn blocking<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "The usage report setting stopped unexpectedly.".to_string())?
}

/// Send whatever waits in the outbox, on its own thread. It never blocks the
/// window and never reports back: a failure keeps the records for later.
pub fn send_in_background() {
    std::thread::spawn(|| {
        if let Some(home) = usage_data::agent_home() {
            let transport = usage_data::HttpTransport::new();
            let _ = usage_data::send_at_start(
                &home,
                usage_data::ENDPOINT,
                &transport,
                chrono::Utc::now(),
            );
        }
    });
}

/// The saved answer, the install id and how many reports wait or were sent.
#[tauri::command]
pub async fn usage_data_status() -> Result<UsageStatus, String> {
    blocking(|| Ok(usage_data::status(&home()?))).await
}

/// Save the user's answer. The UI calls this only when the user continues
/// past the box or flips the switch, never on its own.
#[tauri::command]
pub async fn usage_data_consent(share: bool) -> Result<UsageStatus, String> {
    blocking(move || usage_data::set_consent(&home()?, share)).await
}

/// Empty the outbox, ask the store to delete the old id's reports, then make
/// a new id.
#[tauri::command]
pub async fn usage_data_reset() -> Result<ResetResult, String> {
    blocking(|| {
        let home = home()?;
        let transport = usage_data::HttpTransport::new();
        usage_data::reset(&home, usage_data::ENDPOINT, &transport)
    })
    .await
}

/// Every report sent, one JSON line each, newest last.
#[tauri::command]
pub async fn usage_data_sent() -> Result<String, String> {
    blocking(|| Ok(usage_data::sent_text(&home()?, 512 * 1024))).await
}

/// Queue the record of one finished setup run and send it in the background.
/// Only fixed values cross from the page: the run, its outcome, the primary
/// coding client's id, and two counts. Nothing is written when the key is not
/// `true`.
#[tauri::command]
pub async fn usage_data_record_setup_run(
    run: String,
    outcome: String,
    primary_environment: String,
    retries: u64,
    duration_s: u64,
) -> Result<bool, String> {
    let run = SetupRun::parse(&run).ok_or_else(|| "Unknown setup run.".to_string())?;
    if !matches!(
        outcome.as_str(),
        "worked" | "worked_after_retry" | "failed" | "abandoned"
    ) {
        return Err("Unknown setup outcome.".into());
    }
    let written = blocking(move || {
        usage_data::emit_setup_run(
            &home()?,
            run,
            &outcome,
            &primary_environment,
            retries,
            duration_s,
            chrono::Utc::now().date_naive(),
        )
    })
    .await?;
    if written {
        send_in_background();
    }
    Ok(written)
}
