// Parity between the two editions: what each desktop screen, command and setup
// assistant is on the web. src/parity.test.ts fails when the desktop gains or
// rewords one without an entry here. Either build it in the web edition or say
// why a browser cannot.

import type { AiProviderId, ScreenId } from "../types";

export type WebStep = "start" | "describe" | "details" | "components" | "integrations" | "review" | "done";

type ScreenParity = { title: string } & ({ web: WebStep } | { desktopOnly: string });

export const SCREEN_PARITY: Record<ScreenId, ScreenParity> = {
  home: { title: "Your mods", desktopOnly: "A browser cannot list the mods on the computer." },
  welcome: { title: "Start a mod project", web: "start" },
  description: { title: "Describe the mod", web: "describe" },
  identity: { title: "Project identity", web: "details" },
  scan: { title: "Scanning project", web: "start" },
  findings: { title: "Confirm scan findings", web: "start" },
  environments: { title: "Coding clients", web: "components" },
  "image-generation": { title: "Image generation", web: "integrations" },
  components: { title: "Choose what to install", web: "components" },
  workflows: { title: "Optional workflows", web: "components" },
  mesh: { title: "3D models workflow", desktopOnly: "It installs and checks programs on the computer." },
  mcp: { title: "MCP and credentials", desktopOnly: "It starts local servers and uses the system's credential vault." },
  git: { title: "Choose Git setup", desktopOnly: "It runs Git on the computer." },
  "dry-run": { title: "Review changes", web: "review" },
  install: { title: "Installing components", web: "done" },
  ready: { title: "Setup complete", web: "done" },
  update: { title: "Update and repair", web: "start" },
  conflict: { title: "Resolve file conflicts", web: "review" },
  recovery: { title: "Manage this setup", desktopOnly: "The web edition never changes a folder in place, so nothing can be left half done." },
};

/** Setup assistants: "web", or why the browser cannot use it. */
export const ASSISTANT_PARITY: Record<AiProviderId, string> = {
  free: "web",
  openrouter: "web",
  claude: "web",
  gemini: "web",
  grok: "web",
  deepseek: "web",
  glm: "web",
  local: "web",
  claude_account: "Account sign-in runs Claude Code on the computer.",
  codex: "Account sign-in runs Codex on the computer.",
  gemini_account: "Account sign-in runs the Gemini program on the computer.",
  grok_account: "Account sign-in runs the Grok program on the computer.",
  kimi: "Kimi does not accept requests from a web page.",
  custom: "A custom hosted address is offered only on the desktop.",
};

/** Desktop commands the web edition covers in the page, by what covers them. */
export const WEB_COMMANDS: Record<string, string[]> = {
  "the setup assistant panel": ["ai_provider_profiles", "ai_model_list", "ai_analyze", "ai_account_read", "store_ai_provider_credential", "remove_ai_provider_credential", "openrouter_sign_in", "openrouter_sign_in_cancel", "openrouter_sign_in_link", "draft_mod_description"],
  "the folder chooser, scan findings and added files": ["scan_project", "cancel_scan", "pick_project_folder", "approve_scan_evidence", "confirm_codex_analysis", "pick_context_documents", "pick_context_images", "forget_context_attachment"],
  "the source and component steps": ["preview_source_manifest", "preview_descriptors"],
  "the change review, ZIP download and checks": ["build_installation_plan", "build_maintenance_plan", "preview_installation_conflict", "resolve_installation_conflict", "approve_installation", "evaluate_readiness", "pick_launcher_folder"],
  "links and Copy details": ["open_external_url", "read_diagnostics"],
  "the account's Continue with Discord, Google and GitHub, which sends the tab to the provider and back to the page": ["account_social_begin", "account_social_open", "account_social_wait", "account_social_cancel"],
};

/** Desktop commands a browser cannot do, by the reason. */
export const DESKTOP_ONLY_COMMANDS: Record<string, string[]> = {
  "Lists the mods on the computer for Home.": ["known_projects", "known_project_cover", "remember_project_use", "forget_project"],
  "Runs a vendor's program on the computer to sign in or analyze.": ["claude_login_start", "claude_login_wait", "claude_login_cancel", "claude_logout", "provider_account_login", "provider_account_cancel", "provider_account_login_wait", "provider_account_pending", "provider_account_progress", "provider_account_open_link", "codex_account_read", "codex_login_start", "codex_login_wait", "codex_login_cancel", "open_codex_login_url", "codex_logout", "codex_analyze"],
  "Keeps keys in the system's credential vault.": ["account_secret_store", "account_secret_read", "account_secret_clear", "store_image_generation_credential", "image_generation_credential_status", "move_image_generation_credential", "remove_image_generation_credential", "store_meshy_credential", "meshy_credential_status", "remove_meshy_credential"],
  "Installs or starts programs and servers on the computer.": ["install_missing_tools", "accelerator_status", "accelerator_install", "accelerator_switch", "accelerator_remove", "extender_status", "extender_install", "extender_remove", "imagegen_sign_in_status", "imagegen_status", "imagegen_end_fallback", "imagegen_comfy_status", "imagegen_comfy_use", "imagegen_comfy_setup", "imagegen_comfy_test", "imagegen_comfy_stop", "imagegen_allow_setup_keychain", "imagegen_sign_in", "imagegen_login_risk_note", "imagegen_doctor", "run_3d_health_check", "inspect_local_portrait_provider", "install_local_portrait_workflows", "run_mcp_health_check", "check_installation_requirements", "check_tools_before_start", "run_agent_setup", "open_in_codex", "open_in_coding_environment", "detect_coding_environments", "command_permissions_status", "set_command_permissions", "agent_features"],
  "Changes the project folder in place, or recovers that change.": ["suggest_project_paths", "check_project_location", "apply_installation", "rollback_installation", "read_transaction_journal", "find_interrupted_transaction", "resume_installation", "discard_installation_staging"],
  "Lists the mods this computer's app set up, with their pictures. A web page keeps no mods on the computer.": ["known_projects", "known_project_cover", "remember_project_use", "forget_project"],
  "Runs Git on the computer.": ["git_online_prepare", "git_online_action"],
  "Saves a file through the system save dialog. The web edition downloads it instead.": ["account_export_save"],
  "Reads the mod folder's client MCP files and runs each client's own MCP list command for the 3D workflow's Tripo route.": ["tripo_mcp_status", "tripo_mcp_check"],
  "Updates the installed app. The web edition is always the deployed version.": ["app_info", "app_update_check", "app_update_install"],
  "Opens pages the agent wrote in the mod folder, which a web page cannot read.": ["preview_gallery_page", "open_preview_gallery"],
  "Opens the licence texts installed beside the app.": ["open_third_party_licenses"],
  "Reads the fault report choice from the mod folder on this computer for the Manage switch. The web edition puts the chosen value into the ZIP instead.": ["project_fault_reports_status"],
  "Keeps the usage report setting and its outbox in the home folder and sends the reports, which a web page cannot reach. The web edition says that the desktop app and the tools ask for it.": ["usage_data_status", "usage_data_consent", "usage_data_reset", "usage_data_sent", "usage_data_record_setup_run"],
};

/** Desktop surfaces outside the setup steps that the web edition does not have, and why. */
export const DESKTOP_ONLY_SURFACES: Record<string, string> = {
  "Settings screen": "It gathers what the desktop app keeps on the computer: the usage report setting in the home folder, the updater, the coding clients found on the computer, diagnostics and the account server address. The web edition chooses its assistant on its first step and keeps the synced Setup defaults on the account page.",
};

/** Components the web edition lists but cannot set up, with what it says. */
export const DESKTOP_ONLY_COMPONENTS: Record<string, string> = {
  "workflow.3d": "needs the desktop app, which installs the programs it uses",
  "workflow.live_tools": "needs the desktop app, which installs a program that tests the running game",
  "workflow.script_extender": "needs the desktop app, which installs the extender beside the game",
};
