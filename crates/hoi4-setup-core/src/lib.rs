//! Portable setup core shared by the HOI4 Agentic Setup desktop app and its web
//! edition (`docs/38_web_edition_and_improvement_plan.md`).
//!
//! Code here builds for native targets and for `wasm32-unknown-unknown`. It
//! never touches the filesystem, processes, the network, the OS clock, or OS
//! randomness directly; hosts supply those through the traits in [`adapters`].

pub mod adapt;
pub mod adapters;
pub mod agent_settings;
pub mod analysis;
pub mod coding_environment;
pub mod context;
pub mod description;
pub mod descriptors;
pub mod error;
pub mod export;
pub mod free_assistant;
pub mod image_backends;
pub mod image_generation;
#[cfg(test)]
mod image_generation_tests;
pub mod live_testing;
pub mod manifest;
pub mod mcp_target;
pub mod memory_fs;
pub mod merge;
pub mod models;
pub mod native_mcp;
pub mod portrait;
pub mod profile;
pub mod project_files;
pub mod proposals;
pub mod release_binary;
pub mod renamed_owner;
pub mod schemas;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
pub mod text;
pub mod tripo_mcp;
pub mod zip;

pub use error::AppError;
