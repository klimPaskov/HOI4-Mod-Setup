# Source audit and verification record

## Audit scope

This planning package uses two evidence sets:

1. The project files supplied with the request, including all Markdown skills, all supplied subagent TOML files, the project instruction file, the mechanics guide, and the current event, cluster, and scenario catalog CSV snapshots.
2. The historical audit in `source-audit/live_repository_inventory.json` records immutable source revision `4c06817803a6c64ae54d43063d019617fd991c24`. Its inventory remains valid historical evidence, not the current app pin. The package includes canonical Claude sources and native client projections, portraits, the offline wiki, bounded 3D tooling, the published HOI4 Agent Tools 4.0.3 contract with explicit Windows/Linux integrity, and the verified optional Windows Live Tools release.

The current app pin is `package-2026-10-14.1`, manifest publication commit
`9799c33ee0b1e5c9c5e2913b3ff7f93b40ce6175`, generated from source commit
`4ce68a2f090de9fc885b63b1398b9f8999b84fbf`. The
checked-in app manifest is that published manifest without the retired
live-testing option and the retired Comfy Cloud portrait components, and with the current account name in its links, with Git blob `3c0fc5297bf5ebef503e293c2389b5fd36ba05c8`;
its SHA-256 is `7ffc73251e6efef6706767d7d0e95a933e5c94cfbcd5d8cb741f0de87df35e44`.
This delta adds a source-verified private npm toolchain and matching guidance,
without changing MCP package/tree/entry pins. Source CI verified Windows/Linux
x64 with Node 22 and 24. Runtime resolution still binds the manifest and every
selected file to one immutable commit.
The machine-readable binding for this current fixture is
`source-audit/current_manifest_identity.json`; tests use it instead of the
historical repository inventory.

Historical machine-readable inventories remain in `source-audit/uploaded_sources_inventory.json` and `source-audit/live_repository_inventory.json`. Their revision fields identify the snapshots actually inspected; current file evidence is in the canonical `source-manifest/hoi4-mod-setup.manifest.json`.

## Fully read and processed

The supplied text sources were loaded, parsed, section-indexed, and reviewed. This covers `AGENTS(4).md`, `CHAOS_REDUX_MECHANICS(4).md`, every supplied skill Markdown file, every supplied `chaosx_*.toml` subagent file, and all three supplied catalog CSV snapshots.

The live repository inspection re-inventoried every manifest-declared skill and
Codex subagent path and verified its immutable Git-blob evidence. The current
sync inspected the added and changed contract surfaces, including:

- `README.md`
- `AGENTS_template.md`
- `AGENTS_chaos_redux.md`
- `.codex/config.toml`
- the generic 3D skill and 3D subagent
- the Debug and Playtest skill, portrait router, AI probability auditor, and
  event UI worker
- `.tools/3d_pipeline/bootstrap_3d_workflow.py`
- the bounded `blender_hoi4` adapter, worker, profiles, and Meshy contract
- the app-owned Meshy launcher contract plus Blender Lab and production Blender adapter wrappers
- the checked-in 3D dependency record
- `docs/systems/hoi4_agent_tools_mcp_integration.md`
- the offline wiki directory structure and observed page names
- the wiki snapshot marker filename
- `.gitignore`
- the source-declared Codex and provider configuration
- native Claude Code, Cursor, Qoder, and OpenCode settings, MCP files, maps,
  and projected agent trees
- `.tools/sync/` generators and drift checks for canonical Claude sources

Unchanged workflow prose remains covered by its prior full-read audit plus the
new exact path, size, and SHA-256 inventory. The current sync does not claim a
fresh line-by-line semantic review of every unchanged wiki or workflow file.

## Verification limits

The body of every offline wiki article was not fully read. The installer design inspected the distribution, observed page set, required core page names, and snapshot marker. Binary media in the wiki and visual reference libraries were not individually inspected. Their paths, containment, hashes, and component ownership belong to installation validation.

The root `LICENSE` declares Apache-2.0 for original package code and guidance. Third-party material retains separate terms; the package license does not establish missing wiki or inherited visual-asset rights. Wiki provenance remains `repository_only` and its formal license status remains `not_found`.

The schema-5 manifest at `cbefeb75cb469ec8b851baa542de53c47dcd754e` was generated from `7c3667037abd32422e5b9073add36098f208be17`. Its exact Git-blob SHA-256 is `2d2b2908959fa7ddd0148cbf8575a841d597776b0f735438288f3c2e76b0025c`; it contains 1665 file-evidence records. The MCP pin comes from npm registry integrity and a clean isolated published-package installation. Runtime resolution verifies every selected blob against the same immutable source revision before staging.

### Corrected publication declarations

The publication now names the implemented Technology Tree Viewer tools exactly
as `hoi4.tech_inspect` and `hoi4.tech_render`; comparison uses
`hoi4.tech_inspect` with `mode: "compare"`. It also
declares `uv` as a required 3D tool and binds the reviewed bootstrap arguments,
network access, expected external writes, current-user privilege, and rollback
boundary. The upstream workflow regenerates manifest file evidence whenever a
declared source tree changes, so new or changed skills and subagents can be
consumed by the app without releasing a new app binary.

## Live repository inventory

| Group | Observed role |
| --- | --- |
| `.agents/skills/` | Generic reusable HOI4 workflows |
| `.codex/agents/` | Generic bounded Codex subagents |
| `.codex/config.toml` | Codex and MCP configuration example |
| `.tools/3d_pipeline/` | Optional 3D bootstrap and support files |
| `hoi4_wiki/` (earlier `paradox_wiki/`) | Offline Markdown snapshot and media |
| `AGENTS_template.md` | Mod-agnostic project instruction template |
| `AGENTS_chaos_redux.md` | Full project-specific example |
| `README.md` | Setup guidance and repository overview |

Generic skills reviewed:

- `hoi4-3d-model-pipeline`
- `hoi4-debug-playtest`
- `hoi4-decisions-missions`
- `hoi4-events`
- `hoi4-feature-assets`
- `hoi4-feature-planning`
- `hoi4-focus-trees`
- `hoi4-frame-animation`
- `hoi4-improvement-loop`
- `hoi4-mtth`
- `hoi4-subagents`
- `hoi4-text-audio-research`

Selected-only workflow skills reviewed:

- `hoi4-portrait-production`
- `hoi4-comfyui`
- `hoi4-comfyui-local`
- `hoi4-comfyui-runpod`
- `hoi4-super-events`

Generic subagents reviewed:

- `hoi4_3d_model_pipeline`
- `hoi4_ai_probability_auditor`
- `hoi4_asset_source_researcher`
- `hoi4_audio_researcher`
- `hoi4_country_package_auditor`
- `hoi4_decision_mission_auditor`
- `hoi4_documentation_curator`
- `hoi4_event_ui_worker`
- `hoi4_feature_completion_auditor`
- `hoi4_focus_tree_auditor`
- `hoi4_generated_feature_art`
- `hoi4_icon_artist`
- `hoi4_improvement_loop_planner`
- `hoi4_localisation_auditor`
- `hoi4_quote_remark_researcher`
- `hoi4_repo_explorer`
- `hoi4_scripted_system_architect`
- `hoi4_skill_maintainer`
- `hoi4_spreadsheet_doc_worker`

Selected-only workflow subagents reviewed:

- `hoi4_portrait_creator`
- `hoi4_super_event_art_researcher`
- `hoi4_super_event_audio_researcher`
- `hoi4_super_event_quote_researcher`

## Findings that shape the product

### Exact commit content must be authoritative

Repository directory pages and cached listings can lag or differ. The application must resolve a commit first and expand that exact tree. A branch directory listing alone cannot define an installation.

### MCP configuration has explicit Windows and Linux routes

The source declares Windows `hoi4-agent-tools.cmd` and native Linux `hoi4-agent-tools` targets with separate complete package-tree evidence. Linux uses a current-user XDG npm prefix and two exact contained links; the app registers verified native Node plus the absolute server entry for each selected client. macOS keeps its unsupported core-server state.

### Current 3D setup is Windows-oriented

The bootstrap, production `blender_hoi4` adapter, and wrappers use `.cmd`, PowerShell guidance, `winget`, `blender.exe`, Windows Program Files, and LocalAppData. The app must not invent Homebrew packages, shell scripts, Blender paths, or macOS commands. On macOS and Linux, this optional workflow is `unsupported_platform` until the repository adds a route.

### 3D version policy documentation has drift

The README describes pinned dependencies. The bootstrap resolves several dependencies at setup time and records observed versions and hashes. The app must show executable repository behavior as the source of truth, preserve the exact observed resolution in the project lock, and surface the wording mismatch to maintainers.

### Generic files still contain project-specific examples

Some reusable skills include absolute Chaos Redux paths or project-specific reference locations. The scanner must report them. AGENTS adaptation must replace, preserve by explicit approval, or remove them. They cannot become defaults for another mod.

### Wiki provenance is incomplete

The wiki is a Markdown and media tree with an observed marker `_last_updated_on_27_Nov_2025.txt`. No formal source or license metadata was verified. The app may install repository content, but it must show provenance as repository-only and licensing as unverified.

## Catalog observations

The supplied Chaos Redux event catalog snapshot contains hundreds of mixed-state records, including finished, new, needs-testing, blank, malformed, and shifted rows. The cluster and scenario snapshots contain smaller registries. This supports evidence-backed schema validation, explicit source ownership, and a rule against silent normalization. The application does not edit these catalogs during setup.

## Source precedence

1. The exact live repository commit defines the current reusable package.
2. Supplied project files define Chaos Redux-specific expectations and deeper examples.
3. Differences are recorded and reviewed. They are never silently resolved.
4. Repository scripts define actual executable behavior. Documentation remains guidance and evidence.

## Remaining source limitations

- add formal Agentic repository and wiki license evidence when available
- publish new or changed executable routes only alongside a reviewed app-owned
  allowlisted adapter; file-only component additions remain dynamic
- retain the current immutable MCP package-tree and live tool-list health
  evidence whenever the supported package is republished

## Open-source GitHub repository references

The open-source repository additions were checked against current official GitHub documentation for repository customization and licensing, issue and pull request templates, CODEOWNERS, Dependabot version updates, and security policies on July 25, 2026.

The evidence inventory is stored in `source-audit/github_repository_practices.json`.

The package does not claim that repository settings, rulesets, signing environments, or private vulnerability reporting are active. Those require configuration in the final GitHub repository.

## OpenAI Codex integration verification, 2026-07-26

The official Codex App Server documentation was inspected for the product integration boundary. It identifies App Server as the deep product integration interface, documents stdio JSONL transport, ChatGPT-managed browser and device-code authentication, account state, rate-limit methods, and per-turn `outputSchema`.

The official ChatGPT plan help article confirms that users access Codex by signing in with their ChatGPT account and that availability and usage limits depend on current product policy.

The resulting product contract uses ChatGPT-managed authentication and does not request an OpenAI API key. Evidence is recorded in `source-audit/openai_codex_app_server.json`.
