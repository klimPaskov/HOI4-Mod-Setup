from __future__ import annotations

from pathlib import Path
import re

import yaml


ROOT = Path(__file__).resolve().parents[1]


def load_workflow(name: str) -> dict:
    path = ROOT / ".github" / "workflows" / name
    workflow = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(workflow, dict) or not isinstance(workflow.get("jobs"), dict):
        raise SystemExit(f"{name} does not contain a jobs object")
    return workflow


def assert_candidate_acceptance(ci: dict, historical: dict) -> None:
    job = ci.get("jobs", {}).get("candidate-acceptance", {})
    events = ci.get("on", ci.get(True, {}))
    old_events = historical.get("on", historical.get(True, {}))
    if ci.get("permissions") != {"contents": "read"} or events.get("push", {}).get("branches") != ["main"]:
        raise SystemExit("candidate acceptance requires read-only CI and main-only pushes")
    if set(old_events) != {"workflow_dispatch"}:
        raise SystemExit("historical released-app acceptance must remain manual-only")
    if job.get("needs") != "desktop-e2e" or job.get("if") != "github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository":
        raise SystemExit("candidate acceptance must depend on native gates and exclude fork PRs")
    if job.get("environment") or any(value == "write" for value in job.get("permissions", {}).values()):
        raise SystemExit("candidate acceptance must not receive publication authority")
    steps = job.get("steps", [])
    checkout = [step for step in steps if str(step.get("uses", "")).startswith("actions/checkout@")]
    download = [step for step in steps if str(step.get("uses", "")).startswith("actions/download-artifact@")]
    if len(checkout) != 1 or checkout[0].get("with", {}).get("persist-credentials") is not False:
        raise SystemExit("candidate checkout must not persist credentials")
    if len(download) != 1 or re.fullmatch(r"actions/download-artifact@[0-9a-f]{40}", download[0]["uses"]) is None:
        raise SystemExit("candidate download action must be pinned")
    if download[0].get("with") != {"name": "hoi4-mod-setup-ci-windows-x64", "path": "dist/release"}:
        raise SystemExit("candidate download must use the exact current-workflow Windows artifact")


def permission(job: dict, name: str) -> str | None:
    permissions = job.get("permissions", {})
    return permissions.get(name) if isinstance(permissions, dict) else None


def assert_write_jobs_execute_no_repository_code(workflow_name: str, workflow: dict) -> None:
    blocked_uses = ("actions/checkout@", "actions/setup-node@", "actions/setup-python@")
    blocked_run = ("scripts/", "pnpm ", "npm ", "node ", "python ", "cargo ")
    for job_name, job in workflow["jobs"].items():
        if permission(job, "contents") != "write":
            continue
        for step in job.get("steps", []):
            uses = str(step.get("uses", ""))
            command = str(step.get("run", "")).lower()
            if uses.startswith(blocked_uses):
                raise SystemExit(
                    f"{workflow_name}:{job_name} checks out or configures repository code with contents:write"
                )
            if any(token in command for token in blocked_run):
                raise SystemExit(
                    f"{workflow_name}:{job_name} executes repository tooling with contents:write"
                )


def assert_release_commands_name_repository(workflow_name: str, workflow: dict) -> None:
    for job_name, job in workflow["jobs"].items():
        if permission(job, "contents") != "write":
            continue
        for step in job.get("steps", []):
            logical_commands: list[str] = []
            pending: list[str] = []
            for raw_line in str(step.get("run", "")).splitlines():
                line = raw_line.strip()
                if not line:
                    continue
                continued = line.endswith("\\")
                pending.append(line[:-1].rstrip() if continued else line)
                if not continued:
                    logical_commands.append(" ".join(pending))
                    pending = []
            if pending:
                logical_commands.append(" ".join(pending))
            for command in logical_commands:
                if "gh release " in command and '--repo "$GITHUB_REPOSITORY"' not in command:
                    raise SystemExit(
                        f"{workflow_name}:{job_name} runs gh release without an explicit repository"
                    )


def assert_linux_native_gate(workflow_name: str, workflow: dict, job_name: str) -> None:
    job = workflow["jobs"][job_name]
    targets = job.get("strategy", {}).get("matrix", {}).get("include", [])
    linux = [target for target in targets if target.get("platform") == "linux-x64"]
    if linux != [{"platform": "linux-x64", "os": "ubuntu-22.04", "bundle": "appimage,deb"}]:
        raise SystemExit(f"{workflow_name} must build both Linux x64 packages on Ubuntu 22.04")
    steps = job.get("steps", [])
    dependency = next((step for step in steps if step.get("name") == "Install Linux native dependencies"), {})
    if dependency.get("run") != "bash scripts/install_linux_dependencies.sh" or dependency.get("if") != "runner.os == 'Linux'":
        raise SystemExit(f"{workflow_name} is missing the Linux native dependency gate")
    smoke = next((step for step in steps if step.get("name") == "Launch Linux application and exercise both packages"), {})
    if smoke.get("if") != "runner.os == 'Linux'" or smoke.get("env", {}).get("HOI4_MOD_SETUP_DEDICATED_LINUX") != "1":
        raise SystemExit(f"{workflow_name} must run the dedicated Linux installer lifecycle")
    for command in ("xvfb-run -a dbus-run-session -- pnpm desktop:e2e", "xvfb-run -a dbus-run-session -- pnpm installer:e2e"):
        if command not in str(smoke.get("run", "")):
            raise SystemExit(f"{workflow_name} is missing Linux native smoke command: {command}")
    vault = next((step for step in steps if step.get("name") == "Verify isolated Linux Secret Service"), {})
    if vault.get("if") != "runner.os == 'Linux'" or vault.get("run") != "env -u HOI4_TEST_IMAGE_VAULT_ADAPTER bash scripts/test_linux_credentials.sh":
        raise SystemExit(f"{workflow_name} must verify the isolated native Linux vault without an external source adapter")


def assert_linux_fuzz_dependencies(workflow: dict) -> None:
    steps = workflow["jobs"]["fuzz"].get("steps", [])
    dependency_index = next((index for index, step in enumerate(steps) if step.get("name") == "Install Linux fuzz dependencies"), -1)
    compile_index = next((index for index, step in enumerate(steps) if step.get("name") == "Compile fuzz targets"), -1)
    if not 0 <= dependency_index < compile_index:
        raise SystemExit("Linux fuzz compilation must install native D-Bus development dependencies first")
    dependency = steps[dependency_index]
    if dependency.get("if") != "steps.detect.outputs.present == 'true'":
        raise SystemExit("Linux fuzz dependencies must follow the source detection gate")
    for package in ("pkg-config", "libdbus-1-dev"):
        if package not in str(dependency.get("run", "")):
            raise SystemExit(f"Linux fuzz compilation is missing prerequisite {package}")


def assert_full_acceptance(workflow: dict) -> None:
    if workflow.get("permissions") != {"contents": "read"}:
        raise SystemExit("full acceptance must run with read-only repository permissions")
    for job_name, job in workflow["jobs"].items():
        if job.get("environment") or job.get("permissions"):
            raise SystemExit(f"full-acceptance.yml:{job_name} must not receive an environment or extra permissions")
        for step in job.get("steps", []):
            uses = str(step.get("uses", ""))
            if uses and re.fullmatch(r"[^@]+@[0-9a-f]{40}", uses) is None:
                raise SystemExit(f"full-acceptance.yml:{job_name} uses an unpinned action: {uses}")
            if uses.startswith("actions/checkout@") and step.get("with", {}).get("persist-credentials") is not False:
                raise SystemExit(f"full-acceptance.yml:{job_name} checkout must not persist credentials")
    condition = workflow["jobs"]["build"].get("if", "")
    if "github.event.pull_request.head.repo.full_name == github.repository" not in condition:
        raise SystemExit("full acceptance must not build fork pull requests")


def assert_accounts_acceptance(workflow: dict) -> None:
    if workflow.get("permissions") != {"contents": "read"}:
        raise SystemExit("accounts acceptance must run with read-only repository permissions")
    events = workflow.get("on", workflow.get(True, {}))
    if set(events) != {"workflow_dispatch", "push"} or events["push"].get("branches") != ["release/**"]:
        raise SystemExit("accounts acceptance runs only by hand and on release branches, never on pull requests")
    for job_name, job in workflow["jobs"].items():
        if job.get("environment") or job.get("permissions"):
            raise SystemExit(f"accounts-acceptance.yml:{job_name} must not receive an environment or extra permissions")
        for step in job.get("steps", []):
            uses = str(step.get("uses", ""))
            if uses and re.fullmatch(r"[^@]+@[0-9a-f]{40}", uses) is None:
                raise SystemExit(f"accounts-acceptance.yml:{job_name} uses an unpinned action: {uses}")
            if uses.startswith("actions/checkout@") and step.get("with", {}).get("persist-credentials") is not False:
                raise SystemExit(f"accounts-acceptance.yml:{job_name} checkout must not persist credentials")
            if "secrets." in str(step.get("run", "")):
                raise SystemExit(f"accounts-acceptance.yml:{job_name} must pass secrets through env, never inline in a script")


def main() -> None:
    preview = load_workflow("development-preview.yml")
    release = load_workflow("release.yml")
    ci = load_workflow("ci.yml")
    assert_candidate_acceptance(ci, load_workflow("released-app-e2e.yml"))
    assert_linux_fuzz_dependencies(ci)
    assert_full_acceptance(load_workflow("full-acceptance.yml"))
    assert_accounts_acceptance(load_workflow("accounts-acceptance.yml"))
    assert_linux_native_gate("ci.yml", ci, "desktop-e2e")
    assert_linux_native_gate("development-preview.yml", preview, "build")
    assert_linux_native_gate("release.yml", release, "build-unsigned")

    assert_write_jobs_execute_no_repository_code("development-preview.yml", preview)
    assert_write_jobs_execute_no_repository_code("release.yml", release)
    assert_release_commands_name_repository("development-preview.yml", preview)
    assert_release_commands_name_repository("release.yml", release)

    preview_jobs = preview["jobs"]
    if preview_jobs["build"].get("needs") != "preflight":
        raise SystemExit("preview builds must depend on the unprivileged preflight")
    if preview_jobs["publish"].get("needs") != "curate":
        raise SystemExit("preview publication must consume the curated artifact")

    release_jobs = release["jobs"]
    macos_steps = release_jobs["sign-macos"].get("steps", [])
    extract = next((step for step in macos_steps if step.get("name") == "Extract macOS application"), {})
    if 'ln -s /Applications "${app_root}/Applications"' not in str(extract.get("run", "")):
        raise SystemExit("the rebuilt macOS disk image must keep an Applications shortcut")
    if not any(step.get("name") == "Check the disk image holds the app and an Applications shortcut" for step in macos_steps):
        raise SystemExit("the macOS release must check the disk image's Applications shortcut")
    release_events = release.get("on", release.get(True, {}))
    if not isinstance(release_events, dict) or "workflow_dispatch" in release_events:
        raise SystemExit("stable release must be tag-only; previews own manual dispatch")
    if release_jobs["build-unsigned"].get("needs") != "gate":
        raise SystemExit("unsigned release builds must depend on the unprivileged gate")
    if release_jobs["sign-windows"].get("needs") != "build-unsigned":
        raise SystemExit("Windows signing must consume unsigned build artifacts")
    if release_jobs["sign-macos"].get("needs") != "build-unsigned":
        raise SystemExit("macOS signing must consume unsigned build artifacts")
    if release_jobs["sign-linux"].get("needs") != "build-unsigned":
        raise SystemExit("Linux signing must consume unsigned build artifacts")
    linux_signing = release_jobs["sign-linux"]
    if linux_signing.get("environment") != "release" or permission(linux_signing, "contents") != "read" or linux_signing.get("timeout-minutes") != 20:
        raise SystemExit("Linux updater signing must be protected, read-only, and bounded")
    if "sign-linux" not in release_jobs["curate"].get("needs", []):
        raise SystemExit("curation must consume the signed Linux packages")
    if release_jobs["publish-release"].get("needs") != "curate":
        raise SystemExit("stable publication must consume the curated artifact")
    publish_script = "\n".join(
        str(step.get("run", ""))
        for step in release_jobs["publish-release"].get("steps", [])
    )
    for token in (
        'gh release download "$GITHUB_REF_NAME" --repo "$GITHUB_REPOSITORY"',
        "expected_names=",
        "remote_names=",
        "sha256sum",
    ):
        if token not in publish_script:
            raise SystemExit(f"stable publication is missing remote draft verification: {token}")
    if "environment" in release_jobs["gate"] or permission(release_jobs["gate"], "id-token"):
        raise SystemExit("release gate must not receive a protected environment or OIDC")

    oidc_jobs = {
        job_name
        for job_name, job in release_jobs.items()
        if permission(job, "id-token") == "write"
    }
    if oidc_jobs != {"sign-windows"}:
        raise SystemExit(f"OIDC must be scoped only to Windows signing; found {sorted(oidc_jobs)}")
    for job_name in ("sign-windows", "sign-macos", "sign-linux"):
        if any(
            str(step.get("uses", "")).startswith("actions/checkout@")
            for step in release_jobs[job_name].get("steps", [])
        ):
            raise SystemExit(f"{job_name} must not check out repository code")
        updater_steps = [
            step for step in release_jobs[job_name].get("steps", [])
            if "TAURI_SIGNING_PRIVATE_KEY" in str(step.get("env", {}))
        ]
        if len(updater_steps) != 1:
            raise SystemExit(f"{job_name} must expose the updater key to exactly one bounded step")
    linux_sign_script = "\n".join(str(step.get("run", "")) for step in linux_signing.get("steps", []))
    for token in ("*.AppImage", "*.deb", 'tauri signer sign "$artifact"', '"tauri-updater-signature"'):
        if token not in linux_sign_script:
            raise SystemExit(f"Linux signing is missing final-package evidence: {token}")
    verifier = next((step for step in release_jobs["curate"].get("steps", []) if step.get("name") == "Verify updater signatures against the embedded key"), {})
    for token in ("$linux_image", "$linux_deb", "tools/updater-signature-verify/Cargo.toml", "src-tauri/tauri.conf.json"):
        if token not in str(verifier.get("run", "")):
            raise SystemExit(f"Linux updater bytes must pass embedded-key verification: {token}")
    for filename in ("HOI4-Mod-Setup-linux-x64.AppImage", "HOI4-Mod-Setup-linux-x64.deb"):
        if filename not in publish_script:
            raise SystemExit(f"stable publication must upload and reverify Linux asset {filename}")

    mac_steps = {
        step.get("name"): step for step in release_jobs["sign-macos"].get("steps", [])
    }
    community_step = mac_steps.get("Sign community macOS build")
    official_step = mac_steps.get("Sign and notarize official macOS build")
    if not isinstance(community_step, dict) or not isinstance(official_step, dict):
        raise SystemExit("macOS official and community signing steps must remain separate")
    if "secrets." in str(community_step):
        raise SystemExit("community macOS signing must not receive Apple secrets")
    if "HOI4_MOD_SETUP_APPLE_CERTIFICATE" not in str(official_step):
        raise SystemExit("official macOS signing must receive its certificate only in its bounded step")
    build_steps = release_jobs["build-unsigned"].get("steps", [])
    if not any(step.get("run") == "pnpm installer:e2e" for step in build_steps):
        raise SystemExit("native release builds must run the installer lifecycle smoke test")
    native_lifecycle = next(
        (step for step in build_steps if step.get("name") == "Verify native project lifecycle"),
        None,
    )
    if not isinstance(native_lifecycle, dict):
        raise SystemExit("native release builds must verify project lifecycle transactions")
    lifecycle_script = str(native_lifecycle.get("run", ""))
    for test_name in (
        "first_install_resumes_after_validation_with_user_facing_launcher_path_and_keeps_user_thumbnail",
        "repair_and_removal_preserve_modified_files",
        "apply_then_rollback_restores_original_hashes",
    ):
        if test_name not in lifecycle_script:
            raise SystemExit(f"native release lifecycle is missing {test_name}")

    print("Release workflow authority and publication isolation checks passed.")


if __name__ == "__main__":
    main()
