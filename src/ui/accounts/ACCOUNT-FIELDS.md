# Account settings: the one field list

This file is the one source of the keys, labels and one-line help of the account settings. The desktop app, the web edition and the website (hoi4factory.app/account) all follow it. Change a label here first, then in `src/ui/accounts/copy.ts` and in the site's `src/account-prefs.js` and `account.html`.

Status words in the last column:

- **built**: in the app now.
- **planned**: agreed, not built yet.
- **needs API**: waits for a route on the accounts server (accounts-1).
- **proposed value**: the flow keeps this choice as a true or false value or not at all, so the id here is new and the flow must learn it.

## The window

A Settings window with a left rail. Sections in this order:

| Section | Desktop app | Web edition | Site |
|---|---|---|---|
| Profile | yes | yes | yes |
| Setup defaults | yes | yes | yes (read and edit, same keys) |
| This computer | yes, with the open mod's setting under it | no | no |
| Security | yes | yes | yes |
| Your data | yes | yes | yes |

Every control earns its place: nothing decorative and nothing shown twice. Every field shows its save state (Saving, Saved, Saved here and syncs when you are back online, or the problem). The last change can be undone. Offline, every action that needs the server is disabled and says "Needs a connection." Signed out, the window is not offered and every install screen works exactly as today.

## Profile

| Field | Label | API field | Help line | Status |
|---|---|---|---|---|
| Display name | Display name | `display_name` (PATCH /account/profile) | Up to 80 characters. Leave it empty to use the first part of your email address. | built |
| Profile picture | Profile picture | `picture_version` (read), PUT, GET and DELETE /account/picture | Changed on the avatar itself. The avatar is a button (Add a profile picture, or Change profile picture) that opens Upload a picture (Replace picture) and a small Remove picture. Crop: Zoom, Left and right, Up and down, Use this picture. | built |
| Email address | Email address | `email`, `email_verified` | Pill: Verified or Not verified. | built |
| Verification | Check your inbox for the verification link. | POST /auth/resend-verification | Button: Send the link again. The server allows 3 in 5 minutes. 429 says: Too many emails in a short time. Wait a few minutes and try again. | built |

| Discord | Discord. Unlinked: Link Discord. Linked: Linked as (username) and Unlink | POST /account/discord/start (answers `url`, opened in the system browser, or the same tab on the web), DELETE /account/discord. Account `discord` is null or `{user_id, username, linked_at}` | Unlinked: Link your Discord account so ChaosX Bot knows who you are. The scope is `identify` only. 404 says: Not available yet. Try again later. | built |
| ChaosX Bot switch | Let ChaosX Bot see my setup state to help me | PUT /account/support-sharing `{enabled}`, account `support_sharing`. Off by default, off again after Unlink | When you ask for help in Discord, the bot can read your setup progress, chosen tools, recent errors and your agent's saved preferences. It answers you privately. Turn this off at any time. Under it: what is shared (display name, synced preferences, each synced project's name, folder name, last change and setup state) and what never is (email address, sessions and devices, picture, password or any token, the projects' settings, the anonymous usage data). The switch is disabled until Discord is linked. 409 `discord_not_linked` says: Link Discord first. Then you can turn this on. | built |

There is no avatar colour choice. Clients ignore `avatar_color` and never send it. The avatar is the picture, or one plain initial in one neutral colour from the app's tokens, the same for every account.

### Profile picture: the API (accounts 0.3.0)

- `PUT /api/v1/account/picture`, signed in. The body is the raw image bytes, not JSON: a still PNG, JPEG or WebP, at most 64 KiB and 1024 by 1024 pixels. The client crops to a square and sends 256 by 256 (`PICTURE_SIZE`), as WebP where the browser writes it and PNG otherwise, lowering the WebP quality until it fits 64 KiB (`PICTURE_LIMIT`). Answers 200 `{"picture_version": N}`.
- 415 `unsupported_picture` and 413 (over 64 KiB) carry `affected_ids.field = "picture"` and a message, shown as it is. A body over 256 KiB gets a plain-text 413 from the framework, so the client reads an error body as text, parses it only when it is JSON, and otherwise shows its own line (`pictureTooLarge`).
- 429 comes after a burst of 10 uploads, then 1 per 6 seconds. The client shows the server's 429 message as given, and "Too many pictures in a short time. Wait a few seconds and try again." only when the body has none.
- `GET /api/v1/account/picture?v=N` is for the owner only. The client fetches it as a blob with the Bearer token and shows an object URL, fetched once per N (`AccountController.pictureUrl`). A GET 404 means no picture and never means the route is missing. The server keeps only the current picture, so `?v=` of an older version answers the current bytes.
- `DELETE /api/v1/account/picture` answers 204.
- The account object has `picture_version`. Null means the plain avatar: one initial on the app's neutral colour.
- Only an upload (PUT) answering 404 or 405 means the route is not live yet. Then the field says "Profile pictures are not available yet. Try again later." and keeps its controls.
- Where the avatar shows (the rail entry, the profile, the site header), the picture replaces the initials. One neutral initial stays the fallback when `picture_version` is null or the image fails to load.
- Undo of a picture change sends the earlier picture's bytes again with PUT. The client keeps those bytes in memory from when it showed or uploaded them (`AccountController.pictureBytes`), and never asks the server for an older version. With no earlier picture, Undo is DELETE. A DELETE answering 404 counts as removed.

## Setup defaults

These are the synced preferences, one key each, in snake_case. The server reads no key. Keys are 1 to 64 characters of `A-Z a-z 0-9 _ . -`, at most 100 keys and 64 KiB in all.

A change of one setting goes as `PATCH /api/v1/sync/preferences` with `{"set": {"key": value}, "remove": ["key"]}`. The server merges per key and answers `{preferences, version, updated_at}`, with no `base_version`, so the desktop app, the web edition and the site never overwrite each other's keys. Offline, each change is queued per key on this computer, and the queue goes out as ONE `PATCH {set, remove}` when the connection is back (`SyncEngine.changePreferences`, `preferencesPatch` in the snapshot). A queued change is never replayed as a whole-object PUT with `base_version`, which would answer 409 after the site or another device PATCHed. The whole-object PUT stays only for the sync engine's first full upload.

Each install screen pre-selects the account's value and stays changeable with nothing extra asked. The screen shows one small line "Default from your account settings" with a link that opens them. A key is added only together with the flow code that reads it and a test: set on device A, synced, the flow on device B pre-selects it. The account page shows only the keys the edition's flow reads.

When a key is not saved, the account page and the Settings screen show the app's own default selected and marked "(default)"; viewing them saves nothing. Picking that default again after another choice removes the key (`PATCH` with `remove`), so the app's default applies again and the stored value never holds a copy of the default. The defaults and their notes are in "Defaults when nothing is saved" under "Value labels" below. The mapping is in `src/accounts/appDefaults.ts` and in the site's `src/account-prefs.js`.

| Key | Label | Values | Help line | Status |
|---|---|---|---|---|
| `assistant` | Setup assistant | An `AiProviderId`: `free`, `claude_account`, `codex`, `gemini_account`, `grok_account`, `claude`, `gemini`, `grok`, `kimi`, `glm`, `deepseek`, `openrouter`, `local`, `custom`. The web edition offers `free`, `openrouter`, `claude`, `gemini`, `grok`, `deepseek`, `glm`, `local` | The AI that reads your mod and suggests the setup. | built (applied on Home when nothing typed would be lost) |
| `coding_client` | Main coding client | A client id from the setup package, for example `claude_code`, `codex`, `gemini_cli`, `cursor`, `qoder`, `opencode`. The Settings window lists the loaded manifest's clients (all clients Setup knows before one is loaded), and the flow ignores an id its manifest does not offer | The client your agent runs in. | built, desktop and web: the Coding clients screen pre-selects it and detection leaves it (`src/setup-defaults.test.tsx`) |
| `extra_clients` | Other coding clients | A list of client ids from the setup package. The main client is dropped from it | Setup also writes their files, so you can switch later. | built, desktop and web (`src/setup-defaults.test.tsx`) |
| `agent_permissions` | Command permissions | `ask_each_time`, `run_without_asking` (the flow keeps a true or false switch per mod: true is `run_without_asking`) | Whether the agent asks before it runs commands in a mod. | built on desktop only, the web edition has no such switch. Applied once, when the last screen of a new mod reads its setting, and shown under Agent settings |
| `components` | Components | A list of optional component ids the Components screen offers, today `docs.source` | The parts ticked when you start a new mod. | built, desktop and web. Applied when the source manifest is loaded, for the ids it offers on this computer |
| `workflows` | Workflows | A list of `workflow.*` ids: `workflow.3d`, `workflow.live_tools`, `workflow.script_extender`, `workflow.super_events`, and any other the setup package offers. The web edition offers only the ones it can build (`workflow.super_events`) | The workflows ticked when you start a new mod. | built, desktop and web, applied with `components` |
| `git_mode` | Git | `initialize`, `preserve`, `skip` (the flow's own ids. `preserve` keeps an existing repository and its remote) | How Setup prepares Git in a new mod. | built on desktop: the flow on another device pre-selects `initialize` or `skip` for a new mod (`src/setup-defaults.test.tsx`) |
| `imagegen_route` | Image generation | A hoi4-imagegen backend id from the setup package: `chatgpt_login`, `openai`, `gemini`, `fal`, `comfyui`. A backend the loaded package does not list is ignored. A setup can use several services, the account keeps the first choice only | Where hoi4-imagegen makes pictures. | built, desktop and web (earlier proposal `chatgpt`, `runpod`, `own_comfyui` did not match the package) |
| `portraits_route` | Portraits | `disabled`, `local`, `runpod` (the flow's `PortraitProviderId`) | Off, ComfyUI on this computer, or RunPod. | built, desktop and web |
| `models_3d_route` | 3D models | `mcp`, `website` (the flow's `TripoRoute`), `meshy` | Tripo inside your agent, the Tripo website, or Meshy. | built on desktop for `mcp` and `website` (`src/setup-defaults.test.tsx`), `meshy` is a proposed value |

### Value labels and defaults

The site shows the same label as the Settings window for every stored id. A single choice is a select. When no key is saved it shows the app's default selected (see the table below), with one small "(default)" note beside the select, never inside the option label, so long names never clip. Picking the default (or the empty choice where an edition offers none) removes the key (`PATCH` with `remove`) and the install flow uses its own default; a stored value equal to the default is shown marked "(default)" too. A list key (`extra_clients`, `components`, `workflows`) is a multi-select dropdown in the same style: closed it shows a summary ("Codex, Cursor", "3 chosen" when long, "None" for a saved empty list, or "None (default)" when nothing is saved), and opened it is a listbox with a tick per id, reachable by keyboard (arrow keys move, Space or Enter toggle, Escape closes). Each tick saves at once as one per-key change, with the field's save state and Undo, and clearing the last tick removes the key (except `extra_clients`, where an empty list is a real value: no other clients). An id that is stored but not offered in an edition shows as "<id> (not offered here)" and is kept. Signed out, the Settings screen says the defaults are kept in an account.

| Key | Default shown when nothing is saved | Note shown while at the default |
|---|---|---|
| `assistant` | `free` while `src/free-assistant.json` has an endpoint (`FREE_PROFILE` in `src/App.tsx`), else `claude_account` | |
| `coding_client` | `claude_code` (`DEFAULT_PRIMARY_CODING_ENVIRONMENT` in `src/ui/clients.ts`) | Setup uses the client it finds on your computer, or Claude Code when it finds none. |
| `extra_clients` (list) | none, shown as "None (default)" | Setup adds the other clients it finds on your computer. |
| `agent_permissions` | `run_without_asking` | |
| `components` (list) | none, shown as "None (default)" | |
| `workflows` (list) | none, shown as "None (default)" | |
| `git_mode` | `initialize` | |
| `imagegen_route` | `chatgpt_login` (the package manifest's default backend) | |
| `portraits_route` | `disabled` | |
| `models_3d_route` | `mcp` | |

| Key | id | Label |
|---|---|---|
| `assistant` | `free` | Free model (no sign-up needed) |
| | `claude_account` | Claude |
| | `codex` | Codex |
| | `gemini_account` | Gemini (account, experimental) |
| | `grok_account` | Grok (account, experimental) |
| | `claude` | Claude API key |
| | `gemini` | Gemini API key |
| | `grok` | Grok API key |
| | `kimi` | Kimi |
| | `glm` | GLM |
| | `deepseek` | DeepSeek |
| | `openrouter` | OpenRouter |
| | `local` | Local model |
| | `custom` | Other provider |
| `git_mode` | `initialize` | Initialize a Git repository |
| | `skip` | Skip Git setup |
| `models_3d_route` | `mcp` | Tripo MCP |
| | `website` | Tripo website |
| `agent_permissions` | `ask_each_time` | Ask each time |
| | `run_without_asking` | Run without asking |
| `imagegen_route` | `chatgpt_login` | ChatGPT sign-in |
| | `openai` | OpenAI |
| | `gemini` | Gemini |
| | `fal` | fal |
| | `comfyui` | ComfyUI |
| `portraits_route` | `disabled` | Off |
| | `local` | ComfyUI on this computer |
| | `runpod` | RunPod |
| `components` (list) | `docs.source` | Source workflow documentation |
| `workflows` (list) | `workflow.3d` | 3D models with HOI4 Blender Tools |
| | `workflow.live_tools` | HOI4 Live Tools |
| | `workflow.script_extender` | HOI4 Script Extender |
| | `workflow.super_events` | Super Events |

`assistant` labels come from the edition's provider list, and the web edition offers only the ids named above for it. `models_3d_route` shows the flow's own route name without its "(recommended)" suffix.

**`coding_client` and `extra_clients`:** the labels come from the setup package's `display_name` for each client id, so the site reads them from the package's manifest and falls back to this list, which is the kit's current set (`scripts/coding_environment_data.py`):

| id | Label |
|---|---|
| `claude_code` | Claude Code |
| `codex` | Codex |
| `cursor` | Cursor |
| `qoder` | Qoder |
| `opencode` | OpenCode |
| `github_copilot` | GitHub Copilot (VS Code) |
| `gemini_cli` | Gemini CLI |
| `antigravity` | Antigravity |
| `grok_build` | Grok Build |
| `kilo_code` | Kilo Code |
| `kiro` | Kiro |
| `qwen_code` | Qwen Code |
| `cline` | Cline |
| `devin_desktop` | Devin Desktop |
| `augment` | Augment (Auggie CLI) |
| `continue` | Continue |
| `aider` | Aider |

Before a manifest is loaded the Settings window itself lists only the first five.

Dropped: `mod_folder` (`auto` or `ask`). Setup always suggests a folder and offers Change location, and has no ask-first behaviour, so the key would change nothing. It returns only together with such a flow.

Legacy key: `aiProvider` is read once as `assistant` and never written (`src/accounts/preferences.ts`).

Suggestion for the site: the site's Settings list is empty today (`window.HF_PREFS` is not set), so it says "No settings to change here yet." It should list the keys above with the labels above. Unknown keys are kept on save, as the site already does.

## This computer (desktop app only, one section)

| Field | Label | Where it is stored | Help line | Status |
|---|---|---|---|---|
| Usage sharing | Help improve these tools | This computer, through the existing usage commands (`usageDataStatus`, `usageDataConsent`) | The same switch and sentence as the Workflows box. | built |
| This mod: fault reports | Report tool faults | The open mod, through the existing fault-report setting | When a tool fails at something that should work, your agent files an issue on that tool's page. | built |

The mod's setting sits under a small "This mod" heading in the same section. With no mod open it says so with one Go to Manage button. The web edition and the site do not show the section, because neither setting belongs to the account.

## Security

| Field | Label | API | Help line | Status |
|---|---|---|---|---|
| Subheading | Password | | | built |
| Current password | Current password | POST /account/password `current_password` | | built |
| New password | New password (at least 10 characters) | `new_password` | Short: Use a new password of at least 10 characters. | built |
| Repeat | Type the new password again | none, checked in the app | The site has no repeat field. Suggestion: add it, a typo here locks the person out. | built |
| Done | Password changed. Your other devices are signed out. | | | built |
| No password | You sign in with GitHub, so this account has no password. | `has_password: false` | | built |
| Subheading | Devices and sessions | GET /account/sessions | | built |
| Each device | device name, "This device" pill, Signed in (date), last active (time ago) | `user_agent`, `current`, `created_at`, `last_seen_at` | The app names itself "HOI4 Agentic Setup on Windows" or "Web edition in Chrome". | built |
| Sign out | Sign out (accessible name: Sign out (device), this device) | DELETE /account/sessions/{id}. This device signs out locally even offline | | built |
| Sign out everywhere | Sign out everywhere | POST /auth/signout-all | | built |

## Your data

| Field | Label | API | Help line | Status |
|---|---|---|---|---|
| Subheading | Synced projects | GET /sync/projects | Each row: name, then "mod folder. Synced (time ago)". | built |
| Empty | No projects synced yet. Projects you open in HOI4 Agentic Setup while signed in appear here. | | Suggestion for the site: its line asks a signed-in Setup user to sign in to Setup. Use this one. | built |
| Offline | Offline. This list is this computer's copy. | | | built |
| Continue | Continue on this computer (one per project, accessible name Continue (name) on this computer) | The host asks for this computer's mod folder only. The project's `config` restores the choices as pre-selections: clients, selected components, workflows, integrations. An existing folder takes the Import existing mod path (scan, then review and dry-run), so nothing is overwritten. | Setup asks for this computer's mod folder and keeps your choices. Nothing is written until you review the changes. | built |
| Subheading | Export | GET /account/export | One file with everything HOI4 Factory holds about your account. | built |
| Export button | Download my data | | | built |
| Subheading | Delete account | DELETE /account | This deletes your account, your profile picture, your sessions and your synced projects and settings. Your mods on your computer are not touched. This cannot be undone. | built |
| Open | Delete my account | | Opens the confirmation. | built |
| Confirm | Are you sure? Type your email address to confirm. Fields Email address and Password (only with a password) | `password`, or `confirm_email` without one | The button stays off until the email matches. Missing password: Enter your password. | built |

## Wording the site should take from the app

- Resend at the limit: the site says "Too many attempts. Wait a minute and try again." The limit is three emails in five minutes, so "Too many emails in a short time. Wait a few minutes and try again." is accurate.
- Empty projects list: see Your data.
- Repeat new password: see Security.

## Synced project config and support state

| Field | Where | Content | Status |
|---|---|---|---|
| Project config | PUT /sync/projects/{id} `config` | `primaryCodingEnvironment`, `additionalCodingEnvironments`, `selectedComponents`, `workflows` (mesh, superEvents, portraits, accelerator, tripoRoute), `integrations` (imageGeneration, liveTesting, git), `step`, `completed`, `history`: a list of `{event: set_up | updated | repaired, at, app_version}`, newest last, at most 20. No path, key or credential. | built |
| Support state | PUT /sync/projects/{id}/support-state | `schema` 1, `edition`, `app_version`, `os`, `goal`, `step`, `steps_done`, `status` (in_progress, installed, failed), `components`, `clients`, `last_errors` (the last 10), `diagnostics` (the scrubbed text Copy diagnostics copies, desktop), `updated_at`. At most 32 KiB. Written while signed in, a moment after each step change and on failure, never blocking the flow. | built |
| Scrubbing | the client, before the write | Home paths become ~, no user name, email address, token or key, and remote URLs lose their credentials. | built |
| Anonymous usage record | unchanged | Separate from all of the above. It has its own switch (Help improve these tools) and never goes to the accounts server. | unchanged |
