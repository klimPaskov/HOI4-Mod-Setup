<p align="center">
  <img src="docs/images/app-icon.png" width="96" height="96" alt="HOI4 Agentic Setup">
</p>

<h1 align="center">HOI4 Agentic Setup</h1>

<p align="center">
  Prepare a new or existing <em>Hearts of Iron IV</em> mod for AI-assisted development.
</p>

<p align="center">
  <sub>Formerly HOI4 Mod Setup. Downloads, links, and installed apps keep working.</sub>
</p>

<p align="center">
  <a href="https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest"><img alt="Download" src="https://img.shields.io/github/v/release/hoopsmc/HOI4-Mod-Setup?label=Download&logo=github&color=2ea44f"></a>
  <a href="https://discord.gg/rAXesGcT2t"><img alt="Discord" src="https://img.shields.io/badge/Discord-Join%20Community-7289da?logo=discord&logoColor=white"></a>
  <a href="https://www.youtube.com/@ChaosRedux"><img alt="YouTube" src="https://img.shields.io/badge/YouTube-Chaos%20Redux-ff0000?logo=youtube&logoColor=white"></a>
  <a href="https://ko-fi.com/hoopsmccann"><img alt="Ko-fi" src="https://img.shields.io/badge/Ko--fi-Support%20the%20Project-ff5e5b?logo=kofi&logoColor=white"></a>
  <a href="https://github.com/hoopsmc/HOI4-Mod-Setup/issues"><img alt="Issues" src="https://img.shields.io/badge/Bugs%20%26%20Ideas-Issues-24292f?logo=github&logoColor=white"></a>
</p>

<p align="center">
  <a href="#desktop-app-recommended">Desktop app</a> ·
  <a href="#web-edition-lightweight">Web edition</a> ·
  <a href="docs/QUICKSTART.md">Quick start</a> ·
  <a href="docs/USER_GUIDE.md">User guide</a> ·
  <a href="docs/TROUBLESHOOTING.md">Troubleshooting</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=qdFbLO92dQI"><img src="docs/images/setup-app-demo-thumbnail.png" alt="Watch the HOI4 Agentic Setup video: One App, All HOI4 Tools"></a>
</p>

Project instructions, skills, subagents, HOI4 tools, and an offline wiki for Claude Code, Codex,
Cursor, and [many more coding clients](docs/36_coding_environment_catalog.md).

**Two ways to use it:**

- **[Desktop app](#desktop-app-recommended)** (recommended): the full setup for Windows, macOS, and Linux.
- **[Web edition](#web-edition-lightweight)**: lighter and faster for the basics, with nothing to install.

## Desktop app (recommended)

Shows every change before writing it, can undo a setup that stops part way, and can update, repair or
remove its setup later.

- Windows: [`.exe` installer](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/HOI4-Mod-Setup-windows-x64-setup.exe)
- Mac: [Apple silicon `.dmg`](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/HOI4-Mod-Setup-macos-arm64.dmg) · [Intel `.dmg`](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/HOI4-Mod-Setup-macos-x64.dmg) (HOI4 Agent Tools and the 3D workflow need Apple silicon)
- Linux: [AppImage](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/HOI4-Mod-Setup-linux-x64.AppImage) or [Debian package](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/HOI4-Mod-Setup-linux-x64.deb) ([Linux guide](docs/LINUX.md))

> [!IMPORTANT]
> **Before the first run**, you need a coding client, such as Claude Code or Codex, signed in to its own
> account. Setup and the tools are free, but most clients need a paid plan or API credit with their vendor.
>
> Git, Python and Node.js come by themselves: when one is missing, Setup says so at the start, lists it in
> the review and installs it first. On a Mac, Apple's own window opens for that. On Linux, your system asks
> for your password. The 3D models workflow needs Python 3.11, 3.12 or 3.13.
>
> The [requirements](docs/USER_GUIDE.md#requirements) list the details.

> [!NOTE]
> **Windows or macOS shows a warning the first time?** The builds are free and not signed with a paid
> certificate, so this is expected. On Windows click **More info**, then **Run anyway**. On macOS open
> **System Settings**, **Privacy & Security**, and click **Open Anyway**. The
> [step-by-step guide](docs/RUN_ANYWAY.md) has the details, and the
> [release notes](https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest) list the signing details.

Open it, choose **Create new mod** or **Import existing mod**, and follow the steps. First a setup
assistant fills in your mod's details and suggests components. The free model needs no account. Every
step can be checked and changed before anything is written.

<p align="center">
  <img src="docs/screenshots/04-components.png" width="720" alt="The Components step: the recommended parts are ticked, and each part shows its file count and size">
</p>

After setup, the kit's [first-run guide](https://github.com/hoopsmc/Agentic-HOI4-Modding/blob/main/docs/first-run.md)
shows how to check that your agent works.

> [!TIP]
> The app looks for a new version each time it starts and tells you when one is out. Choose **Update now** to install it (the app restarts) or **Later**. It never updates while an install or repair is running.

What each system gets:

| | Windows | macOS | Linux x64 |
| --- | --- | --- | --- |
| Instructions, skills, subagents, offline wiki | Yes | Yes | Yes |
| hoi4-imagegen | Yes | Yes | Yes |
| HOI4 Agent Tools | Yes | Apple silicon | Yes |
| HOI4 Live Tools (experimental) | Yes | Yes | No |
| 3D models workflow | Yes | Apple silicon | Yes |

An item this computer cannot run says why ("Not available on this computer", or on an Intel Mac "Needs a Mac
with Apple silicon") and never blocks the rest of the setup.

## Web edition (lightweight)

[**Open the web edition →**](https://hoi4factory.app/setup/) Nothing to install,
and your mod's files stay on your computer (the setup assistant sees only a summary). Start a new mod or
drop your mod's folder, review the result, and download a ZIP to unpack over a **copy** of your mod.

The web edition has no Git setup, HOI4 Live Tools, 3D workflow or Claude and Codex sign-in. Its
download page shows how to install HOI4 Agent Tools and hoi4-imagegen yourself. The desktop app does
all of it for you.

<p align="center">
  <img src="docs/screenshots/18-web-edition.png" width="720" alt="The web edition's first step: create a new mod or import an existing one">
</p>

## Existing mods

Importing only reads the folder. A valid `descriptor.mod`, `thumbnail.png` and `README.md` and all mod
content are kept as they are. A later update asks only about files you edited that the new version also
changed, and an interrupted install can be undone. To [undo a finished setup or update](docs/USER_GUIDE.md#undo-a-finished-setup-or-update),
use Git or remove the components. Details in the [user guide](docs/USER_GUIDE.md#existing-mods-import-reimport-update).

## What it installs

Setup downloads only what you select, checks every file before applying it, and registers the tools
with your coding client.

- **[Agentic HOI4 Modding](https://github.com/hoopsmc/Agentic-HOI4-Modding)** is the workflow
  kit: project instructions, skills, subagents, and an offline wiki that teach your AI client how
  HOI4 modding works.
- **[HOI4 Agent Tools](https://github.com/hoopsmc/hoi4-agent-tools)** is an MCP server with
  local references, visual previews, and tools for focus trees, interfaces, and maps.
- **[hoi4-imagegen](https://github.com/hoopsmc/hoi4-imagegen-mcp)** is an MCP server that makes
  and edits graphical assets, then processes, validates, and exports them as DDS. Setup installs it
  with one checkbox and offers the ChatGPT sign-in. Sign-in, providers, and troubleshooting are in its README.
- **[HOI4 Live Tools](https://github.com/hoopsmc/HOI4-Live-Tools)** is an experimental MCP server
  that lets your AI client test the mod and play the game. Windows and macOS; slower and not fully tested.
- **[ComfyUI portraits](https://github.com/hoopsmc/comfyui-hoi4-portraits)** are
  identity-preserving leader portrait workflows, run on your own ComfyUI or [RunPod](https://runpod.io/?ref=9t44ghaf) (the maintainer's referral link).
- **[3D models workflow](docs/USER_GUIDE.md#add-optional-workflows)** prepares
  [Blender](https://www.blender.org/) with the HOI4 mesh tools and [HOI4 Blender Tools](https://github.com/hoopsmc/hoi4-blender-tools), with the same one-tick install on Windows,
  Apple silicon Macs and Linux. It needs Python 3.11 to 3.13. It includes a humanoid motion library
  (ticked by default). [Tripo](https://studio.tripo3d.ai/?utm_source=creator_invite&utm_medium=linkcopy&utm_campaign=referral_landing_page&invite_code=WZ7AIS&uid=2251799817726814) (the maintainer's referral link) is recommended: it gives better, more reliable
  results and is tested more. [Meshy](https://www.meshy.ai/?utm_source=meshy&utm_medium=referral-program&utm_content=PDYWQV&share_type=invite-friends) (the maintainer's referral link) is fully supported for every kind of model
  with an optional key.
- **[Coding clients](docs/36_coding_environment_catalog.md)**: Claude Code, Codex, Cursor, and many
  more each get their own native package. You pick one primary client and any others.

## More HOI4 Factory tools

Newer tools of the same family. The 3D models workflow installs Blender Tools for you.

<table>
  <tr>
    <td>
      <b><a href="https://github.com/hoopsmc/hoi4-script-extender">HOI4 Script Extender</a></b><br>
      Lets mods react to battles, close borders and change the ground with ordinary script. Windows, open beta 1.20.3.
    </td>
  </tr>
  <tr>
    <td>
      <b><a href="https://github.com/hoopsmc/hoi4-blender-tools">HOI4 Blender Tools</a></b><br>
      Open, edit, check and export the game's models and animations in Blender.
    </td>
  </tr>
</table>

## Learn more

- [Quick start with screenshots](docs/QUICKSTART.md) and the [full user guide](docs/USER_GUIDE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md): sign-in, setup source, MCP, interrupted installs
- [Contributing](CONTRIBUTING.md), [development setup](DEVELOPMENT.md), [releasing](RELEASING.md), [security](SECURITY.md)

## Privacy

No telemetry. Provider keys stay in Windows Credential Manager, macOS Keychain, or
Linux Secret Service (desktop) or in the open tab's memory (web), and secret values
are never written into your mod. The web edition lists every network request it
makes under **Network requests**.

> [!NOTE]
> The setup assistant sends your description to the AI provider you pick. For an existing mod it also
> sends a scan summary with short excerpts, plus any documents you attach. The free model, the default
> in both editions, goes through a relay to a free model at Cloudflare or OpenRouter, and free models may keep what you send. Pick
> **Local model** to keep everything on your computer.

## License

Apache License 2.0. See [LICENSE](LICENSE).
