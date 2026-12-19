# Account settings: the one field list

This file is the one source of the keys, labels and one-line help of the account settings. The desktop app, the web edition and the website (hoi4factory.app/account) all follow it. Change a label here first, then in `src/ui/accounts/copy.ts` and in the site's `account.html`.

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
| This computer | yes | no, one line that the desktop app asks for it | no, the same line |
| This mod | yes, for the open project | no | no |
| Security | yes | yes | yes |
| Your data | yes | yes | yes |

Every field shows its save state (Saving, Saved, Saved here and syncs when you are back online, or the problem). The last change can be undone. Offline, every action that needs the server is disabled and says "Needs a connection." Signed out, the window is not offered and every install screen works exactly as today.

## Profile

| Field | Label | API field | Help line | Status |
|---|---|---|---|---|
| Display name | Display name | `display_name` (PATCH /account/profile) | Up to 80 characters. Leave it empty to use the first part of your email address. | built |
| Avatar colour | Avatar colour | `avatar_color`, one of red, orange, amber, green, teal, blue, indigo, purple, pink, slate, or null for Automatic | Automatic picks a colour from your account, the same on every device. | built |
| Profile picture | Profile picture | `avatar_url` (read), PUT and DELETE /account/avatar (write) | A square picture. Without one, your initials on your colour show. | needs API |
| Email address | Email address | `email`, `email_verified` | Pill: Verified or Not verified. | built |
| Verification | Check your inbox for the verification link. | POST /auth/resend-verification | Button: Send the link again. 429 says: Too many emails in a short time. Wait a few minutes and try again. | built |
| Member since | Member since (date) | `created_at` | none | built |

### Profile picture: the API the app expects

For accounts-1 to match, or to answer with a counter-proposal:

- `PUT /account/avatar`, signed in. Body: the image bytes with `Content-Type: image/webp` or `image/png`. The client has already cropped it to a square and resized it to 256 by 256 pixels, so the server only checks it. Size limit 256 KB. Answers 200 `{account}` with `avatar_url` set. 400 with `affected_ids.field = "avatar"` for a wrong type, a wrong size in pixels or a file over the limit. 413 is also fine for a file over the limit.
- `DELETE /account/avatar`, signed in. Answers 200 `{account}` with `avatar_url: null`.
- The account object gains `avatar_url: string | null`. The URL is public and unguessable (a content hash in the path), served with a long cache lifetime, and changes with every new picture. CORS allows the origins already listed for the API, and the image needs no cookie.
- The export (GET /account/export) includes the picture's URL. DELETE /account removes the picture.
- Where the avatar shows (the rail entry, the profile, the site header), the picture replaces the initials. The colour circle with initials stays the fallback when `avatar_url` is null or the image fails to load.

## Setup defaults

These are the synced preferences (`GET` and `PUT /sync/preferences`), one key each, in snake_case. The server reads no key. Each install screen pre-selects the account's value and stays changeable with nothing extra asked. The screen shows one small line "Default from your account settings" with a link that opens them. A key is added only together with the flow code that reads it and a test: set on device A, synced, the flow on device B pre-selects it.

| Key | Label | Values | Help line | Status |
|---|---|---|---|---|
| `assistant` | Setup assistant | An `AiProviderId`: `free`, `claude_account`, `codex`, `gemini_account`, `grok_account`, `claude`, `gemini`, `grok`, `kimi`, `glm`, `deepseek`, `openrouter`, `local`, `custom`. The web edition offers `free`, `openrouter`, `claude`, `gemini`, `grok`, `deepseek`, `glm`, `local` | The AI that reads your mod and suggests the setup. | built (applied on Home when nothing typed would be lost) |
| `coding_client` | Main coding client | A `CodingEnvironmentId`: `claude_code`, `codex`, `cursor`, `qoder`, `opencode` | The client your agent runs in. | planned |
| `extra_clients` | Other coding clients | A list of the same ids, without the main one | Setup also writes their files, so you can switch later. | planned |
| `agent_permissions` | Command permissions | `ask_each_time`, `run_without_asking` | Whether the agent asks before it runs commands in a mod. | planned, proposed value (the flow keeps a true or false switch) |
| `components` | Components | A list of component ids from the source manifest, the ticked default | The parts ticked when you start a new mod. | planned |
| `workflows` | Workflows | A list of `workflow.*` component ids, for example `workflow.live_testing`, `workflow.super_events` | The workflows ticked when you start a new mod. | planned |
| `git_mode` | Git | `initialize`, `preserve`, `skip` (the flow's own ids. `preserve` keeps an existing repository and its remote) | How Setup prepares Git in a new mod. | planned |
| `imagegen_route` | Image generation | `chatgpt`, `runpod`, `own_comfyui` | Where hoi4-imagegen makes pictures. | planned, `own_comfyui` to confirm against the flow's id |
| `portraits_route` | Portraits | `disabled`, `local`, `runpod` (the flow's `PortraitProviderId`) | Off, ComfyUI on this computer, or RunPod. | planned |
| `models_3d_route` | 3D models | `mcp`, `website` (the flow's `TripoRoute`), `meshy` | Tripo's MCP server, the Tripo website, or Meshy. | planned, `meshy` is a proposed value |
| `mod_folder` | Mod folder | `auto`, `ask` | Use the suggested folder, or ask each time. | planned, proposed value |

Legacy key: `aiProvider` is read once as `assistant` and never written (`src/accounts/preferences.ts`).

Suggestion for the site: the site's Settings list is empty today (`window.HF_PREFS` is not set), so it says "No settings to change here yet." It should list the keys above with the labels above. Unknown keys are kept on save, as the site already does.

## This computer (desktop app only)

| Field | Label | Where it is stored | Help line | Status |
|---|---|---|---|---|
| Usage sharing | Help improve these tools | This computer, through the existing usage commands (`usageDataStatus`, `usageDataConsent`) | The same sentence as the Workflows box says what is sent and what never is. | planned |

The web edition and the site show one line instead: "Usage sharing and fault reports are not account settings. The desktop app and the tools ask for them on each computer."

## This mod (desktop app, the open project)

| Field | Label | Where it is stored | Help line | Status |
|---|---|---|---|---|
| Fault reports | Report tool faults | The open mod, through the existing fault-report command | When a tool fails at something that should work, your agent files an issue on that tool's page. | planned |

Shown only when a project is open. Otherwise the section says which mod it would apply to and how to open one.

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
| Subheading | Export | GET /account/export | One JSON file with everything HOI4 Factory holds about your account. | built |
| Export button | Download my data | | | built |
| Subheading | Delete account | DELETE /account | This deletes your account, your sessions and your synced projects and settings. Your mods on your computer are not touched. This cannot be undone. | built |
| Open | Delete my account | | Opens the confirmation. | built |
| Confirm | Are you sure? Type your email address to confirm. Fields Email address and Password (only with a password) | `password`, or `confirm_email` without one | The button stays off until the email matches. Missing password: Enter your password. | built |

## Wording the site should take from the app

- Resend at the limit: the site says "Too many attempts. Wait a minute and try again." The limit is three emails in five minutes, so "Too many emails in a short time. Wait a few minutes and try again." is accurate.
- Empty projects list: see Your data.
- Repeat new password: see Security.
