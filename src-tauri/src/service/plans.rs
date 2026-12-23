//! Prepared installation plans and the conflict decisions made on them.
//!
//! These types and functions hold no process-global state. The desktop
//! commands keep their plans in one process-wide map and the service facade
//! keeps them per session, but both call the same functions here, so a
//! conflict decision means the same thing on either path.

use crate::merge::{
    structured_json_merge, structured_toml_merge, three_way_merge, validate_merged_result, FileKind,
};
use crate::models::*;
use crate::security::{safe_join, sha256_bytes, sha256_file, validate_external_destination};
use crate::AppError;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub(crate) struct PreparedPlan {
    pub(crate) plan: InstallationPlan,
    pub(crate) prepared_files: Vec<crate::models::PreparedFile>,
    pub(crate) merge_contexts: HashMap<String, MergeContext>,
    pub(crate) canonical_root: PathBuf,
    pub(crate) approved: bool,
}

/// The three versions of a file that a merge decision combines.
#[derive(Clone)]
pub struct MergeContext {
    pub kind: FileKind,
    pub base: Vec<u8>,
    pub local: Vec<u8>,
    pub incoming: Vec<u8>,
}

pub(crate) fn merge_bytes(context: &MergeContext, path: &str) -> Result<Vec<u8>, AppError> {
    let base = std::str::from_utf8(&context.base)
        .map_err(|error| AppError::Merge(format!("base is not UTF-8: {error}")))?;
    let local = std::str::from_utf8(&context.local)
        .map_err(|error| AppError::Merge(format!("local is not UTF-8: {error}")))?;
    let incoming = std::str::from_utf8(&context.incoming)
        .map_err(|error| AppError::Merge(format!("incoming is not UTF-8: {error}")))?;
    let merged = match context.kind {
        FileKind::Text => three_way_merge(base, local, incoming)?,
        FileKind::Toml => structured_toml_merge(base, local, incoming)?,
        FileKind::Json => structured_json_merge(base, local, incoming)?,
        FileKind::Binary | FileKind::Symlink | FileKind::Directory => {
            return Err(AppError::Merge(format!(
                "text merge is not valid for {path}"
            )))
        }
    };
    let bytes = merged.into_bytes();
    validate_merged_result(context.kind, path, &bytes)?;
    Ok(bytes)
}

/// What an update does with a project instruction file whose installed bytes
/// are an adaptation of the source (ownership "merged").
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum MergedUpdate {
    /// The file holds exactly what the old source adapted to: take the new one.
    Replace,
    /// The file differs from the old adaptation only where the new source is
    /// unchanged, so both sets of changes apply without a decision.
    Merged(Vec<u8>),
    /// The user edited the file, or the changes overlap: show it for review.
    NeedsReview,
}

/// Decide an update of a merged instruction file from three byte strings:
/// `base` is the old source adapted for this project (rebuilt from the exact
/// revision the lock recorded), `local` is the file now, `incoming` is the new
/// source adapted the same way. A file the user has edited since the last
/// install (`local_modified`) is never changed without review.
#[cfg(test)]
pub(crate) fn reconcile_merged_update(
    base: &[u8],
    local: &[u8],
    incoming: &[u8],
    local_modified: bool,
) -> MergedUpdate {
    reconcile_merged_update_for_kind(FileKind::Text, base, local, incoming, local_modified)
}

/// The same decision for any text-like kind. A TOML or JSON client file (the
/// Codex `config.toml`, `.mcp.json`) that the package's own setup command
/// regenerated after the install is not an edit by the user: the lock records
/// its new hash, so `local_modified` is false. When the new source adapts to the
/// same bytes as the old one, the file is left exactly as it is.
pub(crate) fn reconcile_merged_update_for_kind(
    kind: FileKind,
    base: &[u8],
    local: &[u8],
    incoming: &[u8],
    local_modified: bool,
) -> MergedUpdate {
    if local == base {
        return MergedUpdate::Replace;
    }
    if local_modified {
        return MergedUpdate::NeedsReview;
    }
    if incoming == base {
        // Nothing new from the source: keep the file untouched, byte for byte,
        // instead of re-serializing it through a structured merge.
        return MergedUpdate::Merged(local.to_vec());
    }
    let (Ok(base), Ok(local), Ok(incoming)) = (
        std::str::from_utf8(base),
        std::str::from_utf8(local),
        std::str::from_utf8(incoming),
    ) else {
        return MergedUpdate::NeedsReview;
    };
    let merged = match kind {
        FileKind::Text => three_way_merge(base, local, incoming),
        FileKind::Toml => structured_toml_merge(base, local, incoming),
        FileKind::Json => structured_json_merge(base, local, incoming),
        FileKind::Binary | FileKind::Symlink | FileKind::Directory => {
            return MergedUpdate::NeedsReview
        }
    };
    match merged {
        Ok(merged) => MergedUpdate::Merged(merged.into_bytes()),
        Err(_) => MergedUpdate::NeedsReview,
    }
}

/// The HOI4 Agent Tools entry of a client MCP file is Setup's own: it names
/// the launch this Setup computes for this computer. A merge keeps local
/// values, and its base is the old source adapted with today's launch, so a
/// launch an earlier release wrote (0.9.8 named npm's `hoi4-agent-tools.cmd`
/// wrapper on Windows, 1.0.0 names `node.exe` and the entry script) reads as
/// a user edit and would be kept. Readiness then refuses the registration.
/// This carries the incoming launch into the merged file. Every other entry
/// and value stays as merged. A file the incoming bytes do not register the
/// tools in, or that cannot be read, is returned unchanged.
pub(crate) fn carry_setup_mcp_launch(
    destination: &str,
    merged: Vec<u8>,
    incoming: &[u8],
) -> Vec<u8> {
    let Some((_, route)) = crate::coding_environment::mcp_route_for_path(destination) else {
        return merged;
    };
    let Ok(Some(launch)) = crate::native_mcp::registration(route.format, incoming) else {
        return merged;
    };
    match crate::native_mcp::registration(route.format, &merged) {
        Ok(Some(current)) if current != launch => {
            crate::native_mcp::retarget(route.format, &merged, Some(&launch)).unwrap_or(merged)
        }
        _ => merged,
    }
}

/// The picture tool entries of a client MCP file are Setup's own too, and
/// their command names the installed version. The base of an update is the old
/// source adapted with today's manifest, so it already names the new version,
/// and the entry the file holds would read as a user edit and be kept while
/// the program it starts is removed. This puts the entries the file holds into
/// the base, so the merge takes today's. The entry of HOI4 Live Tools counts
/// too while it has no environment: Setup wrote it before it switched the test
/// mode on. A file that cannot be read, or whose entries already match, leaves
/// the base unchanged.
pub(crate) fn installed_image_routes_in_base(
    destination: &str,
    base: Vec<u8>,
    local: &[u8],
    managed: &std::collections::HashSet<String>,
) -> Vec<u8> {
    let Some((_, route)) = crate::coding_environment::mcp_route_for_path(destination) else {
        return base;
    };
    let key = route.format.servers_key();
    if route.format.is_toml() {
        let read = |bytes: &[u8]| {
            std::str::from_utf8(bytes)
                .ok()
                .and_then(|text| toml::from_str::<toml::Table>(text).ok())
        };
        let (Some(mut table), Some(local)) = (read(&base), read(local)) else {
            return base;
        };
        let held = local.get(key).and_then(toml::Value::as_table);
        let before = table.clone();
        if let Some(servers) = table
            .entry(key)
            .or_insert_with(|| toml::Value::Table(toml::Table::new()))
            .as_table_mut()
        {
            servers.retain(|id, _| !managed.contains(id));
            for (id, entry) in held.into_iter().flatten() {
                if managed.contains(id) || (id == "hoi4-live" && entry.get("env").is_none()) {
                    servers.insert(id.clone(), entry.clone());
                }
            }
        }
        if table == before {
            return base;
        }
        return toml::to_string_pretty(&table).map_or(base, String::into_bytes);
    }
    let read = |bytes: &[u8]| crate::native_mcp::parse_json_lenient(bytes).ok();
    let (Some(mut value), Some(local)) = (read(&base), read(local)) else {
        return base;
    };
    let before = value.clone();
    let held = local.get(key).and_then(serde_json::Value::as_object);
    if let Some(servers) = value
        .as_object_mut()
        .map(|root| root.entry(key).or_insert_with(|| serde_json::json!({})))
        .and_then(serde_json::Value::as_object_mut)
    {
        servers.retain(|id, _| !managed.contains(id));
        for (id, entry) in held.into_iter().flatten() {
            let without_environment =
                entry.get("env").is_none() && entry.get("environment").is_none();
            if managed.contains(id) || (id == "hoi4-live" && without_environment) {
                servers.insert(id.clone(), entry.clone());
            }
        }
    }
    if value == before {
        return base;
    }
    serde_json::to_vec_pretty(&value).unwrap_or(base)
}

/// The descriptor, thumbnail and README an existing mod already has are the
/// mod's own files, not setup output. A valid one is kept by default so the
/// first import of a real mod does not ask the user to compare their own
/// descriptor with a generated one. An invalid file, or a thumbnail the user
/// chose in the app, still goes through the normal conflict review.
pub(crate) fn existing_project_file_is_kept_by_default(
    component_id: &str,
    path: &Path,
    thumbnail_chosen_by_user: bool,
) -> bool {
    let Ok(bytes) = std::fs::read(path) else {
        return false;
    };
    match component_id {
        "project.descriptor" => crate::descriptors::parse_descriptor(&bytes)
            .ok()
            .is_some_and(|descriptor| {
                descriptor
                    .fields
                    .get("name")
                    .is_some_and(|name| !name.trim().is_empty())
            }),
        "project.thumbnail" => {
            !thumbnail_chosen_by_user && crate::descriptors::validate_thumbnail_png(&bytes).is_ok()
        }
        "project.readme" => !bytes.is_empty(),
        _ => false,
    }
}

pub(crate) fn renamed_destination(
    root: &Path,
    original: &str,
    external: bool,
) -> Result<String, AppError> {
    let original_path = if external {
        validate_external_destination(original)?
    } else {
        safe_join(root, original)?
    };
    let parent = original_path
        .parent()
        .ok_or_else(|| AppError::Transaction("cannot create a renamed destination".into()))?;
    let stem = original_path
        .file_stem()
        .and_then(|value| value.to_str())
        .ok_or_else(|| AppError::Transaction("destination filename is not Unicode".into()))?;
    let extension = original_path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{value}"))
        .unwrap_or_default();
    for index in 0..1000 {
        let suffix = if index == 0 {
            ".incoming".to_string()
        } else {
            format!(".incoming-{index}")
        };
        let candidate = parent.join(format!("{stem}{suffix}{extension}"));
        if !candidate.exists() {
            return if external {
                Ok(
                    validate_external_destination(&candidate.display().to_string())?
                        .display()
                        .to_string(),
                )
            } else {
                let relative = candidate.strip_prefix(root).map_err(|_| {
                    AppError::PathSecurity("renamed destination escaped root".into())
                })?;
                Ok(relative.to_string_lossy().replace('\\', "/"))
            };
        }
    }
    Err(AppError::Transaction(
        "could not find an unused renamed destination".into(),
    ))
}

pub(crate) fn is_flattened_destination(path: &str) -> bool {
    path.replace('\\', "/")
        .starts_with(&format!("{}/", crate::flatten::FLAT_DESTINATION_ROOT))
}

pub(crate) fn is_flattened_source_path(path: Option<&str>) -> bool {
    path.is_some_and(|value| {
        value.replace('\\', "/").starts_with(&format!(
            "generated:{}/",
            crate::flatten::FLAT_DESTINATION_ROOT
        ))
    })
}

pub(crate) fn flatten_operation_uses_incoming(operation: &PlanOperation) -> bool {
    if matches!(
        operation.resolution.as_deref(),
        Some(
            "review_required"
                | "reverse_merge_required"
                | "user_owned_review"
                | "keep_user_modification"
                | "keep_reviewed_edit"
                | "obsolete_review"
        )
    ) {
        return false;
    }
    !(matches!(
        (operation.action, operation.resolution.as_deref()),
        (OperationAction::Skip, Some("keep" | "skip"))
    ) || (operation.local_state == LocalState::Modified && operation.resolution.is_none()))
}

pub(crate) fn accepted_flatten_prepared_files(
    prepared_files: &[PreparedFile],
    operations: &[PlanOperation],
    project_root: &Path,
) -> Result<Vec<PreparedFile>, AppError> {
    let mut accepted = Vec::new();
    for file in prepared_files {
        let operation = operations
            .iter()
            .find(|operation| operation.id == file.operation_id);
        if operation.is_none_or(flatten_operation_uses_incoming) {
            accepted.push(file.clone());
            continue;
        }
        let Some(operation) = operation else {
            continue;
        };
        let kept_local = matches!(
            operation.resolution.as_deref(),
            Some("keep" | "keep_user_modification" | "keep_reviewed_edit")
        );
        let normalized_destination = file.destination.replace('\\', "/");
        let eligible = crate::flatten::FLATTEN_SOURCE_PREFIXES
            .iter()
            .any(|prefix| normalized_destination.starts_with(prefix));
        if kept_local && eligible {
            let bytes = crate::flatten::read_regular_file_no_follow_under_root(
                project_root,
                &file.destination,
            )?;
            accepted.push(PreparedFile {
                operation_id: file.operation_id.clone(),
                destination: file.destination.clone(),
                expected_sha256: sha256_bytes(&bytes),
                bytes,
            });
        }
    }
    Ok(accepted)
}

#[derive(Clone)]
struct FlattenedDecision {
    source_sha256: Option<String>,
    action: OperationAction,
    resolution: String,
    local_sha256: Option<String>,
    local_state: LocalState,
    destination: String,
}

pub(crate) fn refresh_flattened_outputs(prepared_plan: &mut PreparedPlan) -> Result<(), AppError> {
    if !prepared_plan.plan.flatten_chat_sources {
        return Ok(());
    }
    let previous_decisions = prepared_plan
        .plan
        .operations
        .iter()
        .filter(|operation| {
            is_flattened_destination(&operation.destination)
                || is_flattened_source_path(operation.source_path.as_deref())
        })
        .filter_map(|operation| {
            operation.resolution.clone().map(|resolution| {
                (
                    operation.source_path.clone().unwrap_or_else(|| {
                        format!("generated:{}", operation.destination.replace('\\', "/"))
                    }),
                    FlattenedDecision {
                        source_sha256: operation.source_sha256.clone(),
                        action: operation.action,
                        resolution,
                        local_sha256: operation.local_sha256.clone(),
                        local_state: operation.local_state,
                        destination: operation.destination.clone(),
                    },
                )
            })
        })
        .collect::<BTreeMap<_, _>>();
    prepared_plan
        .plan
        .generated_artifacts
        .retain(|artifact| !is_flattened_destination(&artifact.destination));
    prepared_plan
        .plan
        .operations
        .retain(|operation| !is_flattened_destination(&operation.destination));
    prepared_plan
        .plan
        .conflicts
        .retain(|conflict| !is_flattened_destination(&conflict.path));
    prepared_plan
        .prepared_files
        .retain(|file| !is_flattened_destination(&file.destination));

    let flatten_prepared = accepted_flatten_prepared_files(
        &prepared_plan.prepared_files,
        &prepared_plan.plan.operations,
        &prepared_plan.canonical_root,
    )?;
    let accepted_generated = prepared_plan
        .plan
        .generated_artifacts
        .iter()
        .filter(|artifact| {
            let source_path = format!("generated:{}", artifact.destination);
            prepared_plan
                .plan
                .operations
                .iter()
                .find(|operation| operation.source_path.as_deref() == Some(source_path.as_str()))
                .is_none_or(|operation| {
                    operation.destination == artifact.destination
                        && flatten_operation_uses_incoming(operation)
                })
        })
        .cloned()
        .collect::<Vec<_>>();
    let flattened = crate::flatten::build_artifacts(
        &flatten_prepared,
        &accepted_generated,
        &prepared_plan.canonical_root,
    )?;
    let operation_offset = prepared_plan.plan.operations.len();
    for (index, artifact) in flattened.iter().enumerate() {
        let destination_path = safe_join(&prepared_plan.canonical_root, &artifact.destination)?;
        let local_sha = if destination_path.is_file() {
            Some(sha256_file(&destination_path)?)
        } else {
            None
        };
        let local_state = match local_sha.as_deref() {
            None => LocalState::Absent,
            Some(hash) if hash == artifact.expected_sha256 => LocalState::Unmodified,
            Some(_) => LocalState::Modified,
        };
        let action = if local_state == LocalState::Absent {
            OperationAction::Generate
        } else {
            OperationAction::Skip
        };
        let operation_id = format!("generated-flat-{operation_offset:05}-{index:05}");
        if local_state == LocalState::Modified {
            prepared_plan.plan.conflicts.push(PlanConflict {
                id: format!("conflict.{operation_id}"),
                path: artifact.destination.clone(),
                options: vec![
                    "keep".into(),
                    "replace".into(),
                    "rename".into(),
                    "skip".into(),
                ],
                selected: None,
                apply_to_identical: false,
            });
        }
        prepared_plan
            .plan
            .generated_artifacts
            .push(artifact.clone());
        prepared_plan.plan.operations.push(PlanOperation {
            id: operation_id.clone(),
            component_id: artifact.component_id.clone(),
            ownership: Some(Ownership::Generated),
            location_scope: Some("project".into()),
            action,
            source_path: Some(format!("generated:{}", artifact.destination)),
            destination: artifact.destination.clone(),
            source_sha256: Some(artifact.expected_sha256.clone()),
            source_size: Some(
                artifact
                    .bytes
                    .as_ref()
                    .map_or(artifact.content.len(), Vec::len) as u64,
            ),
            platform: Some(ManifestPlatform::All),
            executable: false,
            result_sha256: (action != OperationAction::Skip)
                .then_some(artifact.expected_sha256.clone()),
            base_sha256: None,
            local_sha256: local_sha,
            local_state,
            resolution: None,
            external: false,
            rollback: if local_state == LocalState::Absent {
                RollbackAction::RemoveCreated
            } else {
                RollbackAction::RestoreBackup
            },
            external_parent_identity: None,
        });
        prepared_plan.prepared_files.push(PreparedFile {
            operation_id,
            destination: artifact.destination.clone(),
            bytes: artifact
                .bytes
                .clone()
                .unwrap_or_else(|| artifact.content.as_bytes().to_vec()),
            expected_sha256: artifact.expected_sha256.clone(),
        });
    }

    for operation in prepared_plan
        .plan
        .operations
        .iter_mut()
        .filter(|operation| is_flattened_destination(&operation.destination))
    {
        let Some(source_path) = operation.source_path.as_deref() else {
            continue;
        };
        let Some(previous) = previous_decisions.get(source_path) else {
            continue;
        };
        if previous.source_sha256.as_deref() != operation.source_sha256.as_deref()
            || previous.resolution == "merge"
        {
            continue;
        }

        let same_local_state = previous.local_state == operation.local_state
            && previous.local_sha256.as_deref() == operation.local_sha256.as_deref();
        let preserve_rename = previous.resolution == "rename"
            && is_flattened_destination(&previous.destination)
            && previous.destination != operation.destination
            && safe_join(&prepared_plan.canonical_root, &previous.destination)
                .is_ok_and(|path| !path.exists());
        if previous.resolution != "rename" && !same_local_state {
            continue;
        }
        if previous.resolution == "rename" && !preserve_rename {
            continue;
        }

        operation.resolution = Some(previous.resolution.clone());
        match previous.resolution.as_str() {
            "keep" | "skip" => {
                operation.action = OperationAction::Skip;
                operation.result_sha256 = None;
                prepared_plan
                    .prepared_files
                    .retain(|file| file.operation_id != operation.id);
            }
            "replace" => {
                operation.action = previous.action;
                operation.result_sha256 = operation.source_sha256.clone();
            }
            "rename" if preserve_rename => {
                let destination = previous.destination.clone();
                operation.action = OperationAction::Rename;
                operation.destination = destination.clone();
                operation.local_sha256 = None;
                operation.local_state = LocalState::Absent;
                operation.result_sha256 = operation.source_sha256.clone();
                operation.rollback = RollbackAction::RemoveCreated;
                if let Some(file) = prepared_plan
                    .prepared_files
                    .iter_mut()
                    .find(|file| file.operation_id == operation.id)
                {
                    file.destination = destination;
                }
            }
            _ => continue,
        }
        if let Some(conflict) = prepared_plan
            .plan
            .conflicts
            .iter_mut()
            .find(|conflict| conflict.path == source_path.trim_start_matches("generated:"))
        {
            conflict.selected = Some(previous.resolution.clone());
        }
    }
    Ok(())
}

/// Store a plan the builder returned, after deriving the flattened view from
/// the currently accepted source set. An unresolved modified AGENTS, skill or
/// subagent file must never leak incoming bytes into the Chat export merely
/// because the reviewer has not opened the conflict screen yet.
pub(crate) fn store_prepared_plan_in(
    plans: &mut HashMap<Uuid, PreparedPlan>,
    plan: InstallationPlan,
    prepared_files: Vec<crate::models::PreparedFile>,
    merge_contexts: HashMap<String, MergeContext>,
    canonical_root: PathBuf,
) -> Result<InstallationPlan, AppError> {
    let id = plan.plan_id;
    let mut prepared_plan = PreparedPlan {
        plan,
        prepared_files,
        merge_contexts,
        canonical_root,
        approved: false,
    };
    refresh_flattened_outputs(&mut prepared_plan)?;
    let plan = prepared_plan.plan.clone();
    plans.insert(id, prepared_plan);
    Ok(plan)
}

/// Mark the reviewed plan approved. The final dry-run approval is also the
/// explicit approval for a configured local remote. It does not approve
/// repository creation or pushing: those actions are not part of the
/// transaction and remain separately gated by the Git plan's `push_approved`.
pub(crate) fn approve_prepared_plan(prepared: &mut PreparedPlan) {
    prepared.approved = true;
    prepared.plan.approvals.dry_run_reviewed = true;
    prepared.plan.approvals.external_actions_reviewed = true;
    prepared.plan.approvals.git_remote_approved = true;
}

/// Apply one conflict decision to a prepared plan and return the updated
/// plan. The decision is validated against the options the plan offered.
pub(crate) fn resolve_conflict(
    prepared: &mut PreparedPlan,
    path: &str,
    choice: &str,
) -> Result<InstallationPlan, String> {
    let path = path.to_string();
    let choice = choice.to_string();
    let conflict_index = prepared
        .plan
        .conflicts
        .iter()
        .position(|conflict| conflict.path == path)
        .ok_or_else(|| "installation conflict is not present in the core plan".to_string())?;
    {
        let conflict = &mut prepared.plan.conflicts[conflict_index];
        if !conflict.options.iter().any(|option| option == &choice) {
            return Err("invalid installation conflict choice".into());
        }
        conflict.selected = Some(choice.clone());
    }
    let operation_index = prepared
        .plan
        .operations
        .iter()
        .position(|operation| operation.destination == path)
        .ok_or_else(|| "installation conflict has no bound operation".to_string())?;
    let operation_id = prepared.plan.operations[operation_index].id.clone();
    match choice.as_str() {
        "keep" | "skip" => {
            let operation = &mut prepared.plan.operations[operation_index];
            operation.resolution = Some(choice.clone());
            operation.action = OperationAction::Skip;
            operation.result_sha256 = None;
            prepared
                .prepared_files
                .retain(|file| file.operation_id != operation_id);
        }
        "merge" => {
            let merged = prepared
                .merge_contexts
                .get(&operation_id)
                .ok_or_else(|| "a verified merge base is unavailable".to_string())
                .and_then(|context| {
                    merge_bytes(context, &path).map_err(|error| error.to_string())
                })?;
            let result_sha256 = sha256_bytes(&merged);
            let destination = {
                let operation = &mut prepared.plan.operations[operation_index];
                operation.resolution = Some(choice.clone());
                operation.action = OperationAction::Merge;
                operation.result_sha256 = Some(result_sha256.clone());
                operation.destination.clone()
            };
            if let Some(file) = prepared
                .prepared_files
                .iter_mut()
                .find(|file| file.operation_id == operation_id)
            {
                file.destination = destination;
                file.bytes = merged;
                file.expected_sha256 = result_sha256;
            } else {
                return Err("merge operation has no prepared incoming bytes".into());
            }
        }
        "rename" => {
            let external = prepared.plan.operations[operation_index].external;
            let original = prepared.plan.operations[operation_index]
                .destination
                .clone();
            let destination = renamed_destination(&prepared.canonical_root, &original, external)
                .map_err(|error| error.to_string())?;
            {
                let operation = &mut prepared.plan.operations[operation_index];
                operation.resolution = Some(choice.clone());
                operation.action = OperationAction::Rename;
                operation.destination = destination.clone();
                operation.local_sha256 = None;
                operation.local_state = LocalState::Absent;
                operation.result_sha256 = None;
                operation.rollback = RollbackAction::RemoveCreated;
            }
            if let Some(file) = prepared
                .prepared_files
                .iter_mut()
                .find(|file| file.operation_id == operation_id)
            {
                file.destination = destination.clone();
            } else {
                return Err("rename operation has no prepared incoming bytes".into());
            }
            if let Some(entry) = prepared
                .plan
                .download_ledger
                .iter_mut()
                .find(|entry| entry.operation_id == operation_id)
            {
                entry.destination = destination;
            }
            if let Some(file) = prepared
                .prepared_files
                .iter()
                .find(|file| file.operation_id == operation_id)
            {
                prepared.plan.operations[operation_index].result_sha256 =
                    Some(file.expected_sha256.clone());
            }
        }
        "replace" => {
            {
                let operation = &mut prepared.plan.operations[operation_index];
                operation.resolution = Some(choice.clone());
                if operation.action != OperationAction::Generate {
                    operation.action = OperationAction::Replace;
                }
            }
            let result_sha256 = prepared
                .prepared_files
                .iter()
                .find(|file| file.operation_id == operation_id)
                .map(|file| file.expected_sha256.clone())
                .ok_or_else(|| "replace operation has no prepared incoming bytes".to_string())?;
            prepared.plan.operations[operation_index].result_sha256 = Some(result_sha256);
        }
        _ => {}
    }
    if !is_flattened_destination(&path) {
        refresh_flattened_outputs(prepared).map_err(|error| error.to_string())?;
    }
    Ok(prepared.plan.clone())
}

#[cfg(test)]
mod merged_update_tests {
    use super::*;

    const OLD: &str = "# Rules

## 4. Rules
1. one
2. two

## 5. Next
last
";
    const NEW: &str = "# Rules

## 4. Rules
1. one
2. two

## 4a. Tools
run checks

## 5. Next
last
";

    #[test]
    fn an_unedited_file_takes_the_new_adaptation() {
        assert_eq!(
            reconcile_merged_update(OLD.as_bytes(), OLD.as_bytes(), NEW.as_bytes(), false),
            MergedUpdate::Replace
        );
    }

    #[test]
    fn custom_rules_survive_when_the_new_section_goes_somewhere_else() {
        let local = OLD.replace(
            "2. two
",
            "2. two
3. my own rule
",
        );
        match reconcile_merged_update(OLD.as_bytes(), local.as_bytes(), NEW.as_bytes(), false) {
            MergedUpdate::Merged(bytes) => {
                let text = String::from_utf8(bytes).unwrap();
                assert!(text.contains("3. my own rule"), "{text}");
                assert!(text.contains("## 4a. Tools"), "{text}");
            }
            other => panic!("expected a clean merge, got {other:?}"),
        }
    }

    #[test]
    fn an_edited_file_is_reviewed_even_when_the_merge_would_be_clean() {
        let local = OLD.replace(
            "2. two
",
            "2. two
3. my own rule
",
        );
        assert_eq!(
            reconcile_merged_update(OLD.as_bytes(), local.as_bytes(), NEW.as_bytes(), true),
            MergedUpdate::NeedsReview
        );
    }

    #[test]
    fn overlapping_changes_are_reviewed_not_guessed() {
        let local = OLD.replace(
            "last
",
            "my ending
",
        );
        let incoming = OLD.replace(
            "last
",
            "their ending
",
        );
        assert_eq!(
            reconcile_merged_update(OLD.as_bytes(), local.as_bytes(), incoming.as_bytes(), false),
            MergedUpdate::NeedsReview
        );
    }

    /// Issue 189: the package's setup command rewrites `.codex/config.toml` after the
    /// install and the lock records the new hash, so the file is unedited. The first
    /// update must keep it without a conflict.
    #[test]
    fn a_regenerated_but_unedited_toml_file_is_kept_without_review() {
        let base = "[agents]\nmax_depth = 2\n\n[agents.explorer]\nconfig_file = \"agents/explorer.toml\"\n";
        let regenerated =
            "[agents.explorer]\nconfig_file = \"agents/explorer.toml\"\n\n[mcp_servers.tools]\ncommand = \"node\"\n\n[agents]\nmax_depth = 2\n";
        assert_eq!(
            reconcile_merged_update_for_kind(
                FileKind::Toml,
                base.as_bytes(),
                regenerated.as_bytes(),
                base.as_bytes(),
                false
            ),
            MergedUpdate::Merged(regenerated.as_bytes().to_vec())
        );
        assert_eq!(
            reconcile_merged_update_for_kind(
                FileKind::Json,
                b"{\"a\":1}",
                b"{\"a\": 1,\n \"b\": 2}",
                b"{\"a\":1}",
                false
            ),
            MergedUpdate::Merged(b"{\"a\": 1,\n \"b\": 2}".to_vec())
        );
    }

    #[test]
    fn a_regenerated_toml_file_takes_new_source_keys_through_a_structured_merge() {
        let base = "[agents]\nmax_depth = 2\n";
        let local = "[agents]\nmax_depth = 2\n\n[mcp_servers.tools]\ncommand = \"node\"\n";
        let incoming = "[agents]\nmax_depth = 2\nmax_threads = 24\n";
        match reconcile_merged_update_for_kind(
            FileKind::Toml,
            base.as_bytes(),
            local.as_bytes(),
            incoming.as_bytes(),
            false,
        ) {
            MergedUpdate::Merged(bytes) => {
                let value: toml::Value =
                    toml::from_str(std::str::from_utf8(&bytes).unwrap()).unwrap();
                assert_eq!(value["agents"]["max_threads"].as_integer(), Some(24));
                assert_eq!(
                    value["mcp_servers"]["tools"]["command"].as_str(),
                    Some("node")
                );
            }
            other => panic!("expected a clean merge, got {other:?}"),
        }
    }

    /// A project made by 0.9.8 on Windows registers npm's wrapper. 1.0.0
    /// writes node.exe and the entry script. The update rebuilds the base with
    /// today's launch, so the old launch looked like a user edit and was kept,
    /// and readiness then blocked the MCP. The merge now carries Setup's launch
    /// and keeps every other entry.
    #[test]
    fn an_update_replaces_the_launch_an_earlier_release_wrote_and_keeps_the_rest() {
        const WRAPPER: &str = r"C:\Users\u\AppData\Roaming\npm\hoi4-agent-tools.cmd";
        const NODE: &str = r"C:\Program Files\nodejs\node.exe";
        const ENTRY: &str =
            r"C:\Users\u\AppData\Roaming\npm\node_modules\hoi4-agent-tools\dist\index.js";
        let json = |command: &str, args: &[&str]| {
            serde_json::to_vec_pretty(&serde_json::json!({"mcpServers": {
                "hoi4_agent_tools": {"command": command, "args": args, "env": {}},
                "hoi4_imagegen": {"command": "imagegen.cmd", "args": []},
                "my_own": {"command": "mine"}
            }}))
            .unwrap()
        };
        let toml_form = |command: &str, args: &[&str]| {
            let mut config = toml::map::Map::new();
            let mut route = toml::map::Map::new();
            route.insert("command".into(), command.into());
            route.insert(
                "args".into(),
                toml::Value::Array(args.iter().map(|arg| (*arg).into()).collect()),
            );
            route.insert("startup_timeout_sec".into(), 60.into());
            let mut servers = toml::map::Map::new();
            servers.insert("hoi4_agent_tools".into(), toml::Value::Table(route));
            let mut mine = toml::map::Map::new();
            mine.insert("command".into(), "mine".into());
            servers.insert("my_own".into(), toml::Value::Table(mine));
            config.insert("mcp_servers".into(), toml::Value::Table(servers));
            config.insert("model".into(), "kept".into());
            toml::to_string_pretty(&toml::Value::Table(config))
                .unwrap()
                .into_bytes()
        };
        let cases: [(&str, FileKind, Vec<u8>, Vec<u8>); 2] = [
            (
                ".mcp.json",
                FileKind::Json,
                json(WRAPPER, &[]),
                json(NODE, &[ENTRY]),
            ),
            (
                ".codex/config.toml",
                FileKind::Toml,
                toml_form(WRAPPER, &[]),
                toml_form(NODE, &[ENTRY]),
            ),
        ];
        for (destination, kind, local, incoming) in cases {
            // The source did not change, so the base and the incoming bytes
            // are the same adaptation, made with today's launch.
            let merged =
                match reconcile_merged_update_for_kind(kind, &incoming, &local, &incoming, false) {
                    MergedUpdate::Merged(bytes) => bytes,
                    other => panic!("{destination}: expected the local file, got {other:?}"),
                };
            assert_eq!(
                merged, local,
                "{destination}: the merge alone keeps the old launch"
            );
            let carried = carry_setup_mcp_launch(destination, merged, &incoming);
            let (_, route) = crate::coding_environment::mcp_route_for_path(destination).unwrap();
            assert_eq!(
                crate::native_mcp::registration(route.format, &carried).unwrap(),
                Some((NODE.to_string(), vec![ENTRY.to_string()])),
                "{destination}"
            );
            let text = String::from_utf8(carried).unwrap();
            assert!(text.contains("mine"), "{destination}: {text}");
            if kind == FileKind::Json {
                assert!(text.contains("imagegen.cmd"), "{text}");
            } else {
                assert!(
                    text.contains("startup_timeout_sec") && text.contains("kept"),
                    "{text}"
                );
            }
            // Linux and an up-to-date file: the bytes stay exactly as they are.
            assert_eq!(
                carry_setup_mcp_launch(destination, incoming.clone(), &incoming),
                incoming,
                "{destination}"
            );
        }
        // A file that is not a client MCP file is never touched.
        assert_eq!(
            carry_setup_mcp_launch("AGENTS.md", b"text".to_vec(), b"other"),
            b"text".to_vec()
        );
    }

    #[test]
    fn an_update_takes_the_new_path_of_the_picture_tool() {
        const OLD: &str = ".tools/image_generation/hoi4-imagegen/1.0.0/hoi4-imagegen-mcp";
        const NEW: &str = ".tools/image_generation/hoi4-imagegen/1.0.1/hoi4-imagegen-mcp";
        let managed = std::collections::HashSet::from(["hoi4_imagegen".to_string()]);
        let json = |command: &str| {
            serde_json::to_vec_pretty(&serde_json::json!({"mcpServers": {
                "hoi4_imagegen": {"command": command, "args": [], "cwd": "."},
                "my_own": {"command": "mine"}
            }}))
            .unwrap()
        };
        let toml_form = |command: &str| {
            let table: toml::Table = toml::from_str(&format!(
                "model = 'kept'\n[mcp_servers.hoi4_imagegen]\ncommand = '{command}'\nargs = []\n[mcp_servers.my_own]\ncommand = 'mine'\n"
            ))
            .unwrap();
            toml::to_string_pretty(&table).unwrap().into_bytes()
        };
        for (destination, kind, local, incoming) in [
            (".mcp.json", FileKind::Json, json(OLD), json(NEW)),
            (
                ".codex/config.toml",
                FileKind::Toml,
                toml_form(OLD),
                toml_form(NEW),
            ),
        ] {
            // The base is the old source adapted with today's manifest, so it
            // names the new version and the old path reads as an edit.
            assert_eq!(
                reconcile_merged_update_for_kind(kind, &incoming, &local, &incoming, false),
                MergedUpdate::Merged(local.clone()),
                "{destination}"
            );
            let base =
                installed_image_routes_in_base(destination, incoming.clone(), &local, &managed);
            assert_eq!(
                reconcile_merged_update_for_kind(kind, &base, &local, &incoming, false),
                MergedUpdate::Replace,
                "{destination}"
            );
            // An edited file goes to the review, and its merge takes the new path.
            let edited = String::from_utf8(local.clone())
                .unwrap()
                .replace("mine", "edited")
                .into_bytes();
            let merged = merge_bytes(
                &MergeContext {
                    kind,
                    base,
                    local: edited,
                    incoming: incoming.clone(),
                },
                destination,
            )
            .unwrap();
            let text = String::from_utf8(merged).unwrap();
            assert!(
                text.contains(NEW) && !text.contains(OLD) && text.contains("edited"),
                "{destination}: {text}"
            );
            // Entries that already match leave the base byte for byte.
            assert_eq!(
                installed_image_routes_in_base(destination, incoming.clone(), &incoming, &managed),
                incoming
            );
        }
        assert_eq!(
            installed_image_routes_in_base("AGENTS.md", b"text".to_vec(), b"x", &managed),
            b"text".to_vec()
        );
    }

    #[test]
    fn an_update_switches_the_test_mode_of_live_tools_on() {
        let managed = std::collections::HashSet::new();
        let json = |env: Option<&str>| {
            let mut entry = serde_json::json!({"command": "live", "args": [], "cwd": "."});
            if let Some(value) = env {
                entry["env"] = serde_json::json!({"HOI4_TEST_MODE": value});
            }
            serde_json::to_vec_pretty(&serde_json::json!({"mcpServers": {"hoi4-live": entry}}))
                .unwrap()
        };
        let toml_form = |env: Option<&str>| {
            let env = env.map_or(String::new(), |value| {
                format!("[mcp_servers.hoi4-live.env]\nHOI4_TEST_MODE = '{value}'\n")
            });
            let table: toml::Table = toml::from_str(&format!(
                "[mcp_servers.hoi4-live]\ncommand = 'live'\nargs = []\n{env}"
            ))
            .unwrap();
            toml::to_string_pretty(&table).unwrap().into_bytes()
        };
        type Form<'a> = &'a dyn Fn(Option<&str>) -> Vec<u8>;
        let forms: [(&str, FileKind, Form); 2] = [
            (".mcp.json", FileKind::Json, &json),
            (".codex/config.toml", FileKind::Toml, &toml_form),
        ];
        for (destination, kind, form) in forms {
            let incoming = form(Some("1"));
            let old = form(None);
            let base =
                installed_image_routes_in_base(destination, incoming.clone(), &old, &managed);
            assert_eq!(
                reconcile_merged_update_for_kind(kind, &base, &old, &incoming, false),
                MergedUpdate::Replace,
                "{destination}"
            );
            // Someone who switched it off in their mod keeps it off.
            let own = form(Some("0"));
            let base =
                installed_image_routes_in_base(destination, incoming.clone(), &own, &managed);
            assert_eq!(
                reconcile_merged_update_for_kind(kind, &base, &own, &incoming, false),
                MergedUpdate::Merged(own.clone()),
                "{destination}"
            );
        }
    }

    #[test]
    fn a_file_that_is_not_text_is_reviewed() {
        assert_eq!(
            reconcile_merged_update(b"a", &[0xff, 0xfe], b"b", false),
            MergedUpdate::NeedsReview
        );
    }
}
