---
name: hoi4-mod-setup-security
description: Use for credential handling, filesystem containment, archive extraction, command execution, logging, source trust, Git safety, support bundles, updater security, or security reviews.
---

# Security workflow

## Required sources

Read:

- `AGENTS.md`
- `SECURITY.md`
- `docs/13_security_model.md`
- `docs/04_remote_repository_manifest.md`
- `docs/14_transaction_rollback.md`
- relevant platform and process adapter code

## Security boundaries

The application handles:

- untrusted project files
- untrusted remote metadata until verified
- user-selected paths
- optional credentials
- external tools
- Git repositories
- transaction backups
- logs and support bundles

Treat every boundary as hostile until validated.

The web edition adds a browser boundary. The built page carries a CSP with
`default-src 'none'`, `script-src 'self' 'wasm-unsafe-eval'`, and a
`connect-src` limited to GitHub and the reviewed assistant hosts in
`vite.web.config.ts`; `scripts/check_web_build.mjs` rejects any other host,
inline script, or bundle without SRI. Dropped files never leave the tab. A
provider key lives only in React state for the open tab, goes only in the
provider's header, and never reaches the worker, the lock, or a log. The
assistant sees only the scan findings returned by `Project.analysisEvidence`,
minus any the user leaves out, and context documents as redacted excerpts.
The CSP allows plain HTTP only to `127.0.0.1` and `localhost`, for a local
model the user runs; hosted route addresses are fixed.

## Credentials

Store secrets in Windows Credential Manager, macOS Keychain, or Linux Secret Service. Store only an opaque reference in application state.

Never serialize a secret to project files, lock files, plans, manifests, logs, crash reports, screenshots, command previews, test fixtures, or Git.

Password drafts are renderer-memory-only and are cleared before the vault IPC
promise begins, on both success and failure. State-bearing IPC sanitizers still
blank the Meshy field as a second boundary.

Inject a secret only into an allowlisted process environment for the lifetime of that process. Redact known values and credential-shaped output before storage or display.

Treat transaction failure messages as untrusted output. Apply the shared
credential-shape redactor and a 2 KiB UTF-8-safe bound before journal
persistence, sanitize again when current or legacy journals are read, and keep
a bounded renderer redactor at the Recovery Details and direct transaction or
rollback error display boundaries. Cover unquoted key assignments such as
`client_secret=...`, quoted JSON-style secret fields, and prefixed provider
values. Tests must persist and read multibyte secret-shaped failures and prove
that the raw values are absent from the journal API and interface.

On Windows, resolve OS-owned verifier and browser executables from native
Windows directory APIs rather than `SystemRoot`. Authenticode checks compare
an exact reviewed certificate simple name, never a subject substring, and
re-hash the candidate across verification.

Version 1 has two distinct secret routes. The Meshy value lives in the OS
credential vault under an opaque reference and may be injected only as
`MESHY_API_KEY`. Reject other secret environment declarations and reject
credential-shaped keys or values before serializing plans, locks, journals,
diagnostics, or generated artifacts.
The verified 3D skill's exact documentation token
`msy_your_actual_key_here` is non-secret and may pass serialization checks.
Apply that exception through the shared bounded-token detector so plans,
journals, and flattened exports agree; longer values and every other `msy_`
shape remain blocked. Persist the documentation token unchanged rather than
silently rewriting selected source content.
The typed plan and generated project state may carry only the opaque stable
`credential://meshy_api_key/default` reference returned by the OS vault adapter,
only when `workflow.3d` is selected; validate the exact reference shape during
migration and continue accepting legacy app-generated UUID references. On
startup, read the stable reference; on Windows, boundedly rediscover the newest
valid legacy entry and reuse it in place without copying, rewriting, logging,
or deleting its value. Never accept a renderer-supplied secret or arbitrary
provider. The explicit delete route accepts only the stable or legacy Meshy
reference and clears the in-memory reference after the vault operation. A
  managed component removal never deletes an OS credential implicitly.
Renderer state calls must blank the Meshy password draft before Tauri IPC; only
the vault-backed opaque reference may enter planning state.

Non-Codex AI provider keys use a provider-keyed opaque vault reference. The
reference may carry only a non-secret provider scope; the core rejects a
reference scoped to another provider and rejects legacy unscoped references at
use time until the user reconnects. Codex keys are never collected: ChatGPT
authentication and token persistence belong to Codex App Server. Local models
may use a loopback endpoint without a key. Hosted or
custom endpoints must pass the core URL policy (HTTPS, no userinfo, query, or
fragment; loopback HTTP only for the local profile), and requests/responses are
bounded and schema-validated before any proposal is accepted.

Known hosted provider account pages and checked-in defaults must come from
official provider documentation. The renderer may request only a fixed account
URL carried by the reviewed profile; Rust must still compare it against the
exact allowlist before invoking the system browser. Do not describe API-key
entry as OAuth or account login.

For JSON persistence, inspect decoded string values and object keys for
credential-shaped content before serialization; keep the separate forbidden
key check. Do not run the shape detector over serialized JSON punctuation:
an already redacted assignment at a string boundary must remain persistable.
Test nested arrays/objects, embedded JSON strings, secret rejection without
replacing existing bytes, and a redacted assignment at the end of a message.

## Filesystem

- Normalize and contain every path.
- Transaction reads and mutations go through `src-tauri/src/safe_fs.rs` and
  its `RootedDir`: Unix file operations are relative to retained descriptors;
  Windows root acquisition walks lexical components without canonicalizing
  through a possible junction, retains ancestor handles, opens leaves without
  following reparse points, and inspects the raw reparse attribute. Windows
  identity tokens use nonzero `FILE_ID_INFO` 128-bit IDs. Use `open_read` for
  read-only roots so hashing an executable or cache does not deny ordinary
  delete sharing; mutation roots retain stricter directory handles.
- Existing-project scans, plans, and journals bind the project-root identity;
  new projects bind the parent and journal the created root. Schema 1.0
  identity-less journals remain inspect-only. Identity checks still do not
  retain the verified handle through every transaction call.
  Application-data transaction storage is identity-bound in the journal (`app_data_identity`) and read and written through retained handles within a call; later calls refuse a replaced, copied, or linked folder before writing, while legacy journals without the field keep path-based access.
  External destination parents are bound in the reviewed plan (identity and reviewed hash read through one handle), carried into the journal, and read and changed only through retained handles with that identity; a missing bound parent stops recovery of an operation that may have changed its destination.
  Live
  replace and delete go through `mutate_live_leaf`: a journaled same-folder
  quarantine, hash verification against the precondition, a no-replace
  placement, and removal only after the success checkpoint (see
  `hoi4-mod-setup-transactions`). Keep the remaining P1 blockers open until all
  path-reopening helpers use the same verified handles and native swap tests
  cover recovery on both platforms.
- Reject traversal, absolute destination, reserved names, case collisions, and invalid encodings.
- Enforce total path, segment, and depth limits before filesystem access.
- Defend against symlink and junction swaps between validation and apply.
- Flattened-source reads walk Unix ancestors through no-follow directory handles
  and verify the opened Windows file handle's final path remains under the
  canonical root. Keep adversarial swap tests as release evidence before
  describing the boundary as race-proof.
- Use the shared `is_link_metadata` boundary for filesystem metadata; on Windows it treats reparse points/junctions as links, not only `is_symlink()` results.
- On macOS, treat the OS-owned `/etc`, `/tmp`, and `/var` aliases into
  `/private` as path-prefix aliases, not project links; still reject every
  link or reparse point below the selected root. Apply platform-specific root
  handling: preserve the macOS aliases and walk Windows paths lexically through
  no-follow handles rather than canonicalizing across a junction.
- Use safe archive extraction with file count, size, ratio, depth, and path limits.
- Do not follow project links outside approved roots.
- Keep backup and staging permissions restrictive.
- The transaction source regression catches selected direct `std::fs` calls;
  it does not prove that path-helper wrappers retain or revalidate the reviewed
  root identity. Inspect the complete call chain.

## Processes

- Use executable plus argument arrays.
- Do not build shell strings from user or manifest input.
- Allowlist executable identity and working roots.
- Open returned Codex login URLs and reviewed source or Ready-screen external
  links only through the HTTPS/allowlist-validated system-browser command using
  fixed OS-owned opener paths (`explorer.exe` on Windows or `/usr/bin/open` on
  macOS); never navigate an arbitrary renderer URL through a shell or PATH
  shim. The external-link command accepts only its fixed reviewed URL set.
- Do not treat a regular file found on `PATH` as independent executable trust.
  Every process identity must be hash-checked immediately before spawn; a
  manifest route without immutable executable evidence is unavailable. Codex
  still requires a core-owned or platform-verified executable identity before
  a production release can claim the login, analysis, or opener boundary.
- Preview environment variable names, never values.
- The automatic 3D bootstrap receives `MESHY_API_KEY` only through
  `ScopedSecretEnvironment` loaded from the OS vault. Copy the hash-verified
  managed bootstrap to a private temporary script, run only the reviewed
  Python executable with `-I` and the reviewed argument array in the bound project root, cap time/output,
  redact evidence, and remove the private copy. Missing credentials or tools
  produce optional `incomplete`; changed script/action evidence fails closed.
  The script removes `MESHY_API_KEY` before every dependency child; Blender
  routes declare an empty credential environment. Never write the key to
  project config, plan, lock, journal, or process preview.
- Provider/model, endpoint, network access, and environment names may appear in
  dry-run evidence; secret values and account metadata may not.
- Bound runtime, output, network, and expected writes.
- Do not elevate core setup.
- Treat tool health output as untrusted and redact it.
- Git executable discovery rejects linked PATH entries, and Git initialization or
  rollback rejects linked or junctioned `.git` metadata before invoking Git or
  removing metadata.
- Read-only Git inspection disables system/global configuration, optional
  locks, prompts, credential helpers, hooks, external diff/attribute behavior,
  replace objects, and file/ext transports. Before any Git child starts, parse
  the bounded local `.git/config` without includes and reject executable,
  transport, credential, URL-rewrite, filter, alias, or include settings.
  Bind the child working directory to the retained `.git` handle: use `fchdir`
  immediately before exec on Unix and the non-delete-sharing handle plus
  canonical path on Windows. Do not pass a parent process `/proc/self/fd` or
  `/dev/fd` pathname to the child.
  Discover submodule paths by reading the bounded `.gitmodules` file directly;
  never start recursive submodule processes during a scan.
- Account-bearing Codex and Claude Code processes and secret-bearing optional
  workflow processes require a canonical, unlinked executable whose platform
  signature publisher matches the reviewed vendor immediately before spawn. A
  matching filename or stable hash alone does not establish provenance.
  Reviewed identities are exact: OpenAI (`OpenAI OpCo, LLC`, Apple team
  `2DC432GLL2`) and Anthropic (`Anthropic, PBC`, Apple team `Q6L2SF6YDW`).
  A launcher symbolic link at a documented install location may be resolved
  once; the resolved target must be an unlinked regular file.
  `validate_executable_publisher` remembers a success for the exact path,
  content SHA-256, and publisher for the rest of the app run, because platform
  signature checks of large clients take tens of seconds. It always re-hashes
  first, never remembers a failure, and records only when the bytes are
  unchanged after the check; spawn-time hash validation is unchanged.
- The `gemini_account` and `grok_account` processes use only the
  package pins in `src-tauri/resources/account-cli-pins.json` after explicit
  sign-in. Verify npm SRI, archive member, entry SHA-256, safe extraction, and
  the runtime again immediately before spawn; never run npm scripts, a package
  manager, redirects, or PATH shims. Gemini additionally requires a
  publisher-verified OpenJS Node runtime; Grok uses its pinned provider binary.
  Give each CLI a link-free app-private home and empty workspace, disable
  tools/MCP/hooks/plugins/write features through the reviewed provider policy,
  and keep the target project out of cwd and environment. The provider owns
  OAuth, token storage, refresh, and logout; app code never reads, copies,
  logs, or persists those tokens. Provider-owned session files may remain only
  in the isolated provider data root for approved setup inputs and never enter
  project files, plans, locks, logs, support bundles, or source packages.
  The interactive terminal route is verified only on Windows and Linux;
  macOS remains unavailable until a runtime and terminal route are verified.
- Non-secret passthrough variables for a reviewed tool go through
  `ProcessSpec::run_reviewed_tool`, which rejects names containing key, token,
  secret, password, or credential markers and every `ANTHROPIC_*` name.
- The isolated Windows launcher environment restores only the non-secret
  drive/home routing variables needed by native applications (`SystemDrive`,
  `HOMEDRIVE`, and `HOMEPATH`); never replace their values with literal
  placeholders or add credential-bearing parent variables.
- Open in Codex may reuse only process-local readiness evidence bound to the
  canonical project root and exact current lock hash. Clear that evidence on
  app-controlled logout. A cached Codex executable remains usable only after
  its link boundary, OpenAI publisher, and SHA-256 are rechecked.
- On Unix, supervised children start in their own process group and timeout,
  restart, close, and drop paths terminate that entire group so descendants do
  not retain scoped environment or account access.
- Reviewed online Git actions bind the canonical root, named branch, clean
  worktree, exact HEAD, actual push URL, and GitHub CLI hash. Recheck all of
  them immediately before execution. Reject configured URL rewrites,
  `core.sshCommand`, `core.gitProxy`, `core.hooksPath`, submodules, active
  hooks, detached branches, and dirty trees. Public repository creation and
  the first push are separate approvals, and the result record is secret-free.
- A reviewed push supports only the exact approved HTTPS GitHub URL. Run it
  with repository-local configuration disabled through the effective
  `GIT_CONFIG` null-file override and fixed command-line transport settings;
  keep a behavioral child-process regression proving a local sentinel cannot
  be observed. Do not substitute the unsupported `GIT_CONFIG_LOCAL` variable.
- Initial app-owned Git staging reads every managed file through the retained
  no-follow project handle, requires the transaction-derived expected size and
  SHA-256, and sends those exact bytes to `git hash-object --stdin` before the
  index is updated. Git must never reopen the project pathname for this step.
- Readiness must parse installed skill frontmatter and subagent TOML, require
  explicit `fork_context=false`, reject link-containing agent trees, and avoid
  claiming the manifest-declared MCP wrapper is healthy when its PATH entry is
  a link, junction, or lacks immutable manifest identity evidence.
- MCP readiness must bind the target to the locked manifest/config, require
  registry integrity, the canonical full package-tree hash/count, runtime-entry
  hash/size, required tools, and an OpenJS-signed Node runtime. The wrapper is
  used only to locate the prefix and is never executed; Node's observed hash is
  rechecked at spawn with a cleared, non-secret environment. Read every
  package file through no-follow containment, require the canonical full-tree
  identity, materialize the verified bytes into a private tree, and execute
  only that private runtime entry;
  allow at most 32 MiB per package file, 512 MiB for the complete tree (an enforced npm shrinkwrap installs every platform's optional Sharp binaries, about 280 MiB), and
  10,000 files. Verify a hidden npm lock when the installed npm version emits
  one, but do not require that optional file when exact registry integrity and
  the complete manifest-bound package-tree identity both pass;
  the bounded probe may initialize and list tool metadata but must never call
  an MCP tool or serialize raw protocol output. Missing identity is
  `planned_unavailable`, not permission to execute a same-named command.
- Windows JSONL wrapper shutdown must terminate the reviewed process tree with
  the canonical system `taskkill.exe` route so a child Node server cannot
  survive a health timeout or protocol failure.
- The shared `ProcessSpec` timeout path uses the same canonical Windows
  process-tree termination for credential-bearing external checks; direct
  child kill is only the bounded fallback when the system tool is unavailable.
- The 3D route may inject `MESHY_API_KEY` only after the installed manifest is re-resolved at the lock revision, the bootstrap target is read through the no-follow core reader, and the Python executable is hash-checked immediately before spawn. Execute a private, hash-verified copy of the bootstrap, remove it after the supervised run, and fail without starting when cleanup or identity verification fails. A missing opaque reference must fail without starting the process; macOS must report the current Windows-only route as unsupported.
- The installed Meshy MCP runtime uses the source-published exact npm lock and
  complete runtime-tree identity. Its Codex route must target the absolute
  installed HOI4 Agentic Setup executable with only the fixed Meshy CLI marker;
  project wrappers, project launchers, and PATH Python must never receive the
  key. Each credential-bearing start rejects links and tree drift, copies and
  re-hashes the verified runtime into a private directory named exactly
  `node_modules` (the reviewed tree is the hoisted dependency directory, and
  Node resolves sibling packages by bare specifier only from that name), keeps
  the private Node copy beside rather than inside that tree, copies Node before exact simple-name
  publisher verification through the native Windows verifier, rechecks the
  private Node hash immediately before spawn, clears Node influence variables,
  and passes the key only to that exact private Node entry. The child keeps
  the project working directory (downloads default to `meshy_output/`), and
  Meshy 0.6.9 loads that directory's `.env` through non-override `dotenv`, so
  the launcher pins every runtime-read value project content could abuse
  (`TRANSPORT`, `MESHY_API_HOST`, `NO_PROXY=*`, `NODE_TLS_REJECT_UNAUTHORIZED`).
  The one variable 0.6.7 added and 0.6.9 keeps, `MESHY_CLIENT`, only names the host app in the
  User-Agent comment sent to the pinned API host (filtered to `A-Za-z0-9._-`),
  so it stays unpinned.
  Re-inventory runtime-read environment variables for every reviewed runtime
  bump and extend the pinned set before accepting a new lock.
- A 3D health result is cached only as `ready` or `incomplete`, keyed by the canonical project root and a fingerprint of the locked workflow revision, manifest hash, and installed workflow file hashes. The cache stores no credential, command output, or provider response; a lock or Meshy-vault change or process restart invalidates the result and requires a new explicit health run.

## Source and update trust

- Application updates use one fixed HTTPS GitHub Release endpoint and the
  committed Tauri updater public key. The private key is release-environment
  only and signs final platform bytes after platform publisher signing.
- Background checks are non-blocking. After a newer signed version is
  surfaced, verified replacement and restart begin automatically; any
  metadata, download, signature, or replacement failure preserves the running
  app and exposes Retry.
- Release curation stream-verifies each final updater artifact with the
  embedded public key so a stale or mismatched private key blocks publication.

- Resolve exact revisions.
- If GitHub REST returns only a rate-limit 403/429, use the fixed repository's
  read-only `info/refs?service=git-upload-pack` advertisement for names and
  commit IDs only. Verify pinned commit/release identity separately; never
  download Git objects, clone, checkout, or fall back for an unrelated 403.
- Verify SHA-256.
- Keep manifest and files on one revision.
- Keep source-resolution memory entries request-bound and no older than 15
  minutes; a cache hit is not new source trust.
- Use manifest `expected_files` as the public selected inventory; do not infer
  files from a recursive tree or accept undeclared blobs.
- Reject unsupported manifest majors.
- Disable HTTP redirects for source requests. Bind every API/raw URL to the
  fixed source owner and repository; require raw content URLs to carry the
  exact 40-character resolved commit before the path. Reject redirect
  responses and use the explicitly requested route/revision as source identity.
- Require explicit evidence for external dependencies and platform commands.
- Separate application update trust from workflow component update trust.

## GitHub Actions

Use read-only default permissions. Grant write permission only to a release job that needs it. Do not expose secrets to fork pull requests. Use protected environments for release signing and notarization. Pin production third-party actions after review.

## Security tests

- traversal and encoded traversal
- symlink and junction race
- archive bomb and path escape
- command and environment injection
- secret in stdout, stderr, panic, and crash state
- malicious manifest, redirect rejection, and API/raw owner-repository/commit
  allowlist enforcement
- compromised cache
- verified-cache path replacement between inspection and return
- unsigned or wrong-publisher executable substitution
- Unix descendant survival after supervised-process shutdown
- rollback data loss
- Git hook and config edge cases
- read-only Git environment isolation, hostile local-config rejection before
  spawn, and direct bounded `.gitmodules` parsing
- online Git approval expiry, changed HEAD/remote, GitHub CLI replacement, and
  no-action-before-approval
- updater metadata tampering
- support bundle redaction
- scoped Meshy injection into an approved child with secret-free stdout/stderr
- exact documented Meshy placeholder accepted while real and extended `msy_`
  values remain rejected from every persisted JSON boundary
- transaction failure redaction and 2 KiB UTF-8-safe bounds at journal
  persistence, legacy journal read, Recovery Details, and direct
  transaction/rollback error display boundaries, including quoted fields and
  unquoted secret assignments
- provider-keyed AI credential isolation, endpoint validation, bounded response
  handling, and no-secret flatten output
- provider-account package SRI/member/entry verification, private-home and
  empty-workspace isolation, trusted runtime identity, provider-owned session
  boundaries, no-token persistence, and honest unsupported macOS handling

## Read-only scanner exclusions

Classify credential-shaped paths from directory-entry metadata before the
targeted Agentic inventory. Never open or retain their content or names. Emit
one aggregate `scan.sensitive.excluded` warning per scan so a large irrelevant
secret-shaped tree cannot exhaust the general conflict budget, leak filenames,
or make otherwise complete setup evidence partial. Enumerate project and
launcher-parent names from retained no-follow handles; Unix uses a duplicated
descriptor-backed directory stream so path swap-back cannot redirect reads.
The targeted Git detector uses batched literal observed paths plus fixed,
case-insensitive index-only deletion probes and never returns credential-shaped
names. Approved launcher bytes are captured through the retained discovered
parent identity rather than reopened by pathname. `.git`
remains in that separately bounded detector and is not reported as a project
credential path. Process output carries explicit truncation flags; a capped Git
stdout or stderr stream cannot be parsed as complete. Scan cancellation reaches
the launcher gate, every Git batch, and the supervised child wait so the child
process tree is terminated rather than waiting for the normal timeout. Skip all
Git child probes when `HEAD`, its referenced ref, or other critical Git metadata
or descendants are linked, or object alternates direct reads externally. Recheck
that policy around every child and discard output if the route changes; the
scanner reports the unsafe metadata without following it.
Compile the immutable secret-redaction pattern set once and reuse it; per-
finding regex compilation is an avoidable large-project scan bottleneck.

Coding-client folders and markers are observed by presence only; the scanner
reads and parses only the registry's small native MCP files. Installed client
MCP files contain the source's placeholder or the verified launch and nothing
else from the app; user servers and keys are preserved by structured merge.
The installer never writes a client's user, IDE, or cloud settings, so a manual
route stays a to-do. `open_external_url` admits a client guide only when it is
the exact `documentation_url` reviewed in the client registry; a manifest
cannot add an openable address.

## Update this skill when

Update this skill when credential storage, redaction, path containment, archive rules, process policy, source trust, updater trust, Git safety, GitHub Actions permissions, or security test expectations change.

## AI provider and ChatGPT authentication rules

- The free assistant relay (`relay/worker.mjs`) holds the maintainer's
  OpenRouter key as a Cloudflare Worker secret set by the manual relay
  workflow from the `free-assistant` environment. Never commit it, ship it in
  the app or page, or pass it to the renderer. The relay accepts only the
  core's request shape, one model, bounded sizes, and rate-limited
  addresses; keep `relay/worker.node-test.mjs` covering every refusal.
- OpenRouter PKCE sign-in: the verifier never leaves the process or tab that
  started it; the desktop callback listens only on `127.0.0.1`, checks
  `state`, and never echoes the code; the web callback page clears the code
  from the address bar. The resulting key follows the normal OS-vault or
  tab-memory rules.
- HOI4 account sign-in with Discord, Google or GitHub
  (`src-tauri/src/social_signin.rs`, `src/accounts/social.ts`): the loopback
  listener binds only `127.0.0.1`, answers one path, checks `Host` and the
  `state` it put in the redirect, ends on the first matching redirect and
  closes the port; the provider URL the server returns is opened only for the
  provider's own HTTPS host. `Outcome` and `Callback` print no code through
  `Debug`. The web edition keeps the verifier in `sessionStorage` only across
  its own redirect and removes it on return. Keep the unit tests for wrong
  path, wrong state, wrong host, repeated parameters, error reasons, replay
  and timeout.

Claude Code owns Claude account sign-in, credential storage, and refresh for
the default `claude_account` route. The app runs `claude auth login` with
closed standard input and never offers its own Claude.ai login, reads Claude
Code's credential store, accepts a pasted authorization code, or keeps email,
organization, or plan fields from `claude auth status`. Anthropic's Claude Code
terms forbid third-party Claude.ai login and credential intermediation.

Codex App Server owns ChatGPT OAuth, token persistence, and refresh. The app uses managed browser login and device code only. It never reads Codex auth storage, implements an API-key fallback, accepts externally managed tokens, or persists full account identity, plan, usage, or rate-limit data. Treat approved analysis input as a disclosure surface and test redaction, root boundaries, and support bundles.

Gemini/Grok account routes follow the same no-intermediation
boundary: the official CLI owns OAuth/login, token storage, refresh, and
logout, while the app exposes only bounded capability/status results. Explicit
sign-in prepares the pinned runtime; no pasted credential or app-owned API-key
fallback is accepted. Provider-owned session persistence is permitted only in
the isolated provider home for approved setup inputs and is never copied into
the project or app-managed records. A failed, cancelled, timed-out, or
usage-limited account check preserves local recovery and blocks semantic
planning. The current terminal helper is Windows/Linux only; macOS remains
unavailable pending verified runtime and terminal evidence.

Existing-project provider evidence must be bound to the current core-owned
read-only scan. The approval store accepts only the exact core-derived
path/hash pair; renderer-authored excerpts, even with self-consistent hashes,
are rejected. Flattened reads remain link-aware and leaf-no-follow; do not call
them race-proof until handle-relative ancestor traversal and adversarial swap
tests exist on both supported platforms.

## Native Linux verification

Own native executable verification in `src-tauri/src/linux_trust.rs` and the
shared process boundary. Preserve publisher-returned SHA-256 from verification
through spawn; never replace it with a newly observed unverified digest.
Debian/Ubuntu system tools require root-owned non-writable canonical executables
and protected dpkg receipts. Resolve documented launcher symlinks once, then
retain the ordinary link-free executable and project containment boundaries.
Official account clients use fixed publisher HTTPS digest documents; do not
claim Sigstore cryptographic verification or execute a client to learn its
version before identity passes. Unknown package databases fail closed.

Linux subprocess PATH is fixed to `/usr/bin:/bin`; preserve only reviewed
non-secret desktop/session routing variables. Browser-dispatcher helpers must
not use ambient user PATH shims. Native terminal handoff is manual start from
the project folder, not a secondary unverified client execution.

Select MCP command/tree evidence from manifest `platform_targets` and
`platform_pins`. Native npm dependency links require exact `package_symlinks`
evidence: hash `symlink\0` and literal target bytes, reject undeclared/missing
links and escaping or linked targets, recreate only exact internal links in the
private copy, then rehash before execution. Do not execute npm locator shims.
Linux coding-client config uses absolute trusted Node and absolute runtime entry.

Run path, Linux trust, declared-link, native client-retargeting, and process-env
regressions. The ignored `native_distro_tools_match_protected_package_receipts`
checks real distro identities. Run the ignored
`linux_secret_service_round_trip_keeps_only_an_opaque_reference` only inside an
isolated HOME/XDG and D-Bus/Secret Service session; optional
`HOI4_TEST_IMAGE_VAULT_ADAPTER` points to the source Python runtime and checks the
same opaque-reference read without printing the synthetic secret. Ordinary CI
must not access a real desktop vault or account.

Use `bash scripts/test_linux_credentials.sh` for the isolated native vault
smoke. It starts a dedicated D-Bus session and keyring control directory,
retains toolchain homes, and cleans up only its generated temporary profile.
Supply `HOI4_TEST_IMAGE_VAULT_ADAPTER` only when explicitly testing the checked
source runtime's compatible read of the same synthetic opaque reference.

Windows HOI4 Agent Tools resolution is bound to `paths::windows_npm_prefix()`
(`APPDATA/npm`), never inherited PATH. Use the same prefix for loaded-file
checks and absolute client wrapper registration, preserving pre-bootstrap Node
installation behavior. Keep the isolated-child regression
`windows_mcp_wrapper_resolution_ignores_shadowed_path`: a stale global locator
must not win, and a missing reviewed-prefix locator must not fall back to it.
The app still executes only verified Node/private-entry health, never a wrapper.

The native vault runner must confirm live D-Bus ownership by its exact fresh
foreground daemon, an unlocked default collection, and one bounded synthetic
libsecret write/read/delete before running the exact Rust credential test once.
Use `scripts/check_linux_secret_service.py`; fixed sleeps and a successful
`--start` message do not establish persistence readiness. Readiness polling is
bounded to 30 seconds and never retries a failed readiness write or Rust test.
Cleanup must terminate and reap the known daemon before removing the generated
private profile. Run `python -m unittest discover -s scripts -p test_linux_secret_service.py` for ownership, locked/absent collection, exact
interface, deadline, single-write failure, and cleanup regressions.
