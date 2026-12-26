# Desktop platform architecture

## Recommended stack

Use a Tauri desktop shell with a Rust core and a TypeScript React UI. Select supported stable framework versions at implementation start and lock them. The reasons are strong filesystem and process control, native packaging, compact distribution, native credential adapters, and a clean separation between declarative plans and mutation.

## Process boundaries

### UI

Owns wizard state, review screens, previews, progress, accessibility, and non-secret preferences. It cannot mutate project files directly.

### Rust core

Owns project identity, scanner, source resolver, manifest, dependency graph, downloads, hashes, merge, transactions, validators, credentials, MCP, Git, readiness, and recovery.

### Child-process runner

Receives an allowlisted executable and argument array. Enforces cwd, environment redaction, timeout, cancellation, output sanitation, and platform rules.

## Tauri command responsiveness

Every Tauri desktop command must use async/thread-pool dispatch. Filesystem,
network, Git, provider, child-process, hashing, and other potentially blocking
waits run off the desktop event loop; a command handler must not perform those
waits synchronously on the event-loop thread. Progress, cancellation, and
completion return through typed state or correlated events without changing the
ownership boundary.

Keep a regression test with blocking fake filesystem, network, Git, and
provider adapters. While each representative command is held in its wait, the
test must prove that the desktop event loop continues to service a probe and
that cancellation remains observable. A command that blocks that probe fails
the regression even when its eventual result is correct.

## Codex App Server bridge

The shared Rust core owns a `CodexBridge` adapter that starts `codex app-server`, frames stdio JSONL messages, performs initialize, tracks request IDs, consumes notifications, supervises the process, and exposes typed application events to Tauri.

The bridge owns capability detection, account state, browser and device-code login, logout, rate-limit checks, thread and turn lifecycle, read-only sandbox policy, output schema attachment, response validation, cancellation, and process restart. On Windows, the desktop entry point is compiled with the GUI subsystem and supervised Codex children request `CREATE_NO_WINDOW`, so launching the installed app from a shortcut or Start menu does not open a console or depend on an active terminal.

The React layer never talks to the Codex process directly. It receives redacted typed state through Tauri commands and events. The target project is never a writable root for semantic analysis.

## Provider adapter boundary

`AiProviderAdapter` is a Rust-owned interface behind the same Tauri boundary.
It exposes provider profiles, local configuration status, scoped vault reads,
bounded analysis requests, response extraction, and schema validation. The
renderer never sends a secret in a project state object and never calls a
provider directly.

Codex delegates to the App Server bridge. Claude delegates to an Anthropic
messages envelope. Kimi, GLM, DeepSeek, local, and the bounded `custom` profile
use the OpenAI-compatible envelope. Hosted endpoints are explicit HTTPS user
configuration with redirects disabled; local endpoints are explicit loopback
HTTP configuration. The adapter does not invent provider login routes,
endpoints, model names, commands, or packages.

## Modules

```text
core/
  project/
  scanner/
  source/
  manifest/
  components/
  downloads/
  hashing/
  merge/
  transaction/
  validators/
  credentials/
  mcp/
  git/
  readiness/
  recovery/
  platform/
```

## Windows adapter

- canonical and long paths
- junction and reparse-point checks
- Credential Manager and DPAPI
- launcher descriptor external path
- `.exe`, `.cmd`, and PowerShell resolution
- antivirus and cloud-sync aware replacement
- Windows permissions and attributes

## macOS adapter

- canonical path and case-sensitivity checks
- symlink defense
- Keychain Services
- Application Support and cache paths
- app-bundle executable resolution
- quarantine and executable-permission reporting
- atomic replacement and file-coordination considerations

## HOI4 user mod directory resolution

Resolve the platform's user `Documents` location through the native known-folder
or user-directory API, not by concatenating `%USERPROFILE%\Documents`, `~`, or a
guessed OneDrive/iCloud path. The native result honors redirected Documents
locations. Append `Paradox Interactive/Hearts of Iron IV/mod` using the
platform separator, show the resolved absolute path as evidence, and validate
it before it is used. Do not search the whole computer or infer this path from
the Steam installation.

If the resolved directory is missing, inaccessible, or not the location the
user wants, allow an explicit path override and show the override in the dry
run. Resolution and scanning never create it. An external launcher descriptor
is read or written only after the user has visibly confirmed its reviewed path.

## New-project path defaults

After deterministic validation of `project_id`, populate the new-project root
and launcher descriptor paths. With the default parent, the root is
`<resolved HOI4 user mod directory>/<project_id>` and the external descriptor
is `<resolved HOI4 user mod directory>/<project_id>.mod`. If the user already
selected another project parent, use that parent for the root while retaining
the resolved HOI4 `mod` directory for the external descriptor. Both fields are
editable overrides. Changing the ID updates only fields that are still
auto-filled; a manually edited path is preserved and revalidated. No project
root or descriptor is created before apply.

## Launcher descriptor

The project descriptor stays inside the mod. The launcher descriptor is an
explicit external destination with backup, hash, and validation. For an
existing selected mod, automatic discovery is bounded to direct descriptor
candidates in the selected root's immediate parent; it never searches sibling
trees or the computer. The user must confirm a candidate before the scanner
reads it.

## Platform-neutral core

Project model, manifest schema, component graph, scan evidence, hashing, merge decisions, lock, readiness, and UI should behave identically.

## Platform-specific components

A component can be unsupported without making the application unsupported. Current examples are `hoi4-agent-tools.cmd` and 3D `.cmd` wrappers. On macOS, show the limitation and do not invent a translation.

## Packaging

Production should use Windows code signing, macOS Developer ID signing and notarization, deterministic build metadata, and signed application-update packages. Application updates are separate from project workflow updates.

The desktop shell checks the fixed GitHub Release update channel asynchronously
after launch. Rust owns the updater client, signature verification, download,
replacement, and restart; when a newer signed version is found, installation
starts automatically. React presents the status and a retry action only after
failure. Offline checks are non-blocking. Windows installs the verified final
NSIS package in passive mode; macOS installs a verified archive of the final
signed application for the current architecture.

The existing-project ChatGPT source export also stays in Rust. Native Windows
and macOS folder APIs resolve the Downloads default; the user-selected folder
must already exist and contain no link component. The export does not require
an installation lock, writes a new ZIP outside the project, and does not use
the project transaction journal.

The read-only scanner skips bounded, known tooling and build artifacts such as
Python virtual environments, dependency trees, editor metadata, caches, and
generated output. It still scans valid HOI4 content and preserves explicit
credential-shaped exclusions as visible security findings.

## Local data

### Windows

- settings and logs: `%APPDATA%/HOI4 Mod Setup/`
- caches and backups: `%LOCALAPPDATA%/HOI4 Mod Setup/`
- credentials: Windows Credential Manager

### macOS

- settings and backups: `~/Library/Application Support/HOI4 Mod Setup/`
- caches: `~/Library/Caches/HOI4 Mod Setup/`
- credentials: Keychain

## Open in the selected coding environment

Use a platform adapter that previews the exact project-opening action for the
selected primary environment and opens the selected root. Claude Code starts in
a terminal window, Codex uses its verified desktop opener, and other clients
show manual instructions unless the manifest and platform adapter provide a
verified opener. If no opener is found, keep readiness pass and show the path
plus manual instructions.

This is a development-client handoff. It depends on core readiness and the
selected client's installed integration, not on which setup assistant produced
the semantic analysis. Opening Codex does not require HOI4 Agentic Setup to repeat
or retain the setup-time App Server account session.

The Tauri command returns a typed non-error result for the opener-unavailable
case. The React Ready screen announces the manual path without downgrading
readiness; authentication, invalid-root, readiness, and process failures
remain errors.

When the verified Codex executable is available, the desktop opener runs
`codex app <project-root>` so the project opens in the Codex desktop application
rather than an interactive terminal session.

## Portrait provider routes

Portrait provider configuration is platform-neutral and is persisted as
non-secret state. Local discovery is implemented behind a platform adapter:
Windows uses bounded ComfyUI candidates and the verified NVIDIA probe; macOS
uses bounded application candidates and reports unsupported hardware or route
states without inventing a setup command. Both platforms accept only an HTTP
loopback health URL. RunPod
uses an explicitly entered HTTPS URL plus visible browser guidance.

The canonical repository link is a fixed HTTPS destination opened through the
typed system-browser action, never through a shell or provider/project content.
It does not claim that the selected provider is installed or ready.

## Provider and Codex prerequisite resolution

For Codex, Windows and macOS resolve the official `codex` executable through an explicit configured path and a narrow allowlisted PATH lookup. The app verifies `app-server` support before login. Missing or incompatible Codex blocks Codex planning and offers official setup guidance. Non-Codex profiles require their user-supplied endpoint and vault reference. Do not invent a platform-specific installer command in application code.

## App Server process contract

Both platforms launch `codex app-server` as a supervised child process with stdio JSONL. The bridge performs initialize before account or thread calls, correlates request IDs, bounds message size, handles streamed notifications, redacts logs, and terminates the child cleanly. Browser login opens the returned URL with the platform shell. Device-code login uses the returned verification URL and code. No token file is read by the application.

## Native Linux adapter

The application supports native Debian/Ubuntu desktop execution. Application
settings, data/backups, and caches use XDG_CONFIG_HOME, XDG_DATA_HOME, and
XDG_CACHE_HOME, with their standard home defaults. Relative XDG values are
ignored; traversal and linked destination components are rejected. Downloads
comes from the bounded XDG user-dirs configuration with only literal `$HOME`
expansion, never shell evaluation.

HOI4's Linux user files belong under the native XDG data directory rather than
Documents. Discovery considers native `Paradox Interactive/Hearts of Iron IV/mod`
and both Steam Flatpak XDG `data` and persisted `.local/share` locations under
`~/.var/app/com.valvesoftware.Steam`. One existing trusted directory supplies
the default; multiple candidates require a manual choice. Discovery never
creates a missing directory. Game/Workshop discovery is limited to native Steam,
documented Steam launcher links, those two Flatpak locations, and direct
libraryfolders.vdf declarations. It does not scan the computer.

The HOI4 Agent Tools native npm prefix is
`$XDG_DATA_HOME/hoi4-mod-setup/npm`, defaulting to
`~/.local/share/hoi4-mod-setup/npm`. The package is under `lib/node_modules` and
the source locator under `bin`. Health selects `platform_targets` and
`platform_pins` from the immutable manifest; Windows and Linux tree identities
remain separate. Coding clients receive native Node/entry argument arrays.

Linux credentials require the desktop Secret Service and never fall back to
files. Python/Node/system-launcher trust currently requires Debian/Ubuntu
root-owned package receipts; official Claude/Codex native binaries use publisher
HTTPS digest identities. See the security model for these boundaries.

Claude Code and Codex handoff opens a verified desktop terminal in the project
folder with an explicit manual-start instruction. Other coding clients retain
manual folder instructions. Terminal absence leaves readiness usable.
A setup package offers HOI4 Live Tools on Linux with the capability `linux x64` on
`mcp.hoi4_live.bootstrap`. It must not list Linux as a platform of that
workflow, because Setup up to 1.0.4 would offer it there and then refuse the
plan. The client route starts the native runtime with `--connect` and the folder of the game that
`hoi4-live start` runs. On Linux it only reads that game.
The application never changes ptrace permissions, installs another operating
system, or requests root access.
