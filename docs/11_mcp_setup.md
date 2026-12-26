# MCP setup

## Goal

MCP setup is derived from repository evidence. The app exposes each server's purpose, installation source, requirements, environment, state, and health.

## Current evidence

The inspected `.codex/config.toml` contains `hoi4_agent_tools` with command `hoi4-agent-tools.cmd`. The README describes a global npm install. The verified repository also publishes `docs/systems/hoi4_agent_tools_mcp_integration.md`, which the core profile installs through the managed `docs.mcp_integration` component. The guide documents capability, evidence, probability, rewrite-recovery, and troubleshooting behavior; it does not itself authorize an executable. The 3D bootstrap adds Meshy and Blender-related entries through repository wrappers.

These findings drive the example manifest. They do not authorize macOS equivalents.

The current source pins `hoi4-agent-tools@4.0.3` by npm SHA-512 integrity,
canonical package-tree SHA-256 and file count, runtime-entry SHA-256 and size,
and required tool names. The bootstrap and app independently verify the full
installed package tree, so changing an imported sibling module fails before
Node starts. The verified bytes are materialized into a private temporary tree
and Node executes that copy, preventing a change between verification and
spawn. The `.cmd` wrapper is used only to locate the current-user npm
prefix and is never executed. Node must be a regular link-free executable with
a valid OpenJS Foundation signature; its actual SHA-256 is captured and
rechecked immediately at spawn. The current pinned source snapshot declares the current
28 required MCP routes and a shrinkwrapped dependency closure; exact package file counts
come from the canonical source manifest. The application reads
the exact route list from the resolved manifest; no package, command, version,
tool, or macOS route is invented.

The source-verified bootstrap realizes that closure with a private SHA-512-pinned
npm CLI: npm 11 on Windows and npm 10 on Linux x64. Exact versions and hashes
belong to the pinned script, not an app-side guess. It uses a fresh neutral
temporary directory, isolated npm configuration/home/cache, and a minimal
environment, without replacing the user's ambient npm executable. Node must
match the package engine contract: native x64 Node 22.19+ within major 22, or
Node 24. Installing a missing compatible Node distribution is separately
disclosed and may install its bundled npm. The lock remains bound to its exact
source revision; old pinned Repair does not adopt a newer bootstrap.

Package verification allows at most 32 MiB per file while retaining the
512 MiB total-tree and 10,000-file bounds. npm versions that emit a hidden
global `.package-lock.json` must retain the declared integrity there; when npm
does not emit that optional file, exact manifest integrity plus the complete
package-tree identity remain mandatory. Package version, tree evidence, and
required routes change with the canonical source manifest and are not copied
forward from an earlier release.

## MCP component fields

- server ID and display name
- capabilities
- source component
- platform support
- command and args
- cwd rule
- environment bindings
- required tools
- install source and version policy
- startup and tool timeouts
- health operation
- removal behavior

## Structured merge

Parse `.codex/config.toml` and preserve unrelated local servers. Validate command, cwd, secret handling, timeouts, duplicate IDs, and platform support.

Security-sensitive root values such as `approval_policy` and `sandbox_mode` receive explicit review. They are not copied silently.

## Health check

1. Require exact package name/version/integrity, canonical package-tree
   SHA-256/file count, runtime-entry SHA-256/size, and required tool evidence.
2. Resolve the reviewed wrapper only to its regular, link-free npm prefix; do
   not execute it.
3. Verify package metadata, any emitted hidden npm lock integrity, every
   installed package byte, and the runtime entry.
4. Require the resolved Node executable's OpenJS Foundation signature, capture
   its SHA-256, and recheck that identity immediately at spawn.
5. Send the MCP JSON-RPC initialize request with protocol version, empty client
   capabilities, and client info, followed by `notifications/initialized`.
6. Require the exact negotiated protocol version, the reviewed package version
   advertised by the server, and a `tools` capability.
7. Call `tools/list` and require every source-advertised route, including all
   current Technology Tree inspectors and renderer.
8. Stop cleanly.

Do not run paid or mutating provider actions as generic health checks unless the repository declares a safe operation.

When any package-tree, entry, publisher, or tool evidence is unavailable, the
route remains unavailable and no same-named command is executed.

## Capability display

The current HOI4 Agent Tools documentation and manifest describe focus, event,
weighted-logic, scripted-GUI, map, technology, and doctrine routes. The
Technology Tree Viewer is exposed through `hoi4.tech_inspect` and
`hoi4.tech_render`; comparisons use `hoi4.tech_inspect` with `mode: "compare"`.
Show only the capabilities declared by the resolved manifest and refine them
with the live MCP tool list. The current Technology Tree routes are checked through the exact package's
manifest declaration. The removed `hoi4.tech_compare` route cannot satisfy
`hoi4.tech_inspect` or `hoi4.tech_render`. Manifest-only file and
documentation additions are dynamic; changing this executable route baseline
requires compatibility review.

## Credentials

Display only name, required state, secret state, source, and available or missing. Never display the value after entry.

## Status model

- not selected
- unsupported platform
- tool missing
- install planned
- installed, health not run
- healthy
- degraded
- blocked

## Update

Compare version policy, package evidence, command, configuration, environment requirements, and live tool list. Any package-source, command, or credential change requires review.

The published runtime must also be reproducible from immutable artifacts.
Pinning the top-level npm version does not pin transitive version ranges.
A canonical full-tree hash captured from one successful installation is not
proof that a later clean install will produce the same bytes. Before public
release, install the exact declared artifact into a disposable prefix and
verify the complete tree against the manifest. Publish a bundled runtime or
an integrity-complete pinned dependency closure when transitive resolution
can drift; do not replace the expected hash with whichever tree a user's
machine happens to contain, or bypass a failed check.

## Local unpublished package verification

`scripts/test_live_mcp.mjs` accepts `HOI4_MCP_LOCAL_TARBALL` only as an
explicit absolute path. It checks the local tarball's exact SHA-512 against
`package_integrity`, stages those verified bytes in its disposable prefix,
and skips only the registry integrity lookup. Package version, hidden npm lock
integrity when present, complete package-tree hash/count, runtime-entry
hash/size, protocol/version negotiation, and required tools remain mandatory.
The default path uses npm `dist.integrity` and fails closed while the pinned
version is unpublished. The application and bootstrap keep their registry
installation contract.

A pin verified only from a local tarball is not yet a published release. Before
it counts as published, replace the local-pack integrity with the published npm `dist.integrity`, recapture the complete tree and entry
from a clean published-package install, regenerate the canonical source
manifest, copy its committed Git blob into the bundle, and rerun the default
registry smoke test. Local smoke evidence does not prove npm publication.

## Removal

Remove only managed configuration contributions. Do not automatically uninstall a global package that may be shared by other projects. Report its external state instead.

## Security review

Highlight global package installation, network code download, writes outside the project, broad Codex sandbox settings, and servers that receive secrets.

## HOI4 Live Tools (optional workflow)

HOI4 Live Tools is an MCP server that drives a running Hearts of Iron IV. On Windows it is a Python server; from 1.5.0 a Mac with Apple silicon also gets the native runtime, which reads the game's memory and has over 200 tools. The package publishes it as the optional `workflow.live_tools` component (the `hoi4-live-playtest` skill and its provider reference) that depends on the managed script component `mcp.hoi4_live.bootstrap` (`.tools/mcp/bootstrap_hoi4_live_tools.py`). It is not an npm package. Its program lives per user under `%LOCALAPPDATA%\hoi4-live-tools` on Windows or `~/Library/Application Support/hoi4-live-tools` on macOS; the app registers its launcher (`app\hoi4-live-tools.cmd`, on macOS `app/hoi4-live-tools`) as the `hoi4-live` server in the project configuration of the selected clients. Linux has no installer route. On Linux x64, 1.6.0 and newer only read the running game.

The component declares one reviewed command action (`live.bootstrap`) that the app validates against the same fixed shape as the 3D and MCP bootstraps: the target is the managed script, the arguments are `--quiet --register none` (a package without a live-testing catalog may declare `--quiet` alone), the privilege is the current user, and the network access, expected writes, and rollback boundary are declared. It also pins the release it installs (`release_version`, `release_url` on `https://github.com`, `release_sha256`, `release_size`); the script verifies the archive against its own copy of the pin, and a package contract test keeps the two equal. The remote manifest schema accepts a `release_version` of the form `X.Y.Z` only, so the package pins a stable release (1.4.2 today) and not a pre-release such as 1.5.0-beta.2. A package whose component declares no command stays a skill-only workflow.

Flow, after the project files are written and verified:

1. The app re-reads the managed script from the project and checks it against the plan's hash and size.
2. It finds `python` on `PATH`, requires the Python Software Foundation publisher signature, and runs the script from a private verified copy with `-I --quiet --register none`, no credentials, and a 30 minute limit.
3. The script downloads the pinned archive over HTTPS (redirects only to GitHub hosts), checks size and SHA-256, extracts it safely to a temporary folder, and runs the release's `install.py --register none`: private environment, dependency install, and a start of the installed server that must list its tools. From 1.5.0 the installer also writes the `hoi4-live` command into the install folder and, on Apple silicon, installs the native runtime from the same release, checked against its `SHA256SUMS.txt`.
4. Exit code 0 sets the workflow state to ready; any other result (3: the server did not verify; 4: a client registration failed; 5, from 1.5.0: the native runtime could not be installed), a missing Python, or a failed publisher check sets it to incomplete with the script's message (bounded and redacted). The core setup stays usable either way.

Removal removes only the managed project files and registrations. The installed program is external tool state, reported and not removed: `hoi4-live uninstall` (1.5.0 and newer) or `python install.py uninstall` from the release removes it, `hoi4-live doctor` checks it, and `hoi4-live update` moves it to a newer release. The server's own contract, exit codes, and layout are in `docs/integration.md` of the HOI4 Live Tools repository.
