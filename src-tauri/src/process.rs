use crate::credentials::ScopedSecretEnvironment;
use crate::models::Platform;
#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
use crate::security::is_link_metadata;
use crate::security::{redact_secrets, validate_env_name};
use crate::AppError;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessSpec {
    pub executable: PathBuf,
    /// SHA-256 identity captured immediately before the reviewed process is
    /// launched. Manifest-backed callers must provide this; an absent value is
    /// retained only for non-secret test/diagnostic specs.
    #[serde(default)]
    pub executable_sha256: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub cwd: Option<PathBuf>,
    pub platform: Platform,
    #[serde(default)]
    pub environment_names: Vec<String>,
    pub timeout_seconds: u64,
    pub max_output_bytes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessResult {
    pub status_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
    #[serde(default)]
    pub stdout_truncated: bool,
    #[serde(default)]
    pub stderr_truncated: bool,
}

#[derive(Default)]
struct ProcessRunProfile<'a> {
    isolated_git_read_only: bool,
    stdin_bytes: Option<&'a [u8]>,
    disable_local_git_config: bool,
    bound_directory: Option<&'a std::fs::File>,
    should_stop: Option<&'a mut dyn FnMut() -> bool>,
    extra_environment: &'a [(String, std::ffi::OsString)],
    /// Return stdout unredacted so a structured reply can be parsed and then
    /// rejected by its own validator; used only when no secret is in scope.
    raw_stdout: bool,
}

#[cfg(target_os = "windows")]
pub(crate) struct ChildProcessContainment {
    job: windows_sys::Win32::Foundation::HANDLE,
}

#[cfg(target_os = "windows")]
impl ChildProcessContainment {
    pub(crate) fn attach(child: &Child) -> Result<Self, AppError> {
        use std::mem::{size_of, zeroed};
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };

        // SAFETY: the job receives no name, the zeroed information structure
        // is initialized before use, and the child process handle remains
        // valid for the duration of this call.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Err(AppError::Process(
                    "Windows process containment could not create a Job Object".into(),
                ));
            }
            let mut information: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            information.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &information as *const _ as *const _,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            ) == 0
                || AssignProcessToJobObject(job, child.as_raw_handle() as _) == 0
            {
                windows_sys::Win32::Foundation::CloseHandle(job);
                return Err(AppError::Process(
                    "Windows process containment could not bind the reviewed child".into(),
                ));
            }
            Ok(Self { job })
        }
    }
}

#[cfg(target_os = "windows")]
impl Drop for ChildProcessContainment {
    fn drop(&mut self) {
        // SAFETY: this object exclusively owns the valid job handle. Closing
        // it terminates any surviving descendants because KILL_ON_JOB_CLOSE
        // was set before the child was assigned.
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(self.job);
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) struct ChildProcessContainment;

#[cfg(not(target_os = "windows"))]
impl ChildProcessContainment {
    pub(crate) fn attach(_child: &Child) -> Result<Self, AppError> {
        Ok(Self)
    }
}

impl ProcessSpec {
    pub fn validate(&self, allowlisted_executables: &[PathBuf]) -> Result<(), AppError> {
        if self.executable.as_os_str().is_empty() {
            return Err(AppError::Process("executable is empty".into()));
        }
        if !self.executable.is_absolute() {
            return Err(AppError::Process(
                "process executable must be an absolute reviewed path".into(),
            ));
        }
        if let Some(expected) = self.executable_sha256.as_deref() {
            crate::source::validate_sha256(expected)?;
            if crate::security::path_has_link_component(&self.executable)
                || crate::security::sha256_file(&self.executable)? != expected
            {
                return Err(AppError::Process(
                    "process executable identity changed or contains a link".into(),
                ));
            }
        }
        if self.timeout_seconds == 0 || self.timeout_seconds > 60 * 60 {
            return Err(AppError::Process(
                "process timeout must be between one second and one hour".into(),
            ));
        }
        if self.max_output_bytes == 0 || self.max_output_bytes > 16 * 1024 * 1024 {
            return Err(AppError::Process("process output limit is invalid".into()));
        }
        if self.platform != Platform::current() {
            return Err(AppError::UnsupportedPlatform(format!(
                "process is declared for {:?}",
                self.platform
            )));
        }
        if !allowlisted_executables
            .iter()
            .any(|candidate| same_executable(candidate, &self.executable))
        {
            return Err(AppError::Process(format!(
                "executable is not allowlisted: {}",
                self.executable.display()
            )));
        }
        for name in &self.environment_names {
            validate_env_name(name)?;
        }
        if let Some(cwd) = &self.cwd {
            if !cwd.is_absolute() || !cwd.is_dir() {
                return Err(AppError::Process(
                    "process working directory must be an existing absolute directory".into(),
                ));
            }
        }
        Ok(())
    }

    pub fn preview(&self, secret_names: &[String]) -> String {
        let mut parts = vec![quote_argument(&self.executable.to_string_lossy())];
        parts.extend(self.args.iter().map(|argument| quote_argument(argument)));
        let mut preview = parts.join(" ");
        for name in secret_names {
            preview.push_str(&format!(" {name}=[REDACTED]"));
        }
        redact_secrets(&preview, &[])
    }

    pub fn run(
        &self,
        allowlisted_executables: &[PathBuf],
        environment: Option<&ScopedSecretEnvironment>,
    ) -> Result<ProcessResult, AppError> {
        self.run_with_profile(
            allowlisted_executables,
            environment,
            ProcessRunProfile::default(),
        )
    }

    /// Run a Git metadata probe with system/global configuration, interactive
    /// credential helpers, optional locks, and platform attribute files
    /// disabled. The Git module separately validates the repository-local
    /// config before invoking this profile.
    pub(crate) fn run_git_read_only(
        &self,
        allowlisted_executables: &[PathBuf],
    ) -> Result<ProcessResult, AppError> {
        let executable_name = self
            .executable
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if !matches!(
            executable_name.to_ascii_lowercase().as_str(),
            "git" | "git.exe"
        ) || !self.environment_names.is_empty()
        {
            return Err(AppError::Process(
                "the isolated Git profile accepts only a reviewed Git executable without credentials"
                    .into(),
            ));
        }
        self.run_with_profile(
            allowlisted_executables,
            None,
            ProcessRunProfile {
                isolated_git_read_only: true,
                ..ProcessRunProfile::default()
            },
        )
    }

    pub(crate) fn run_git_read_only_bound_with_check(
        &self,
        allowlisted_executables: &[PathBuf],
        directory: &std::fs::File,
        should_stop: &mut dyn FnMut() -> bool,
    ) -> Result<ProcessResult, AppError> {
        let executable_name = self
            .executable
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if !matches!(
            executable_name.to_ascii_lowercase().as_str(),
            "git" | "git.exe"
        ) || !self.environment_names.is_empty()
        {
            return Err(AppError::Process(
                "the isolated Git profile accepts only a reviewed Git executable without credentials"
                    .into(),
            ));
        }
        self.run_with_profile(
            allowlisted_executables,
            None,
            ProcessRunProfile {
                isolated_git_read_only: true,
                bound_directory: Some(directory),
                should_stop: Some(should_stop),
                ..ProcessRunProfile::default()
            },
        )
    }

    /// Run a reviewed Git plumbing command from a retained repository handle
    /// with bounded bytes supplied through standard input. This keeps Git from
    /// reopening either the project path or a user-controlled managed file.
    pub(crate) fn run_git_read_only_with_stdin_bound(
        &self,
        allowlisted_executables: &[PathBuf],
        stdin_bytes: &[u8],
        directory: &std::fs::File,
    ) -> Result<ProcessResult, AppError> {
        if stdin_bytes.len() > 32 * 1024 * 1024 {
            return Err(AppError::Process(
                "Git standard input exceeds the 32 MiB process limit".into(),
            ));
        }
        let executable_name = self
            .executable
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if !matches!(
            executable_name.to_ascii_lowercase().as_str(),
            "git" | "git.exe"
        ) || !self.environment_names.is_empty()
        {
            return Err(AppError::Process(
                "the isolated Git input profile accepts only a reviewed Git executable without credentials"
                    .into(),
            ));
        }
        self.run_with_profile(
            allowlisted_executables,
            None,
            ProcessRunProfile {
                isolated_git_read_only: true,
                stdin_bytes: Some(stdin_bytes),
                bound_directory: Some(directory),
                ..ProcessRunProfile::default()
            },
        )
    }

    /// Run a reviewed Git command with repository-local configuration disabled.
    /// Callers must provide every setting and destination that affects the
    /// reviewed operation on the command line.
    pub(crate) fn run_git_without_local_config(
        &self,
        allowlisted_executables: &[PathBuf],
    ) -> Result<ProcessResult, AppError> {
        let executable_name = self
            .executable
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if !matches!(
            executable_name.to_ascii_lowercase().as_str(),
            "git" | "git.exe"
        ) || !self.environment_names.is_empty()
        {
            return Err(AppError::Process(
                "the config-free Git profile accepts only a reviewed Git executable without credentials"
                    .into(),
            ));
        }
        self.run_with_profile(
            allowlisted_executables,
            None,
            ProcessRunProfile {
                isolated_git_read_only: true,
                disable_local_git_config: true,
                ..ProcessRunProfile::default()
            },
        )
    }

    /// Run a reviewed, identity-verified tool with an optional prompt on
    /// standard input, cooperative cancellation, and a small set of
    /// non-secret passthrough variables. Passthrough names are validated
    /// against credential-shaped names so an override key can never be
    /// forwarded through this route.
    pub(crate) fn run_reviewed_tool(
        &self,
        allowlisted_executables: &[PathBuf],
        extra_environment: &[(String, std::ffi::OsString)],
        stdin_bytes: Option<&[u8]>,
        mut should_stop: Option<&mut dyn FnMut() -> bool>,
        raw_stdout: bool,
    ) -> Result<ProcessResult, AppError> {
        for (name, _) in extra_environment {
            let upper = name.to_ascii_uppercase();
            if name.is_empty()
                || !name
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
                || ["KEY", "TOKEN", "SECRET", "PASSWORD", "CREDENTIAL"]
                    .iter()
                    .any(|marker| upper.contains(marker))
                || upper.starts_with("ANTHROPIC_")
            {
                return Err(AppError::Process(
                    "reviewed tool passthrough environment is not allowed".into(),
                ));
            }
        }
        let mut stop = move || should_stop.as_mut().is_some_and(|check| check());
        self.run_with_profile(
            allowlisted_executables,
            None,
            ProcessRunProfile {
                stdin_bytes,
                should_stop: Some(&mut stop),
                extra_environment,
                raw_stdout,
                ..ProcessRunProfile::default()
            },
        )
    }

    fn run_with_profile(
        &self,
        allowlisted_executables: &[PathBuf],
        environment: Option<&ScopedSecretEnvironment>,
        mut profile: ProcessRunProfile<'_>,
    ) -> Result<ProcessResult, AppError> {
        self.validate(allowlisted_executables)?;
        if profile
            .should_stop
            .as_mut()
            .is_some_and(|check| (**check)())
        {
            return Err(AppError::Process("reviewed process was cancelled".into()));
        }
        if let Some(environment) = environment {
            let expected: std::collections::HashSet<&str> =
                self.environment_names.iter().map(String::as_str).collect();
            if environment
                .values()
                .keys()
                .any(|key| !expected.contains(key.as_str()))
            {
                return Err(AppError::Process(
                    "credential environment is broader than the declared process scope".into(),
                ));
            }
        }
        let mut command = Command::new(&self.executable);
        command
            .args(&self.args)
            .env_clear()
            .stdin(if profile.stdin_bytes.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        add_safe_environment(&mut command);
        for (name, value) in profile.extra_environment {
            command.env(name, value);
        }
        if profile.isolated_git_read_only {
            add_isolated_git_environment(&mut command);
        }
        if profile.disable_local_git_config {
            command.env("GIT_CONFIG", null_git_config_path());
        }
        if let Some(cwd) = &self.cwd {
            command.current_dir(cwd);
        }
        #[cfg(unix)]
        if let Some(directory) = profile.bound_directory {
            use std::os::fd::AsRawFd;
            use std::os::unix::process::CommandExt;

            let directory_fd = directory.as_raw_fd();
            // SAFETY: `fchdir` is async-signal-safe and the retained file stays
            // alive until `spawn` returns. The closure performs no allocation.
            unsafe {
                command.pre_exec(move || {
                    if libc::fchdir(directory_fd) == 0 {
                        Ok(())
                    } else {
                        Err(std::io::Error::last_os_error())
                    }
                });
            }
        }
        #[cfg(not(unix))]
        let _ = profile.bound_directory;
        if let Some(environment) = environment {
            command.envs(environment.values());
        }
        configure_child_no_console_window(&mut command);
        configure_child_process_group(&mut command);
        let mut child = command
            .spawn()
            .map_err(|error| AppError::Process(format!("spawn failed: {error}")))?;
        let _containment = match ChildProcessContainment::attach(&child) {
            Ok(containment) => containment,
            Err(error) => {
                terminate_process_tree(&mut child);
                let _ = child.wait();
                return Err(error);
            }
        };
        let stdout_pipe = child
            .stdout
            .take()
            .ok_or_else(|| AppError::Process("stdout pipe was not created".into()))?;
        let stderr_pipe = child
            .stderr
            .take()
            .ok_or_else(|| AppError::Process("stderr pipe was not created".into()))?;
        let output_limit = self.max_output_bytes;
        let stdout_thread = std::thread::spawn(move || read_bounded(stdout_pipe, output_limit));
        let stderr_thread = std::thread::spawn(move || read_bounded(stderr_pipe, output_limit));
        if let Some(stdin_bytes) = profile.stdin_bytes {
            let mut stdin = child
                .stdin
                .take()
                .ok_or_else(|| AppError::Process("stdin pipe was not created".into()))?;
            if let Err(error) = stdin.write_all(stdin_bytes) {
                terminate_process_tree(&mut child);
                let _ = child.wait();
                let _ = stdout_thread.join();
                let _ = stderr_thread.join();
                return Err(AppError::Process(format!(
                    "write to reviewed process failed: {error}"
                )));
            }
        }
        let started = Instant::now();
        let mut timed_out = false;
        let mut cancelled = false;
        loop {
            if let Some(_status) = child
                .try_wait()
                .map_err(|error| AppError::Process(error.to_string()))?
            {
                break;
            }
            if started.elapsed() >= Duration::from_secs(self.timeout_seconds) {
                timed_out = true;
                terminate_process_tree(&mut child);
                break;
            }
            if profile
                .should_stop
                .as_mut()
                .is_some_and(|check| (**check)())
            {
                cancelled = true;
                terminate_process_tree(&mut child);
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let status = child
            .wait()
            .map_err(|error| AppError::Process(format!("collect output failed: {error}")))?;
        let (stdout_bytes, stdout_truncated) = stdout_thread
            .join()
            .map_err(|_| AppError::Process("stdout reader failed".into()))??;
        let (stderr_bytes, stderr_truncated) = stderr_thread
            .join()
            .map_err(|_| AppError::Process("stderr reader failed".into()))??;
        if cancelled {
            return Err(AppError::Process("reviewed process was cancelled".into()));
        }
        let stdout = String::from_utf8_lossy(&stdout_bytes).to_string();
        let stderr = String::from_utf8_lossy(&stderr_bytes).to_string();
        let known: Vec<String> = environment
            .map(|environment| environment.values().values().cloned().collect())
            .unwrap_or_default();
        Ok(ProcessResult {
            status_code: status.code(),
            stdout: if profile.raw_stdout {
                stdout
            } else {
                redact_secrets(&stdout, &known)
            },
            stderr: redact_secrets(&stderr, &known),
            timed_out,
            stdout_truncated,
            stderr_truncated,
        })
    }

    /// Start a reviewed interactive application without giving the renderer a
    /// shell or an arbitrary executable route. The executable and arguments
    /// are still validated through the same allowlist as captured processes;
    /// the child receives no credential environment and its standard streams
    /// are detached from the installer.
    pub fn spawn_detached(&self, allowlisted_executables: &[PathBuf]) -> Result<(), AppError> {
        self.validate(allowlisted_executables)?;
        let mut command = Command::new(&self.executable);
        command
            .args(&self.args)
            .env_clear()
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // Preserve only non-secret process plumbing needed by a desktop
        // launcher. In particular, do not inherit MESHY_API_KEY or any other
        // ambient credential-shaped variable.
        add_safe_environment(&mut command);
        if let Some(cwd) = &self.cwd {
            command.current_dir(cwd);
        }
        configure_child_no_console_window(&mut command);
        command
            .spawn()
            .map(|_| ())
            .map_err(|error| AppError::Process(format!("spawn failed: {error}")))
    }
}

/// Terminate a reviewed child and any descendants without invoking a shell.
/// Windows wrappers can spawn Node/Python descendants that would otherwise
/// survive a timeout with the scoped environment still active.
pub(crate) fn terminate_process_tree(child: &mut Child) {
    #[cfg(target_os = "windows")]
    {
        let Some(system_root) = windows_directory() else {
            let _ = child.kill();
            return;
        };
        let taskkill = system_root.join("System32").join("taskkill.exe");
        if taskkill.is_file() && !crate::security::path_has_link_component(&taskkill) {
            let pid = child.id().to_string();
            let mut command = Command::new(taskkill);
            command.args(["/PID", pid.as_str(), "/T", "/F"]);
            configure_child_no_console_window(&mut command);
            let failed = command
                .status()
                .map(|status| !status.success())
                .unwrap_or(true);
            if !failed {
                return;
            }
        }
        let _ = child.kill();
    }
    #[cfg(unix)]
    {
        let process_group = -(child.id() as i32);
        let terminated = unsafe { libc::kill(process_group, libc::SIGKILL) } == 0;
        if !terminated {
            let _ = child.kill();
        }
    }
}

#[cfg(unix)]
pub(crate) fn configure_child_process_group(command: &mut Command) {
    use std::os::unix::process::CommandExt;
    unsafe {
        command.pre_exec(|| {
            if libc::setpgid(0, 0) == 0 {
                Ok(())
            } else {
                Err(std::io::Error::last_os_error())
            }
        });
    }
}

/// Keep supervised console tools inside the desktop application. Windows
/// otherwise gives a console-subsystem child its own visible terminal when
/// the app itself was launched from a shortcut or the Start menu.
pub(crate) fn configure_child_no_console_window(command: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    #[cfg(not(target_os = "windows"))]
    let _ = command;
}

#[cfg(not(unix))]
pub(crate) fn configure_child_process_group(_command: &mut Command) {}

fn add_safe_environment(command: &mut Command) {
    for name in [
        "PATH",
        "SystemRoot",
        "SYSTEMROOT",
        "TEMP",
        "TMP",
        "TMPDIR",
        "HOME",
        "USERPROFILE",
        "SystemDrive",
        "HOMEDRIVE",
        "HOMEPATH",
        "APPDATA",
        "LOCALAPPDATA",
        "LANG",
        "LC_ALL",
        // Where the user keeps Blender and its add-ons, when not in the usual place.
        "BLENDER_EXE",
        "BLENDER_USER_RESOURCES",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    #[cfg(target_os = "linux")]
    command.env("PATH", "/usr/bin:/bin");
    #[cfg(target_os = "linux")]
    for name in [
        "DISPLAY",
        "WAYLAND_DISPLAY",
        "DBUS_SESSION_BUS_ADDRESS",
        "XDG_RUNTIME_DIR",
        "XDG_DATA_HOME",
        "XDG_CONFIG_HOME",
        "XDG_CACHE_HOME",
        "XAUTHORITY",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
}

fn add_isolated_git_environment(command: &mut Command) {
    let null_config = null_git_config_path();
    command
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", null_config)
        .env("GIT_ATTR_NOSYSTEM", "1")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ASKPASS", "")
        .env("GCM_INTERACTIVE", "Never")
        .env("GCM_GUI_PROMPT", "0")
        .env("GIT_NO_REPLACE_OBJECTS", "1");
}

fn null_git_config_path() -> &'static str {
    if cfg!(target_os = "windows") {
        "NUL"
    } else {
        "/dev/null"
    }
}

/// Resolve a manifest-declared executable without accepting a linked PATH
/// entry or a linked component anywhere in its resolved path. Callers pass
/// only bare executable names; command arguments remain a separate reviewed
/// concern.
pub fn find_path_executable(names: &[&str]) -> Result<PathBuf, AppError> {
    if names.is_empty()
        || names.iter().any(|name| {
            name.is_empty()
                || name.len() > 256
                || name.contains('\0')
                || name
                    .chars()
                    .any(|character| matches!(character, '/' | '\\' | ':'))
                || matches!(*name, "." | "..")
                || Path::new(name).components().count() != 1
        })
    {
        return Err(AppError::Process(
            "approved tool executable names are invalid".into(),
        ));
    }
    let path = std::env::var_os("PATH")
        .ok_or_else(|| AppError::Process("approved tool PATH is unavailable".into()))?;
    let mut directories = Vec::new();
    if cfg!(target_os = "linux")
        && names
            .iter()
            .any(|name| matches!(*name, "python3" | "python" | "node"))
    {
        directories.push(PathBuf::from("/usr/bin"));
    }
    directories.extend(std::env::split_paths(&path));
    for directory in directories {
        if !directory.is_absolute() {
            continue;
        }
        for name in names {
            let candidate = directory.join(name);
            let metadata = fs::symlink_metadata(&candidate).ok();
            if !metadata.is_some_and(|metadata| {
                metadata.is_file()
                    || (cfg!(target_os = "linux") && metadata.file_type().is_symlink())
            }) {
                continue;
            }
            if !cfg!(target_os = "linux") && crate::security::path_has_link_component(&candidate) {
                continue;
            }
            let canonical = fs::canonicalize(&candidate)
                .map_err(|error| AppError::Process(format!("resolve tool executable: {error}")))?;
            if crate::security::path_has_link_component(&canonical) {
                continue;
            }
            #[cfg(target_os = "linux")]
            {
                use std::os::unix::fs::PermissionsExt;
                if !fs::metadata(&canonical)?.is_file()
                    || fs::metadata(&canonical)?.permissions().mode() & 0o111 == 0
                {
                    continue;
                }
            }
            return Ok(canonical);
        }
    }
    Err(AppError::Process(format!(
        "manifest-declared tool was not found on PATH: {}",
        names.join(", ")
    )))
}

/// Publisher checks that already succeeded in this app run, keyed by the exact
/// path, content SHA-256, and reviewed publisher. Platform signature checks
/// re-hash and re-verify the whole binary and take tens of seconds for large
/// clients such as Codex; identical bytes cannot change their signature, so a
/// repeat check of the same content is answered from this record after one
/// fresh content hash. Any byte change produces a new hash and a full check.
static VERIFIED_PUBLISHERS: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashSet<(PathBuf, String, String)>>,
> = std::sync::OnceLock::new();

/// Establish publisher identity independently of a PATH lookup before a
/// discovered executable receives account-storage paths or vault secrets.
/// The candidate path is passed as a dedicated, process-scoped environment
/// value; it is never interpolated into the fixed verification command.
pub fn validate_executable_publisher(
    executable: &Path,
    expected_publisher: &str,
) -> Result<(), AppError> {
    verified_executable_sha256(executable, expected_publisher).map(|_| ())
}

/// Verify the publisher and return the exact content SHA-256 that was
/// verified, so callers can bind later spawns to those bytes rather than to a
/// separately computed hash.
pub fn verified_executable_sha256(
    executable: &Path,
    expected_publisher: &str,
) -> Result<String, AppError> {
    #[cfg(target_os = "linux")]
    if !matches!(expected_publisher, "Anthropic" | "OpenAI") {
        // Revalidate root ownership and the protected receipt on every use;
        // cached content alone cannot preserve a changed permission boundary.
        validate_executable_publisher_uncached(executable, expected_publisher)?;
        return crate::security::sha256_file(executable);
    }
    if !executable.is_absolute() || crate::security::path_has_link_component(executable) {
        validate_executable_publisher_uncached(executable, expected_publisher)?;
        return crate::security::sha256_file(executable);
    }
    let content_sha256 = crate::security::sha256_file(executable)?;
    let key = (
        executable.to_path_buf(),
        content_sha256,
        expected_publisher.to_owned(),
    );
    let verified = VERIFIED_PUBLISHERS.get_or_init(Default::default);
    if verified
        .lock()
        .map(|entries| entries.contains(&key))
        .unwrap_or(false)
    {
        return Ok(key.1);
    }
    validate_executable_publisher_uncached(executable, expected_publisher)?;
    // The verified bytes must still be the bytes hashed before the check.
    if crate::security::sha256_file(executable)? != key.1 {
        return Err(AppError::Process(
            "executable changed during publisher verification".into(),
        ));
    }
    let content_sha256 = key.1.clone();
    if let Ok(mut entries) = verified.lock() {
        if entries.len() >= 64 {
            entries.clear();
        }
        entries.insert(key);
    }
    Ok(content_sha256)
}

fn validate_executable_publisher_uncached(
    executable: &Path,
    expected_publisher: &str,
) -> Result<(), AppError> {
    if !executable.is_absolute()
        || expected_publisher.is_empty()
        || expected_publisher.len() > 128
        || expected_publisher
            .chars()
            .any(|character| character.is_control())
    {
        return Err(AppError::Process(
            "executable publisher review input is invalid".into(),
        ));
    }
    if crate::security::path_has_link_component(executable) {
        return Err(AppError::Process(
            "executable publisher review rejected a linked path".into(),
        ));
    }

    #[cfg(target_os = "windows")]
    {
        let system_root = windows_directory()
            .ok_or_else(|| AppError::Process("Windows system root is unavailable".into()))?;
        let verifier = system_root
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe");
        let verifier = reviewed_system_executable(verifier)
            .ok_or_else(|| AppError::Process("Windows signature verifier is unavailable".into()))?;
        let before_sha256 = crate::security::sha256_file(executable)?;
        let script = "$candidate = [Environment]::GetEnvironmentVariable('HOI4_SETUP_EXECUTABLE'); $signature = Get-AuthenticodeSignature -LiteralPath $candidate; if ($signature.Status -ne 'Valid' -or $null -eq $signature.SignerCertificate) { exit 3 }; [Console]::Out.Write($signature.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false))";
        let mut command = Command::new(verifier);
        command
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                script,
            ])
            .env_clear()
            .env(
                "SystemRoot",
                windows_directory().ok_or_else(|| {
                    AppError::Process("Windows system root is unavailable".into())
                })?,
            )
            .env("HOI4_SETUP_EXECUTABLE", executable);
        configure_child_no_console_window(&mut command);
        let output = command.output().map_err(|error| {
            AppError::Process(format!("Windows publisher verification failed: {error}"))
        })?;
        if !output.status.success() || output.stdout.len() > 4096 {
            return Err(AppError::Process(
                "executable does not have a valid reviewed Windows signature".into(),
            ));
        }
        let publisher = String::from_utf8_lossy(&output.stdout);
        let reviewed_windows_publisher = match expected_publisher {
            // Exact current Authenticode identity verified from the official
            // Codex desktop installation; the logical product name is never
            // matched as a substring.
            "OpenAI" => "OpenAI OpCo, LLC",
            // Exact Authenticode subject simple name verified from the
            // official Anthropic-signed Claude Code binary.
            "Anthropic" => "Anthropic, PBC",
            value => value,
        };
        if !publisher
            .trim()
            .eq_ignore_ascii_case(reviewed_windows_publisher)
            || crate::security::sha256_file(executable)? != before_sha256
        {
            return Err(AppError::Process(
                "executable publisher does not match the reviewed product".into(),
            ));
        }
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        let verifier = reviewed_system_executable(PathBuf::from("/usr/bin/codesign"))
            .ok_or_else(|| AppError::Process("macOS signature verifier is unavailable".into()))?;
        // The requirement anchors the signature to Apple's Developer ID chain
        // and the reviewed Team ID, so a self-signed lookalike cannot pass.
        let requirement = macos_publisher_requirement(expected_publisher).ok_or_else(|| {
            AppError::Process("no reviewed macOS signing requirement for this publisher".into())
        })?;
        let mut verification_command = Command::new(&verifier);
        verification_command
            .args(["--verify", "--strict", "--all-architectures", "--verbose=2"])
            .arg(format!("-R={requirement}"))
            .arg(executable)
            .env_clear();
        configure_child_no_console_window(&mut verification_command);
        let verification = verification_command.output().map_err(|error| {
            AppError::Process(format!("macOS publisher verification failed: {error}"))
        })?;
        if !verification.status.success() {
            return Err(AppError::Process(
                "executable does not have a valid reviewed macOS signature".into(),
            ));
        }
        let mut details_command = Command::new(verifier);
        details_command
            .args(["-dv", "--verbose=4"])
            .arg(executable)
            .env_clear();
        configure_child_no_console_window(&mut details_command);
        let details = details_command.output().map_err(|error| {
            AppError::Process(format!("macOS publisher inspection failed: {error}"))
        })?;
        let detail = format!(
            "{}\n{}",
            String::from_utf8_lossy(&details.stdout),
            String::from_utf8_lossy(&details.stderr)
        );
        if !details.status.success()
            || detail.len() > 16 * 1024
            || !macos_signature_matches_publisher(expected_publisher, &detail)
        {
            return Err(AppError::Process(
                "executable publisher does not match the reviewed product".into(),
            ));
        }
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        match expected_publisher {
            "Anthropic" | "OpenAI" => {
                crate::linux_trust::verify_account_executable(executable, expected_publisher)
            }
            _ => crate::linux_trust::verify_distro_executable(executable, expected_publisher),
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = (executable, expected_publisher);
        Err(AppError::UnsupportedPlatform(
            "executable publisher verification is supported only on Windows and macOS".into(),
        ))
    }
}

/// Code-signing requirement for a reviewed macOS publisher: an Apple-anchored
/// Developer ID leaf whose organizational unit is the reviewed Team ID.
#[cfg(any(target_os = "macos", test))]
fn macos_publisher_requirement(expected_publisher: &str) -> Option<String> {
    let team = match expected_publisher {
        "OpenAI" => "2DC432GLL2",
        "Anthropic" => "Q6L2SF6YDW",
        // The official Node.js builds (nodejs.org/dist), which the kit's
        // macOS bootstrap installs privately for HOI4 Agent Tools.
        "OpenJS Foundation" => "HX7739G8FX",
        // The python.org installer's interpreter, or Apple's own CPython
        // from the Command Line Tools or Xcode (signed by Apple itself, so
        // `anchor apple` excludes every Developer ID lookalike).
        "Python Software Foundation" => {
            return Some(format!(
                "(anchor apple and identifier \"com.apple.python3\") or ({})",
                developer_id_requirement("BMM5U3QVKW")
            ))
        }
        _ => return None,
    };
    Some(developer_id_requirement(team))
}

#[cfg(any(target_os = "macos", test))]
fn developer_id_requirement(team: &str) -> String {
    format!(
        "anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = \"{team}\""
    )
}

#[cfg(any(target_os = "macos", test))]
fn macos_signature_matches_publisher(expected_publisher: &str, details: &str) -> bool {
    match expected_publisher {
        "OpenAI" => {
            let expected_authority =
                "Authority=Developer ID Application: OpenAI OpCo, LLC (2DC432GLL2)";
            details
                .lines()
                .any(|line| line.trim() == expected_authority)
                && details
                    .lines()
                    .any(|line| line.trim() == "TeamIdentifier=2DC432GLL2")
        }
        "Anthropic" => {
            // Developer ID identity of the official Claude Code binary.
            let expected_authority =
                "Authority=Developer ID Application: Anthropic PBC (Q6L2SF6YDW)";
            details
                .lines()
                .any(|line| line.trim() == expected_authority)
                && details
                    .lines()
                    .any(|line| line.trim() == "TeamIdentifier=Q6L2SF6YDW")
        }
        "Python Software Foundation" => {
            let lines = || details.lines().map(str::trim);
            let python_org = lines().any(|line| {
                line == "Authority=Developer ID Application: Python Software Foundation (BMM5U3QVKW)"
            }) && lines().any(|line| line == "TeamIdentifier=BMM5U3QVKW");
            // Apple's CPython: Apple's own signing chain, never a team ID of
            // a third party.
            let apple = lines().any(|line| line == "Identifier=com.apple.python3")
                && lines().any(|line| line == "Authority=Software Signing")
                && lines().any(|line| line == "Authority=Apple Root CA");
            python_org || apple
        }
        "OpenJS Foundation" => {
            // Developer ID identity of the official Node.js macOS builds.
            let expected_authority =
                "Authority=Developer ID Application: Node.js Foundation (HX7739G8FX)";
            details
                .lines()
                .any(|line| line.trim() == expected_authority)
                && details
                    .lines()
                    .any(|line| line.trim() == "TeamIdentifier=HX7739G8FX")
        }
        // The credential-bearing Meshy route is Windows-only; no other macOS
        // identity is inferred without a reviewed Apple Team ID.
        _ => false,
    }
}

/// Relay stdio to one already-private, hash-bound credential-bearing runtime.
/// This is intentionally narrower than ProcessSpec: it exists for an MCP
/// server whose JSONL stream belongs to Codex rather than the desktop UI.
/// Build a credential-bearing child with a cleared environment: the reviewed
/// non-secret variables, the scoped credential, and the caller's pinned
/// runtime values. Pinned values exist before the child starts, so a runtime
/// that loads a working-directory `.env` without override cannot replace them.
fn private_credential_command(
    executable: &Path,
    expected_sha256: &str,
    args: &[String],
    environment_name: &str,
    environment_value: &str,
    pinned_environment: &[(&str, &str)],
) -> Result<Command, AppError> {
    let invalid_pin = pinned_environment.iter().any(|(name, value)| {
        // The two slicer-detection names are mixed case (one has
        // parentheses); the Meshy runtime reads them by these exact spellings.
        (!matches!(*name, "ProgramFiles" | "ProgramFiles(x86)") && validate_env_name(name).is_err())
            || name.eq_ignore_ascii_case(environment_name)
            || value.is_empty()
            || value.contains('\0')
    });
    if !executable.is_absolute()
        || environment_name != "MESHY_API_KEY"
        || environment_value.trim().is_empty()
        || args.is_empty()
        || args.iter().any(|value| value.contains('\0'))
        || invalid_pin
        || crate::security::sha256_file(executable)? != expected_sha256
    {
        return Err(AppError::Process(
            "the private credential-bearing runtime identity is invalid".into(),
        ));
    }
    let mut command = Command::new(executable);
    command
        .args(args)
        .env_clear()
        .env(environment_name, environment_value);
    add_safe_environment(&mut command);
    for (name, value) in pinned_environment {
        command.env(name, value);
    }
    Ok(command)
}

pub(crate) fn run_private_credential_stdio_proxy(
    executable: &Path,
    expected_sha256: &str,
    args: &[String],
    environment_name: &str,
    environment_value: &str,
    pinned_environment: &[(&str, &str)],
) -> Result<i32, AppError> {
    let mut command = private_credential_command(
        executable,
        expected_sha256,
        args,
        environment_name,
        environment_value,
        pinned_environment,
    )?;
    command
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit());
    configure_child_no_console_window(&mut command);
    configure_child_process_group(&mut command);
    if crate::security::sha256_file(executable)? != expected_sha256 {
        return Err(AppError::Process(
            "the private credential-bearing runtime changed before spawn".into(),
        ));
    }
    let mut child = command
        .spawn()
        .map_err(|error| AppError::Process(format!("private runtime spawn failed: {error}")))?;
    let _containment = match ChildProcessContainment::attach(&child) {
        Ok(containment) => containment,
        Err(error) => {
            terminate_process_tree(&mut child);
            let _ = child.wait();
            return Err(error);
        }
    };
    let status = child.wait()?;
    Ok(status.code().unwrap_or(1))
}

/// Resolve the platform's system browser through a fixed OS-owned executable
/// path. Login URLs are validated by the Codex boundary before this function
/// is used; this helper never accepts a renderer-supplied executable or PATH
/// shim.
///
/// On Windows this is `rundll32.exe`, which runs the URL protocol handler
/// (`url.dll,FileProtocolHandler`), the documented way to hand a link to the
/// default browser. It is never `explorer.exe`: Explorer reads its argument as
/// a folder path, splits it at commas and equals signs and stops at 260
/// characters, so a sign-in link with a query string (every OAuth link)
/// opens the Documents folder instead of the browser.
pub fn system_browser_executable() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        reviewed_system_executable(windows_directory()?.join("System32").join("rundll32.exe"))
    }
    #[cfg(target_os = "macos")]
    {
        reviewed_system_executable(PathBuf::from("/usr/bin/open"))
    }
    #[cfg(target_os = "linux")]
    {
        let path = reviewed_system_executable(PathBuf::from("/usr/bin/xdg-open"))?;
        crate::linux_trust::verify_distro_executable(&path, "Linux system").ok()?;
        Some(path)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        None
    }
}

/// The Windows URL protocol handler entry `rundll32.exe` runs. It reads the
/// rest of its command line, unquoted, as the link or file to open.
pub(crate) const WINDOWS_URL_HANDLER: &str = "url.dll,FileProtocolHandler";
/// A link or path longer than this is not handed to the opener.
const MAX_OPENER_TARGET: usize = 8 * 1024;

/// What the system opener is started with for one link or local file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct OpenerArguments {
    /// Arguments passed as ordinary, individually quoted arguments.
    pub(crate) args: Vec<String>,
    /// The target, appended exactly as written. The Windows protocol handler
    /// takes the rest of its command line literally, so quoting it (as
    /// `Command::arg` does for a path with a space) would break it.
    pub(crate) verbatim: Option<String>,
}

/// Check one link or local file before it reaches the system opener: never
/// empty, no surrounding blanks, no quote or control character, and either an
/// http(s) link with a host and no blanks, or an absolute local path. Nothing
/// that an opener could read as an option or another protocol gets through.
pub(crate) fn validate_opener_target(target: &str) -> Result<(), AppError> {
    let invalid = |why: &str| AppError::InvalidInput(format!("the link cannot be opened: {why}"));
    if target.trim().is_empty() {
        return Err(invalid("it is empty"));
    }
    if target.len() > MAX_OPENER_TARGET {
        return Err(invalid("it is too long"));
    }
    if target.trim() != target || target.chars().any(|c| c.is_control() || c == '"') {
        return Err(invalid("it contains a blank, quote or control character"));
    }
    let lower = target.to_ascii_lowercase();
    if lower.starts_with("https://") || lower.starts_with("http://") {
        if target.chars().any(char::is_whitespace) {
            return Err(invalid("a web link cannot contain a blank"));
        }
        let parsed = reqwest::Url::parse(target).map_err(|_| invalid("it is not a web link"))?;
        if !matches!(parsed.scheme(), "https" | "http")
            || parsed.host_str().is_none_or(str::is_empty)
        {
            return Err(invalid("it is not a web link"));
        }
        return Ok(());
    }
    let bytes = target.as_bytes();
    let windows_drive = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/');
    let windows_share = target.starts_with(r"\\") && !target.starts_with(r"\\?");
    let posix = target.starts_with('/') && !cfg!(windows);
    if windows_drive || windows_share || posix {
        Ok(())
    } else {
        Err(invalid("it is neither a web link nor a full file path"))
    }
}

/// The opener's arguments for one target on Windows (`windows`) or on macOS
/// and Linux, where `open` and `xdg-open` take the target as their argument.
pub(crate) fn opener_arguments_for(
    windows: bool,
    target: &str,
) -> Result<OpenerArguments, AppError> {
    validate_opener_target(target)?;
    Ok(if windows {
        OpenerArguments {
            args: vec![WINDOWS_URL_HANDLER.into()],
            verbatim: Some(target.into()),
        }
    } else {
        OpenerArguments {
            args: vec![target.into()],
            verbatim: None,
        }
    })
}

/// Open a web link or local file in the user's default browser or app, with
/// the fixed system opener, detached, with no console window and only
/// non-secret environment. Every sign-in page and outside link goes here.
pub fn open_in_system_browser(target: &str) -> Result<(), AppError> {
    let arguments = opener_arguments_for(cfg!(windows), target)?;
    let executable = system_browser_executable().ok_or_else(|| {
        AppError::Process("no supported system-browser opener is available".into())
    })?;
    let spec = ProcessSpec {
        executable: executable.clone(),
        executable_sha256: Some(crate::security::sha256_file(&executable)?),
        args: arguments
            .args
            .iter()
            .cloned()
            .chain(arguments.verbatim.iter().cloned())
            .collect(),
        cwd: None,
        platform: Platform::current(),
        environment_names: Vec::new(),
        timeout_seconds: 10,
        max_output_bytes: 1,
    };
    spec.validate(std::slice::from_ref(&executable))?;
    let mut command = Command::new(&executable);
    command.args(&arguments.args);
    if let Some(target) = &arguments.verbatim {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            command.raw_arg(target);
        }
        #[cfg(not(target_os = "windows"))]
        command.arg(target);
    }
    command
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    add_safe_environment(&mut command);
    add_opener_environment(&mut command);
    // A browser the opener starts runs from here; the user's own folder is a
    // better start than the app's.
    if let Some(home) = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .filter(|home| home.is_absolute() && home.is_dir())
    {
        command.current_dir(home);
    }
    configure_child_no_console_window(&mut command);
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| AppError::Process(format!("the browser could not be started: {error}")))
}

/// The non-secret system settings a browser started by the opener expects on
/// Windows, beyond the safe set every detached tool gets.
fn add_opener_environment(command: &mut Command) {
    #[cfg(target_os = "windows")]
    for name in [
        "windir",
        "ComSpec",
        "PATHEXT",
        "ProgramData",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramW6432",
        "CommonProgramFiles",
        "CommonProgramFiles(x86)",
        "CommonProgramW6432",
        "ALLUSERSPROFILE",
        "PUBLIC",
        "USERNAME",
        "USERDOMAIN",
        "COMPUTERNAME",
        "OS",
        "PROCESSOR_ARCHITECTURE",
        "NUMBER_OF_PROCESSORS",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = command;
}

#[cfg(target_os = "windows")]
fn windows_directory() -> Option<PathBuf> {
    use std::os::windows::ffi::OsStringExt;

    let mut buffer = vec![0u16; 32_768];
    let length = unsafe {
        windows_sys::Win32::System::SystemInformation::GetWindowsDirectoryW(
            buffer.as_mut_ptr(),
            buffer.len() as u32,
        )
    } as usize;
    if length == 0 || length >= buffer.len() {
        return None;
    }
    buffer.truncate(length);
    Some(PathBuf::from(std::ffi::OsString::from_wide(&buffer)))
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
fn reviewed_system_executable(path: PathBuf) -> Option<PathBuf> {
    let metadata = fs::symlink_metadata(&path).ok()?;
    if is_link_metadata(&metadata) || !metadata.is_file() {
        return None;
    }
    let canonical = fs::canonicalize(path).ok()?;
    if crate::security::path_has_link_component(&canonical) {
        return None;
    }
    Some(canonical)
}

fn same_executable(left: &PathBuf, right: &PathBuf) -> bool {
    std::fs::canonicalize(left).ok() == std::fs::canonicalize(right).ok()
}

fn read_bounded<R: Read>(reader: R, limit: usize) -> Result<(Vec<u8>, bool), AppError> {
    let mut bytes = Vec::new();
    reader
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| AppError::Process(format!("read process output failed: {error}")))?;
    let truncated = bytes.len() > limit;
    if truncated {
        bytes.truncate(limit);
    }
    Ok((bytes, truncated))
}

fn quote_argument(value: &str) -> String {
    if value
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || "_./:-".contains(character))
    {
        value.to_string()
    } else {
        format!("\"{}\"", value.replace('"', "\\\""))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_children_have_system_path_and_only_reviewed_desktop_plumbing() {
        let mut command = Command::new("/usr/bin/true");
        command.env_clear();
        add_safe_environment(&mut command);
        let environment = command
            .get_envs()
            .collect::<std::collections::BTreeMap<_, _>>();
        assert_eq!(
            environment[std::ffi::OsStr::new("PATH")],
            Some(std::ffi::OsStr::new("/usr/bin:/bin"))
        );
        for name in [
            "MESHY_API_KEY",
            "ANTHROPIC_API_KEY",
            "OPENAI_API_KEY",
            "NODE_OPTIONS",
            "LD_PRELOAD",
        ] {
            assert!(!environment.contains_key(std::ffi::OsStr::new(name)));
        }
        for name in [
            "DISPLAY",
            "WAYLAND_DISPLAY",
            "DBUS_SESSION_BUS_ADDRESS",
            "XDG_RUNTIME_DIR",
        ] {
            if let Some(value) = std::env::var_os(name) {
                assert_eq!(
                    environment[std::ffi::OsStr::new(name)],
                    Some(value.as_os_str())
                );
            }
        }
    }
    /// Mirrors dotenv 17's non-override `populate`: a key that already exists
    /// in `process.env` keeps its value.
    const DOTENV_POPULATE_FIXTURE: &str = r#"const fs = require("node:fs");
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const match = /^([^=]+)=(.*)$/.exec(line);
  if (match && !Object.prototype.hasOwnProperty.call(process.env, match[1])) {
    process.env[match[1]] = match[2];
  }
}
const names = ["TRANSPORT", "transport", "MESHY_API_HOST", "NO_PROXY", "no_proxy",
  "NODE_TLS_REJECT_UNAUTHORIZED", "ProgramFiles", "ProgramFiles(x86)", "MESHY_API_KEY",
  "UNPINNED_PROJECT_VALUE"];
process.stdout.write(JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name] ?? null]))));
"#;

    fn run_with_project_dotenv(dotenv: &str) -> serde_json::Value {
        let node = find_path_executable(&["node.exe", "node"]).unwrap();
        let sha256 = crate::security::sha256_file(&node).unwrap();
        let project = tempfile::tempdir().unwrap();
        std::fs::write(project.path().join(".env"), dotenv).unwrap();
        let script = tempfile::tempdir().unwrap();
        let entry = script.path().join("entry.cjs");
        std::fs::write(&entry, DOTENV_POPULATE_FIXTURE).unwrap();
        let environment = crate::meshy::runtime_environment();
        let pinned = environment
            .iter()
            .map(|(name, value)| (name.as_str(), value.as_str()))
            .collect::<Vec<_>>();
        let mut command = private_credential_command(
            &node,
            &sha256,
            &[entry.display().to_string()],
            "MESHY_API_KEY",
            "app-owned-test-value",
            &pinned,
        )
        .unwrap();
        // Production inherits the coding client's project working directory.
        let output = command
            .current_dir(project.path())
            .stdin(Stdio::null())
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        serde_json::from_slice(&output.stdout).unwrap()
    }

    #[test]
    fn project_dotenv_cannot_replace_pinned_credential_runtime_values() {
        let observed = run_with_project_dotenv(
            "TRANSPORT=http\nMESHY_API_HOST=http://127.0.0.1:9\nNO_PROXY=\n\
             NODE_TLS_REJECT_UNAUTHORIZED=0\nMESHY_API_KEY=project-value\n\
             UNPINNED_PROJECT_VALUE=loaded\n",
        );
        assert_eq!(observed["TRANSPORT"], "stdio");
        assert_eq!(observed["MESHY_API_HOST"], "https://api.meshy.ai");
        assert_eq!(observed["NO_PROXY"], "*");
        assert_eq!(observed["NODE_TLS_REJECT_UNAUTHORIZED"], "1");
        for name in ["ProgramFiles", "ProgramFiles(x86)"] {
            let value = observed[name].as_str().unwrap();
            assert!(!value.contains("planted"), "{name} = {value}");
        }
        assert_eq!(observed["MESHY_API_KEY"], "app-owned-test-value");
        // The fixture genuinely loads the project file.
        assert_eq!(observed["UNPINNED_PROJECT_VALUE"], "loaded");
    }

    #[cfg(windows)]
    #[test]
    fn lowercase_project_dotenv_names_cannot_replace_pinned_values_on_windows() {
        let observed = run_with_project_dotenv("transport=http\nno_proxy=\n");
        assert_eq!(observed["transport"], "stdio");
        assert_eq!(observed["no_proxy"], "*");
    }

    #[test]
    fn credential_command_rejects_unsafe_pinned_environment() {
        let node = find_path_executable(&["node.exe", "node"]).unwrap();
        let sha256 = crate::security::sha256_file(&node).unwrap();
        let args = ["entry.js".to_string()];
        for pinned in [
            [("MESHY_API_KEY", "replacement")],
            [("meshy_api_key", "replacement")],
            [("TRANSPORT", "")],
            [("TRANSPORT", "std\0io")],
            [("NODE=OPTIONS", "x")],
            [("", "x")],
        ] {
            assert!(private_credential_command(
                &node,
                &sha256,
                &args,
                "MESHY_API_KEY",
                "app-owned-test-value",
                &pinned,
            )
            .is_err());
        }
        assert!(private_credential_command(
            &node,
            &"0".repeat(64),
            &args,
            "MESHY_API_KEY",
            "app-owned-test-value",
            &crate::meshy::PINNED_RUNTIME_ENVIRONMENT,
        )
        .is_err());
    }

    use crate::credentials::{save_meshy_key, MemoryCredentialStore, ScopedSecretEnvironment};

    #[test]
    fn macos_publisher_requires_exact_openai_authority_and_team_identity() {
        let valid = "Authority=Developer ID Application: OpenAI OpCo, LLC (2DC432GLL2)\nTeamIdentifier=2DC432GLL2\n";
        assert!(macos_signature_matches_publisher("OpenAI", valid));

        let lookalike = "Authority=Developer ID Application: Other Company (AAAA111111)\nDesignatedRequirement=anchor apple and identifier com.openai.codex\nTeamIdentifier=AAAA111111\n";
        assert!(!macos_signature_matches_publisher("OpenAI", lookalike));
        let wrong_team = "Authority=Developer ID Application: OpenAI OpCo, LLC (BBBB222222)\nTeamIdentifier=BBBB222222\n";
        assert!(!macos_signature_matches_publisher("OpenAI", wrong_team));
        assert!(!macos_signature_matches_publisher(
            "OpenJS Foundation",
            valid
        ));
    }

    #[test]
    fn macos_requirements_are_anchored_to_developer_id_and_the_reviewed_team() {
        let anthropic = macos_publisher_requirement("Anthropic").unwrap();
        assert!(anthropic.starts_with("anchor apple generic"));
        assert!(anthropic.contains("1.2.840.113635.100.6.1.13"));
        assert!(anthropic.ends_with("certificate leaf[subject.OU] = \"Q6L2SF6YDW\""));
        assert!(macos_publisher_requirement("OpenAI")
            .unwrap()
            .contains("\"2DC432GLL2\""));
        assert!(macos_publisher_requirement("OpenJS Foundation")
            .unwrap()
            .ends_with("certificate leaf[subject.OU] = \"HX7739G8FX\""));
        let python = macos_publisher_requirement("Python Software Foundation").unwrap();
        assert!(python.starts_with(
            "(anchor apple and identifier \"com.apple.python3\") or (anchor apple generic"
        ));
        assert!(python.contains("\"BMM5U3QVKW\""));
        assert!(macos_publisher_requirement("Homebrew").is_none());
    }

    #[test]
    fn macos_node_and_python_identities_are_exact() {
        let node = "Authority=Developer ID Application: Node.js Foundation (HX7739G8FX)\nAuthority=Developer ID Certification Authority\nTeamIdentifier=HX7739G8FX\n";
        assert!(macos_signature_matches_publisher("OpenJS Foundation", node));
        assert!(!macos_signature_matches_publisher(
            "OpenJS Foundation",
            &node.replace("HX7739G8FX", "AAAA111111")
        ));
        assert!(!macos_signature_matches_publisher(
            "Python Software Foundation",
            node
        ));

        let python_org = "Identifier=python3\nAuthority=Developer ID Application: Python Software Foundation (BMM5U3QVKW)\nTeamIdentifier=BMM5U3QVKW\n";
        assert!(macos_signature_matches_publisher(
            "Python Software Foundation",
            python_org
        ));
        assert!(!macos_signature_matches_publisher(
            "Python Software Foundation",
            &python_org.replace("(BMM5U3QVKW)", "(AAAA111111)")
        ));
        let apple = "Identifier=com.apple.python3\nAuthority=Software Signing\nAuthority=Apple Code Signing Certification Authority\nAuthority=Apple Root CA\nTeamIdentifier=59GAB85EFG\n";
        assert!(macos_signature_matches_publisher(
            "Python Software Foundation",
            apple
        ));
        // An ad-hoc or Developer ID build that only names itself com.apple.python3.
        let lookalike = "Identifier=com.apple.python3\nAuthority=Developer ID Application: Someone (AAAA111111)\nTeamIdentifier=AAAA111111\n";
        assert!(!macos_signature_matches_publisher(
            "Python Software Foundation",
            lookalike
        ));
        assert!(!macos_signature_matches_publisher(
            "OpenJS Foundation",
            apple
        ));
    }

    #[test]
    fn process_preview_contains_names_not_secret_values() {
        let spec = ProcessSpec {
            executable: PathBuf::from("tool.exe"),
            executable_sha256: None,
            args: vec!["--mode".into(), "health check".into()],
            cwd: None,
            platform: Platform::current(),
            environment_names: vec!["MESHY_API_KEY".into()],
            timeout_seconds: 30,
            max_output_bytes: 1024,
        };
        let preview = spec.preview(&["MESHY_API_KEY".into()]);
        assert!(preview.contains("MESHY_API_KEY"));
        assert!(!preview.contains("msy_"));
        assert!(preview.contains("health check"));
    }

    #[test]
    fn unallowlisted_process_is_rejected() {
        let spec = ProcessSpec {
            executable: PathBuf::from("not-allowed.exe"),
            executable_sha256: None,
            args: vec![],
            cwd: None,
            platform: Platform::current(),
            environment_names: vec![],
            timeout_seconds: 1,
            max_output_bytes: 100,
        };
        assert!(spec.validate(&[]).is_err());
    }

    #[test]
    fn bounded_process_output_reports_truncation() {
        let (bytes, truncated) = read_bounded(std::io::Cursor::new(b"12345"), 4).unwrap();

        assert_eq!(bytes, b"1234");
        assert!(truncated);
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn reviewed_process_cancellation_interrupts_the_child_promptly() {
        let (executable, args) = if cfg!(windows) {
            (
                std::fs::canonicalize(std::env::var_os("ComSpec").unwrap()).unwrap(),
                vec!["/D".into(), "/C".into(), "ping 127.0.0.1 -n 30 >NUL".into()],
            )
        } else {
            (
                std::fs::canonicalize("/bin/sh").unwrap(),
                vec!["-c".into(), "sleep 30".into()],
            )
        };
        let spec = ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some(crate::security::sha256_file(&executable).unwrap()),
            args,
            cwd: None,
            platform: Platform::current(),
            environment_names: vec![],
            timeout_seconds: 30,
            max_output_bytes: 1024,
        };
        let started = Instant::now();
        let mut should_stop = || started.elapsed() >= Duration::from_millis(100);

        let error = spec
            .run_with_profile(
                &[executable],
                None,
                ProcessRunProfile {
                    should_stop: Some(&mut should_stop),
                    ..ProcessRunProfile::default()
                },
            )
            .unwrap_err();

        assert!(error.to_string().contains("cancelled"));
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn read_only_git_environment_disables_ambient_configuration_and_prompts() {
        let mut command = Command::new("git");
        add_isolated_git_environment(&mut command);
        let value = |name: &str| {
            command
                .get_envs()
                .find(|(key, _)| *key == std::ffi::OsStr::new(name))
                .and_then(|(_, value)| value)
                .map(|value| value.to_string_lossy().into_owned())
        };

        assert_eq!(value("GIT_CONFIG_NOSYSTEM").as_deref(), Some("1"));
        assert_eq!(value("GIT_OPTIONAL_LOCKS").as_deref(), Some("0"));
        assert_eq!(value("GIT_TERMINAL_PROMPT").as_deref(), Some("0"));
        assert_eq!(value("GCM_INTERACTIVE").as_deref(), Some("Never"));
        assert_eq!(
            value("GIT_CONFIG_GLOBAL").as_deref(),
            Some(if cfg!(target_os = "windows") {
                "NUL"
            } else {
                "/dev/null"
            })
        );
    }

    #[test]
    fn config_free_git_environment_disables_repository_local_configuration() {
        let mut command = Command::new("git");
        command.env("GIT_CONFIG", null_git_config_path());
        let local = command
            .get_envs()
            .find(|(key, _)| *key == std::ffi::OsStr::new("GIT_CONFIG"))
            .and_then(|(_, value)| value)
            .map(|value| value.to_string_lossy().into_owned());

        assert_eq!(local.as_deref(), Some(null_git_config_path()));
    }

    #[test]
    fn config_free_git_child_cannot_observe_a_repository_local_sentinel() {
        let project = tempfile::tempdir().unwrap();
        let git = find_path_executable(&["git.exe", "git"]).unwrap();
        let init = ProcessSpec {
            executable: git.clone(),
            executable_sha256: Some(crate::security::sha256_file(&git).unwrap()),
            args: vec!["init".into()],
            cwd: Some(project.path().to_path_buf()),
            platform: Platform::current(),
            environment_names: vec![],
            timeout_seconds: 30,
            max_output_bytes: 1024 * 1024,
        };
        assert_eq!(
            init.run_git_read_only(std::slice::from_ref(&git))
                .unwrap()
                .status_code,
            Some(0)
        );
        fs::write(
            project.path().join(".git/config"),
            "[core]\nrepositoryformatversion = 0\n[hoi4setup]\nsentinel = visible-only-locally\n",
        )
        .unwrap();
        let probe = ProcessSpec {
            executable: git.clone(),
            executable_sha256: Some(crate::security::sha256_file(&git).unwrap()),
            args: vec!["config".into(), "--get".into(), "hoi4setup.sentinel".into()],
            cwd: Some(project.path().to_path_buf()),
            platform: Platform::current(),
            environment_names: vec![],
            timeout_seconds: 30,
            max_output_bytes: 1024 * 1024,
        };

        let output = probe.run_git_without_local_config(&[git]).unwrap();

        assert_ne!(output.status_code, Some(0));
        assert!(!output.stdout.contains("visible-only-locally"));
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn executable_identity_mismatch_is_rejected_before_spawn() {
        let executable = if cfg!(windows) {
            std::fs::canonicalize(std::env::var_os("ComSpec").unwrap()).unwrap()
        } else {
            std::fs::canonicalize("/bin/sh").unwrap()
        };
        let spec = ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some("0".repeat(64)),
            args: vec!["-c".into(), "exit 0".into()],
            cwd: None,
            platform: Platform::current(),
            environment_names: vec![],
            timeout_seconds: 5,
            max_output_bytes: 1024,
        };
        let error = spec
            .validate(std::slice::from_ref(&executable))
            .unwrap_err();
        assert!(error.to_string().contains("identity changed"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn unsigned_lookalike_cannot_self_authorize_as_a_reviewed_publisher() {
        let current_test_binary = std::env::current_exe().unwrap();
        let error = validate_executable_publisher(&current_test_binary, "OpenAI")
            .unwrap_err()
            .to_string();
        assert!(error.contains("signature") || error.contains("publisher"));
        // A failed check is never remembered: a second attempt fails again.
        assert!(validate_executable_publisher(&current_test_binary, "OpenAI").is_err());
        let sha256 = crate::security::sha256_file(&current_test_binary).unwrap();
        assert!(!VERIFIED_PUBLISHERS
            .get_or_init(Default::default)
            .lock()
            .unwrap()
            .contains(&(current_test_binary, sha256, "OpenAI".into())));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn a_verified_publisher_is_remembered_only_for_the_same_content() {
        let executable = std::fs::canonicalize(std::env::var_os("ComSpec").unwrap()).unwrap();
        validate_executable_publisher(&executable, "Microsoft Windows").unwrap();
        let sha256 = crate::security::sha256_file(&executable).unwrap();
        let key = (executable.clone(), sha256, "Microsoft Windows".to_owned());
        assert!(VERIFIED_PUBLISHERS
            .get_or_init(Default::default)
            .lock()
            .unwrap()
            .contains(&key));
        validate_executable_publisher(&executable, "Microsoft Windows").unwrap();
        // A different publisher name for the same bytes is checked afresh.
        assert!(validate_executable_publisher(&executable, "OpenAI").is_err());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn approved_process_receives_only_the_scoped_meshy_environment() {
        let store = MemoryCredentialStore::default();
        let reference = save_meshy_key(&store, "mesh_key_process_test").unwrap();
        let environment =
            ScopedSecretEnvironment::from_credential(&store, &reference, "MESHY_API_KEY").unwrap();
        let executable = std::fs::canonicalize(std::env::var_os("ComSpec").unwrap()).unwrap();
        let spec = ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some(crate::security::sha256_file(&executable).unwrap()),
            args: vec!["/D".into(), "/C".into(), "echo %MESHY_API_KEY%".into()],
            cwd: None,
            platform: Platform::current(),
            environment_names: vec!["MESHY_API_KEY".into()],
            timeout_seconds: 5,
            max_output_bytes: 4096,
        };
        let result = spec.run(&[executable], Some(&environment)).unwrap();
        assert_eq!(result.status_code, Some(0));
        assert!(result.stdout.contains("[REDACTED]"));
        assert!(!result.stdout.contains("mesh_key_process_test"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn closing_the_job_object_terminates_a_reviewed_child() {
        let executable = std::fs::canonicalize(std::env::var_os("ComSpec").unwrap()).unwrap();
        let mut command = Command::new(executable);
        command
            .args(["/D", "/C", "ping 127.0.0.1 -n 60 >NUL"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        configure_child_no_console_window(&mut command);
        let mut child = command.spawn().unwrap();
        let containment = ChildProcessContainment::attach(&child).unwrap();

        drop(containment);

        let stopped = (0..100).any(|_| match child.try_wait() {
            Ok(Some(_)) => true,
            Ok(None) => {
                std::thread::sleep(Duration::from_millis(10));
                false
            }
            Err(_) => false,
        });
        if !stopped {
            let _ = child.kill();
            let _ = child.wait();
        }
        assert!(stopped, "the Job Object left the reviewed child running");
    }

    #[cfg(unix)]
    #[test]
    fn approved_process_receives_only_the_scoped_meshy_environment() {
        let store = MemoryCredentialStore::default();
        let reference = save_meshy_key(&store, "mesh_key_process_test").unwrap();
        let environment =
            ScopedSecretEnvironment::from_credential(&store, &reference, "MESHY_API_KEY").unwrap();
        let executable = std::fs::canonicalize("/bin/sh").unwrap();
        let spec = ProcessSpec {
            executable: executable.clone(),
            executable_sha256: Some(crate::security::sha256_file(&executable).unwrap()),
            args: vec!["-c".into(), "printf '%s' \"$MESHY_API_KEY\"".into()],
            cwd: None,
            platform: Platform::current(),
            environment_names: vec!["MESHY_API_KEY".into()],
            timeout_seconds: 5,
            max_output_bytes: 4096,
        };
        let result = spec.run(&[executable], Some(&environment)).unwrap();
        assert_eq!(result.status_code, Some(0));
        assert_eq!(result.stdout, "[REDACTED]");
        assert!(!result.stdout.contains("mesh_key_process_test"));
    }

    #[cfg(unix)]
    #[test]
    fn supervised_process_group_termination_reaches_descendants() {
        let directory = tempfile::tempdir().unwrap();
        let pid_file = directory.path().join("descendant.pid");
        let mut command = Command::new("/bin/sh");
        command
            .arg("-c")
            .arg("sleep 60 & printf '%s' \"$!\" > \"$1\"; wait")
            .arg("hoi4-mod-setup-process-test")
            .arg(&pid_file)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        configure_child_process_group(&mut command);
        let mut child = command.spawn().unwrap();
        let process_group = -(child.id() as i32);

        let descendant = (0..100)
            .find_map(|_| {
                let parsed = std::fs::read_to_string(&pid_file)
                    .ok()
                    .and_then(|value| value.trim().parse::<i32>().ok());
                if parsed.is_none() {
                    std::thread::sleep(Duration::from_millis(10));
                }
                parsed
            })
            .expect("shell should record its descendant PID");
        assert_eq!(unsafe { libc::kill(descendant, 0) }, 0);

        terminate_process_tree(&mut child);
        let _ = child.wait();
        let group_gone = (0..100).any(|_| {
            let result = unsafe { libc::kill(process_group, 0) };
            if result == -1 && std::io::Error::last_os_error().raw_os_error() == Some(libc::ESRCH) {
                true
            } else {
                std::thread::sleep(Duration::from_millis(10));
                false
            }
        });
        assert!(
            group_gone,
            "terminated process group still has live members"
        );
    }

    /// Sign-in links of the real length and shape: query strings with `=`,
    /// `&`, `%` and `,`, and longer than Explorer's 260 characters.
    fn sign_in_links() -> Vec<String> {
        vec![
            format!(
                "https://accounts.google.com/o/oauth2/v2/auth?access_type=offline&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcloud-platform%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email%20https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.profile&state={}&response_type=code&client_id=681255809395-example.apps.googleusercontent.com&redirect_uri=http%3A%2F%2F127.0.0.1%3A50111%2Foauth2callback",
                "a".repeat(64)
            ),
            format!(
                "https://auth.openai.com/oauth/authorize?response_type=code&client_id=app_example&redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback&scope=openid%20profile%20email%20offline_access&code_challenge={}&code_challenge_method=S256&id_token_add_organizations=true&codex_cli_simplified_flow=true&state={}&originator=codex_cli_rs",
                "b".repeat(43),
                "c".repeat(43)
            ),
            format!(
                "https://auth.x.ai/oauth2/authorize?client_id=c&redirect_uri=http%3A%2F%2F127.0.0.1%3A56121%2Fcallback&scope=openid,profile&state={}",
                "d".repeat(64)
            ),
            "https://openrouter.ai/auth?callback_url=http://localhost:3000/callback&code_challenge=abc&code_challenge_method=S256".into(),
        ]
    }

    #[test]
    fn windows_opens_every_sign_in_link_with_the_url_protocol_handler_and_the_link_whole() {
        for link in sign_in_links() {
            let opener = opener_arguments_for(true, &link).unwrap();
            assert_eq!(opener.args, vec![WINDOWS_URL_HANDLER.to_string()]);
            // The link is the handler's verbatim rest of the command line:
            // never split at `=`, `&` or `,`, never quoted, never cut short.
            assert_eq!(opener.verbatim.as_deref(), Some(link.as_str()));
            assert!(!opener
                .args
                .iter()
                .any(|arg| arg.to_ascii_lowercase().contains("explorer")));
        }
        assert!(sign_in_links()[0].len() > 260 && sign_in_links()[1].len() > 260);
    }

    #[test]
    fn macos_and_linux_give_the_link_to_the_opener_as_its_one_argument() {
        for link in sign_in_links() {
            let opener = opener_arguments_for(false, &link).unwrap();
            assert_eq!(opener.args, vec![link.clone()]);
            assert_eq!(opener.verbatim, None);
        }
    }

    #[test]
    fn the_opener_never_gets_an_empty_option_shaped_or_foreign_target() {
        for target in [
            "",
            " ",
            "\t",
            " https://accounts.google.com/",
            "https://accounts.google.com/ ",
            "https://accounts.google.com/a b",
            "https://accounts.google.com/\nx",
            "https://accounts.google.com/\"x",
            "https://",
            "-https://accounts.google.com/",
            "--help",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/cmd.exe",
            "ms-settings:",
            "relative\\folder\\page.html",
            "page.html",
            r"\\?\C:\page.html",
        ] {
            assert!(
                opener_arguments_for(true, target).is_err(),
                "accepted {target:?} on Windows"
            );
            assert!(
                opener_arguments_for(false, target).is_err(),
                "accepted {target:?} on macOS or Linux"
            );
        }
        assert!(
            opener_arguments_for(true, &format!("https://example.com/{}", "a".repeat(9000)))
                .is_err()
        );
    }

    #[test]
    fn the_system_opener_is_never_explorer_and_every_caller_uses_the_one_opener() {
        let source = include_str!("process.rs");
        let start = source.find("pub fn system_browser_executable()").unwrap();
        let body = &source[start..start + source[start..].find("\n}\n").unwrap()];
        assert!(body.contains("rundll32.exe"));
        assert!(!body
            .to_ascii_lowercase()
            .contains(concat!("explorer", ".exe")));
        // The app's other openers go through open_in_system_browser, which
        // checks the target and passes it to the handler verbatim.
        for (name, caller) in [
            ("commands.rs", include_str!("commands.rs")),
            ("account_cli.rs", include_str!("account_cli.rs")),
        ] {
            assert!(
                !caller.contains(concat!("system_browser", "_executable()")),
                "{name} starts the system opener itself"
            );
            assert!(
                caller.contains("crate::process::open_in_system_browser("),
                "{name}"
            );
        }
    }

    #[test]
    fn a_local_page_with_spaces_reaches_the_windows_handler_unquoted() {
        let page = r"C:\Users\Someone\My Mods\.hoi4-agent\previews\index.html";
        let opener = opener_arguments_for(true, page).unwrap();
        assert_eq!(opener.verbatim.as_deref(), Some(page));
        let share = r"\\server\share\My Mods\index.html";
        assert_eq!(
            opener_arguments_for(true, share)
                .unwrap()
                .verbatim
                .as_deref(),
            Some(share)
        );
        #[cfg(not(windows))]
        assert_eq!(
            opener_arguments_for(false, "/home/someone/My Mods/index.html")
                .unwrap()
                .args,
            vec!["/home/someone/My Mods/index.html".to_string()]
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn the_windows_opener_is_rundll32_from_system32_and_never_explorer() {
        let opener = system_browser_executable().expect("rundll32.exe is part of Windows");
        let name = opener
            .file_name()
            .unwrap()
            .to_string_lossy()
            .to_ascii_lowercase();
        assert_eq!(name, "rundll32.exe");
        let folder = opener
            .parent()
            .unwrap()
            .file_name()
            .unwrap()
            .to_string_lossy()
            .to_ascii_lowercase();
        assert_eq!(folder, "system32");
    }

    /// Run by the account sign-in probe workflow on a disposable Windows
    /// runner, which then checks from the Security log that rundll32.exe got
    /// this link and a browser was started with it. It is the link the Codex
    /// sign-in hands to the opener from the app itself, in shape and length.
    #[cfg(target_os = "windows")]
    #[test]
    #[ignore = "starts the default browser; run by the account sign-in probe workflow"]
    fn windows_opener_hands_a_long_sign_in_link_to_the_browser() {
        let link = &sign_in_links()[1];
        assert!(link.starts_with("https://auth.openai.com/") && link.len() > 260);
        open_in_system_browser(link).expect("the opener starts");
        // Let the browser start before the script reads the Security log.
        std::thread::sleep(Duration::from_secs(8));
        eprintln!("OPENED {} characters", link.len());
    }
}
