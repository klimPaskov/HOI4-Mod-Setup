//! Platform-neutral domain core for HOI4 Agentic Setup.
//!
//! The React surface is intentionally a client of these types and commands.
//! It never receives filesystem or credential authority directly.

pub mod accelerator;
pub mod account_cli;
pub mod agent_launch;
pub mod agent_setup;
pub mod ai;
pub mod claude_code;
pub mod client_detection;
pub mod codex;
pub mod extender;
pub mod game_files;
pub mod known_projects;
pub use hoi4_setup_core::coding_environment;
pub mod context;
pub mod credentials;
pub mod descriptors;
pub mod flatten;
pub mod git;
mod git_index;
pub mod imagegen;
pub mod imagegen_actions;
pub mod imagegen_comfy;
#[cfg(test)]
mod imagegen_tests;
#[cfg(any(target_os = "linux", test))]
mod linux_trust;
pub mod local_source;
pub mod mcp;
pub mod openrouter;
pub use hoi4_setup_core::merge;
pub mod meshy;
pub mod migrations;
pub use hoi4_setup_core::models;
pub use hoi4_setup_core::native_mcp;
pub mod paths;
pub mod portraits;
pub mod preview_gallery;
pub mod process;
mod project_profile;
pub(crate) mod pty;
pub mod python_lookup;
pub mod readiness;
pub mod release_install;
mod safe_fs;
pub mod scanner;
pub use hoi4_setup_core::schemas;
pub mod security;
pub mod service;
pub mod social_signin;
pub mod source;
pub mod system_tools;
pub mod transaction;
pub mod tripo_check;
pub mod usage_data;

pub use models::*;

pub use hoi4_setup_core::AppError;

#[cfg(feature = "desktop")]
pub fn run_desktop() {
    commands::run();
}

#[cfg(feature = "desktop")]
mod account_session;
#[cfg(feature = "desktop")]
mod commands;
#[cfg(feature = "desktop")]
mod usage_commands;

pub use hoi4_setup_core::live_testing;
