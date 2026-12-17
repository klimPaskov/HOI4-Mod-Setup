---
name: hoi4-mod-setup-open-source-release
description: Use for Git workflow, GitHub community files, CI, dependency updates, versioning, packaging, signing, notarization, release artifacts, updater metadata, or public release maintenance.
---

# Open-source repository and release workflow

## Required sources

Read:

- `AGENTS.md`
- `CONTRIBUTING.md`
- `DEVELOPMENT.md`
- `RELEASING.md`
- `SECURITY.md`
- `docs/26_open_source_github_workflow.md`
- `docs/29_repository_inventory.md`
- `.github/`

## Repository rules

- Keep `README.md` user-facing.
- README screenshots use the sanitized development fixtures documented in
  `docs/screenshots/README.md`. Wait for the expected heading and controls,
  inspect the captured image, and keep its format, extension, and README link
  consistent; a completed navigation can still produce a blank capture.
- Regenerate documentation captures with `pnpm docs:screenshots`; the headless
  browser suite owns the mapping and Pages reuses `docs/screenshots/` directly.
- Document the provider-neutral setup in README, including the Claude account/Claude Code default, explicit setup-assistant/model selection, honest local/hosted routes, its separation from later development clients, and the independent ChatGPT project-source flatten option.
- Use pull requests for `main`.
- Require stable status checks through a ruleset.
- Keep CODEOWNERS current for sensitive paths.
- Use issue forms for actionable reports.
- Route vulnerabilities through private reporting.
- Use weekly Dependabot version updates for npm, Cargo, and Actions, grouped to
  at most one open version-update pull request per ecosystem.
- Review sensitive dependency changes manually.
- Dependency bumps follow the pinned toolchain and the shared Tauri line:
  - `rust-toolchain.toml` pins Rust 1.90.0, so lock Cargo updates with
    `CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS=fallback cargo update` (and for
    `fuzz/Cargo.lock`); a crate that needs a newer Rust (the Tauri 2.12 crates,
    tauri-plugin-dialog 2.8, tauri-plugin-updater 2.14, tauri-build 2.7,
    uuid 1.29) waits for a toolchain bump in `rust-toolchain.toml` and every
    workflow.
  - `@tauri-apps/api`, `@tauri-apps/cli`, the `tauri` crate and its plugins
    move together on one minor.
  - `toml` 1.x parses a *value* with `str::parse::<toml::Value>()`; every
    TOML document goes through `toml::from_str`.
  - The core's `getrandom` dependency exists only to enable `wasm_js` on the
    copy that `jsonschema` and `ahash` use; keep it on the same minor as that
    copy.

## Product name

- The product name is HOI4 Agentic Setup. Keep `productName` (`HOI4 Mod Setup`), the bundle identifier,
  app data folders, registry keys, the `hoi4-mod-setup` package and binary names, and the `HOI4-Mod-Setup-*`
  release asset names: installers, the updater, and published download links match on them. Show the new
  name through window titles, `bundle.macOS.bundleName`, the runtime package name (macOS app menu),
  `src-tauri/linux/main.desktop`, and release-note titles. `RELEASING.md` explains the full list.

## Git workflow

Use focused branches and Conventional Commit messages. Rebase personal branches on current `main` before review. Use `--force-with-lease` only on a personal review branch. Never force-push or delete protected release history.

## CI rules

- `Publish project page` (`pages.yml`) builds the web edition with the
  wasm-bindgen CLI version from `Cargo.lock`, checks it, and deploys it at
  `/app/` beside `site/index.html`. The page's `build-info.json` lists the
  SHA-256 of each deployed file, which must match the CI `web-edition`
  artifact for the same commit.

- `Released app E2E` is a read-only, remote-only acceptance workflow for an
  immutable published Windows installer. It has no signing/publication secrets,
  uses clean installer-registration preflight, pins artifact bytes and official
  mod inputs, and uploads only named screenshots and sanitized result metadata.
  It must not alter the published binary, mock application IPC, or imply that a
  deterministic loopback planner validates real provider authentication.

- `Candidate acceptance` consumes the Windows artifact from the same successful
  native CI workflow, verifies its complete hash inventory and exact build SHA,
  then runs the real wizard in fresh hosted profiles. Candidate reports never
  stand in for signing/publication evidence. Historical released-app acceptance
  is a separate manual workflow, so a known old-release failure is not hidden or
  treated as the result of a newer candidate.

- Every job running `pnpm test:e2e` first runs `pnpm test:e2e:install` to
  install the pinned Playwright browser and required OS libraries. This gate
  now executes browser interactions rather than checking HTML source text.

- Default workflow permissions are read-only.
- Source builds use repository-owned scripts.
- Tagged builds derive and validate one semantic version across the package manifest, Tauri configuration, metadata, and exact tag.
- Pull requests from forks do not receive release secrets.
- Check names remain stable once rulesets depend on them.
- Platform build jobs run on real Windows, macOS, and Linux runners.
- Current GitHub-hosted macOS packaging labels are `macos-15` for arm64 and `macos-15-intel` for x64; do not restore retired `macos-13` or `macos-14` labels.
- Native desktop jobs run the repository-owned UI gates, Tauri package verification, GUI-subsystem verification for the Windows native executable, and bounded launch smoke after the package is built.
- Windows architecture verification requires the native Tauri executable to match the target machine type; the packaged NSIS bootstrap may be 32-bit, but it must still be a valid PE image.
- On macOS, Tauri's DMG bundling removes the temporary `.app` bundle after packaging; `scripts/run_desktop_e2e.mjs` therefore accepts the still-present `target/release/hoi4-mod-setup` binary as a packaging smoke fallback.
- Pull-request package verification accepts GitHub merge refs; semantic tag and tag-target checks are enforced only when the release workflow enables `HOI4_MOD_SETUP_REQUIRE_RELEASE_IDENTITY=1`.
- Fuzz targets compile in CI from the pinned Rust toolchain.
  Linux core-only fuzz compilation installs `pkg-config` and `libdbus-1-dev`
  before its Cargo check: Secret Service remains a native core dependency even
  without the optional desktop feature. Keep the dependency/order regression
  in `scripts/test_linux_release_gates.py`.
- Generated artifacts are uploaded only after tests pass.
- Linux CI runners install the Tauri/WebKit/GTK build dependencies before all-feature Rust checks; Ubuntu 22.04 x64 native jobs build and test both AppImage and Debian packages.
- Release runners install the pinned Python validation dependencies before invoking repository-integrity checks, and publication asset arguments are built from an explicit file list rather than an unexpanded recursive glob.
- Tauri native bundles are copied from the workspace-root `target/release/bundle` or the alternate `src-tauri/target/release/bundle` layout; when `HOI4_MOD_SETUP_BUNDLE` is set, only the validated requested `nsis`, `dmg`, `appimage`, or `deb` subdirectories are copied; Linux uses `appimage,deb` so stale cross-target packages cannot enter a release. `src-tauri/icons/app-icon-source.png` is the reviewed source for generated Windows and macOS icon assets.
- Keep only desktop icon outputs in source control. Android/iOS icon
  trees and the unreferenced duplicate Tauri `windows-schema.json` are ignored
  because mobile platforms are not supported release targets.
- Release build jobs are tag-only and attach the protected `release` environment to the signing and publication jobs. Windows and macOS signing inputs are kept in separate platform steps; Apple secrets are injected only into the official-signing step, while the community path receives no Apple credentials. Cleanup removes temporary private material and disposable macOS keychains.
- The publish job consumes only the curated artifact from `scripts/prepare_release_assets.mjs`, which rechecks every downloaded platform manifest, source/tag/architecture binding, package hash, signature evidence, and exact platform set. It refuses to reuse an existing tag release and creates a normal release only after every gate passes.
- Stable publication accepts only an annotated, unsuffixed `vMAJOR.MINOR.PATCH`
  tag. Before undrafting, the write-scoped job verifies the exact remote asset
  name set, downloads all uploaded assets, and compares their SHA-256 values to
  the already curated local bytes. Manual preview publication remains a
  separate workflow rather than a no-op stable dispatch route.
- Every native release build runs the focused project lifecycle acceptance
  tests for launcher-ready first-install resume, modification-preserving
  repair/removal, and exact apply/rollback restoration before uploading its
  platform artifact.
- The manually dispatched `development-preview.yml` uses `scripts/prepare_preview_assets.mjs` to recheck exact source, platform, architecture, package hashes, and notices before publishing one user-facing semantic-version prerelease; the workflow refuses to reuse a published tag, receives no stable signing credentials, and keeps the GitHub prerelease label.
- Preview and stable publication scripts use deterministic installer names (`HOI4-Mod-Setup-windows-x64-setup.exe`, `HOI4-Mod-Setup-macos-arm64.dmg`, and `HOI4-Mod-Setup-macos-x64.dmg`, `HOI4-Mod-Setup-linux-x64.AppImage`, and `HOI4-Mod-Setup-linux-x64.deb`). Preview release notes lead with five direct installer bullets. Hashes, metadata, provenance, notices, and SBOM remain in CI evidence and are verified before publication. Stable releases add `latest.json` and the two signed macOS app archives beside the five installers.
- Platform-native lockfiles can contain legitimate optional packages for only one runner (for example, a Windows or macOS bundler). Preview and stable curation therefore require identical source, package, and platform evidence but merge the verified platform SBOM and third-party notice inventories into one deterministic union; they must not reject a release merely because those inventories differ by platform.
- `scripts/prepare_release_assets.mjs` writes the stable union back to the
  internal `release-artifacts/` evidence root, and
  `scripts/prepare_preview_assets.mjs` writes the preview union back to
  `preview-artifacts/`. The workflows upload those dependency-evidence files
  separately from the public publication assets; curation must not put the
  internal inventories into the public asset set.
- `scripts/generate_sbom.mjs` derives a CycloneDX dependency inventory from the locked pnpm and Cargo metadata and places `SBOM.cdx.json` in native release output. `scripts/generate_third_party_notices.mjs` separately derives the human-readable license inventory. Neither is a substitute for reviewing bundled assets or complete dependency license text.
- Windows and macOS signing changes package bytes after the unsigned build manifest. Linux updater signing authenticates both final package files. Every signing job records package-bound evidence and regenerates the complete internal manifest; curation cryptographically verifies final updater bytes against the embedded public key.
- The reusable ChaosX community PFX and encoded password live only in encrypted
  GitHub Secrets. The workflow decodes the PFX into the runner temporary directory,
  loads its public identity ephemerally, signs without network access, and removes
  the temporary PFX in an `always()` cleanup step.
- Stable publication first creates a draft from the exact eight public assets:
  five installers, `latest.json`, and two macOS update archives. It verifies
  the remote draft state and exact downloaded bytes, and only then changes it
  to a normal public release.
- A publication job that intentionally omits source checkout must pass
  `--repo "$GITHUB_REPOSITORY"` to every `gh release` command; it must not rely
  on Git metadata being available in the runner workspace.
- Video editing and hosting belong to the editors. The README uses an approved
  external video link with a repository thumbnail; video files remain outside
  Git, updater metadata, and the curated installer asset set.

Use the package scripts as the stable local release surface: run
`pnpm release:build`, `pnpm release:verify`, `pnpm desktop:e2e`, and
`pnpm installer:e2e` for a native package; run `pnpm release:prepare` only when curating final release
assets. Read the configured version from `package.json`, Tauri
configuration, Cargo metadata/lock, and the tag instead of copying a temporary
version into a skill.

The **Deploy free assistant relay** workflow (`.github/workflows/relay.yml`)
is manual only, read-only to the repository, runs in the `free-assistant`
environment, tests the relay first, and pins `wrangler` to an exact version.
After a first deploy, set `endpoint` in `src/free-assistant.json`; the web
build's CSP and `check_web_build.mjs` allow that origin automatically.

## Release rules

Stable release-note curation includes the configured version's `CHANGELOG.md`
section after the installer links, keeping feature and experimental-route
limitations attached to the published release.
Missing or empty version sections fail curation; test both rejection paths so a
release cannot silently drop its changes or experimental-route limitations.

Use semantic version tags. Prepare each release through a pull request. Build
from the exact annotated tag commit. Publish only through the gated tag
workflow.
Use `pnpm version:set` to synchronize package, Tauri, Cargo metadata and both
the workspace and fuzz Cargo lockfiles. Fuzz compilation must not leave an
uncommitted application-version change in its lockfile.
The version-sync script is idempotent: rerun `pnpm version:set -- <version>`
after a transient file-lock or interrupted partial sync to repair only the
remaining files. After a rerun, inspect every synchronized version source and
the diff; do not copy a temporary version into this skill.

Stable release evidence includes:

- user-facing Windows `.exe`, macOS `.dmg` for each supported architecture,
  and Linux x64 `.AppImage` and `.deb`, with extension and platform checks
- a ChaosX Authenticode signature on community Windows builds and an ad-hoc
  codesign signature on community macOS builds; official credentials upgrade
  these to Azure Artifact Signing and Apple Developer ID/notarization
- release notes
- migrations and compatibility notes
- internal SHA-256, third-party-notice, CycloneDX SBOM, source-binding, and
  signing evidence that is not uploaded as public release clutter
- clean-machine install, launch, uninstall or app-removal results
- a Windows installer smoke profile with no pre-existing product registration,
  a fail-closed registry preflight that also refuses matching legacy
  machine-wide installs, plus post-test proof that the temporary install path
  is absent from both filesystem and product/uninstall registry keys
- a separate 60-second bound for the broad legacy machine-wide uninstall scan;
  keep fixed current-user registry reads and deletes on their 10-second bound

Never move a published tag. Withdraw a bad release and publish a new version.

The current release workflow builds Tauri packages on explicit Windows x64,
macOS arm64, macOS x64, and Linux x64 runners, verifies exact PE, Mach-O, or ELF64 architecture
and package extension, then signs and rehashes each package before curation.
When `HOI4_MOD_SETUP_RELEASE_SIGNING_CONFIGURED=false`, Windows uses the protected
`WINDOWS_COMMUNITY_PFX_BASE64` and `WINDOWS_COMMUNITY_PFX_PASSWORD_BASE64`
secrets to apply an untimestamped `ChaosX` Authenticode signature; macOS ad-hoc
signs the app before rebuilding each DMG. When the variable is `true`, Windows uses Azure Artifact Signing through
OIDC and macOS uses the protected Developer ID P12 plus notarization. Signature
verification is performed by the platform job before publication; metadata
alone cannot pass. Active main and `v*` tag rulesets protect reviewed
publication. Third-party Actions are pinned to reviewed full commit SHAs.

The Azure route requires the OIDC secrets `AZURE_CLIENT_ID`,
`AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID`, plus the protected endpoint,
account, profile, signer, and RFC 3161 timestamp variables documented in
`RELEASING.md`; it signs only the generated Windows package and never stores a
PFX or private key in the repository.

The required platform-verification mode rejects local uncommitted builds whose
source revision is `unresolved-local`; release builds bind metadata to the
checked-out `HEAD`, current protected `main`, and the annotated tag target before
a package is treated as release evidence. A local build may still produce an unsigned
inspection artifact, but it is not release evidence.

`actions/checkout` may materialize a pushed annotated tag as a lightweight local
ref. The release source gate fetches that one exact remote tag ref before checking
its object type and peeling its commit; do not weaken this to trust the checkout ref.

The Ubuntu release-validation job installs the same Tauri system libraries as the
Linux CI compile job before running all-feature Clippy and tests. Ubuntu 22.04 native Linux jobs separately provide AppImage/deb packaging and
installer evidence; do not substitute a portable-core compile for native gates.

Community Windows signing decodes the protected reusable ChaosX PFX only into the
runner temporary directory, signs without a timestamp or network request, verifies
the embedded signer thumbprint and non-hash-error status, and removes the temporary
PFX afterward. Official Azure signing retains the configured RFC 3161 timestamp
route. The signing job has a hard twenty-minute limit.

## Linux release contract

Build Linux x64 packages on `ubuntu-22.04` with
`HOI4_MOD_SETUP_BUNDLE=appimage,deb`; Ubuntu 24.04 is a development-verification
host, not evidence of compatibility with the older release baseline. Run
`scripts/install_linux_dependencies.sh` before building. It owns GTK/WebKitGTK,
libsecret, `secret-tool`, D-Bus, FUSE, and Xvfb prerequisites. Debian packaging
adds `libsecret-tools` to the automatically generated runtime dependency set.

`release:verify` must validate the native and extracted application ELF64
architecture, AppImage type-2 marker and contained AppRun, and Debian product,
version, and amd64 identity. Native Linux CI, preview, and release run
`desktop:e2e` and `installer:e2e` through `xvfb-run -a dbus-run-session --` with
isolated XDG profiles. Only a disposable runner sets
`HOI4_MOD_SETUP_DEDICATED_LINUX=1`; that enables real bounded `dpkg` install/purge,
refuses existing product state, and proves removal. Without the flag the local
installer harness extracts, launches, and removes temporary copies only.

Each native Linux CI, preview, and release job also runs
`env -u HOI4_TEST_IMAGE_VAULT_ADAPTER bash scripts/test_linux_credentials.sh`.
The harness creates a temporary HOME/XDG, a new D-Bus session and Secret Service,
and verifies the exact ignored native credential save/read/delete test exists
before running it. Never use a real desktop vault or inherit an external source
adapter in CI; a local source-Python crosscheck remains explicitly opt-in.

The protected, checkout-free, OIDC-free `sign-linux` job receives the updater
private key in exactly one bounded step and signs both final AppImage and Debian
files. Linux reports `signing=updater_signed` and
`method=tauri-updater-signature`; do not invent Authenticode, notarization, or
an OS signature for Linux. Curation's Rust verifier checks both final files
against the committed Tauri public key before publishing.

Publish `linux-x86_64-appimage`, `linux-x86_64-deb`, and an AppImage
`linux-x86_64` fallback in `latest.json`. The locked updater chooses the
installer-specific target first. Debian must never select an AppImage update.
The public stable set is exactly five installers, `latest.json`, and two macOS
app archives; signatures and other evidence remain internal.

Keep `Desktop E2E (ubuntu-22.04)` in the checked-in main ruleset. After all
required GitHub Actions checks succeed on current main, review then apply
`scripts/apply_main_ruleset.py --sha <main-commit> [--apply]`. It preserves
existing protection, requires the latest completed successful CI evidence,
and rejects source or policy drift. Never remove existing checks to merge.
The workflow checker and `scripts/test_linux_release_gates.py` cover these
Linux authority and evidence requirements.

## License and updater gates

The repository is licensed under Apache 2.0 in `LICENSE`, and the decision is
recorded in `docs/LICENSE_SELECTION.md`. Run `pnpm release:notices`, keep the
license and generated notices in source and binary distributions, and review
third-party notices before publication. Automatic application updates use the
fixed GitHub latest-release metadata endpoint and begin the verified replacement
and restart when a newer version is found; failures preserve the running
version and expose retry. Sign final platform bytes with
the protected Tauri updater key after Authenticode or macOS signing, embed
signatures in `latest.json`, and publish the two macOS app archives alongside
the five user-facing installers. A check or install failure must preserve the
running version and remain non-blocking.
Before curation, stream-verify every final update artifact against the exact
public key embedded in `tauri.conf.json`; existence of a `.sig` file alone is
not release evidence.

## Skill and docs alignment

Update this skill and release docs when branch policy, workflow commands, check names, packaging, signing, notarization, artifact paths, release environments, dependency automation, or publication steps change.

Planning-only prompts, schemas, examples, diagrams, source audits, and UI
references live under `docs/`; application code and user-facing community
files remain at the repository root. Keep repository validators bound to the
moved paths; release checksums stay inside build evidence rather than a public
root ledger.

The public repository is the only authoritative tree. Do not recreate a
`repository-template/` mirror of community files, skills, workflows, scripts,
or screenshots. Validate the canonical tree through `pnpm validate`
(`scripts/validate_repository.py`) instead.

## Update this skill when

Update this skill when any Git, GitHub, CI, dependency, version, packaging, signing, notarization, updater, or release workflow changes.

Stable release notes lead with the platform downloads, explain image and live-testing choices in plain language, and link the setup guide and current README. Emit community signing and notarization limits only for platforms whose verified build metadata declares community signing; do not replace signature evidence with a generic false-positive claim. The script refuses a changelog change over 400 characters or one that names a decision number or signing identifier, so write each change for a modder in one or two plain sentences.
