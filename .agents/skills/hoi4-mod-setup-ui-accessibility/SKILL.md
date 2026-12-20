---
name: hoi4-mod-setup-ui-accessibility
description: Use for wizard screens, interaction design, visual density, progressive disclosure, file previews, conflict review, progress, readiness, keyboard behavior, accessibility, or visual regression changes.
---

# Minimal desktop UI and accessibility

## Required sources

Read:

- `AGENTS.md`
- `docs/02_user_flows.md`
- `docs/17_ui_accessibility.md`
- `docs/ui-references/README.md`
- the relevant full-resolution screen references
- `docs/22_acceptance_criteria.md`
- `docs/screenshots/README.md` when adding or auditing implementation screenshots

## Design baseline

Use a clean dark desktop interface with restrained blue and violet accents.

Use seven grouped phases:

- Project
- Review
- Components
- Integrations
- Git
- Install
- Ready

Setup-assistant selection is the first compact setup step and defaults to the
Claude account/Claude Code route. State in one sentence that this choice does
not select the AI used for later development. Claude Code uses its own concise
account sign-in/check action and status; Codex uses a compact ChatGPT sign-in
with one primary action, one status line, a device-code fallback link, and a
visible cancellation action while the App Server is waiting. Known hosted
profiles auto-fill their verified model and address, show one fixed official
API-key link, one secret field, and one Connect action, and place model/address
overrides under Advanced. Claude shows the built-in 14-model catalog with
Haiku 5.5 at medium effort by default; label it built-in rather than live and
keep a bounded exact Claude model-ID field under Advanced. Unknown exact IDs
remain editable without a false catalog error and do not assume an effort.
Gemini/Grok account routes carry no experimental label, never ask for
pasted credentials, and expose Sign in, the sign-in link with Copy link and
Open link, an error with Try again, Check again, Cancel, Sign out, and a
switch to the corresponding API-key route. Local and custom profiles expose only the details they genuinely
require. Usage-limited state preserves the draft and offers retry or refresh
without pretending planning succeeded. Never show raw protocol logs, model
billing details, or technical terms such as endpoint in the normal
hosted-provider path.

The Components phase includes a dedicated Coding Environments step. Render one
accessible radio group for the required primary (Claude Code selected initially) and a
checkbox group for additional clients. Filter the current primary out of the
additional group immediately when it changes. Keep the client selection visibly
separate from setup-assistant and Core/Core plus 3D workflow choices; maintenance
uses the same controls and explains that modified files are preserved. Give each
primary choice independent name, description, and status grid cells, contain and
wrap long descriptions inside the card, and collapse the card grid to one column
before text can overlap at 200 percent scaling.

Each screen normally has:

- one title
- zero or one short supporting sentence
- one focal task
- no more than two visible content regions
- persistent navigation controls

Do not add permanent evidence sidebars, repeated status summaries, help paragraphs that restate controls, or visible technical detail that is not needed for the current decision.

## Progressive disclosure

Hide these by default:

- full evidence
- hashes
- source URLs
- dependency graphs
- complete file lists
- raw logs
- advanced settings
- command environment detail

Use `Details`, `Preview`, `Advanced`, or `Show log` controls. Preserve state when a section is opened and the user navigates back.

The Components screen's collapsed `Dependencies and file list` disclosure must
render the exact manifest-declared dependencies, platform routes, destination,
and declared file count for each component. Keep hashes and full source paths
in the dry-run evidence instead of expanding the default component rows.

Coding-environment rows show a text cue, not color, for clients whose MCP setup
the installer cannot do ("MCP is set up in the client", "No MCP support").
Clients that this app version or platform cannot install stay behind a
`Not available (n)` disclosure with their reason and are never selectable.
Ready adds one to-do line per selected manual-MCP client with its reviewed
guide. Maintenance keeps a recorded client that the chosen source version does
not offer and shows an `Installed but not in this source version` notice
instead of hiding or dropping it.

Conflict review is the exception. It may show a three-way comparison and more controls because comparison is the primary task.

## Interaction rules

- One primary action per screen.
- Back remains visible where navigation is reversible.
- Skip a screen that holds no decision, in both directions. `nextScreen` and
  `previousScreen` in `src/App.tsx` use the same named predicate (for example
  `integrationReviewNeeded`: the MCP and credentials review appears only for a
  selected Meshy workflow or a Live Tools registration), and Back never routes to a
  screen Next would skip. Cover each skip with a unit test and a browser
  Back-and-Next check in `tests/browser/wizard.spec.ts`; a documentation
  scenario may still render a skipped screen directly.
- Back never strands the user. A screen records what it was built from
  (`forwardSignature` and `visitedScreens` in `src/App.tsx`; `needs` and
  `webForwardReach` in `src/web/WebApp.tsx` and `src/web/rail.ts`). The rail
  opens earlier steps and later visited steps whose inputs still match, and
  `Return to <step>` appears when the furthest one is beyond Next. A changed
  upstream input closes the steps after it; never clear entered data on Back.
  Cover forward navigation and invalidation in `src/forward-navigation.test.tsx`
  and `src/web/forward-navigation.test.tsx`.
- The web edition has no manual path. Its Project step holds the required
  Setup assistant panel (provider, memory-only API key, model, effort).
  Continue explains what is missing through its `title` and a polite live
  region. Imports skip Describe in the step rail, and the Details step marks
  values `Detected` or `Suggested by <provider>`. Recommended components are
  preselected once per analysis.
- Destructive actions require clear scope and confirmation.
- Disabled actions explain the blocking reason in a tooltip or adjacent concise status.
- The Description primary action uses a visible `Preparing details…` pending
  label with `aria-busy`, blocks duplicate submission, and exposes any provider
  or schema failure in the persistent announced footer without losing the
  entered name or brief.
- The existing-project findings action enters `Reviewing with <provider>…`
  immediately with `aria-busy="true"`, blocks duplicate clicks, and restores
  the review action after success or failure. The read-only scan and draft stay
  intact when semantic review fails.
- Fresh-import conflict review remains in the seven-phase setup rail at
  Install and its primary action is `Review changes`, because resolving a
  conflict returns to the dry-run review. Maintenance conflicts use the MANAGE
  rail and `Apply` only when a maintenance mode is present.
- In conflict panes, hash-backed binary or non-text content says that preview
  is unavailable and shows its SHA-256; only a side with no content and no
  hash uses the missing-content message. When every conflict is resolved,
  announce that state but keep earlier choice controls available for review.
- Conflict choice styling follows the active conflict's persisted `selected`
  value; the transient global choice is only a pending fallback for an
  unresolved active conflict.
- After Description is submitted, show one visible progress bar with
  user-facing stages tied to actual request boundaries: preparing the
  description, generating project details, and checking the generated details.
  Always show its approximate percentage and estimated time remaining, and
  label both as estimates because the provider exposes no exact total.
- Keep the Description planning progress panel centered at the same width as
  the Description form so the pending state does not shift the visual column.
- Keep ordinary single-column panels centered at the same 920-pixel maximum
  width as the screen heading. Do not narrow only selected pages or left-align
  wider panels.
- The Welcome and planning actions remain disabled until the selected provider
  is ready and not usage-limited; Codex requires ChatGPT mode. Keep signed-out
  recovery and removal reachable from Welcome.
- Progress shows current stage and durable checkpoint, not the full log. Keep
  the journal-backed `x of y files` count, percentage, and estimated time with
  the main installation progress bar.
- Plan preparation must show a bounded live percentage and clearly labeled estimated time while the reviewed file plan is built, then disappear when the real plan arrives. The estimate stops below 100 percent and does not pretend to be a measured file count. Installation rows show 0% before work and 100% after completion; staging and apply may show intermediate percentages only from journaled completed-file counts, together with the current root-relative destination. Use an active non-numeric state when a stage has no measurable total. Show an approximate remaining-time label only after real elapsed progress is available and keep a once-per-second clock while active so a long file does not make the window appear frozen.
- Starting installation rechecks for an unfinished setup on the selected
  project. When found, open the recovery screen with a concise message and the
  core-approved Continue, Undo, or Discard choices instead of leaving a raw
  overlapping-transaction error on the Install screen.
- Once a reviewed installation starts, switch to Progress before awaiting the
  core transaction and suspend background recovery discovery until that call
  finishes. On Recovery, refresh the journal and select only its currently
  allowed recommended action; a stale or disabled choice must never retain the
  selected appearance.
- Render only recovery actions that the normalized journal currently permits. Do not show Undo when no project files changed, or show Continue/Discard after apply began, as disabled cards that look broken.
- Before a recovery action begins, show the journal-backed current-stage badge,
  last durable checkpoint, project-apply state, and staged-file count in one
  compact summary. Put the sanitized failure reason and recommended action
  behind a keyboard-operable Details disclosure; do not expose the full log.
- Give the live recovery progress panel explicit internal padding and contain
  long relative paths at 200 percent scaling so labels, progress bars, and
  filenames never touch or cross its border.
- Label the recovery primary action with the selected action rather than generic Continue. While it runs, disable duplicate actions and replace the cards with one live progress surface. Derive rollback backup and restore counts only from actionable operations in the child rollback journal; show an indeterminate state until that child exists. A standalone undo returns to project selection; an undo reached from a newly prepared plan invalidates that stale plan and returns to review for fresh preparation.
- While the transaction command is active, poll its exact reviewed transaction
  ID through the typed journal reader and render the durable stage plus a
  human-readable file count. Accept the schema's `complete` stage status; do
  not leave completed rows labeled Next or show Awaiting transaction after the
  journal exists.
- Existing-project scans show the current stage, bounded relative path, file/directory/byte counters, and an accessible Cancel scan action. Use an indeterminate progress bar until a total is known; partial and cancelled results must remain visibly incomplete and announce that no provider evidence was approved.
- On the optional-workflow screen, show **3D models workflow** first and place
  the **Super Events workflow** checkbox/toggle immediately after it. Preserve
  that order in maintenance when both workflows are offered. Keep **ComfyUI
  portrait production** third, then append compatible manifest-declared
  optional workflows using their source title and description. The 3D row
  states that the verified Meshy/Blender workflow is installed and prepared
  automatically; technical action evidence stays in dry run.
- When the manifest declares **HOI4 Live Tools**, render it as an additional
  optional row with its experimental, Windows-only status. Selecting it also
  selects the manifest-declared `workflow.live_testing` dependency and the
  `hoi4_live_tools` provider; disabling or switching providers removes only
  the route no longer selected. Existing installed state must continue through
  the Live testing screen.
- Selecting an image provider automatically synchronizes its manifest route
  component IDs into selected components, removes stale `imagegen.*` route IDs
  when switching providers or choosing manual mode, and leaves Rust dependency
  expansion authoritative. Do not invent per-model app schema fields for
  manifest-owned image catalogs.
- When scan evidence identifies a valid managed installation, show a concise
  existing-setup callout with a keyboard-accessible **Repair or add workflows**
  action. The maintenance screen must show the **3D models workflow** title again only
  for a previously unselected workflow; an already installed workflow is a
  non-duplicating state. If the lock reports a selected workflow without a
  stored key, keep the exact workflow title visible as a disabled installed state
  and expose the vault-only key field for repair.
- Readiness leads with core status. Open in Codex follows the installed Codex project integration and core readiness, independently of the setup assistant.
- Open in Codex enters a disabled `Opening Codex…` state immediately, blocks
  duplicate clicks, and changes to a concise success state after the verified
  launcher starts. Finish replaces Ready with a concise congratulations page
  while keeping the existing Ready phase selected.
- Keep Ready-screen actions inside padded panel content. Do not expose a second 3D health button after installation; the reviewed transaction and readiness report already own that state. When flattened ChatGPT sources were selected, link the concise handoff directly to `https://chatgpt.com`.
- Optional source-declared health actions are rendered only when readiness identifies a runnable verified route. `planned_unavailable` and `unsupported_platform` remain visible as status text without an actionable button.
- Run optional health checks outside the UI thread, block duplicate clicks,
  and convert process or startup failures into an incomplete optional state. A
  3D check failure must not crash or block the core-ready app.
- Do not show operating-system or generic platform details in ordinary UI.
  Resolve compatibility internally and say **Not available on this computer**
  only when the distinction affects the selected route.
- In the dry run, call manifest-declared validation actions **Setup checks**. Show a simple included count and human-readable check names by default; keep commands, folders, environment names, and expected changes behind a nested disclosure. Do not show internal risk labels or component IDs in the normal interface.
- Keep the plan-preparation panel aligned to the same maximum width as the
  dry-run metrics and columns. The file-plan disclosure must show the actual
  destination and user-facing action for every reviewed file and starter
  folder, label directory entries **Create folder**, and mount the large list
  only while open. Integration requirements are open by default when that
  screen's purpose is to review them.
- When no verified Codex opener is available, keep a passed readiness result visible and expose the validated project path as an announced manual-opening result.
- Optional incomplete states remain secondary.
- `workflow.super_events` is provider-neutral and its `not_selected`,
  `incomplete`, or unsupported status remains visible but never disables core
  readiness. Retain the non-secret lock summary, completed scan context, and
  readiness result while navigating review/maintenance; refresh them only after
  a new scan, transaction, or explicit readiness refresh.
- Do not use decorative traffic-light dots, title boxes, title underlines, or
  an app-window mock frame inside the native window. The app shell is the
  window.
- Components link to the public Agentic HOI4 Modding source by name. Keep exact
  commit and file evidence inside progressive disclosure instead of using it
  as the primary status message.
- In the desktop runtime, reviewed source and Ready-screen links use the typed
  system-browser bridge and its fixed allowlist; browser preview may use a
  normal anchor. Do not add arbitrary URL navigation to React.
- Portrait setup is one concise optional-workflow row. Show Cloud, Local, or
  RunPod only when enabled, keep provider details behind progressive disclosure,
  and show honest provider status without making it a core readiness gate. When
  expanded, state the 16 GB VRAM and 25 GB storage minimum recommendation.
  Disabled projects show source-based portrait handling and no ComfyUI-specific
  guidance. Persist the choice through import, settings, Update, and Repair.
- Keep a local recovery/removal entry reachable from Welcome when signed out; rollback, backup inspection, and managed removal do not depend on Codex.
- Preserve the draft and scan when usage-limit errors occur, and announce the
  actionable error without losing focus. Logout clears session-scoped account,
  analysis, and approved-evidence state even when the remote logout request
  fails; keep local recovery/removal available.
- The app offers no ChatGPT packaging or flattening UI; the optional `runtime.chatgpt_sources` component is an ordinary Components row. See `chatgpt-source-packaging.md`.
- A manifest-load failure is an announced blocking callout with a direct Retry
  action. Suppress duplicate retries, expose the pending state with
  `aria-busy`, and return focus to the successful status message; a repeated
  failure retains the Retry action.
- Public wizard screenshots use the sanitized development-only states in `src/documentation-fixtures.ts`. Capture the named `?screenshot=` routes at 1280 by 960 from the top of the page; never use a real account, credential, project path, or private mod as documentation evidence.
- Keep each status symbol and its label in one inline row. Do not let generic child selectors turn the `Status` component into a grid or stack the symbol above the text.
- The new-project description screen asks for the mod name and brief. The identity screen opens with generated project ID, prefix, namespace, tags, and starter folders; advanced metadata and external paths remain the only secondary/manual controls.
- New-project identity auto-fills the standard HOI4 Documents/mod destination
  and matching launcher descriptor when available, reports collisions or an
  unavailable standard directory, and keeps one explicit manual folder route.
  Existing-project selection displays only a launcher descriptor discovered
  from the selected root's immediate parent.

On native Linux, the live-testing screen shows Off selected and HOI4 Live Tools disabled with an honest status, and has no remote fields.

The description step's **Expand description** button
(`src/DescriptionWand.tsx`, shared by desktop and web) is disabled until there
is a note, shows its pending state with `aria-busy`, announces the suggestion
and its source with `role="status"`, offers Undo until the user edits the
draft, and reports a refused draft with `role="alert"` while keeping the note.

## Accessibility

Meet WCAG 2.2 AA.

Require:

- complete keyboard operation
- logical focus order
- visible focus
- screen-reader names and descriptions
- status not conveyed by color alone
- reduced motion
- 200 percent scaling
- long path and translation resilience
- error recovery without focus loss
- accessible diff and code preview semantics

Screen headings are plain text with no underline, rounded box, or decorative
container. Programmatic heading focus supports screen-reader navigation; visible
focus remains mandatory for every interactive control.

Keyboard shortcuts should exist where useful, but do not display a permanent shortcut legend.

Show a newer application version immediately in one compact, keyboard-
accessible title-bar status and start the signed installation automatically.
Keep current and offline checks silent; after failure show one Retry update
action and never block the wizard on updater state.

## UI change evidence

A visible change requires:

- screenshots at the target desktop size
- keyboard path
- focus and screen-reader review
- 200 percent scaling review
- reduced motion review when animated
- visual regression update with explanation
- density review against the one-task rule

Implementation screenshots live in `docs/screenshots/` and are linked from the
user-facing README. Keep their alt text and capture notes accurate. The
`docs/ui-references/` directory contains design references and is not a substitute
for screenshots of the current implementation. Never capture credentials,
identity documents, private projects, or secret values.

## Update this skill when

Update this skill when phase grouping, screen structure, disclosure rules, component conventions, accessibility target, interaction states, screenshot process, or visual regression workflow changes.

Live testing uses the shared `workflow.live_testing` opt-in and a separate
step immediately after Optional workflows. The step offers HOI4 Live Tools and
Off only, on the desktop and in the web edition (where Live Tools is shown as
desktop only). Show its state and unsupported status honestly; selecting it
restores the dependency/provider pairing. A project written by an earlier
release that recorded a choice this release no longer offers reads as Off.
Maintenance restores the non-secret selection and Ready distinguishes
registration from verified gameplay.
