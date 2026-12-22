# Security model

## Threats

- path traversal
- malicious symlink or junction
- command injection
- compromised remote content
- secret leakage
- unsafe package installation
- privilege escalation
- overwrite of user work
- parser resource exhaustion
- dependency confusion
- mutable source references

## Trust boundaries

### Local project

Untrusted input. Parsers must be bounded. Project files cannot define commands.

### User-picked context files

Untrusted input read only after an explicit native-dialog pick. Reads are
bounded and link-safe; documents become redacted excerpts bound by hash in a
session store, and images never reach a provider. Interface-rendered image
bytes are validated as PNG or JPEG within size bounds before staging. See
`docs/37_setup_context_attachments.md`.

### Remote manifest

Trusted only after exact revision resolution, schema validation, integrity checks, and policy validation. It can request only supported declarative actions.

### Repository scripts

Executable content. Always shown as high-impact external actions with source path and hash. Run only after approval.

### OS credential vault

Trusted secret boundary. Project data receives opaque references only.

### External tools

Git, Node, Python, Blender, Codex, and MCP servers run as separate allowlisted processes.

### AI provider adapters

The renderer calls typed Rust commands only. Codex uses the official local App
Server; known hosted non-Codex adapters use a checked-in, officially verified
HTTPS default and a provider-keyed OS-vault credential; custom adapters use an
explicit user address; local adapters use loopback HTTP. Fixed provider account
links pass a Rust allowlist before the system browser opens. Hosted addresses
require HTTPS, contain no userinfo, use no redirects, and have bounded response
bodies. Local addresses cannot leave loopback. Provider
responses are untrusted text until the common schema and deterministic
evidence checks pass.

## Download security

- HTTPS only
- exact repository and revision
- redirect and host limits
- content-length limits
- SHA-256 before staging
- immutable cache by source and hash
- executable permission only when declared

## Path security

JSON persistence validates decoded string values and object keys for
credential-shaped content, as well as rejecting forbidden secret field names.
The check runs before serialization so JSON quoting cannot turn an already
redacted diagnostic into a false credential failure. Nested and embedded
secret-shaped text remains rejected, preserving the previous file on failure.

Normalize Unicode and separators, reject absolute managed destinations and parent traversal, resolve links, verify final parent containment, detect case collisions, reject Windows device names and alternate data streams, and block archive-link escapes.

`src-tauri/src/safe_fs.rs` provides no-follow rooted filesystem operations.
Unix child operations use retained directory descriptors and `*at` calls.
Windows root acquisition now walks the selected path lexically from its volume
or share root, rejects reparse points at each opened component, and uses the
128-bit `FILE_ID_INFO` identifier. Mutation roots retain stricter directory
handles. Transaction orchestration still reopens roots through path-based
wrappers between many operations, so this is not an end-to-end capability
boundary.

Existing-project scans record the opened root identity; semantic review and
plan construction reject a different directory at the same path. Reviewed
plans record that identity, or the existing parent identity for a new project.
Journals retain root and parent identities; recovery rejects identity drift,
and project-root creation uses the reviewed parent handle. A root identity is
not proof of ownership: an empty root whose creation was interrupted before
the identity checkpoint is retained with its observed identity and is never
deleted by rollback. Schema 1.0 journals without identity remain inspect-only.

Forward project-file backup, apply, verification, lock construction, and lock
commit retain one reviewed project handle. Managed rollback file/lock changes
and finalization's project-file and success-lock checks retain it as well.
External destination parents are bound by directory identity when the installation plan is built, read through the same handle as the reviewed destination hash, or by the backup stage for a parent that did not exist at review; transaction start, backup, apply, post-install checks, final verification, finalization, rollback, and the rollback child backup read and change them only through a retained handle with that identity, and refuse a different directory or a link at the same path.
A missing bound parent stops recovery of an operation that may have changed its destination rather than reading as an absent file.
Application-data transaction storage (the application-data root and each transaction's `transactions/`, `backups/`, and `staging/` folders) is bound by directory identity in the journal's optional `app_data_identity`: within a call the journal, plan, checkpoint log, readiness report, rollback record, backups, and staged bytes are read and written only through retained handles, and resume, staging discard, finalization, rollback, and incomplete-journal discovery refuse a folder whose identity differs from the journal before they write anything.
Journals from before the binding keep path-based access, and the evidence detects a replaced, copied, or linked folder, not a journal forged by someone who can already write application data.
Created-root cleanup, Git, external actions, and readiness still have path-based boundaries.
A regular
destination that is replaced or deleted is first moved, through the retained
parent handle, to a journaled quarantine name in the same folder, hashed, and
compared with the reviewed precondition. Changed bytes are moved back and the
operation fails as a conflict; matching bytes are replaced with a no-replace
rename and the quarantine is removed only after the success checkpoint.
Rollback restores surviving quarantined bytes instead of overwriting them.
Application-data folders are reopened by path between calls and compared with the journal there, the external launcher parent handle is reopened at each step rather than retained across stages, and on Unix a writer that already held the file open can still write to the quarantined copy after verification.
These cross-stage
races remain release gates. Windows directory entries are flushed through a
second write handle whose 128-bit file identity must match the retained
handle; only filesystems without directory flush support are accepted
without it.

## Portrait provider security

The portrait workflow is optional for generic projects and mandatory only in
Chaos Redux. The project stores provider, route, status, exact upstream
repository, branch, commit, and workflow metadata, but never an API key,
access token, password, cookie, RunPod credential, account identity, or usage
metadata. Cloud MCP registration is a fixed product-reviewed endpoint;
provider authentication remains in the provider's secure flow. Local health
checks accept only HTTP loopback URLs and bounded ComfyUI roots. RunPod URLs
must be HTTPS and are never treated as ready until the page and workflow are
observed.

The local workflow installer downloads only the two authorized current UI
workflow files and the two pinned adaptive-crop custom-node files at the
pinned commit, disables redirects, verifies SHA-256 before staging, refuses
modified existing files, and applies through an exact transaction staging
directory. Model downloads and Python dependency installation remain separate
Hugging-Face-gated actions; `HF_TOKEN` is only a presence hint and is never
read into project state, logs, previews, plans, locks, or React state.

The fixed canonical repository link may still be opened through the typed
system-browser bridge, but it is supplemental guidance and never evidence of
provider readiness.

## ChatGPT, Codex, and provider credential boundary

The application delegates ChatGPT authentication to the official Codex App Server managed flow. It does not own OAuth tokens and does not read Codex credential storage.

Codex rules:

- no OpenAI API key field
- no API-key fallback for core analysis
- no externally managed ChatGPT token mode
- no account email, account ID, plan, usage, or rate limits in project files or locks
- no authentication values in command arguments
- no raw App Server protocol logs in production
- redact browser URLs and device codes from diagnostics
- use local stdio transport and no network listener
- terminate the child process cleanly
- keep semantic analysis read-only

Live account metadata returned by `account/read` is transient UI state.

Non-Codex rules:

- keys are saved only to Windows Credential Manager, macOS Keychain, or Linux Secret Service;
- the in-memory reference map is keyed by provider and the key value never
  crosses into React state, project state, plans, locks, logs, or screenshots;
- the endpoint and model are user-selected non-secret configuration;
- a provider switch clears stale analysis and cannot reuse another provider's
  reference; and
- the first provider request is a bounded, schema-validated capability check.

OpenRouter sign-in on the desktop opens openrouter.ai in the system browser
with an S256 PKCE challenge and a random `state`. A one-time listener on
`127.0.0.1` (never another interface) accepts only `GET /callback` with the
matching `state`, answers with a page that never echoes the code, and stops
after five minutes or on cancel. The code is exchanged once over HTTPS without
redirects, and the returned key is saved to the OS vault as the `openrouter`
credential. The free route reads no vault entry and sends no credential.

HOI4 account sign-in with Discord, Google or GitHub uses the account server's
app flow (RFC 8252 with S256 PKCE). On the desktop, `src-tauri/src/social_signin.rs`
binds a one-shot listener on `127.0.0.1` with a random port and a random
`state` in the redirect address; the verifier stays in the Rust process until a
matching redirect arrives. The page asks `POST /auth/{provider}/start` for the
provider page, and the app opens it only when it is the provider's own HTTPS
host (`discord.com`, `accounts.google.com`, `github.com`) with form-encoded
characters, through the reviewed system opener with one argument and no shell.
The listener answers only `GET /hoi4-agentic-setup/signed-in` with the right
`Host` and exactly one matching `state`; any other request gets 404 or 400 and
waiting continues. The first matching redirect ends the wait, the port closes
(no replay), and the browser gets a page with `default-src 'none'` that never
echoes the code. It stops after ten minutes, on Cancel, or when the dialog
closes. The page then redeems the hand-over code with the verifier at
`POST /auth/handoff` and keeps the session token exactly as an email sign-in.
The web edition redirects its own tab: the verifier and `state` wait in this
tab's `sessionStorage`, the return query is removed from the address on load,
and only a return whose `state` matches a sign-in this tab started within ten
minutes is redeemed (the saved entry is removed whatever the outcome).

## Secrets

Secret values do not enter logs through debug formatting, are not copied automatically, do not enter crash reports, are not stored or hashed, are not shown in previews, and are injected only into the approved request header or the isolated, hash-verified Meshy bootstrap/route. The bootstrap removes the key before every dependency child; Blender, Git, uv, npm setup, and downloaded setup code never receive it. Blender routes declare no Meshy environment. State-bearing renderer calls blank the Meshy password draft before Tauri IPC; planning receives only the vault-backed opaque reference. The optional flattened Chat export rejects secret-shaped paths and content before staging. `workflow.super_events` has no credential or environment requirement and never creates a vault reference; its unselected state must not add Super Events-specific `AGENTS.md` guidance.

## Command execution

Represent commands as executable plus argument array. Do not build a shell string for ordinary execution. A checked repository wrapper is a verified managed artifact. The HOI4 Agent Tools wrapper is never executed: it locates a current-user npm prefix whose exact full package tree is copied through no-follow reads into a private tree before an OpenJS-signed Node runtime starts the private entry. Meshy never uses a project credential-bearing wrapper: Codex invokes the absolute installed HOI4 Agentic Setup executable with one fixed CLI marker. That app-owned boundary revalidates and privately copies the complete lockfile runtime, copies Node before exact native publisher verification, re-hashes both private identities immediately before spawn, clears Node influence variables, and only then passes `MESHY_API_KEY` to the exact private entry. Display arguments in a safely escaped form with secrets removed. Desktop-supervised children do not request an interactive terminal; Windows launches use `CREATE_NO_WINDOW` so the app remains independent of a visible console.

Read-only Git inspection runs with system and global configuration disabled,
optional locks and prompts off, an empty credential helper, inert hook and
attribute paths, no external diff, no replace objects, and file/ext transports
disabled. Before spawning Git, the core parses the bounded local `.git/config`
without includes and rejects executable aliases, hooks, filters, credential or
transport helpers, URL rewrites, and other external-process settings. Submodule
paths come from a bounded direct `.gitmodules` read; scanning does not recurse
through submodule Git processes. This isolation does not make a PATH-discovered
Git executable independently trusted.

## Privilege

Core setup runs as the current user and does not request administrator or root privileges. A dependency action that requires elevation is separately disclosed and approved. Core setup remains usable without it.

## Codex security settings

Incoming values such as `danger-full-access` and `approval_policy = "never"` are security-sensitive. Show them as explicit choices and record the result.

## One-click agent start and command permissions

The start button of a managed mod opens Claude Code or Codex in the mod folder with a short first message. Working without permission questions is the default for every agent, and Setup does not ask about it. The review and the start button state it in one plain sentence: "The agent runs commands on this computer without asking each time."

- **Claude Code** is started with `--permission-mode bypassPermissions` from this button only. Claude Code ignores that mode in project settings, so nothing is written for it and the user's own settings are never touched. A hand start elsewhere follows the user's own settings.
- **Codex** keeps `approval_policy = "never"` and `sandbox_mode = "danger-full-access"` from the kit's `.codex/config.toml`. Setup never edits that kit-managed file and writes nothing to `~/.codex`.
- **The switch** "Command permissions" in the agent settings turns this off for one mod. Claude Code then starts without the flag, and Codex starts with `--ask-for-approval on-request --sandbox workspace-write`, whose flags override its config. With the switch on Codex gets no extra flags. The setting is kept in Setup's own settings folder, keyed by the mod folder.
- **Stays on in every mode:** the kit's deny rules and hooks, and the protection of secret-like files. Before the first start, a mod that uses Git is committed (hooks do not run, and files with secret-like names are not staged), so everything the agent changes can be compared with that point.
- **Never pre-answered:** the client's own trust question for the folder and its approval of project MCP servers. Setup passes no trust flag, no `enableAllProjectMcpServers` and no approved server list. The start message says these questions come first and must be answered in the client.
- **Features** that are stable, free and useful are turned on in project files only. For Claude Code, Setup merges longer MCP start and call timeouts under `env` in `.claude/settings.local.json` (a project-local, Git-ignored file), adds only keys that are absent, and records them. Removing Setup takes back exactly those keys, and only while they still hold the value Setup wrote. Skills, subagents, hooks and the project MCP servers come from the installed package, and the Ready screen lists what is on. Nothing experimental and nothing that costs money is switched on.
- **Detection** only checks that a client's command is on `PATH` or that its desktop app is in a standard folder. Nothing is run. A client that is not found is reported as "not found on this computer", never as not installed, because a portable copy, another folder or a terminal-only install cannot be seen. Picking it asks once, with its official install page, "Use it anyway" and choosing another.
- The client programs started are the ones verified by their publisher check (Claude Code and Codex). The first message holds no quote, percent or shell characters, so it passes through every terminal start line unchanged.

## Supply chain

- exact commit
- per-file SHA-256
- package source and version policy
- visible global installs
- observed external dependency versions and hashes
- future signed manifest support

## Logging

Structured logs contain transaction, stage, component, operation, approved relative path, hashes, duration, status, and sanitized error. They exclude secrets, raw environments, full user documents, and provider responses that may contain credentials. Transaction failure messages are credential-shape redacted, including quoted JSON fields and unquoted key assignments such as `client_secret=...`, and bounded to 2 KiB on a UTF-8 boundary before journal persistence. They are sanitized again when a current or legacy journal is read and defensively redacted before Recovery Details or a transaction/rollback command error displays them.

## Privacy

No telemetry in version 1. Update checks contact only the selected source after a project is opened or configured. Recent projects and scan findings stay local.

## Security tests

Traversal, symlink races, Windows junction escape, case collision, reserved names, huge files, malformed TOML, command injection, environment injection, secret redaction, crash reporting, interrupted apply, compromised manifest fixtures, and hostile local Git configuration rejected before process start. Recovery tests persist quoted, unquoted-assignment, prefixed, and multibyte credential-shaped transaction errors, read an unsanitized legacy equivalent, and assert that neither the journal API nor any transaction error surface exposes the raw value.

## Provider input disclosure

Every existing-project provider request has a visible input manifest. The user can remove files or excerpts before transmission. Exclude binaries, `.git/`, credential stores, environment files, secrets, provider caches, large generated assets, and any path outside approved roots. Hash the approved input and validate the response schema before showing proposals.

## Application updates

Application updates use a fixed HTTPS GitHub Release metadata endpoint and a
Tauri updater public key embedded in the app. The private updater key exists
only in the protected release environment and signs final package bytes after
platform signing. A metadata, platform, version, URL, download, or signature
failure leaves the running version unchanged and does not block mod setup.
When a newer signed version is found on startup, the app begins the verified
download, replacement, and restart automatically. A failure leaves the running
version usable and permits a retry; signature verification cannot be bypassed.
Release curation stream-verifies every final update artifact with the embedded
public key before metadata is published, catching stale or mismatched signing
keys before users can receive an unusable update.

## ChatGPT source package export

The export command accepts only a validated existing project root, a validated
existing external directory, and a fresh file-ID selection returned by Rust.
It re-reads each regular file without following links, checks UTF-8, size,
secret-shaped content, archive-relative names, and collisions, then writes a
new uncompressed ZIP through a create-new temporary file and atomic rename.
The destination is never the project root, an existing archive is never
overwritten, no credentials are read, and a failed export removes only its
temporary output. It does not require an installation lock; eligibility comes
from the bounded source scan, while credentials remain outside the project.

## Native Linux trust and credentials

Linux hosted-provider credentials use the desktop Secret Service through the
synchronous keyring adapter with Rust cryptography. The opaque provider name is
`linux_secret_service`; the service is `com.klimpaskov.hoi4-mod-setup`, with
`target=default` and `username=<opaque credential reference>` attributes.
A missing or locked desktop service reports unavailable. There is no plaintext,
project-file, or environment-file fallback. The source image adapter reads the
same exact attributes through the fixed `/usr/bin/secret-tool` route.

Reviewed native system tools currently support Debian/Ubuntu package routes.
Canonical Python, Node, browser, and terminal executables must be root-owned,
not writable by group or others, and match a protected root-owned dpkg checksum
receipt. Normal system launcher symlinks are resolved once to the regular,
link-free executable. MD5 is only the protected distro file-change receipt;
process execution remains bound to a freshly checked SHA-256. Other package
databases and arbitrary user-installed Python/Node binaries are unavailable
until a separate trust route is implemented.

Linux Claude Code bytes are matched to the official publisher HTTPS manifest's
platform SHA-256 and size. Codex native bytes are matched to the digest in the
publisher's exact GitHub release identity document. This establishes publisher
HTTPS origin and content identity; it does not claim independent Sigstore
attestation verification. Version candidates come from bounded paths/package
metadata, never by executing an unverified client. The exact verified digest is
carried into every direct account-bearing spawn; account storage remains owned
by the client, and the app never reads tokens.

Supervised Linux children and the browser dispatcher receive the fixed system
PATH `/usr/bin:/bin`, excluding user PATH shims. Only reviewed non-secret
DISPLAY, Wayland, D-Bus, XDG runtime/config/data/cache, and home routing values
are retained. Native terminal handoff opens the project folder and tells the
user to run Claude Code or Codex; it does not claim the terminal independently
verified or started the client.

Native HOI4 Agent Tools use the source-declared XDG current-user npm prefix and
platform-specific complete-tree evidence. The launcher symlink is a locator,
never an executable trust source. Every package link must match the exact
manifest-declared relative path and literal target, resolve to a contained
regular file through no-follow reads, and participate in the complete tree
hash as `symlink\0` plus the target bytes. Only those exact internal links are
recreated in a private runtime copy, which is rehashed before Node starts.
Native coding-client registrations use verified absolute Node plus the
absolute package entry, preserve source environment settings, and pass normal
conflict review. MCP health performs only initialize and tools/list.

## Windows MCP prefix binding

The reviewed Windows bootstrap installs HOI4 Agent Tools into the exact
current-user `APPDATA/npm` prefix. Health and loaded-native-file checks use that
prefix directly, validate its link boundary, and never choose a wrapper from
PATH. An older same-named global command cannot authorize or redirect a probe;
a missing reviewed-prefix locator fails without falling back elsewhere.
Windows coding-client registrations carry the absolute reviewed-prefix wrapper
and an empty argument array. This preserves the source's Windows wrapper
contract and permits its authorized Node installation to happen after planning.
The app never executes the wrapper: private package-tree health still runs only
the independently verified Node executable and source-bound JavaScript entry.
Client registration changes use the ordinary review and conflict checks.

## Web edition

The web edition (`docs/38_web_edition_and_improvement_plan.md`) runs the same
core in a browser tab and never mutates a project in place.

- The dropped folder stays in the tab. The worker reads it into memory with the
  desktop scan's bounds; skipped folders (`.git`, `node_modules`, virtual
  environments) are never read.
- The built page has a Content Security Policy with `default-src 'none'`,
  `script-src 'self' 'wasm-unsafe-eval'`, no inline script, and a
  `connect-src` limited to the GitHub API, `raw.githubusercontent.com`, and
  the reviewed assistant hosts. Every bundled script and stylesheet carries
  SRI, and `build-info.json` publishes each deployed file's SHA-256.
- Source files are downloaded only at an exact commit and accepted only after
  the core's size and SHA-256 check. The IndexedDB cache is keyed by that hash
  and every cached file is checked again before use.
- An assistant API key is held only in the open tab's memory, sent only in
  the selected provider's request header, and never written to storage, the
  worker, the lock, or the ZIP. The provider receives the scan findings the
  desktop would show it, never file contents beyond those excerpts.
- The **Network** panel lists every request the page made.
- The free assistant sends no user credential. Its relay holds the
  maintainer's OpenRouter key as a Cloudflare Worker secret; the key is never
  in the repository, the page, the desktop app, a lock, or a log. The relay
  sends only what the core's request holds, in a shorter form, to the models
  listed in `relay/wrangler.toml` (OpenRouter with that key, Cloudflare Workers
  AI through the Worker's own binding), with size and
  per-address rate limits, and reports upstream key failures as the free
  route being unavailable (`relay/README.md`).
- OpenRouter sign-in uses OAuth PKCE. The verifier stays in the setup tab's
  memory; the callback page receives only the code and `state`, removes them
  from the address bar, and hands them back over a same-origin channel. The
  returned key is treated exactly like a typed one.
- A local model assistant may only use an `http(s)://127.0.0.1`,
  `localhost`, or `[::1]` address; the CSP allows those origins and no other
  plain-HTTP host. A hosted route's address cannot be changed.
- Documents added as context reach a provider only as the core's redacted
  `@context/` excerpt; images never reach a provider. Maintenance fetches an
  installed file's source at its locked revision only to rebuild a merge base,
  and the core checks it against the lock's hash before use.
