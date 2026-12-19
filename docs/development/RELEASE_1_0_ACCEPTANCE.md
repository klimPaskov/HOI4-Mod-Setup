# 1.0.0 acceptance checklist

HOI4 Agentic Setup becomes 1.0.0 only when every line below is **passed** with evidence on the exact release candidate. A version number alone is not a release. Each line names the run that proves it. Record the result with the commit, the run link or log path, and the date.

States: **PASS** (evidence linked), **FAIL** (with the fault), **NOT RUN** (with the reason), **NOT BUILT** (the feature does not exist yet), **PARTLY** (what is missing). A line marked **fixed in this release, rerun pending** had a fault that is now fixed in a merged pull request. The acceptance run is repeated on the release candidate before the tag.

Last update: 2026-12-09. Lines that the acceptance lane tested on 5 December (candidate `main` at `825b946`, Linux in a container, Windows from CI only) carry that result. Other lines keep their state of 4 December (`4dc3d79`) and are rerun on the release candidate.

## A. Name

The app is renamed HOI4 Agentic Setup for 1.0.0 (formerly HOI4 Mod Setup). The install folder, Start menu entry, Mac app file and download file names keep the old name for now, so links and updates keep working. The CHANGELOG states this.

## B. Critical journeys (Windows, the tutorial platform)

| # | Journey | Proof | State |
|---|---|---|---|
| B1 | Beginner: first launch to a ready new mod with the free assistant, defaults only | Full acceptance `new` scenario on the candidate (`scripts/run_full_acceptance.mjs`, PR 228) and one manual run filmed as the tutorial rehearsal | PARTLY: CI `Candidate acceptance (new)` is green on `825b946`, which covers the install half on Windows and Linux with a planner fixture. The rehearsal on a clean machine is NOT RUN and is owned by the tutorial lane. It does not use the real free assistant or a Windows account |
| B2 | Import an existing mod (Kaiserreich-sized total conversion) without changing it before review | CI `Candidate acceptance (kaiserreich)` | partly: green on main as of 21 Nov, not rerun on this candidate |
| B3 | Submod or compatibility patch for an installed mod | Scenario with a Workshop mod as the parent | NOT BUILT: no scenario exists. Setup has no submod feature of its own, so the journey is mostly the kit and the agent |
| B4 | Returning user: update from the previous release keeps the project and settings | `scripts/run_updater_acceptance.mjs` (PR 228), 0.9.7 to candidate | NOT RUN: the script is ported but was never run in CI. It tests the previous published release against the latest published one, not the candidate |
| B5 | Repair after a deleted managed file, and recovery after an interrupted install | CI `Candidate acceptance (recovery)`, plus the diagnostics check of PR 235 | partly: recovery green on main as of 21 Nov. PR 235 open |
| B6 | Several coding clients at once (Claude Code, Codex, Cursor) | CI `Candidate acceptance (clients)` | failed: red on PR 229 on 4 Dec, cause not yet read |
| B7 | Every operation can be repeated with no duplicate MCP registrations, skills or files | Run `new`, then repair twice. Diff of `.mcp.json`, `.codex/config.toml` and the lock file | fixed in this release, rerun pending. Found FAIL on `825b946`: on a Codex project the first Check for updates opened a forced conflict on `.codex/config.toml`. Repeated Repair on a fresh install changed nothing (PASS) |

## C. Platforms

| # | Platform | Proof | State |
|---|---|---|---|
| C1 | Windows 11 clean install from the public installer | `released-app-e2e.yml` on the release, plus one clean VM or user run | PASS with limits: CI job `Candidate acceptance (new)` on a clean Windows runner is green on `825b946`. Not shown: a signed installer, the interactive installer pages, SmartScreen, a non-admin user, Windows 10, the public download |
| C2 | Linux (deb, rpm, AppImage) clean install | `pnpm test:linux-e2e` and CI `Candidate acceptance (linux new)` | fixed in this release, rerun pending. PASS with limits on `825b946` (`.deb` only, Ubuntu 22.04 container, CI job green). The fault was a dirty Git tree right after a fresh install. rpm, AppImage and other distributions were not run |
| C3 | macOS (Apple Silicon) install, Gatekeeper path and DMG Applications shortcut | `.work/setup-e2e-1-0/MAC-CHECKLIST.md` on the maintainer's Mac | not run: needs the Mac. CI `Desktop E2E (macos-15-intel)` failed on `dcaaafe` |
| C4 | Linux live game steps in `docs/LIVE_TESTING_LINUX.md` | The guide followed once with a real game | PARTLY: the pinned server install commands ran as written in a container. Steps that need the user's Steam account and a running game are NOT RUN. A text fault in step 3 is fixed in PR 265 |

## D. Quality

| # | Criterion | Proof | State |
|---|---|---|---|
| D1 | No known critical or major defect | Ranked defect list of the 4 Dec visual tour (30 items, 3 critical, 9 major), each closed with a PR or accepted by the maintainer | failed: critical 1 to 3 and major 4 to 12 open |
| D2 | One consistent interface at 960x640 and 1280x820, 100% and 150% scaling, no clipping or overflow | Screenshot regression suite (`tests/browser`) over every documented screen at both sizes | partly: no horizontal overflow on any screen. Cramped at 960x640 and 150% (defect 12) |
| D3 | Accessibility: keyboard path through every step, visible focus, contrast | `pnpm test:a11y` plus one keyboard-only run | PASS on Linux: `test:a11y` is green in CI and the keyboard-only run reached Project ready with visible focus on all 90 stops. Windows and macOS NOT RUN |
| D4 | Every error has a plain message and a way out | Fault injection in the full acceptance (`offline`, `locked`, `no-git`) | fixed in this release, rerun pending for the no-Git part (found FAIL: the install wrote files and then stopped with no plain message). Offline: plain message seen, assertion not re-run. Node and locked file: NOT RUN |
| D5 | Unit, Rust, web and security suites green on the candidate | CI `frontend`, `Rust (*)`, `Web edition`, `Portable core`, `Security checks` | partly: in progress on `4dc3d79`. `Desktop E2E (macos-15-intel)` failed on the previous commit |

## E. Ecosystem install

| # | Criterion | Proof | State |
|---|---|---|---|
| E1 | The whole recommended workflow installs from the app: kit skills, HOI4 Agent Tools, hoi4-imagegen with its sign-in, Live Tools guidance | `new` scenario, then `hoi4-imagegen doctor` and the Agent Tools health check in the mod | partly: the scenario covers kit and Agent Tools. The imagegen sign-in is checked by hand only |
| E2 | The app shows what is installed, its version, and what is outdated, and updates all of it in one action | Update and repair on a mod installed by the previous release | NOT BUILT: Update everything is one action, but Update and repair shows no version per component and does not say what is outdated |
| E3 | Large optional parts (3D, portraits) install only when chosen | `new` with defaults leaves no Blender or ComfyUI steps | not run |
| E4 | The Intel Mac engine ships in HOI4 Agent Tools (4.22.1 or later) and the kit pins that release | The Agent Tools release assets list the `darwin-x64` engine, and the kit's pin names that version | not run: until then README and CHANGELOG carry the interim note of PR 239 |

## F. Docs and release

| # | Criterion | Proof | State |
|---|---|---|---|
| F1 | README, Quick start and User guide match the 1.0 screens, with current screenshots | `pnpm docs:screenshots`, then a read-through against the app | FAIL found: the committed screenshots were the 0.9 screens and three doc lines were wrong. Fix is in PR 265 (open, not merged when recorded) |
| F2 | Supported environments and known limits are listed | `docs/USER_GUIDE.md` requirements section and `docs/TROUBLESHOOTING.md` | partly |
| F3 | Release notes and changelog written for modders | `RELEASING.md` steps 7 and 8, `pnpm test:release-assets` | not run |
| F4 | Third-party notices and SBOM refreshed | `pnpm release:notices`, `pnpm release:sbom` | not run |
| F5 | The tutorial works for a viewer with nothing private: public app, public kit, public tools | The rehearsal of B1 on a clean user account with no local repositories or keys | NOT RUN: owned by the tutorial lane. Its plan uses a clean Linux container, not a clean Windows account |
| F6 | Every installer ships the licence texts of its bundled Rust and JavaScript dependencies, and an About page shows them | `scripts/generate_third_party_notices.mjs` collects the full texts, the installer contents list them, and the About page opens them | NOT BUILT: installers carry no licence texts and the app has no About page. Releases attach only `THIRD_PARTY_NOTICES.md` with names and licence ids |

## Known limits

These are real limits of 1.0.0 as recorded above.

- Update and repair does not show a version per component (line E2, not built).
- The installers do not ship the full licence texts of bundled dependencies, and there is no About page (line F6, not built).
- The Linux live testing steps that need the user's Steam account and a running game were not run (line C4).
- HOI4 Live Tools is not verified on Windows and Linux on game version 1.20.1.
- The 3D workflow is not verified end to end on macOS and Linux.
- The Codex route is not proven end to end.
