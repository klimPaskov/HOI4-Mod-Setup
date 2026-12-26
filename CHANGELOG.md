# Changelog

HOI4 Agentic Setup follows semantic versioning.

## 1.0.5 - 2026-12-26

- New **Home** page: every mod this app set up, also with older versions, with its own picture. A setup that stopped is on top and goes on with one click. Open a mod in the coding app you chose for it, update it or manage it from there.
- Home also has the video guides and the versions of all tools. The app remembers your mods across restarts and updates.
- Help and Settings have one quiet way back beside the page title, and title and content share one edge.
- **On this computer** lists every coding app Setup knows, Antigravity among them. Before, it showed five.
- The lists for new mods are complete: HOI4 Script Extender and HOI4 Blender Tools were missing.
- You can choose several picture services and mark one as the first choice.
- 3D models: the Tripo website is the way Setup suggests. The connection inside your agent stands below it, with one button for each coding app.
- The links to sign up for Tripo and RunPod are referral links and say so.
- Setup no longer asks for something you already chose or installed, such as Live testing.
- **Integrations** lists every server and tool that Setup installs, with its state.
- Portraits on RunPod: one button copies the whole install command. Before, the copied one did not work on a fresh server.
- A stored Meshy key stays known when you open another mod.
- Many texts say in plain words what they mean, error messages too.
- The **Engine Accelerator** is shown again. It cannot be installed yet, because its last tests in the game are still open.

## 1.0.4 - 2026-12-26

- New optional part: **HOI4 Script Extender** (experimental, Windows). It lets a mod do what the game's own scripting cannot, such as changing the terrain or a border while you play. Setup puts one file into your game folder and takes it out again.
- The extender in multiplayer: every player needs the same version of it and the same mods. This is new and not tested yet, and in 0.1.1 the effects pause in shared games.
- It is off until you choose it. Version 0.1.1 works only with the open beta 1.20.3.0.bb4c (9926). In the normal version 1.20.2.1 it does nothing. After a game update it stays off until a new version is out, and Setup says why.
- Setup never replaces a file of the game or of another tool, and removing the extender takes its file out again. What a mod changed in a save with it stays in that save, so back up your saves first.
- New mods get HOI4 Agent Tools 4.25.0, an existing mod with **Update everything**: a new island gets a soft coast, the sea around it stays as it was, and map work needs less memory. The tools now also know the script extender and report lines that the game loads and then reads differently from what you meant.
- Pictures: hoi4-imagegen 1.0.3 renews a ChatGPT sign-in that runs out while pictures are made. Before, you had to sign in again.
- Account: when a mod or the setup state cannot be saved to your account, the account area says so and Setup tries again. Before, a failed setup state was dropped without a word.
- Account: an error before you chose a mod folder now reaches ChaosX Bot too, when you switched sharing on.
- When GitHub refuses to send the setup source over one route, for example on a shared connection, Setup takes a second one. If both fail, **Copy diagnostics** has the exact cause.
- Readiness no longer blocks a mod because you or your coding agent edited CLAUDE.md, a skill or a settings file. It names the file and says that this is fine.
- **Undo changes never deletes a file your mod already had**, also when the stopped update had taken it for new. Before, an undo could remove hundreds of them.
- Undo changes always finishes. A file that changed since the setup stopped stays as you have it, and Setup names it. Your earlier version of such a file is put beside it with the ending `.before-setup`.
- A mod that is stuck in 1.0.3 can be undone with this version. Before, one changed file, or a Git repository that Setup had just made, blocked every undo and every new setup. A repository with commits of yours is never removed.
- Repair and **Update everything** put a missing CLAUDE.md or AGENTS.md back. Before, they left it out and then stopped at the last check.
- When your own CLAUDE.md or AGENTS.md cannot be used, for example because it is empty, Setup says so before it changes anything.
- **Copy diagnostics** contains the checks that block Readiness, each with its reason. Before, it was empty.
- Readiness shows a missing or damaged setup file as one fault with its name and a **Repair** button. Before, one changed file showed as three faults without a name.
- A script prefix, namespace or project ID typed in capitals, such as a country tag, becomes small letters while you type. The setup record of a mod allows no capitals there.
- In the desktop app, a new mod is made for the version of your installed game, such as 1.20.*, so the launcher does not show it as outdated. Without an installed game and in the web edition it is 1.20.*. Before, it was always 1.19.*.
- Web edition: the review of an existing mod says what **Skip** and **Conflicts** mean, each in one line.
- Web edition: a file that fails to download for a moment is asked for again, up to three times. Before, one lost answer among several hundred files stopped the whole setup.
- After an update that kept your own changes in AGENTS.md, Setup no longer reports a conflict that does not exist.
- The 3D models workflow also installs **HOI4 Blender Tools** in your Blender: open a finished unit, see it at map size, change it and export a copy. An existing mod gets it with **Update everything**.
- When the 3D models workflow could not be set up, for example because no fitting Blender runs on your computer, the last page says why and offers **Try again**. A finished 3D setup is no longer shown as incomplete.
- 3D models with Meshy: Setup is ready for a newer, repaired version of the Meshy connection. The one you have keeps working.

## 1.0.3 - 2026-12-23

- Every screen has a new, calmer layout with the same steps and buttons.
- Live testing works in a new mod right away: the game tools start in their test mode. For an existing mod, run **Update everything** once. If you switched it off in your mod, it stays off.
- Setup installs Git, Python and Node.js itself when one is missing. It says so at the start and lists each one in the review. If that fails, nothing in your mod has changed and you can try again.
- Windows: a Node.js that is too old or too new stays, and the right one goes beside it.
- Mac: Setup no longer takes Apple's placeholder for an installed Git.
- Removing the setup after an update no longer asks about files that nobody edited.
- Free assistant: "Best free model, chosen for you" stands first and says which model answers now. You can choose another free one from a live list, and Setup names the one that answered. The old fixed name is gone.
- When the free assistant is used up, Setup says that it comes back during the day and how to go on without it.
- Your own OpenRouter account: the free models come live from OpenRouter and stand in a group of their own.

## 1.0.2 - 2026-12-23

- Setting up and updating a mod works again. The project's GitHub name changed to **hoopsmc** today, and Setup 1.0.0 and 1.0.1 could no longer reach the mod tools. Update in the app, or download 1.0.2 and run it. Your mods stay as they are.
- A later change of that name no longer stops Setup.
- **Update everything** keeps the picture tool working. Before, a mod with an older picture tool still started the old one, which the update had removed. If that happened to your mod, run **Update everything** once more.

## 1.0.1 - 2026-12-23

- Home: Continue is always in view at the bottom. A new mod starts with empty fields.
- Installing shows four steps and goes on by itself when it is done.
- After a removal, Setup says why each remaining file stayed: you changed it, or it belongs to your mod.
- When your coding client is not on this computer, the main button gets it instead of trying to open it.
- Back from the review of an update, a repair or a removal returns to **Update and repair**.
- Web edition: waiting for the setup assistant shows the time and can be cancelled, and **Fill in the details myself** is right there.
- "Setup complete" and "Done" appear only when the checks have ended. A grey Next says what is missing.
- Linux: a missing Node.js comes with the right guide and a command to copy.
- When a chosen part, such as live testing, could not be installed, the last page says so and offers to try again.
- **Coding clients** offers every supported client on the first visit, Gemini CLI and GitHub Copilot among them. Before, only five were listed.
- **Repair** works after an update review that you left without confirming it.
- **Update** uses the setup assistant your mod was set up with, also after a restart of the app.
- Many smaller fixes: error boxes put the way out first, the account window keeps its title in view, keyboard users stay inside an open window, and equal margins on a phone.
- The free assistant now also uses models at Cloudflare. The note under **How this works** says so.
- Setup assistant: "connected" now means that the service answered. A wrong key and a local model app that is not running are named as such.
- Claude Sonnet 5.6, Opus 5.6 and Fable 5.2 can be chosen as setup assistant.
- The free assistant works on hoi4factory.app and answers in seconds instead of minutes. Several free models now stand in for each other when one is slow or full.
- Windows: an update still finds an older install in a folder you chose, now through the app's own uninstall entry.

## 1.0.0 - 2026-12-20

- Version 0.9.8 and older can no longer set up a new mod, because the project's address on GitHub changed. Update in the app, or download the 1.0.0 installer and run it.
- Going back no longer starts over. The step list opens any earlier step and every later one you reached; Return to jumps to the furthest with your entries kept. Changing a dependency (description, mod folder, source version) walks later steps again; the same folder's scan is reused. The web edition also skips re-asking the assistant or re-downloading when nothing changed.
- Help in the title bar opens a Help page inside the app: ask in the Discord server or chat with ChaosX Bot, watch the video tutorials, read the docs, copy diagnostics, and report a problem.
- ChaosX Bot chat sits at the bottom right of the app and the web edition, with the same conversation as in Discord. It knows which step you are on and the last error code.
- A failed or stuck step and the finished screen offer "Get help in Discord". Linking Discord in your account lets ChaosX Bot see where your setup stopped, but only when you turn on "Let ChaosX Bot see my setup state to help me".
- Signed in, your projects follow you: the account keeps each project's choices, how far its setup got and a short history. "Continue on this computer" opens the project here, asks only for this computer's mod folder, and scans an existing folder instead of writing over it.
- Copy diagnostics is a clear button on every error, on the recovery screen and on the Help page.
- Account: Sign in and Create an account offer Continue with Discord, Continue with Google and Continue with GitHub above the email form, as on hoi4factory.app. The desktop app opens the sign-in page in your browser and continues by itself when you are signed in there, with Cancel and Copy link while it waits. The web edition goes to the provider's page and back.
- Gemini and Grok sign-in: click Sign in and the sign-in page opens in your browser. No console window opens, and Node.js need not be on PATH. If nothing happens, the card says so with Try again and Copy diagnostics.
- Sign-in pages open in your default browser on Windows again. Links went through Explorer, which treated the long `=`/`&` link as a folder and opened Documents; they now use Windows' URL handler. Every browser sign-in also shows its link with Open and Copy link in case the browser does not come up.
- Gemini and Grok sign-in give the official client three minutes to get ready (a virus scanner checking its files can slow the first start) before the card says it is stuck, then a minute for its sign-in page.
- Gemini CLI installed beside its npm package is shown as found on this computer, and can be chosen as the main client.
- ChaosX Bot, the HOI4 Factory Discord bot, is listed with the other community links.
- Web edition: the page ends with the HOI4 Factory website's full footer.
- The account window has a left rail: Profile, Setup defaults, This computer (desktop app), Security and Your data. Your avatar is a picture you upload, crop and remove, or a plain initial. Git and 3D route choices can be saved as defaults so a new mod on any signed-in computer starts with them. Saves show and can be undone.
- New "Report tool faults" box on Workflows, ticked by default: when a tool fails at something that should work, your agent files an issue on that tool's GitHub page from your account, with no mod content, and tells you what it filed. Untick to be asked first. Saved in the project's `.hoi4-agent/settings.json` and kept on update; Manage installation can change it.
- New "Help improve these tools" box on Workflows, ticked by default, explaining what is sent and what never is. If on, each install, update or repair sends one short anonymous report: setup run, success, system, client, duration — never a path, name or mod content. Manage installation has the switch, Show what was sent and Reset id. Waiting reports retry later; the web edition sends nothing.
- The app is now called HOI4 Agentic Setup (formerly HOI4 Mod Setup). The app ID is unchanged, so your installed app should update in place and keep its settings and projects. The install folder, Start menu entry, Mac app file and download file names keep the old name for now, so links and updates keep working.
- The 3D models workflow has the same steps on Windows, macOS and Linux, where the setup files you install support your system.
- The 3D step connects your coding client to Tripo's own MCP server by default, shows how to sign in and checks the connection. You can pick the Tripo website instead. It costs fewer Tripo credits for animated units, but it is slower and needs Chrome.
- New steps under the 3D switch: a humanoid motion library (ticked by default), a Tripo recommendation with an invite link, and an optional Meshy key. Meshy is fully supported for every kind of model.
- The Meshy runtime check works with a runtime installed by npm 11 or newer. It ignores the helper files npm creates itself and still checks every package file.
- Live testing offers HOI4 Live Tools only, in the desktop app and the web edition. The retired external live-testing option, its install route, its readiness checks and its guide are gone.
- Mods set up by an earlier version keep working after the project's GitHub account was renamed: they open, update, repair and uninstall as before, and an older pinned kit version can still be used.
- Projects that used the retired option still open, update and repair. Updating turns the option off and removes the server entry Setup added.
- Git is checked before install. When Git is missing, the review step says so, links to the download and tells you that skipping Git setup continues without it. Before, the install wrote its files and then stopped.
- Installing the latest version right after the source repository changes no longer fails with a message that the files do not match the manifest. Setup now waits up to about a minute and tries again.
- A fresh install now leaves a clean Git tree. Before, the first commit was made before the last install stages, so `git status` showed changed files right after setup.
- Codex projects update without a forced conflict. Before, the first Check for updates asked you to resolve a conflict in `.codex/config.toml`, a file you had not touched.
- Comfy Cloud portrait production is removed, because it is not used. The portrait choices are Off, ComfyUI on this computer and RunPod. A project that used Comfy Cloud still opens, updates and repairs: the update removes only what Setup installed for it and keeps your other portrait files until you choose again.
- New optional component on the Live testing step: HOI4 Engine Accelerator, labelled Experimental and off by default. It makes the game simulate faster for test runs when HOI4 Live Tools switches it on. It installs outside the game folder and can be removed. No release is available yet, so the entry shows "Not available yet".
- An agent client found on this computer but not installed by its official installer, such as Claude Code from npm, is no longer reported as not found. Setup shows the plain start command, mod folder and Copy command button; that command never turns off the client's own permission questions. Linux without a supported terminal says so and names usable terminals.
- A project folder typed for a new mod is checked at the identity step: a folder that already exists, a missing parent folder and a launcher file in the wrong place are reported there, with what to do. Before, the plan step refused it at the very end with a generic path message. The launcher field now says it is a file named `<id>.mod` beside the project folder.
- The hoi4-imagegen step offers ComfyUI on RunPod, with a link to make the RunPod key, and your own ComfyUI server as an advanced choice. The ChatGPT sign-in stays the default. The RunPod key is kept in the system credential store, and the panel shows test pictures, their cost and a spend cap, and can stop RunPod work.
- The app no longer updates itself. When a new version is out it says so, with "Update now" and "Later", and Update now waits until a running install, repair or update has finished, because installing restarts the app.
- On an Intel Mac, HOI4 Agent Tools and the 3D models workflow show "Needs a Mac with Apple silicon." and cannot be ticked. Before, they could be picked and then ended incomplete, because both exist only for Apple silicon Macs.
- Web edition: an existing setup in the dropped folder is shown first, so Continue is never pressed past it. A workflow that needs the desktop app says so on its radio and cannot be picked. The review lists every component by name, and the rows read "1 file" and "an OpenRouter API key".
- Every installer now carries the licence texts of the third-party software inside the app (THIRD_PARTY_LICENSES.txt), and "Third-party licences" in the sidebar opens them. The release build fails when the file is out of date or missing from an installer.
- When a project file is open in another program, such as an editor or a running MCP server, preparing an update, repair or removal says so and asks you to close it, instead of only saying the changes could not be prepared safely. Nothing is changed.
- A new project's folder must carry its project ID. A folder typed with another name is named on the identity screen, Looks good stays off, and one click uses the matching folder. Before, the installation refused it only when it started.
- Importing a mod that has its own `.gitignore` adds the managed rules to it and keeps every rule you wrote, instead of stopping on the file-conflict page.
- A repair no longer adds a retired GPTImage entry to a project's lock that the install never wrote.
- On Linux with no Node.js at `/usr/bin/node`, preparing the changes no longer fails with "A required tool could not run". The review shows Node.js as missing, and the installation is refused with the next step before anything changes.
- The MCP setup guide describes HOI4 Live Tools as it is: a Python server on Windows and, from 1.5.0, the native runtime on Apple silicon. Setup registers its launcher per project, and the guide names `hoi4-live doctor`, `update` and `uninstall`.
- Open in Claude Code or Start Codex on the finished screen and in Update and repair starts your coding client in the mod folder. A per-mod switch decides whether the agent may run commands without asking each time.
- Node.js for HOI4 Agent Tools: the review, the tools and every client setting now use the same supported Node.js. Before, the review could find a newer Node.js while the clients started an older one first on PATH.
- Check for updates leaves an unchanged `.gitignore` alone. Remove components still takes out only the rules Setup added.
- A new install without the portrait workflow no longer registers a Codex portrait agent whose file is not installed. Codex warned about it on every start.
- The component list no longer shows "Not recommended" labels.
- A Discord link sits at the bottom of every screen, in the desktop app and the web edition.
- Install flow: key fields show a hint and have a Show button. Choosing "Push to an existing remote" shows its fields right there, and the footer says what is missing.
- Install flow: if the project folder is taken or missing, the page says so and why you cannot continue. A missing Node.js or a file conflict also tells you what to do.
- Install flow: page labels match the sidebar steps, repeated status text is gone, and the sidebar link says "Project on GitHub".
- Install flow: the running step stays in view, and the finished screen says the window can be closed. Suggested names no longer repeat a confidence figure, and "Manage an existing project" is a button.
- Web edition: every error from a step's main button now has **Try again**, and an error is dropped when you leave its step. A GitHub server error reads "GitHub had a problem answering (status 500). Wait a minute and try again."
- Web edition: the step list is seven steps from the first screen on. On a phone it is a short bar with "Step 5 of 7" instead of a row cut off at the edge.
- Web edition: the review of a new mod names the mod, its ID, the number of files and their size. It leaves out the Update, Skip and Conflicts counters that mean nothing for a new ZIP.
- Web edition: a long command in the download steps scrolls sideways and has a **Copy** button. The privacy note of the free assistant is in the footer on a phone, and the desktop link opens in a new tab so a setup in progress is not lost.
- Web edition: controls that are off now say why, such as a merge with no preview yet, a document that cannot be copied, or the description wand without a note.
- Windows: a project made by 0.9.8 is ready after an update. The update rewrites Setup's own HOI4 Agent Tools entry, which had kept the old launch and blocked the tools. Without Python the install keeps its files and Ready says to install Python and choose Repair, as on Linux. Before, the whole install was undone. Readiness details now say why a check is blocked.
- Home has a Videos section with three published videos: One App, All HOI4 Tools, the HOI4 Agent Tools demo and the HOI4 Imagegen trailer. Each opens in your browser, in the desktop app and the web edition. The video tutorial is added there once it is out.
- New look: a Home screen with the video tutorial, a completion screen with your mod folder and community links, one banner for every error, warning and success, Repair and Update as their own Manage flows with a result, the app version and Help in the header, and larger, higher-contrast text. Meshy links use the maintainer's referral link.
- An optional account. The Account entry at the bottom of the side rail lets you sign in, create an account or reset your password, in the desktop app and web edition. Signed in, settings and assistant choice follow your devices; a change on two devices waits for you to choose. Export your data or delete the account there. No account, no change.
- Both editions save the assistant choice under one synced key, `assistant`; an older desktop account's `aiProvider` is read and moved. The account's assistant changes it on other devices when offered and unchanged there, never overwriting a provider with a typed key. A first sign-in adopts it without asking; a reload keeps it. Signed-in devices refresh when Account opens and after each sync.
- Gemini and Grok account sign-in is no longer labelled experimental. After Sign in the card says it is opening the window. On Windows the window opens in front, answers the client's first questions itself, and the card shows Copy link and Open link or says the browser opened. A failed start shows why with Try again, and Copy diagnostics includes it.
- Known limits: HOI4 Live Tools runs on Windows and macOS only. The 3D models workflow is not tested from start to finish on macOS or Linux. The Codex route is not proven from start to finish. The Gemini CLI route is not proven from start to finish either. The in-app update on Windows is not yet proven from start to finish on this release. Update and repair does not show a version for each part.

## 0.9.8 - 2026-12-04

- "Copy diagnostics" now names the step and error of the last setup run that failed. Before, an install that stopped late could give an empty report.
- Intel Mac: the agent tools arrive with Agent Tools 4.22.1. Until then they need an Apple silicon Mac.
- On Linux, the review screen now shows whether Node.js for HOI4 Agent Tools is found at /usr/bin/node. When it is missing or too old, Install stops before any file changes and says how to install Node.js 24.
- Small screen fixes: the step bar no longer stretches into a tall band in a narrow window, unselected options show as empty rings instead of white discs, the Update and repair screen lines up its cards, the recovery choices lose an empty gap, the Online Git options line up with the Git options, and a few labels now match across screens.
- Quieter first run: the free model list is folded away, "Ready" shows green, the finished screen has no Back button, and scrollbars follow the dark theme.
- The macOS disk image has an Applications shortcut again, so you can drag the app straight into it.
- Web edition: the download page gives the steps for your system (mod folder, HOI4 Agent Tools, hoi4-imagegen, approving MCP servers), and repeats them in the ZIP's change list.
- Web edition: the hoi4-imagegen entry runs the program from your PATH instead of a file the ZIP does not hold, and the instructions name the default Steam folders instead of a placeholder.
- Web edition: keeping your own `CLAUDE.md` is reported plainly, and no mismatching `AGENTS.md` is added.
- Web edition: checkboxes sit beside their labels again.
- Web edition: when the setup assistant cannot be reached or is rate limited, the message says what to do and a button leads back to the assistant choice.
- Web edition: if the setup assistant fails, **Fill in myself** appears beside the error, so you can type the mod details and still get your ZIP.
- Web edition: the retry message no longer says to go back to the first step when you are already on it.
- Web edition: controls a browser cannot use now say so: desktop-only workflows give the reason, the free assistant's model is plain text, a browser that cannot open a folder is told what to do, and **Copy details** shows the text when copying is refused.
- A parity check fails when the desktop app gains a screen, command or setup assistant that the web edition neither has nor explains.
- Web edition: the start screen, headings and review counts now match the desktop app (**Create new mod**, **Import existing mod**, **Create / Update / Skip / Conflicts**), from shared code.
- Web edition: finished steps are marked, the reason **Continue** is off is shown, progress and errors no longer cover the form, the review list uses the full width, and the step list stays on one line on tablets and phones.
- A new ignored live test, `live_keep_new_mod_for_benchmarks`, builds one fresh mod like Create new mod does and keeps it in the folder named by `HOI4_MOD_SETUP_KEEP_MOD_DIR`, so a benchmark can start every prompt from the same mod. Nothing changes in the installed app.

## 0.9.7 - 2026-11-28

- Setting up HOI4 Agent Tools on a Windows PC without Node.js now works: the setup package installs the official Node.js 24 for your user. Before, it stopped near the end with exit code 2316632080.
- Two dependencies (cookie and url) are updated for security fixes.
- On Windows, the review screen now shows whether Node.js for HOI4 Agent Tools is found or will be installed by setup. If only an unsupported version is installed (such as Node.js 26), Install stops before any file changes and says to install Node.js 24 LTS.
- After a setup that stopped because Node.js could not be installed, the recovery screen now gives the right next step instead of a raw error code.
- The 3D models workflow screens and guides now say that models are made in Tripo, which needs no key, and that a Meshy key is optional and only for old Meshy jobs.

## 0.9.6 - 2026-11-22

- Release notes no longer say that HOI4 Live Tools is Windows only, and a changelog entry that is too long or names an internal decision stops a release.
- The Native Linux setup guide is ticked by default only on Linux. On Windows and macOS you can still tick it.
- Audit dependencies in two steps. The audit of what users install stays strict, and a full audit including development tools fails on every high or critical advisory except a short reviewed list in `scripts/audit-exceptions.json`. Nothing changes in the installed app.
- A new mod's location error now names the two folders that disagree and says what to use instead, and the troubleshooting page covers both location errors and the missing HOI4 mod folder.
- The quick start is six plain steps that link to the matching sections of the user guide.

## 0.9.5 - 2026-11-16

- Fix a hoi4-imagegen version kept because it was in use staying on disk for good (#195). Setup now records it in the lock as pending removal, and the next Update, Repair or removal deletes it once its program is closed, only while its files still match what Setup installed.
- Redesign the Image generation step: one switch card for hoi4-imagegen with what it does at a glance, and the other backends as labelled tiles (with what each needs, such as an API key or a server address) and their limits behind "Use another backend". The leftover "Image providers loaded." line is gone.
- Explain an "Access is denied" or "file in use" stop on the recovery screen: close the coding client or hoi4-imagegen window that holds the file, then continue. Undo changes alone did not help while that program stayed open.
- Fix the step heading reserving a large empty gap above the content in narrow windows.
- Make list and option text easier to read (13 to 14 px instead of 12 to 13 px), give the MCP step the same width as the other steps, and show a component installed for your user (such as the HOI4 Agent Tools server) as "Installed for your user" instead of "0 files".
- Give the recovery screen the right install hint for each platform: Python from python.org on Windows and macOS, python3 from the package manager on Linux, and Node.js (winget or nodejs.org, or a package-manager Node 22 at /usr/bin/node on Linux) for Node and npm errors. The npm case never matched before because of a broken pattern.
- Offer HOI4 Live Tools on macOS. HOI4 Live Tools 1.4.1 installs its Python server on macOS under `~/Library/Application Support/hoi4-live-tools`, and the kit pins it for macOS. Setup now accepts a live-testing catalog that lists Windows and macOS for HOI4 Live Tools and runs its reviewed bootstrap on macOS with the same verified Python as the Agent Tools bootstrap (python.org or Apple's command-line tools Python). It registers the installed launcher, `~/Library/Application Support/hoi4-live-tools/app/hoi4-live-tools`, for the selected clients. Linux still has no HOI4 Live Tools route.
- Install HOI4 Agent Tools on Apple silicon Macs (hoops-mccann-dev/Agentic-HOI4-Modding#124). Setup reads manifest format 7, whose HOI4 Agent Tools health action carries a macOS target and pins. On macOS the registrations for every selected client start the private official Node.js that the package's bootstrap installs (`~/Library/Application Support/hoi4-mod-setup/npm/node/bin/node`) with the package entry, as on Linux. The runtime is accepted only with the Node.js Foundation Developer ID signature (Team ID `HX7739G8FX`). The health check, readiness and update all treat macOS as a native route. Setup releases that read only format 6 report that an app update is needed when the package moves to format 7.
- Find and accept Python on macOS for the package scripts. The MCP bootstrap and the other Python steps required a python.org signature but had no macOS identity for it, so they never ran on a Mac. They now accept the python.org build (Developer ID, Team ID `BMM5U3QVKW`) and Apple's own CPython from the Command Line Tools or Xcode. The lookup names each framework's real `bin/python3.N`, because `bin/python3` there is a link the search refuses.
- Fix Update and repair on macOS stopping with "the reviewed post-install component has no action evidence: mcp.hoi4_agent_tools" (#188). For an optional component the platform is not offered, the action lookup fell back to the component's first platform, so the update marked it pending and then required evidence that cannot exist. Such a component now starts as `unsupported_platform`.
- Fix an Update or repair that stopped with "Access is denied" when the previous hoi4-imagegen version could not be deleted because its program was still running (for example the sign-in the Ready screen started). Setup now keeps that version and reports it, and the next Update or Repair removes it.
- Fix an intermittent Windows failure of Update and repair with "Access is denied (os error 5)" while the hoi4-imagegen files were checked. A virus scanner or indexer that had just seen a file could refuse a read-only open for a moment, so Setup now retries opening an existing file or folder up to seven times over about 6 seconds (Windows access, sharing and lock violations only; never creating, writing or deleting). A post-install error that carries no message of its own now names the component, and the hoi4-imagegen install check names the step, in the transaction journal.
- Fix the image sign-in check showing "Signed in" for a signed-out user. `hoi4-imagegen login-status` always exits 0 without `--check`, so Setup now reads its text (`signed in;` versus `not signed in (...)`) as well as the exit code, and the Ready page opens the sign-in when needed.

## 0.9.4 - 2026-11-08

- Fix the experimental Gemini account sign-in (#94). Setup pre-selected "Sign in with Google" in the CLI's settings, so the CLI tried to sign in before its screen could ask for browser consent and stopped with "Authentication consent could not be obtained" (and kept failing on retry). The sign-in terminal now leaves the method unselected so the CLI asks, as an ordinary first run does; analysis still runs with the method fixed to Google sign-in.
- Download the kit once instead of as about 1,700 single files (#168). Setup now fetches the pinned commit as one archive from `codeload.github.com`, checks every manifest-declared file against its size and SHA-256, and installs from that. The download is resumable and retried like other source requests. A file the archive does not hold correctly, and the whole install when the archive cannot be downloaded, falls back to the per-file route. Only the fixed repository's commit archive is approved, and nothing in the archive is trusted or used as a path.

## 0.9.3 - 2026-11-06

- Retry a source download that GitHub throttles (HTTP 429), that fails with a server error (500, 502, 503, 504) or whose connection drops: up to five attempts with exponential backoff and jitter, or the server's Retry-After up to 30 seconds. An install fetches about 1,700 single files, and one throttled request used to fail the whole preparation with "The setup source could not be downloaded or prepared", most often from shared CI addresses. Every file is still checked against its manifest SHA-256, and other refusals are not retried.
- Add a short guide for the Windows SmartScreen "More info, Run anyway" and macOS "Open Anyway" prompts (`docs/RUN_ANYWAY.md`), linked from the README, the download page, the quick start, troubleshooting and both generated release notes. The builds stay unsigned by a paid certificate (decision R-2).
- Make the macOS statements agree. The README now lists what Windows, macOS and Linux each get, and troubleshooting says HOI4 Agent Tools covers Windows and Linux x64 with no verified macOS route (it said Windows only, which contradicted the Linux guide).
- Move the reviewed Meshy MCP runtime from 0.6.7 to 0.6.9 (the exact locked runtime is now 3,956 files). The new runtime lets Image to 3D and Multi-Image to 3D pick the texture model apart from the geometry (`texture_model`: `meshy-7`, `meshy-n1` or `meshy-6-lite`), adds Meshy N1 retexturing, and points game characters to the `meshy-t2.5` smart-topology model in its tool descriptions. Its dependencies are unchanged. An inventory of every environment variable the runtime reads found the same set as 0.6.7 (`TRANSPORT`, `MESHY_API_HOST`, `MESHY_API_KEY`, `MESHY_CLIENT`, `PORT`, `CHARACTER_LIMIT`, `ProgramFiles` and `ProgramFiles(x86)`), so the launcher's pinned values are unchanged. The launcher accepts only this exact runtime, so a project set up with the 0.6.7 runtime needs **Repair**, and the kit must move its Meshy lock to 0.6.9 in the same release window.
- Build with Rust 1.90 and Tauri 2.12. The Tauri 2.12 crates require rustc 1.90, so the pinned toolchain and every workflow move from 1.88.0; contributors run `rustup toolchain install 1.90.0` as `DEVELOPMENT.md` says. Other crate and npm updates are included, with Playwright held at 1.62.1.
- Describe every tool Setup installs, at the same depth, in the README.

## 0.9.2 - 2026-11-05

- Keep a local edit the user chose to keep through the development-tools step. After a client is deselected, an edited file Setup keeps (for example `.kiro/agents/<agent>.md`) sat in a folder the package's `check.py setup` still maintains, and the command regenerated it and discarded the edit. Setup now remembers the kept files before the command runs and puts their bytes back, and says so on the Ready screen.
- Allow an install that adds several coding clients. One transaction was limited to 4,096 files, but each client with its own skills copy (Codex, Qwen Code, Kiro, Grok Build) is about 890 files, so selecting several of them stopped before applying with "prepared transaction payload exceeds the bounded file limit". The limit now follows the manifest's own aggregate bound (20,000 selected files plus generated files).
- Make the hoi4-imagegen install one checkbox and open its sign-in by itself. The image step is a single "Install hoi4-imagegen" checkbox (unchecked means none) with the other backends behind **Use another backend**, on desktop and web. After setup the Ready screen opens the ChatGPT sign-in once per project and session, shows the program's notice as information, and treats a completed sign-in as acceptance: there is no typed answer and no confirmation screen. A failed or cancelled sign-in offers **Try again**. This replaces the confirm-then-launch step.
- Offer only hoi4-imagegen in the image step, with a backend picker. The ChatGPT sign-in is pre-selected; the other backends (OpenAI, Gemini, fal, ComfyUI today) come from the setup package's `image_generation` row, so a backend added to hoi4-imagegen appears without an app release. "None, I make art myself" stays. The separate provider entries and the optional-providers choice are gone, on desktop and on the web. The choice is recorded as `route_settings.hoi4_imagegen.backend`.
- Keep an older image provider working. A project that records one (OpenAI Images, Gemini, fal, Codex image generation, and so on) keeps it through Update and Repair. When a backend now covers it, Update and repair offers to move it to hoi4-imagegen, and a stored key moves inside the credential store without being shown. A provider no backend covers yet is left exactly as recorded.
- Accept a new backend's key by shape. hoi4-imagegen key fields and variables were a fixed list of four. A key field is now accepted when it is a lower-case id that, in upper case, is a variable ending in `_KEY` or `_TOKEN` (never an Anthropic, Meshy, Claude or Codex name), so a new backend's key can be stored without an app release.
- Say so on the web image step when the source version has no image generator, instead of showing an empty panel.
- Show the ChatGPT sign-in on the Ready screen only when the default backend is in use.
- Read a backend's `live_verified: false` as an "untested" hint in the picker, accept a `text` setting kind (for example a model name), and require a backend's `required` settings that have no default before setup continues. OpenRouter is accepted as a backend key name.

## 0.9.1 - 2026-11-02

- Install hoi4-imagegen on a first install. A new project or an import planned no download for the `release_binary` image route, because that route declares no repository command for the manifest scan to find. The plan showed the provider as ready, but nothing was installed, and the project lock held no `installed_release_version` or `installed_release_tree_sha256`, so the ChatGPT sign-in, an update and a removal could not find the install. A first install now plans the same reviewed, hash-checked download that update and repair already planned, and the lock records the version and the hash of the installed files. A project installed with 0.9.0 has no receipt: run **Repair** to install it.
- Move between two kit revisions that spell a file name with different case. Maintenance compared the installed and the incoming file lists exactly, so a file renamed only in case (the kit's `bop_fin_*.png` and `bop_FIN_*.png`) was planned twice, as a replacement and as an obsolete removal. The transaction refused the plan as "duplicate plan destination", and on Windows or macOS the removal would have deleted the file just written. Maintenance now compares paths ignoring case, the way the plan validates them, and plans one operation per file.
- Move a project back to a kit revision that still uses `paradox_wiki/`. The emptied `hoi4_wiki/` folder is removed only after the update commits, and the readiness check inside the update chose it because it existed, so it reported every required wiki page missing ("wiki.coverage: 11 required wiki pages are missing") and blocked the lock. A wiki folder that holds pages now wins over an empty one.

## 0.9.0 - 2026-11-02

- Install hoi4-imagegen-mcp as the image provider. The source manifest can declare a per-platform release archive (`release_binary` route); Setup downloads only that URL, checks its size and SHA-256 before opening the archive, extracts the two declared programs safely, installs them under `.tools/image_generation/hoi4-imagegen/<version>/`, runs `hoi4-imagegen --version`, and registers the `hoi4_imagegen` server in every selected client's project MCP file, keeping your own entries. An update installs the new version beside the old one, retargets the entries, and removes the old version only after the check passed and only while it is unchanged.
- Offer an optional ChatGPT sign-in on the Ready screen. Setup shows the program's risk note (`login-risk-note`), and after the user confirms it launches `hoi4-imagegen login --accept-risk` and reads `login-status`; the program owns the browser step and the keychain tokens. Optional OpenAI, Gemini, fal and ComfyUI keys are stored in the credential store and read from there by the program itself; Setup also passes them to the `hoi4-imagegen doctor` process it starts.
- Retire the GPTImage route. Setup no longer installs it and no longer runs its bootstrap. An existing install's managed `hoi4_image_gptimage` entry is replaced by `hoi4_imagegen` on update, and its recorded dependency tree is still cleaned up. A setup package that lists only GPTImage is accepted, and the provider is ignored with a message.

## 0.8.5 - 2026-11-02

- Accept the kit's HOI4 wiki folder under its new name. The kit renames `paradox_wiki/` to `hoi4_wiki/`, and every released build rejected a manifest with any other wiki destination. The manifest may now declare `hoi4_wiki/` or `paradox_wiki/`, scans, readiness, file checks, ChatGPT sources and the managed `.gitignore` block treat both names as the wiki, and the wiki component is shown as "HOI4 wiki (kit)". Updating or repairing a project installed under `paradox_wiki/` installs `hoi4_wiki/`, removes the old pages that you never edited and the emptied old folders, and keeps every page you edited (it is listed for review). Release this version before the kit publishes its renamed manifest, because older builds cannot read it.

## 0.8.4 - 2026-11-01

- Show the Apache 2.0 license agreement as a page of the Windows installer and fill in the installer's publisher, copyright, and description. This does not remove Windows SmartScreen's "unknown publisher" warning; that needs a certificate from a trusted authority (see RELEASING.md, Signing configuration).

## 0.8.3 - 2026-11-01

- Move the reviewed Meshy MCP runtime from 0.6.2 to 0.6.7 (the exact locked runtime is now 3,954 files). The new runtime adds Auto Split, Text to Motion, and Usage tools, the `meshy-t2.5` model, and the host application's name in the Meshy User-Agent, no longer repeats a create after a timeout or a server error, and refuses the retired `meshy-t1` model and `lowpoly` type. An inventory of every environment variable the runtime and its unchanged dependencies read found one addition, `MESHY_CLIENT`, which only labels that User-Agent (filtered to letters, digits, `.`, `_`, and `-`, and sent only to the pinned API host), so the launcher's pinned values (`TRANSPORT`, `MESHY_API_HOST`, `NO_PROXY`, and `NODE_TLS_REJECT_UNAUTHORIZED`) are unchanged. The runtime also reads `ProgramFiles` and `ProgramFiles(x86)` after loading the project's `.env` to find a slicer program, so the Meshy launcher now always defines both (the app's own values, or a fixed harmless path where there are none) and a project `.env` cannot point the detected slicer at its own program. The launcher accepts only this exact runtime, so a project set up with an earlier Meshy runtime needs **Repair**.

## 0.8.2 - 2026-11-01

- Scan a mod folder that was just `git init`ed (no commit yet) as a complete inspection. The missing first commit was read as an error, so the scan showed "Scan incomplete" with the raw id `scan.git.limit`.
- Repair and update started right after an install no longer add the live-testing workflow. The wizard's default live-testing choice was sent instead of the installed one, so the review listed extra files to create (and the acceptance run ended with "Git and managed files" blocked).
- Accept `.txt` files in the offline wiki snapshot. The package now ships `paradox_wiki/LICENSE.txt`, and the installation check rejected it ("offline wiki file type is not supported"), so every new install on the latest source stopped before applying any file.

## 0.8.1 - 2026-10-31

- Find Python the way people install it. The setup looked only at PATH and rejected every shortcut, so Python 3.14 from the Python install manager (which puts only shortcuts on PATH) was reported as "Python 3.9 or newer was not found" although it was installed. It now also searches the install manager's, the classic installers', Program Files, framework and Homebrew folders, tries each candidate until one is python.org's and 3.9 or newer, and names what it skipped and why. The development-tools step uses the same search.
- A missing Python no longer blocks **Start installation**. The review shows it as a warning, setup finishes, HOI4 Agent Tools stays incomplete, and Repair completes it once Python is installed.

## 0.8.0 - 2026-10-25

- Fill the per-mod settings of the package's asset and gfx tools from the mod's name and script prefix: `project_label` and `id_prefix` in `hoi4-feature-assets/tools/project_settings.json`, and `shared_registry_prefix` in `.tools/gfx/settings.json`, instead of leaving the source's generic "HOI4" values. The files keep their layout; a missing prefix leaves its value alone. The web edition gets the same adaptation.
- Prepare the package's development tools automatically. When an install, update, or repair leaves `.tools/check.py` in the project, the review lists one more setup check and, after the files are applied, the app runs the package's own `python -B .tools/check.py setup --save-game-dir <your game folder>`: it installs the Python packages the checks need, records the game folder in a gitignored settings file, makes sure the ignore entries exist, regenerates the agent projections, and checks the project. A fresh install no longer fails the `generators` check because of a stale agent map. The step never fails the installation: the Ready screen shows a **Development tools** line and the tool's own message when something is missing (for example Python), and **Repair** runs it again.
- Update `CLAUDE.md` and `AGENTS.md` without asking when you never edited them, and merge the new template into them when you added your own rules. An update used to ask about both files every time the instruction template changed, offering only Keep, Replace, Rename, or Skip, so a mod with custom rules could not take a new section without losing them. The update now rebuilds what the old template adapted to and merges three ways; an edited file is still a reviewed conflict and now offers **Merge**.
- Let a hosted setup analysis take up to five minutes instead of two. The free model reasons before it answers and needs longer than two minutes on a large installed project, which showed as "The selected provider is temporarily unavailable" on every attempt of an update or repair review.

## 0.7.1 - 2026-10-25

- Turn on the free setup assistant. The relay is deployed, so a first run needs no account, key, or sign-in: the free model is offered and is the default on desktop and web. It sends one structured request through the maintainer's Cloudflare relay to a free OpenRouter model, and the app shows that free models may keep what is sent and that everyone shares one daily limit. When the limit is reached the app says so and offers another assistant.
- Replace the free model `nvidia/nemotron-3-super-120b-a12b:free`, whose only host was down (0% uptime), with `nvidia/nemotron-3.5-super-vl:free`, which supports structured output, for the free assistant and for OpenRouter with your own key. The relay now lets OpenRouter fall back to two other structured-output free models, and includes the provider's short reason when it refuses a request.
- Fix the relay answering 502 to every request: the upstream call used a redirect mode that Node accepts but Cloudflare Workers reject.
- Add one command for the maintainer, `node scripts/setup_free_assistant.mjs`, that validates an OpenRouter key and a Cloudflare token, stores the secrets, deploys the relay, tests it, and opens the pull request that sets its address.
- Make the release notes list installers in the order Windows, macOS, Linux.
- Say why a pinned setup version is refused when its files disagree with its published manifest (a commit made before the source's manifest refresh), instead of asking the user to check their connection. Pinning **Specific commit** and **Release** was checked live on a release build: both resolve to the exact full revision and record it in the plan.

## 0.7.0 - 2026-10-25

- Fix first installs that kept asking to undo changes: when HOI4 Agent Tools is selected but no python.org Python is on the computer, Review changes now shows the missing requirement and how to fix it, with a **Check again** button, and blocks **Start installation** before any file is written. Previously the bootstrap failed after the files were applied, readiness blocked the lock, and the only recovery was **Undo changes**, which returned on every retry.
- Explain an interrupted installation on the recovery screen: **What stopped setup** and the next step are visible without opening Details, and the message after **Undo changes** says the mod is as it was and what to change before trying again.
- Keep an existing mod's own valid `descriptor.mod`, `thumbnail.png`, and `README.md` by default on its first import, instead of asking the user to compare their descriptor with a generated one. Invalid files and a thumbnail chosen in the app still go through conflict review.
- Give an existing mod that this app has not set up the same default coding client as a new mod, rather than the legacy Codex default that only applies to a recorded installation.
- Say what happened when an installation was interrupted by closing the app or a sleeping computer, name the next step, and keep the install and Review changes screens honest: the install screen asks to keep the window open, and a plan that takes longer than its estimate says so instead of holding at "1 second remaining".
- Undo changes now also removes the folders an installation created only to hold new files (for example `.claude/skills/<skill>/`), instead of leaving an empty folder tree in the mod.
- Stop reporting every installed `.claude/agents/*.md` subagent as malformed with a blocking conflict when a project that already has a setup is scanned again: the scan now keeps native subagent files long enough to validate their frontmatter.
- Leave files an earlier setup installed and the user has not changed (README.md, `docs/`) out of the project profile, so a reimport does not hand the assistant the setup's own documentation as the mod's.
- Stop asking about files an update would not change: instruction files, client MCP files, and `.gitignore` that already hold what the setup wrote no longer appear in Resolve file conflicts, and unchanged managed files are no longer rewritten with their own bytes. After a no-change update the review lists only files you actually edited.
- Make **Merge** work for the edits people actually make. The text merge used to give up unless every version had the same number of lines, so appending a line to a skill or `AGENTS.md` always failed with "could not be proven safe". It is now a line-based three-way merge that combines additions and deletions in different places, keeps Windows line endings, and still refuses two different edits to the same lines.
- Choose **Preserve the existing repository** by default when the scan finds a Git repository, and say what to do when **Initialize** is refused for a mod that already has one, instead of stopping on "a Git repository already controls the project". Stop showing "AI model must be non-empty" before a local model's details are entered.
- Web edition: keep a mod's own valid `descriptor.mod`, `README.md`, and `thumbnail.png` by default (a collapsed "Your own files, kept as they are" group, with a warning that the setup's descriptor leaves out `remote_file_id` and `replace_path`), carry the mod's own `version` and `supported_version` into the setup descriptor, write `.hoi4-mod-setup/state.json` for existing mods so a first update no longer shows spurious `AGENTS.md` and `CLAUDE.md` conflicts, read large folders in parallel groups (a 36,000-file folder went from 359 s to 119 s), name the unreadable file in an error, warn before a reload that would lose work, reset fully on **Prepare another mod**, fix the empty gap and clipped step rail on phones, show a focus ring on the folder button, and default the supported game version to `1.19.*` like the desktop app.
- Keep your merged edits safe at the next update. After **Merge**, the lock recorded the merged file as the installed baseline, so the following update saw an unmodified file and replaced it with the source version, silently dropping the merged edit. The source is now the baseline and the merged bytes are recorded as a kept edit.
- Stop blocking **Project ready** on an edit you kept. A managed file you edited and kept in a reviewed update (for example `AGENTS.md`) made the managed-file hash, source revision, and conflict checks block while the file still held the bytes you kept; it is now a warning, and a file changed again after it was kept still blocks. **Repair** no longer asks again about such an edit either.
- Fix **Remove components** refusing to apply with "a confirmed selected-provider analysis is required before apply": a removal plan still carried the image provider's install step, so it was not treated as a pure removal. Removal now plans only deletions, needs no assistant, and works while signed out or disconnected. It also no longer stops at its last stage trying to re-run the HOI4 Agent Tools setup or the image provider's install step (the recovery screen blamed Python), and it keeps the mod's own `descriptor.mod`, launcher file, `thumbnail.png`, `README.md`, and documents you added: they stay on disk and are no longer managed.
- Name the cause when an update is refused because the connected assistant address differs from the one the project was set up with, instead of "the confirmed review no longer matches this session".
- Read the installed HOI4 Agent Tools package on several threads when verifying it. Verifying a 5,400-file, 283 MB package took 140 s for the read alone on a release build and now takes about 14 s; the Ready screen says that the first check can take a minute or two.
- Fix an installation that stopped before its success lock was written: recovery now offers rollback, which restores the exact earlier files, instead of a resume that could never finish.
- Fix Claude API setup analysis failing with an HTTP 400 about `minimum` and `maximum`: the schema sent to Anthropic leaves out the keywords its structured output does not support, and Setup still checks every reply against the full schema.
- Add `hoi4_mod_setup::service`, a facade for server hosts: per-session scan, analysis, plan and approval state with no process-wide stores, an injected credential store, an explicit workspace root and state root, a public root-identity function, and a declared Node runtime. Desktop commands call the same gate code. `keyring` is now the default-on `os-keyring` feature, so a server can build without it and without `libdbus`. See `docs/39_service_facade.md`.
- Fix exact restoration after a process stop during apply: new bytes are placed through a temporary file named for the transaction and operation (and for the lock), so rollback removes the `.hoi4ms-placing-*.tmp` file a hard stop left beside the destination instead of leaving an extra file in the project, and a retry after a stop during rollback replaces its own stale temporary. Directories that an operation created beside its destination and files outside the project root are not yet covered.
- Move the plan builder behind `service::DefaultPlanBuilder` and a `SourceFetcher` seam so a server builds the same plans as the desktop from a caller-given state root, cache root and Node runtime. The desktop path is unchanged. See `docs/39_service_facade.md`.
- Add a free setup assistant that needs no account: the app sends one structured request through the maintainer's relay to a free OpenRouter model, and it becomes the default once the relay is deployed. The maintainer's key stays a relay secret and never ships in the app or the web page.
- Add OpenRouter as a setup assistant on desktop and web, with **Sign in with OpenRouter** (OAuth PKCE) or a pasted key. A free model is the default choice.
- Add **Expand description** on the description step: the selected setup assistant turns a rough note into a fuller description you can edit or undo, on every assistant route.
- Profile existing mods from a bounded, read-only inventory and content samples so semantic review sees real gameplay structure, identifiers, localisation conventions, and documentation, not only the descriptor and README.
- Read setup manifest format 6, which declares each coding client's MCP support and lets one component serve several clients. Offer GitHub Copilot (VS Code), Gemini CLI, Antigravity, Grok Build, Kilo Code, Kiro, and Qwen Code with project MCP registration, and Cline, Devin Desktop, Augment, Continue, and Aider with project guidance, when the source publishes them.
- Show clients this version or platform cannot install as unavailable, label manual and absent MCP routes, and list a to-do with the reviewed guide for clients whose MCP servers live in their own settings.
- Require the registered HOI4 Agent Tools route, not just parseable JSON, for every selected client on Windows and Linux. Register OpenCode in `opencode.json`, the only file it reads, once the source publishes format 6.
- Register image-generation and live-testing routes for Gemini CLI, Antigravity, Grok Build, GitHub Copilot (VS Code), and Qwen Code when the source lists them, and let manual image providers work with every coding client. Deselecting a client also removes the recorded image and live-testing routes from its unchanged MCP file.
- Keep a recorded client that the chosen source version does not offer, and explain the refusal instead of reporting a download failure.
- Report a newer manifest format as needing an app update before schema validation, and apply format 5 live-testing rules to later formats.
- Stop setup analysis from failing on meaningless formatting: line breaks, over-long convention text, identifier case, tag spelling, and folder separators are normalized before the strict rules, a reply without a structured object gets the corrective turn, retry hints name the exact rule, and the internal reason is logged to the diagnostics file.
- Accept relative `mod/<name>`, trailing-separator, and single-backslash `path=` values in an existing launcher file, and explain a real mismatch with the declared and selected folders instead of a "scan error".
- Remove ChatGPT source packaging from the app: no export screen, Review or Update callout, or flattened-folder option. The packager is the optional `runtime.chatgpt_sources` component, a `.tools` script the user checks and runs. Installs that already recorded a ChatGPT folder keep it until a later migration.
- Optionally add documents and images while describing a new mod or reviewing an existing one. Documents inform the setup assistant as redacted context and can be copied to `docs/reference/`; an image can become the thumbnail, and images can be saved to `docs/visual_direction/`.
- Prepare plans faster: JSON Schemas are compiled once per run, a commit's manifest is downloaded and validated once even when Latest, a pin, and maintenance resolve to it, and the Components screen reuses the manifest it already has.
- Add **Copy diagnostics** next to failure messages, copying the recent redacted diagnostics log for a report.
- Keep the MCP and credentials review to one readable column instead of stretching across wide windows.
- Mark values the project files decide (descriptor tags, dominant namespace and prefix, localisation and documentation conventions, folder profile) as Detected and keep them over assistant guesses, and sample focus trees, events, decisions, on_actions, and localisation first.
- Add the web edition at `hoopsmc.github.io/HOI4-Mod-Setup/app/`: drop a mod folder or start a new mod, review each conflicting file, and download a ZIP with the installation lock. Files stay in the browser, source files are verified against the manifest hashes, and optional suggestions from Claude, Gemini, Grok, DeepSeek, or GLM use a key kept only in the tab's memory.
- Record generated text once in the installation lock instead of also as a byte array.
- Bring the web edition close to the desktop app: context documents and images, a choice of the findings the assistant reads, image providers, portraits, and live testing, update, repair, change, and removal of an existing setup, merge previews and rename for changed files, readiness checks, a launcher file for existing mods, and a local model as the setup assistant.
- Record the raw source hash in installation locks written by the web edition, so the desktop app can maintain them.
- Update `rustls-webpki`, `webpki-roots`, and `webpki-root-certs` (distrusted emSign intermediates) and `vite` 6.4.4 (`launch-editor` path check bypass on Windows), so `cargo audit` and `pnpm audit` pass again.

## 0.6.3 - 2026-10-18

- Fix the app-owned Meshy MCP launcher (`--run-verified-meshy-mcp`), which failed every start with Meshy 0.6.2 because its private runtime copy hid the hoisted dependencies (`dotenv`, `axios`, `express`, `zod`, and the MCP SDK) from Node. The verified copy is now materialized under a private `node_modules` directory; the tree hash and file count, package identity, pre-spawn rehash, Node publisher verification, cleared environment, and process ownership checks are unchanged.
- Pin the Meshy server's runtime-read settings (`TRANSPORT`, `MESHY_API_HOST`, `NO_PROXY`, and `NODE_TLS_REJECT_UNAUTHORIZED`) in the launcher's cleared environment. Meshy 0.6.2 loads a `.env` from the project folder, and without these pins a project file could switch the key-bearing server to HTTP, proxy authenticated requests, or disable TLS verification.
- Build the updater without its unused archive-extraction feature, removing the `zip` 4.6.1 crate affected by RUSTSEC-2026-0367, RUSTSEC-2026-0368, and RUSTSEC-2026-0369. Updater payloads remain raw signed installers, AppImages, and macOS `.tar.gz` archives.

Among MCP routes, this patch changes only the Meshy launch route. HOI4 Agent Tools and other MCP
routes keep their existing private package layout. No schema, lock, or
credential-store change is included. The fix is covered by fixture tests under
real Node; a credential-bearing Meshy start and paid Meshy generation are not
part of automated CI.

## 0.6.2 - 2026-10-15

- Make Latest the default for new setups and existing-project Update, while keeping exact commit and release pinning available.
- Let pinned projects explicitly move to the latest verified source. Bind review and installation to the same source revision and manifest, and keep Repair on the installed revision.
- Use the selected source manifest for MCP updates, including standalone Live Tools, and record the reviewed MCP version in the installation lock.
- Show the update target before the maintenance actions, prevent duplicate reanalysis, and discard results after the reviewed source or project changes.
- Fix rollback of missing maintenance files and keep removal operation IDs unique across independently planned component batches.
- Extend hosted native acceptance through new-mod creation, Kaiserreich import/update, pinned Repair, return to Latest, and interrupted-install rollback.

MCP versions follow verified package evidence, not unreviewed registry latest
tags. Experimental Gemini/Grok account sign-in remains unverified with real
accounts; macOS account handoff remains unavailable. Real provider sign-ins,
paid image generation, and HOI4 gameplay are not covered by fixture-based CI.
This patch also retains explicit live-validation deferrals for updater
replacement/restart/retry, Windows/macOS credential-vault round-trips, and full
native macOS wizard testing; automated regression and package checks do not
stand in for those results.

## 0.6.1 - 2026-10-14

- Fix source-cache preparation and atomic filesystem operations on non-English Windows by preserving typed I/O errors instead of matching localized error messages.
- Scan newly installed projects before maintenance planning, and preserve kept Workshop descriptors during repair without treating local bytes as the rejected generated baseline.
- Reconcile refreshed instructions with existing repair operations, preventing duplicate destinations while preserving local-change review.
- Use verified private npm toolchains for reproducible HOI4 Agent Tools installation on Windows and Linux without replacing the user's npm executable or weakening package integrity checks.
- Add remote published-app acceptance coverage and link the README video with its supplied thumbnail.
- Update rustls to 0.23.46 for TLS security fixes and include Linux in application platform metadata.

## 0.6.0 - 2026-10-13

- Offer the verified Claude model catalog, use Haiku 5.5 at medium effort by default, and allow another supported Claude model ID under Advanced.
- Add Gemini and Grok API providers and experimental account sign-in through pinned official clients on Windows and Linux. Real authenticated Gemini/Grok flows remain unverified; macOS account handoff is unavailable.
- Use Codex's advertised default when a fresh setup's built-in model is absent from the live catalog, while preserving explicit choices.
- Make provider review reliable with authoritative schema validation, core-assigned analysis IDs, accurate evidence rules, bounded corrective retries and clear privacy/usage failures.
- Show review progress immediately, automatically include a chosen image provider's packages, and restore HOI4 Live Tools in optional workflows.
- Expand the source package to ten fal, three Replicate and four Together image-model choices with per-model request contracts.
- Prepare source files through verified manifest evidence, cache exact resolutions and recover from GitHub REST quota exhaustion without cloning the source repository or following redirects.
- Show descriptor conflict text, distinguish binary previews from missing files, and keep fresh-import conflict review in the setup flow.
- Import existing Workshop-style mods without inventing a launcher requirement or replacing their valid descriptor image settings; retain strict launcher and thumbnail checks for new projects.

## 0.5.0 - 2026-10-13

- Add native Linux x86-64 AppImage and Debian packages beside Windows and macOS builds, with signed updater routes and dedicated desktop/package lifecycle CI.
- Resolve native and Flatpak Steam libraries, XDG Paradox mod paths, settings, cache and Downloads.
- Store Linux API keys in Secret Service and verify native system tools and official coding-client identities before execution.
- Install the pinned Agent Tools package with separate Linux integrity evidence, then register native routes for all five coding clients.
- Consume the tested schema-5 Agentic package while preserving older manifest compatibility, transaction safety and Windows/macOS routes.

## 0.4.1 - 2026-10-13

- Refresh the tested Agentic HOI4 Modding package, HOI4 Agent Tools, GPTImage and Meshy pins, with exact source and package integrity checks.
- Include the package's current reference-tool workflow, split guidance and specialist model-tier verification.
- Add real scratch installations for Claude Code and Codex, checking every selected skill and starting every registered server without paid tool calls.
- Fix GPTImage installation plans to use the declared bootstrap script while preserving the reviewed arguments, hashes and process allowlist.
- Choose the current supported platform for multi-platform commands, including GPTImage installation on macOS.
- Resolve branch names containing a slash as one API path segment, so local candidate checkouts and GitHub default branches retain exact source identity.

## 0.4.0 - 2026-10-12

- Choose an image-generation provider after choosing your coding clients. ChatGPT through GPTImage is the default; hosted APIs, local image tools, Codex image generation and manual art are available. Keep API keys in the operating-system credential store.
- Change image and live-testing providers through update or repair. Review the changed tools and instructions while preserving your custom files and registrations.
- Choose experimental HOI4 Live Tools or manual live testing. Unconfirmed setup remains a to-do.
- Use the tested Agentic package release by default for new projects, and keep coding-agent choice independent from the setup assistant.

- Use the resolved package's coding-environment default when a fresh planning request omits the primary client, while preserving the legacy Codex default for older installations.
- Add an isolated offline lifecycle gate for all components, import, repair, removal, rollback, and upgrade from the exact public 0.3.5 manifest.
- Bound native Rust test concurrency without skipping process/Git tests, and isolate source verification from the user's cache and environment.
- Keep the combined platform dependency inventories as internal release evidence; fix SBOM generation in a clean output directory and align the signing CLI with the locked version.
- Refresh the headless walkthrough screenshots, Claude-first architecture documentation, release instructions, and living skills.

- Install the Claude-first Agentic HOI4 Modding package: `CLAUDE.md`, `.claude/skills/`, and `.claude/agents/` are the canonical files, each specialist subagent has a fixed Claude model tier, and Codex, Cursor, Qoder, and OpenCode receive generated copies. Projects prepared with the earlier layout keep working and move to the new layout through **Check for updates**.
- Make Claude Code the default primary coding environment and open the prepared project in it from the Ready screen.
- Read the list of coding environments, their names, and the default from the source package instead of a fixed list in the app.
- Fill in the Hearts of Iron IV and Workshop folders found through your Steam libraries in the installed instructions.
- Add the optional HOI4 Live Tools workflow: setup checks for Python 3.9 or newer, downloads the release the package pins (size and SHA-256 verified), installs it for the current user with a private Python environment, confirms the server lists its tools, and registers it in the project configuration of the coding clients you select. The workflow also adds the `hoi4-live-playtest` skill and setup guide. A package that predates the installer keeps the skill-only workflow.
- Keep or remove guidance for any optional workflow the source package marks, without an app update.
- Stop requiring specific HOI4 Agent Tools route names in the app; the pinned package version's own tool list decides.
- Explain when the setup package needs a newer version of the app.
- Keep the technical cause of a failed setup plan in a bounded diagnostics log in the application data folder, and point to it from the message.
- Explain a Windows path that is too long and how to shorten or allow it.
- Show a required component only once on the Components screen, even when an optional component depends on it.
- Let package maintainers test unpublished package changes from a local checkout with `HOI4_MOD_SETUP_SOURCE_REPOSITORY`.
- Fix Check for updates, which never reached the core with its confirmed review, and show the confirmable review on the Update screen.
- Fix Repair, which could not plan for files with optional sections or adapted subagents and asked the user to resolve every healthy file.
- Fix Remove components, which stopped at the setup checks, left an empty folder tree behind, and ended on a blocked readiness screen. It now removes the folders it emptied and ends on a summary of removed and kept files.
- Recognize the subagents this app installs as valid when a project is scanned again.
- Make Claude account updates plan correctly and keep reanalysis reliable by stating the identifier, folder, and component rules to the model.
- Stop before changing any files when a running HOI4 MCP client would block the shared HOI4 Agent Tools reinstall, and explain the shared install.
- Commit the initial Git snapshot in batches instead of two Git processes per file, cutting several minutes from a fresh setup.
- Give the HOI4 MCP health check time for a cold start after installation, and name the running setup check on the progress screen.
- Install the manifest-pinned HOI4 Agent Tools 4.0.0 MCP contract; its complete runtime, package integrity, and advertised tool list are verified before readiness.
- Add a quick start and a troubleshooting guide.
- Make Claude the default setup assistant. **Sign in to Claude** runs your own
  installed Claude Code's sign-in, so the app never handles Claude credentials,
  and setup analysis uses Claude Haiku 4.5 in an isolated, tool-free Claude
  Code turn. The Anthropic API-key route remains available as Claude API key
  and also defaults to Haiku 4.5. Codex remains fully supported.
- Hide the reasoning-effort control for models that have no adjustable effort.
- Fix Codex planning failing as "temporarily unavailable" when current Codex
  releases stream many reasoning and message deltas during one turn.
- Import existing mods whose descriptors spread `tags` or `dependencies` over
  several lines, repeat `replace_path`, or carry `#` comments, instead of
  reporting the descriptor as unreadable.
- Check skill frontmatter with a bounded parser that rejects unterminated
  blocks, duplicate keys, and empty names or descriptions.
- Keep local ComfyUI folders and RunPod addresses on the computer: they restore
  portrait settings during import but are never sent to the setup assistant.
- Flush Windows directory entries after file replacements instead of treating
  a denied directory flush as success.
- Stop preparing an installation as soon as the source provides a Git LFS
  placeholder instead of a real file, with a clear explanation, instead of
  failing late during validation.
- Show plain next steps instead of internal error text when the installation
  plan cannot be prepared.
- Prepare the reviewed changes automatically when the dry run opens.
- Keep the mod name you typed for a new mod, keep suggested tags when you
  rename it, and let you confirm suggestions after editing them.
- Default new mods to supported game version 1.19.*.
- Check Codex and Claude Code signatures once per app run for unchanged
  binaries, cutting the first account check from about a minute to seconds.
- Download setup source files in parallel before preparing the plan.
- Retry setup analysis once with the exact validation problem when the setup
  assistant returns an incomplete proposal set, instead of failing the review.
- Show readable names and short summaries for scan findings instead of raw keys
  and JSON.
- Collapse integration technical details by default.
- Accept only a Claude plan sign-in for the Claude account route, parse Claude
  replies before any redaction, keep Claude Code from updating itself during
  setup, and discard an analysis that finishes after sign-out.
- Treat an unfinished Codex turn as a timeout instead of retrying it, and
  anchor macOS signature checks to Apple's Developer ID chain.
- Fix Claude account analysis failing with an unreadable result: Claude Code
  rejected the analysis schema's draft declaration.
- Include invalid identifiers and unsafe paths in the one corrective analysis
  retry.
- Update rustls to 0.23.45 (RUSTSEC-2026-0285) and replace the yanked chacha20
  0.10.1; update React to 19.3.0 and the Tauri CLI to 2.11.5.
- Refresh the bundled audit snapshot from exact published Git bytes, including
  the Python 3.13 3D compatibility files, and require the MCP server to advertise
  the reviewed package version during health checks.
- Fix existing-project review rejecting approved launcher descriptors, Git
  summaries, and aggregate scan findings as invalid evidence paths.
- Preserve bounded, redacted MCP bootstrap failure details through readiness
  and recovery, and allow already redacted error messages to persist safely.
- Replace the HTML-only browser smoke check with real headless wizard rendering
  and interaction tests in CI.
- Upgrade Vitest to 4.1.11 to remove the moderate path traversal advisory from
  the test dependency tree.
- Route transaction file reads and mutations through retained, no-follow
  directory handles to prevent ancestor link swaps from redirecting them.
- Bind reviewed plans and transaction journals to project-root identities,
  create new roots through the reviewed parent handle, and retain ambiguous
  roots safely after a crash before the identity checkpoint.
- Capture project identity during existing-project scan and require it again
  during semantic review and plan construction; version plan and journal
  identity evidence as schema 1.1.
- Use no-follow Windows lexical root acquisition and versioned 128-bit file IDs;
  legacy identity-less journals remain inspection-only.
- Bind the launcher descriptor's folder to its directory identity from the backup stage onward, and refuse to apply, verify, resume, or roll back into a different folder at the same path.
- Verify installed files and capture rollback backups through retained directory handles, hashing each backup from the same read that copies it.
- Bind each installation's application-data storage (its journal, plan, backups, and staged files) to the exact folders it created, and refuse to resume, roll back, discard staging, or start a new installation for the project when one of those folders was replaced or turned into a link, instead of following it. Moving the original folder back restores the normal recovery choices.
- Record the launcher descriptor folder's identity when the installation plan is prepared, and refuse to start or resume an installation if a different folder has taken its place since review.
- Stop rollback with a clear message, and keep it retryable, when the launcher folder of a changed launcher descriptor has been moved away, instead of reporting the descriptor as removed or restored.

## 0.3.5 - 2026-09-05

- Bind every semantic proposal key to its required JSON value type in the
  authoritative output schema, keeping malformed provider responses out of
  planning and replacing raw serialization details with a safe retry message.
- Filter gameplay, localisation, media, nested skill assets, agent archives,
  and generated documentation before targeted scan budgets are charged, so
  large mods cannot hide relevant setup evidence behind unrelated files.
- Bound credential-shaped path warnings independently and verify the read-only
  import scan against Chaos Redux without a safety-limit result or project
  metadata changes.
- Enumerate through retained no-follow directory handles, reject forged or
  replaced launcher descriptors, ignore linked setup files as positive facts,
  and report case-colliding setup paths as blocking evidence.
- Cache the immutable redaction patterns and restrict import-time Git probes to
  literal, batched Agentic setup paths while recovering tracked deletions from
  the index; the final live Chaos Redux scan completes in under ten seconds in
  the debug test harness.
- Bind launcher-parent enumeration to retained directory handles and cover
  directory swap-back, setup deletion, wildcard filename, and large Git
  path-inventory regressions.
- Mark capped Git path inventories or process output as partial, propagate scan
  cancellation into launcher discovery and supervised Git children, and bind
  evidence hashes to the exact rendered excerpt. Unicode case collisions, Unix
  backslash names, CRLF skills, and drive/UNC absolute paths now have explicit
  regression coverage.
- Restore whole-repository dirty detection for generic Git review gates and
  refuse to start Git when `HEAD`, its referenced ref, or other critical Git
  metadata is linked or externally redirected, with the policy rechecked around
  every child before output is accepted.
- Preserve the approved scan after a rejected Codex proposal or interrupted App
  Server session, while clearing only unconfirmed session proposals and keeping
  every renderer-facing provider error categorical and secret-free.
- Dispatch descriptor-preview capability checks outside the UI event loop and
  sanitize model-list, preview, install-plan, and maintenance-plan provider
  failures through the same bounded error map.

## 0.3.4 - 2026-09-02

- Pin the bundled Agentic HOI4 Modding source manifest to
  `hoi4-agent-tools@3.0.7`, including exact npm integrity, the complete
  4,848-file package-tree identity, and the source-advertised 23-tool catalog.
- Carry the latest server's detached parser, graph, and renderer memory
  retention fixes into fresh, update, and repair plans without changing the
  provider-neutral MCP contract or its security boundaries.
- Bind source-audit digests to the committed manifest bytes and test that
  checkout line-ending conversion cannot silently change the recorded identity.

## 0.3.2 - 2026-09-01

- Accept the verified `hoi4-agent-tools@3.0.5` package layout in Latest mode,
  including its 18,406,400-byte native library, while retaining exact npm
  integrity, complete package-tree hashing, link rejection, and bounded private
  runtime execution.
- Treat npm's hidden global package lock as additional evidence when present;
  installations from npm versions that omit it still require the exact
  manifest-bound 4,846-file package identity before the MCP can start.
- Keep all 23 source-advertised HOI4 Agent Tools routes available to every
  setup assistant, including Technology Tree inspect, render, and compare.

## 0.3.1 - 2026-08-31

- Publish and consume complete manifest-declared Codex, Claude Code, Cursor,
  Qoder, and OpenCode packages from the Agentic HOI4 Modding default branch,
  with platform-correct MCP registration and workflow-conditional agents.
- Restore ChatGPT sign-in against the current Codex App Server request schema
  and clear stale availability errors when a new login begins.
- Keep coding-environment names, descriptions, and primary status contained at
  normal and 200 percent scaling.
- Treat bounded Git-status evidence as a review finding instead of falsely
  failing a complete targeted scan; validate the fix against Chaos Redux and
  preserve recorded coding-environment choices from valid managed locks.

## 0.3.0 - 2026-08-27

- Add a dedicated Coding Environments step with Codex as the default primary
  client and composable Claude Code, Cursor, Qoder, and OpenCode selections.
- Install complete manifest-declared native client packages while keeping the
  canonical `.codex/agents/*.toml` definitions and generated projections in
  sync.
- Persist environment choices through project state, installation plans,
  locks, journals, update, repair, rollback, and removal, with detection and
  local-file preservation for existing projects.
- Keep coding-client selection independent from the setup assistant provider
  and Core/Core plus 3D workflow profiles.

## 0.2.16 - 2026-08-26

- Load the selected provider's live model catalog and show only the reasoning
  levels advertised for that model, labeled from Light through Max.
- Default Codex planning to GPT-5.6 Luna with Extra high reasoning and
  DeepSeek planning to its Flash model.
- Bind provider, model, and reasoning effort into confirmed analysis,
  generated project guidance, installation plans, locks, migrations, updates,
  and repairs so the selected profile cannot change silently.
- Make the verified HOI4 Agent Tools MCP package and 3D workflow independent
  of Codex configuration while retaining separate Codex client registration.
- Refresh the bundled canonical Agentic HOI4 Modding manifest to the exact
  green provider-neutral source revision.

## 0.2.15 - 2026-08-24

- Let the Windows release installer gate complete its fail-closed legacy
  machine-install scan on crowded runners without weakening fixed-key timeouts.
- Consolidate Agentic HOI4 Modding source discovery onto the single canonical
  `hoi4-mod-setup.manifest.json` schema-2 route; compatibility remains explicit
  in the manifest `schema_version` instead of parallel filenames.
- Remove the incomplete Qoder runtime components, synchronization component,
  optional profile, and generated project guidance from the Agentic setup.
- Reject every non-generated manifest file or tree component that resolves to
  zero tracked files, preventing incomplete source declarations from reaching
  planning again.
- Refresh the bundled source evidence to the exact current Agentic repository
  revision without changing selective download, checksum, transaction,
  credential, platform, or rollback protections.

## 0.2.14 - 2026-08-21

- Make the dynamic default-profile regression test select an explicit supported
  platform, so the Linux-only unsigned release gate verifies Windows/macOS
  behavior without treating Linux as a supported desktop target.

- Bind confirmed semantic analysis to the exact source revision and manifest
  digest, preserve installed source pins during maintenance reanalysis, and
  migrate older records only from valid provenance in the same lock.
- Disable platform-incompatible manifest components, show complete dependency
  and file evidence, and provide an announced, focus-safe Retry action when
  source loading fails.
- Keep stable releases tag-only, verify uploaded draft assets byte-for-byte
  before publication, and exercise first install, repair, removal, and rollback
  on every native release runner.
- Pin Nano ID 3.3.18 so the high-severity dependency audit remains clear.
- Move the expanded automatic MCP/3D contract to the versioned schema-2
  manifest route while retaining a schema-1 compatibility manifest for
  already installed app versions.

- Consume compatible new Agentic HOI4 Modding skills, subagents,
  default-profile additions, and optional workflow declarations from the exact
  published manifest without requiring a new app release.
- Advertise the working Technology Tree Viewer routes
  `hoi4.tech_inspect`, `hoi4.tech_render`, and `hoi4.tech_compare` from verified
  source evidence.
- Verify the complete installed HOI4 Agent Tools package tree, use a conforming
  MCP JSON-RPC initialize handshake, require exact protocol negotiation and
  the `tools` capability, execute a private verified package copy, and bind the
  one health result into the transaction journal before readiness.
- Make selected Windows 3D setup automatic after review: prepare the bounded
  Meshy/Blender MCP routes, verify and run the source bootstrap with OS-vault
  credentials, declare and prepare `uv`, and persist honest optional readiness
  without weakening core setup or rollback boundaries.
- Isolate the verified Python bootstrap, keep Meshy credentials out of Blender
  and dependency children, pin Meshy registry integrity and the io_pdx_mesh
  archive digest, execute Meshy from a complete lockfile-verified private
  runtime through the app-owned executable instead of project/PATH launchers,
  and checkpoint each selected external action separately.

- Complete read-only scans of very large HOI4 mods by inventorying only
  agentic setup surfaces: descriptors, instructions, skills, subagents,
  Codex/MCP configuration, approved docs, Git evidence, and managed setup
  metadata. Gameplay, localisation, media, root data dumps, and generated
  documentation assets are pruned before file inventory.
- Run project scanning on a dedicated blocking worker, throttle discovery
  progress, keep traversal deterministic, and preserve honest partial results
  for unreadable, oversized, timed-out, or truncated detector evidence.
- Bind file and Git evidence reads to identity-checked project and `.git`
  directory handles, use filter-free dirty-state probes, bound path,
  directory-sort, and conflict evidence, and redact secret-shaped finding
  values before they can reach the interface or semantic-review boundary.
- Prevent the Windows installer smoke test from leaving its temporary install
  directory in the current-user product registry or overwriting a registered
  current-user installation's metadata. Registry inspection fails closed,
  legacy machine-wide installs are refused, and test-owned cleanup is
  exact-path checked and asserted.
- Resolve Windows and macOS installer-smoke utilities from fixed native system
  paths with bounded termination waits instead of trusting `PATH`.
- Keep managed-install scan findings and provider-neutral suggestion origins
  valid against the authoritative scan-result schema.
- Show a launcher candidate's path match before import, allow excluding it,
  and never probe the arbitrary target declared by an unconfirmed candidate.
- Report duplicate, mismatched, or over-limit launcher registrations instead
  of silently choosing or truncating them, including during maintenance.
- Rebind a confirmed launcher path to the current unique core-discovered
  candidate before scanning, so a forged desktop command cannot approve an
  arbitrary external file.
- Preserve finding origins and core scan conflicts through the desktop review
  bridge, and bind conflict summaries into provider evidence approval.

## 0.2.13 - 2026-08-21 (not published)

- No artifacts were published. The unsigned release gate found the portable
  default-profile test issue corrected in 0.2.14 before signing began.

## 0.2.11 - 2026-08-09

- Use the Atlantis Rising title and description as the new-project example.
- Accept the renderer's valid Windows launcher path during staging and final
  readiness instead of mistaking the internal `\\?\` filesystem prefix for a
  different project root, and render macOS system path aliases from the same
  canonical root used by validation.
- Show the durable stage, checkpoint, staged-file count, and bounded, redacted
  failure details when an interrupted installation needs recovery.
- Keep development-preview release commands bound to the intended GitHub
  repository even though the publication job does not check out source.
- Pin the transitive Nano ID dependency to its patched release so the public
  security audit remains green.

## 0.2.10 - 2026-08-06

- Keep automatic new-project suggestions separate from recovery for an
  existing project.
- Keep managed tools, temporary setup files, and offline wiki pages out of the
  existing-project scan while still detecting an installed wiki.

## 0.2.9 - 2026-08-06

- Fix preparation failures when binary portrait assets are selected alongside
  conditional portrait guidance.
- Keep the flattened ChatGPT source checkbox at the same fixed size as other
  component checkboxes.

## 0.2.8 - 2026-08-05

- Build the Windows desktop executable as a GUI application so launching the
  installed app does not open a terminal window.
- Keep read-only existing-project scans focused on mod content by excluding
  known virtual environments, tooling caches, editor metadata, and generated
  artifacts.

## 0.2.7 - 2026-08-05

- Republish the desktop launch and ChatGPT source-export fixes with the
  portable console-helper correction required by the Linux release gate.

## 0.2.6 - 2026-08-05

- Keep Codex and other supervised desktop children inside the app on Windows so
  launching from a shortcut or Start menu does not open a terminal window.
- Allow Manage an existing project to package detected ChatGPT instructions,
  skills, subagents, and optional root Markdown without requiring an
  installation lock or a complete app-managed component set.
- Prevent long UI copy, statuses, paths, and action labels from being clipped
  or bleeding outside their buttons and panels, including narrow screens.

## 0.2.5 - 2026-08-05

- Adapt Super Events runtime filenames to the confirmed mod script prefix while
  retaining `hoi4ms_*` only as stable upstream source names; updates and repair
  remove unchanged legacy filenames and preserve modified ones for review.
- Remove the retired portrait upstream-lock component and refresh the bundled
  Agentic HOI4 Modding manifest evidence to the published `main` revision.

## 0.2.4 - 2026-08-04

- Automatically install and restart into a newer signed app version found at startup, with a retry path when installation fails.
- Add an existing-project ChatGPT source-package page with a Downloads default, required flattened source selection, optional root Markdown, safe atomic ZIP output, and no project mutation.
- Refresh the source-package documentation, sanitized screenshot fixture, and accessibility, security, transaction, testing, and release guidance.

## 0.2.3 - 2026-08-04

- Update the ComfyUI portrait integration to the current upstream 2.4.1 workflow package, including adaptive source framing, eight pinned model files, current workflow hashes, and the RunPod slim ComfyUI path.
- Show the optional portrait workflow's minimum requirement of 16 GB VRAM and 25 GB storage, and refresh the related user guidance, screenshots, and release notes.

## 0.2.2 - 2026-08-04

- Show live percentage and estimated time while preparing the installation review.
- Open maintenance plans in visible review, fix the Codex desktop opener, simplify Ready-screen optional states, and link the product repository and ChatGPT handoff correctly.

- Keep script prefixes and primary namespaces out of generated HOI4 descriptor files while retaining them for project guidance and later maintenance.
- Limit descriptor tags to official HOI4 categories and present them as editable choices.

### Fixed

- Made installation use the core-owned reviewed plan so provider analysis records are not serialized through the interface
- Show only recovery actions that can actually be used at the current transaction checkpoint
- Install the complete optional Super Events guidance and research package at its intended project paths
- Keep plan preparation visibly active and show journal-backed percentages and current files during installation
- Remove decorative information letters from status labels
- Replace quadratic full-journal rewrites with a bounded durable checkpoint log for much faster large installs
- Batch crash-safe install and rollback intents, accelerate rollback backup/apply, and show live recovery progress
- Prevent valid installations from falling into recovery because selected subagents omitted the required bounded-context spawn rule
- Align plan preparation with the review, contain recovery progress text, open integration requirements by default, and make the file-plan disclosure show real files
- Show percentage and estimated time remaining while generated mod details are prepared from the description
- Remove the source template's placeholder guide from installed and flattened project instructions
- Create starter folders directly without installing `.gitkeep` marker files
- Keep centered setup panels consistently wide, separate Meshy actions from the key field, and make Configure later advance without touching a stored key
- Keep file counts with installation progress and prevent optional 3D checks from freezing or crashing the app
- Remove operating-system details and internal planning notes from normal project guidance

### Changed

- Keep the standard skills and subagents free of Super Events guidance unless the workflow is selected
- Show an elapsed-rate estimate of the remaining installation time once enough progress is available

## 0.2.1 - 2026-08-01

### Fixed

- Restored Codex planning with the current Codex App Server read-only request format
- Made stalled Codex checks return to a retryable state instead of waiting for minutes

### Changed

- Claude, Kimi, GLM, and DeepSeek now fill their connection details automatically and ask only for an API key in the normal setup path

## 0.2.0 - 2026-08-01

### Added

- Signed in-app updates with a quiet launch check and user-approved install
- Optional Super Events workflow and repair support for previously prepared mods
- Codex-only flattened ChatGPT project sources in the Components step

### Changed

- Simplified user-facing text, component review, and application artwork
- Consolidated routine dependency updates into one pull request per ecosystem

## 0.1.1 - 2026-07-29

### Added

- Windows and macOS Tauri desktop wizard for new and existing HOI4 mods
- Codex App Server sign-in plus explicit Claude, Kimi, GLM, DeepSeek, local,
  and custom provider profiles
- Automatic editable identity, descriptor, namespace, tag, and folder values
  from a mod name and natural-language description
- Selective source-manifest installation, offline wiki, repair, reinstall,
  rollback, managed removal, and interrupted-transaction recovery
- Git initialize/preserve/skip, separately approved online push and public
  GitHub creation, and optional Codex-only flattened ChatGPT sources
- Windows Credential Manager and macOS Keychain integration
- Windows and macOS native build, package, launch-smoke, and release workflows

### Changed

- The interface now uses one clean app surface, larger controls, plain titles,
  and simpler user-facing language
- The portrait setup placeholder was removed; successful setup links to the
  separate ComfyUI HOI4 Portraits project
- GitHub Releases publish three clearly named installer files

### Security

- Existing projects are scanned read-only before planning
- Downloads and transactions are bound to reviewed source and operation
  evidence before backup or apply
- Codex, Git, source-cache, process, credential, and rollback boundaries fail
  closed on unreviewed or changed state