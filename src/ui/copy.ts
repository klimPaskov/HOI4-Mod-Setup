// Screen wording both editions show. Change it here, so the desktop app and
// the web edition change together.

export const SCREEN_COPY = {
  welcome: { title: "Start a mod project", supporting: "Choose a starting point." },
  description: { title: "Describe the mod", supporting: "A few sentences are enough." },
  identity: { title: "Project identity", supporting: "Check the mod name and where the project is created." },
  components: { title: "Choose what to install", supporting: "Recommended components are selected." },
  dryRun: { title: "Review changes" },
} as const;

/** The community link both editions show at the bottom of every screen. */
export const DISCORD = { url: "https://discord.gg/rAXesGcT2t", label: "Join the Discord" } as const;

export const WELCOME_CHOICES = {
  new: { title: "Create new mod", detail: "Start from a short description." },
  existing: { title: "Import existing mod", detail: "Scan the project without changing it." },
} as const;
