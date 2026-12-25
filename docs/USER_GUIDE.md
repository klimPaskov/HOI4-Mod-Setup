# User guide

The full walkthrough of HOI4 Agentic Setup, moved here from the README. For a short
start, use the [README](../README.md) or the [quick start](QUICKSTART.md); for
fixes, see [Troubleshooting](TROUBLESHOOTING.md). The desktop app is the recommended,
full setup; the web edition is a lighter, faster way to get the basics.

## Requirements

You need a coding client with its own account. Most need a paid plan or API
credit with their vendor. Everything else Setup installs itself when it is
missing: it says so at the start, lists it in the review with version and
source, and installs it before anything in your mod changes.

- **Windows:** Git from [Git for Windows](https://gitforwindows.org), Python from
  [python.org](https://www.python.org/downloads/windows/) and Node.js 24 from
  [nodejs.org](https://nodejs.org). They are the official files, checked by
  hash and signature, and only for your Windows user, with no administrator
  rights. A Python from the Microsoft Store or Anaconda and a Node.js that is
  too old or too new stay as they are; the right one goes beside them.
  Setup is tested on Windows 11 and should also run on Windows 10. The
  installer downloads Microsoft's WebView2 runtime if the PC lacks it, so the
  first install needs an internet connection.
- **macOS:** Git and Python come with Apple's Command Line Tools. Apple's own
  window opens; choose **Install** there. HOI4 Agent Tools brings its own
  Node.js and needs an Apple silicon Mac.
- **Linux:** Git and Python from your system's packages, and on Debian and
  Ubuntu Node.js 24 from NodeSource. Your system asks for your password; Setup
  never sees it. On other distributions install Node.js 22.19 or newer within
  version 22, or Node.js 24, with your package manager, so that it is at
  `/usr/bin/node`. One from nvm or a downloaded archive does not count, and an
  older one there is not replaced. The [Linux guide](LINUX.md) lists what the
  app itself needs.

If an installation fails or you refuse it, nothing in your mod has changed.
The review says what is missing. Choose **Start installation** to try again, or
install the program yourself and choose **Check again**. After setup,
the kit's [first-run guide](https://github.com/hoopsmc/Agentic-HOI4-Modding/blob/main/docs/first-run.md)
shows how to check that your agent works.

## Using the desktop app (recommended)

### Choose a project and setup assistant

![Create a new mod or import an existing one](screenshots/01-welcome.jpg)

Choose **Create new mod** or **Import existing mod**. The setup assistant helps
prepare the mod's details; choose your coding environment separately later.

The setup assistant that plans the mod is separate from the coding client you
choose later. Select any supported assistant provider and use its account
sign-in, API key, or local connection. When the free model is offered, it is
the default and needs no account: HOI4 Agentic Setup sends the request through its
own relay to a free model at Cloudflare or OpenRouter, free models may keep what you send,
and all users share one daily limit. **OpenRouter** also lets you sign in with
your own account instead of pasting a key.

While describing a new mod, type a rough idea and choose **Expand
description**: the setup assistant rewrites it as a fuller description that
you can edit or undo. Gemini and Grok API-key profiles use the
app's reviewed provider routes; provider-account routes, when
shown, keep sign-in inside the provider's own CLI. Choose a model and
reasoning level when the provider offers them. Claude defaults to Haiku 5.5 at
medium effort, keeps legacy Haiku 4.5, and lets advanced users enter an exact
Claude model ID.

The Gemini and Grok account options open the official provider client in a
separate sign-in window and never ask you to paste a token. If your browser
does not open, the card shows the sign-in link with **Copy link** and **Open
link**. They
are currently verified only on Windows and Linux; use the corresponding
API-key profile when the account route is unavailable on your computer.

To work on a mod you already have, choose **Manage an existing project** and
select its folder. The app finds its launcher file and installed setup.

![Choose a previously prepared project](screenshots/11-existing-project.png)

### Describe the mod and review its details

For a new mod, enter its name and a short description.

![Enter the mod name and description](screenshots/02-description.png)

The app suggests a project ID, script prefix, namespace, tags, and starter
folders. It fills the standard HOI4 mod location and launcher file. Edit any
value before continuing, then use the assistant's suggestion-confirmation button
(an imported project also needs its suggestions confirmed). Setup creates both `descriptor.mod` files and a replaceable
600x600 black `thumbnail.png`.

![Review the generated project identity and locations](screenshots/03-identity.png)

For an existing mod, the app checks its descriptors, instructions, skills,
subagents, client configuration, and Git state, then shows what needs attention.

### Choose your coding clients and components

Select any supported coding client as your main one, then add other clients you use.
Codex, Claude Code, Cursor, Qoder, and OpenCode are supported, and setup
packages in manifest format 6 add twelve more clients. Cline, Devin Desktop,
Augment, and Continue keep MCP servers in their own settings, so the Ready
screen links their setup guide; Aider has no MCP support.

![Choose one primary coding environment and any additional clients](screenshots/15-coding-environments.png)

### Choose how to make images

Image generation is its own step after the coding clients. One checkbox,
**Install hoi4-imagegen**, sets it up. It is ticked by default and uses your
ChatGPT sign-in: after setup, the Ready screen opens the sign-in in your
browser by itself. Untick it to make the art yourself. To use something else,
pick another **Picture service** in the list under it, for example an OpenAI,
Gemini or fal key or a local ComfyUI server; the list comes from the setup
package. The app stores API keys in the operating-system credential
store. A project that already uses an older image provider keeps it, and
**Update and repair** offers to move it to hoi4-imagegen.

![Choose how to make images](screenshots/16-image-generation.png)

Choose instructions, skills, tools, and the offline wiki from the list of
parts. The recommended parts start ticked and say **Recommended** on their row;
a part the setup assistant suggests says so on its row too, and **Use
recommended** puts the list back to the recommended parts. The app adapts the
guidance to your mod and fills the game and Workshop folders it finds through
Steam. Required components stay selected. Your image choice adds or removes
the files it needs, and the review step shows the result.

![Choose instructions, skills, tools, wiki, and ChatGPT files](screenshots/04-components.png)

**Latest** is the default and uses the current published Agentic HOI4 Modding package. You can also
choose a specific commit or release. Updates bring in published components and
keep your optional workflow choices.

**ChatGPT project-sources packager** is an optional component. Check it to add
`.tools/package_chatgpt_project_sources.py`, a script you run yourself to export
project files for a ChatGPT project.

### Add optional workflows

![Choose the optional workflows](screenshots/05-integrations.png)

- **3D models workflow** prepares Blender, the HOI4 mesh tools and
  [HOI4 Blender Tools](https://github.com/hoopsmc/hoi4-blender-tools), with the same
  one-tick install on Windows, Apple silicon Macs and Linux when the selected source version supports
  your system. It needs Python 3.11, 3.12 or 3.13 on every system. Under the switch:
  - **Humanoid motion library** (ticked by default) downloads ready-made
    humanoid animations, about 6 MB. Source versions without this feature skip
    it. Update and Repair keep your choice.
  - **Tripo** is recommended because it gives better, more reliable results and
    is tested more. The sign-up link in the app is the maintainer's invite
    link. Choose how the agent reaches Tripo:
    - **Tripo MCP** (the default): the agent makes the model, rig and
      animations by direct tool calls. Setup adds one `tripo` entry with the
      address `https://msapi.tripo3d.ai/mcp` to the project MCP file of each
      selected client that supports it (Claude Code, Codex, Cursor,
      Antigravity, Gemini CLI, Kiro, Qwen Code, OpenCode, Kilo Code and Grok
      Build). Every other entry in the file stays. Setup stores no key: each
      client signs in to Tripo once and keeps its own sign-in. The step shows
      one line per client that says what to do next, for example `claude mcp
      login tripo` in a terminal in the mod folder. Your browser opens, you
      approve, then you press **Check**. On a new install you sign in on the
      last screen, which shows the same lines with Check once the entry
      exists. In Update and repair you can sign in and check on the 3D step
      itself. **Details** under each line
      holds the technical notes. Only personal Tripo accounts work, not team
      accounts. In Claude Code a project server reads Pending approval until
      you approve it in an interactive session, and `claude -p` cannot sign
      in. Codex reads project servers only in a trusted project. Gemini CLI
      needs a browser on this computer to sign in, so it does not work over
      SSH.
    - **Tripo website**: cheaper for animated units, because preset
      animations, free trials and free retries are free only on the website.
      Measured on 5 December 2026, the Tripo MCP charged about two thirds of
      Tripo's listed prices, but each preset clip is a paid retarget there. It is slower and needs
      Chrome. The agent drives your browser (Claude in Chrome) or guides
      you. Claude in Chrome is the Chrome extension that lets the agent use
      your browser. Setup writes no `tripo` entry, and the agent uses the
      website. Before your first 3D task, sign in to tripo3d.ai in Chrome.
      Nothing else needs setting up.

    **Check** first asks Tripo's server from this computer, without signing
    in. Then, for Claude Code, Codex and Gemini CLI, it runs the client's own
    read-only `mcp list` command in the mod folder and shows Connected, Not
    signed in yet, Pending approval or Not found next to the client's name.
    It asks again on every press, so Check right after signing in
    shows Connected without restarting Setup. Listing its servers can
    start the mod's own tool servers for a moment. When the command fails,
    the step says Setup could not ask the client. Cursor, Antigravity and
    the other clients have no such command: sign in there, then tick the
    confirmation. Setup keeps that tick only until it closes. At the first
    3D task the agent checks its own tool list again with one free,
    read-only call.

    Qoder, GitHub Copilot, Aider and the clients you set up by hand (Devin
    Desktop, Augment, Cline and Continue) use the website route, and the step
    says why. For a client you set up by hand you can add the address as a
    Streamable HTTP server with OAuth on and no client id.

    Update and repair shows the route that is installed (MCP when a client's
    file holds a `tripo` entry) and can switch it. Switching applies to a
    file that only changes by the `tripo` entry. A file you edited since
    Setup wrote it is listed for review instead. Changing the project folder
    resets the choice. Removing the setup removes the entry. To also drop a client's stored Tripo sign-in, use its own sign
    out, for example `claude mcp logout tripo`.
  - **Meshy** is fully supported for every kind of model. Its key is optional
    and stays in your computer's credential vault.

  Missing tools leave this workflow incomplete while the rest of setup remains
  usable.
- **Super Events workflow** adds the popup, templates, example, assets, and
  guidance for building Super Events with your mod's script prefix.
- **ComfyUI portrait production** supports Local ComfyUI or RunPod.
  Its expanded panel shows the 16 GB VRAM and 25 GB storage recommendation.
  See the [portrait workflow guide](32_comfyui_portrait_pipeline.md).
- **HOI4 Script Extender** (experimental, Windows) lets a mod do what the
  game's own scripting cannot. Setup puts one file, `winmm.dll`, beside
  `hoi4.exe`. It works only with the game version that Setup names, so the
  screen says when it stays off in your game. Remove it before you play with
  others: open the mod, then **Update and repair**, **Add or remove parts**.
  Without a mod in Setup, close the game and delete the extender's `winmm.dll`
  in the game folder.
- **HOI4 Engine Accelerator** (experimental, Windows) is meant to make the
  game run faster in single player. Setup puts `version.dll` and its settings
  file beside `hoi4.exe`. It works only with the game version that Setup names.
  Switch it off before you play with others or in Ironman mode: open the mod,
  then **Update and repair**, **Add or remove parts**. If you installed it with
  its own `Install.cmd`, remove that copy with its `Uninstall.cmd` first.
- **Live testing** opens a separate step that offers HOI4 Live Tools. It is
  experimental, slower and not fully tested, and installs on Windows and macOS
  only. None disables live testing.

HOI4 Agent Tools installs and registers its MCP server for your selected coding
clients on Windows, Linux x64 and Apple silicon Macs, including `.mcp.json` for
Claude Code. It works independently of the assistant you used for setup.

The credentials step appears only when the 3D models workflow or HOI4 Live Tools
is selected. Check the status, then continue. Secret values stay outside the mod
folder.

![Review selected integrations and credential state](screenshots/06-mcp-credentials.png)

### Choose Git setup

![Keep the mod local, connect a remote, or publish it](screenshots/07-git.png)

Initialize Git, keep an existing repository, or skip Git. Keep the mod local,
connect a remote, or create a public GitHub repository. Publishing and pushing
ask for a separate confirmation.

### Review and install

![Review the files and folders before installation](screenshots/09-dry-run.png)

Choose **Prepare changes** if needed and review the files and folders to add or
update. Nothing is applied until you choose **Start installation**; resolve any
blocking conflict first with **Resolve conflicts**. For an
edited file, choose to keep your version, use the incoming version, merge, keep
both, or skip when available. Installation shows file counts, progress, and an
estimated time. When it finishes, choose **Continue**.

Changes are written to your mod folder; use Git to review or undo them.

#### Undo a finished setup or update

**Undo changes** is offered only while a setup or update is unfinished. After it
has finished, you have two ways back:

- **Git.** Commit your mod before you set it up or update it (choose to
  initialize Git if the mod has none). `git status` and `git diff` show what
  changed, and `git restore` returns a changed file to your last commit. New
  files show as untracked, so delete the ones you do not want.
- **Remove components.** On the Ready screen choose **Update and repair**, then
  **Remove components**, and review the list. It deletes the files setup added
  that you have not edited and keeps your edited files and your mod content. It
  does not bring back an earlier version of a file that an update changed, so use
  Git for that.

Programs installed outside the mod folder, such as Node.js or HOI4 Agent Tools,
stay on your computer.

If setup stops, reopen the project to continue, undo changes, or discard
prepared files. The app offers the actions available for that installation.

![Recover an interrupted installation](screenshots/14-recovery.png)

### Open the prepared project

![Completed setup and project checks](screenshots/08-ready.png)

The Ready screen shows the project and tool checks. **Open in your primary
client** starts that client in the mod folder when it is available; approve the
project's tools when the client asks. Choose **Finish** after reading the checks:
optional workflows can still need attention while core setup is ready. Optional
workflows show their own setup status.

In the prepared mod, edit the shared project instructions, skills and specialist
agents, then run the included sync tools to update the copies for your selected
clients.

For ChatGPT, check the optional packager component during setup. It adds
`.tools/package_chatgpt_project_sources.py` and a Windows `.bat` launcher; the
app never runs them or uploads anything.
Run `python .tools/package_chatgpt_project_sources.py` to export a folder and
`all-project-sources.zip` to Downloads. Use `--dry-run`, `--include`, `--exclude`,
or `--config` to adjust the selection, and a new `--output` folder for each
export. See the [source-packaging guide](33_chatgpt_source_packaging.md).

### Update, repair, or add workflows later

![Update and repair a prepared project](screenshots/12-maintenance.png)

Open **Manage an existing project** to update or repair setup files, change
coding clients or the portrait provider, add workflows, remove components, or
recover an interrupted installation.

**Update source** defaults to **Latest verified source**, including for projects
installed from an older pin. Choose a commit or release to pin instead, then
review and confirm the update. MCP versions follow the selected package's
verified manifest. **Repair installation** keeps the installed revision.

**Remove components** removes unchanged files installed by the app and the
folders left empty. Edited setup files are shown for review; your mod content
stays in place, including `descriptor.mod`, the launcher file, `thumbnail.png`,
`README.md`, and any documents or images you added through the app, which are
left as they are and no longer managed. Removal needs no AI assistant.
Blender and its add-ons stay too, because your other mods use them. You remove an
add-on in Blender under **Edit**, **Preferences**, **Add-ons**.

The app checks for updates when it opens. When a newer signed version is out,
the title bar says so with **Update now** and **Later**. Update now installs it
and restarts the app, so it waits until a running install, repair or update has
finished. If an update fails, you can keep using the app and retry.

## Existing mods: import, reimport, update

These are the rules the app follows with a mod that already exists.

- **Import** reads the folder and writes nothing. The assistant fills in the
  details, you confirm them, and installation then adds the setup on top of
  the mod: instructions, skills, subagents, tools, the offline wiki, Git rules,
  and `.hoi4-mod-setup/install.lock.json`, which records what the app owns.
- **Your own files stay yours.** A valid `descriptor.mod`, `thumbnail.png`, and
  `README.md` are kept as they are on the first import; the app never
  rewrites your `version`, `supported_version`, or Workshop fields, and your
  mod content (`common/`, `events/`, `gfx/`, `localisation/`, …) is never touched.
- **Reimport** the same folder any time. The app recognises its setup
  (**Existing setup found**) and offers **Repair or add workflows** instead of
  starting again.
- **Update** (desktop: **Manage an existing project → Update and repair → Check
  for updates**; web: drop the folder again and choose **Update**) compares the
  folder with the newest setup source. Unchanged setup files are replaced,
  files you edited are never overwritten silently, and files you added,
  renamed, or deleted in your own mod are left alone. A file you edited that
  the source also changed is shown for review: **Keep current**, **Use new**,
  **Merge** (line by line, refused when both sides changed the same lines),
  **Keep both**, or **Skip**. An edit you already kept is not asked about again
  while the source has nothing new for that file.
- **Repeating an update** with nothing new produces a review with no conflicts.
- **If installation is interrupted** (the app was closed or the computer
  slept), reopening the folder shows **Installation was interrupted**. **Undo
  changes** returns the mod to how it was, including removing the folders the
  setup created; then run setup again and keep the app open until it finishes.
- **Web edition**: nothing is written in place. The ZIP is the result; unpack it
  over a copy or a Git checkout of the mod, and drop that folder again later to
  update.

## The web edition (lightweight option) in detail

The [web edition](https://hoi4factory.app/setup/) needs no
install. Choose a setup assistant: the free model, which needs no account
when it is offered, **Sign in with OpenRouter** (free models included), or
Claude, Gemini, Grok, DeepSeek, or GLM with your API key. Then start a new mod
from a short description or drop your mod folder on the page. The assistant fills in the mod's details and recommends
components; you review everything and download a ZIP to unpack yourself. If the
assistant fails, **Fill in myself** appears beside the error and you can type
the details instead (the web edition only). The download page then lists the
steps for your system: where to unpack, how to install HOI4 Agent Tools and
hoi4-imagegen, and how to approve their MCP servers. If your mod keeps its own
`CLAUDE.md`, the setup's instructions are not merged into it; the page says how
to get them. Your
files stay in the browser tab: any key stays in the tab's memory, the
provider sees only your description or a scan summary, and the page downloads
only the selected modding files from GitHub at one exact commit and checks each
against its published SHA-256 hash.

It covers most of the desktop app: documents and images as optional context,
coding clients, components, image providers, the portrait workflow, the live
testing choice, a review of every changed file with keep, replace, merge,
rename, or skip, and the same readiness checks. A folder that already has a
setup can be updated, repaired, changed, or have its setup removed. A local
model on your computer can also be the setup assistant.

The web edition does not change files in place, so it has no backup or undo
step; unpack the ZIP over a copy or a Git checkout of your mod. Account
sign-in for Claude and Codex, installing and checking the HOI4 Agent Tools
server, saving image-provider keys in your credential store, Git, HOI4 Live
Tools, and the 3D models workflow need the desktop app.

On Windows, run the downloaded setup file. On Mac, open the disk image and
move the app (its file is still named HOI4 Mod Setup) to Applications. Community Windows builds are signed by
ChaosX; community Mac builds use ad-hoc signing. Both systems warn about an
unknown publisher the first time, which the [Run anyway and Open Anyway guide](RUN_ANYWAY.md)
walks through. See the
[release notes](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest)
for your download's signing details.
