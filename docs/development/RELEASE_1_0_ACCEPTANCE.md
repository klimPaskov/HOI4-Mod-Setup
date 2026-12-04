# 1.0.0 acceptance checklist

HOI4 Mod Setup becomes 1.0.0 only when every line below is **passed** with evidence on the exact release candidate. A version number alone is not a release. Each line names the run that proves it. Record the result with the commit, the run link or log path, and the date.

States: **passed** (evidence linked), **failed** (with the fault), **not run** (with the reason), **partly** (what is missing).

Last update: 2026-12-04, candidate `main` at `4dc3d79` (0.9.7 plus fixes). The fix release 0.9.8 is cut from the same line. It is not 1.0.0.

## A. Name and identity

| # | Criterion | Proof | State |
|---|---|---|---|
| A1 | The maintainer approved the user-facing name. Logo, icon, repository name, bundle identifiers and config folders are unchanged. | Maintainer decision recorded. `git diff` of `src-tauri/tauri.conf.json` shows only `productName` and window title changed | not run: shortlist with the maintainer |
| A2 | The new name appears everywhere a user reads it (window title, installer, README, site, docs, release page), with "formerly HOI4 Mod Setup" once in README and release notes | `rg -n "HOI4 Mod Setup"` lists only the "formerly" lines and technical ids | not run: waits for A1 |

## B. Critical journeys (Windows, the tutorial platform)

| # | Journey | Proof | State |
|---|---|---|---|
| B1 | Beginner: first launch to a ready new mod with the free assistant, defaults only | Full acceptance `new` scenario on the candidate (`scripts/run_full_acceptance.mjs`, PR 228) and one manual run filmed as the tutorial rehearsal | partly: CI `Candidate acceptance (new)` green on main as of 21 Nov. Rehearsal not run |
| B2 | Import an existing mod (Kaiserreich-sized total conversion) without changing it before review | CI `Candidate acceptance (kaiserreich)` | partly: green on main as of 21 Nov, not rerun on this candidate |
| B3 | Submod or compatibility patch for an installed mod | Scenario with a Workshop mod as the parent | not run: no scenario exists yet |
| B4 | Returning user: update from the previous release keeps the project and settings | `scripts/run_updater_acceptance.mjs` (PR 228), 0.9.7 to candidate | not run: PR 228 open |
| B5 | Repair after a deleted managed file, and recovery after an interrupted install | CI `Candidate acceptance (recovery)`, plus the diagnostics check of PR 235 | partly: recovery green on main as of 21 Nov. PR 235 open |
| B6 | Several coding clients at once (Claude Code, Codex, Cursor) | CI `Candidate acceptance (clients)` | failed: red on PR 229 on 4 Dec, cause not yet read |
| B7 | Every operation can be repeated with no duplicate MCP registrations, skills or files | Run `new`, then repair twice. Diff of `.mcp.json`, `.codex/config.toml` and the lock file | not run |

## C. Platforms

| # | Platform | Proof | State |
|---|---|---|---|
| C1 | Windows 11 clean install from the public installer | `released-app-e2e.yml` on the release, plus one clean VM or user run | partly: Windows clean runs by the release-readiness lane on 0.9.7 and 0.9.8 candidates |
| C2 | Linux (deb, rpm, AppImage) clean install | `pnpm test:linux-e2e` and CI `Candidate acceptance (linux new)` | not run on this candidate: Docker Desktop on the Windows PC is down, and CI skipped the Linux candidate job |
| C3 | macOS (Apple Silicon) install, Gatekeeper path and DMG Applications shortcut | `.work/setup-e2e-1-0/MAC-CHECKLIST.md` on the maintainer's Mac | not run: needs the Mac. CI `Desktop E2E (macos-15-intel)` failed on `dcaaafe` |
| C4 | WSL: live testing guidance works for the Linux game | `docs/LIVE_TESTING_LINUX.md` followed once | not run |

## D. Quality

| # | Criterion | Proof | State |
|---|---|---|---|
| D1 | No known critical or major defect | Ranked defect list of the 4 Dec visual tour (30 items, 3 critical, 9 major), each closed with a PR or accepted by the maintainer | failed: critical 1 to 3 and major 4 to 12 open |
| D2 | One consistent interface at 960x640 and 1280x820, 100% and 150% scaling, no clipping or overflow | Screenshot regression suite (`tests/browser`) over every documented screen at both sizes | partly: no horizontal overflow on any screen. Cramped at 960x640 and 150% (defect 12) |
| D3 | Accessibility: keyboard path through every step, visible focus, contrast | `pnpm test:a11y` plus one keyboard-only run | partly: `test:a11y` exists. Keyboard run not done |
| D4 | Every error has a plain message and a way out | Fault injection in the full acceptance (`offline`, `locked`, `no-git`) | not run: PR 228 open |
| D5 | Unit, Rust, web and security suites green on the candidate | CI `frontend`, `Rust (*)`, `Web edition`, `Portable core`, `Security checks` | partly: in progress on `4dc3d79`. `Desktop E2E (macos-15-intel)` failed on the previous commit |

## E. Ecosystem install

| # | Criterion | Proof | State |
|---|---|---|---|
| E1 | The whole recommended workflow installs from the app: kit skills, HOI4 Agent Tools, hoi4-imagegen with its sign-in, Live Tools guidance | `new` scenario, then `hoi4-imagegen doctor` and the Agent Tools health check in the mod | partly: the scenario covers kit and Agent Tools. The imagegen sign-in is checked by hand only |
| E2 | The app shows what is installed, its version, and what is outdated, and updates all of it in one action | Update and repair on a mod installed by the previous release | failed: versions are not shown per component, and update is one plan without a per-component view (see the setup-1-0 record) |
| E3 | Large optional parts (3D, portraits) install only when chosen | `new` with defaults leaves no Blender or ComfyUI steps | not run |
| E4 | The Intel Mac engine ships in HOI4 Agent Tools (4.22.1 or later) and the kit pins that release | The Agent Tools release assets list the `darwin-x64` engine, and the kit's pin names that version | not run: until then README and CHANGELOG carry the interim note of PR 239 |

## F. Docs and release

| # | Criterion | Proof | State |
|---|---|---|---|
| F1 | README, Quick start and User guide match the 1.0 screens, with current screenshots | `pnpm docs:screenshots`, then a read-through against the app | not run |
| F2 | Supported environments and known limits are listed | `docs/USER_GUIDE.md` requirements section and `docs/TROUBLESHOOTING.md` | partly |
| F3 | Release notes and changelog written for modders | `RELEASING.md` steps 7 and 8, `pnpm test:release-assets` | not run |
| F4 | Third-party notices and SBOM refreshed | `pnpm release:notices`, `pnpm release:sbom` | not run |
| F5 | The tutorial works for a viewer with nothing private: public app, public kit, public tools | The rehearsal of B1 on a clean user account with no local repositories or keys | not run |
| F6 | Every installer ships the licence texts of its bundled Rust and JavaScript dependencies, and an About page shows them | `scripts/generate_third_party_notices.mjs` collects the full texts, the installer contents list them, and the About page opens them | failed: releases attach only `THIRD_PARTY_NOTICES.md` (names and licence ids) beside the installers |
