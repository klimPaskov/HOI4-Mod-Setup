// Screen wording both editions show. Change it here, so the desktop app and
// the web edition change together.

import communityLinks from "../community-links.json";

export const SCREEN_COPY = {
  welcome: { title: "Start a mod project", supporting: "Choose a starting point." },
  description: { title: "Describe the mod", supporting: "A few sentences are enough." },
  identity: { title: "Project identity", supporting: "Check the mod name and where the project is created." },
  components: { title: "Choose what to install", supporting: "Recommended components are selected." },
  dryRun: { title: "Review changes" },
} as const;

/** The community link both editions show on every screen. The address lives in src/community-links.json. */
export const DISCORD = { url: communityLinks.discord, label: "Join the Discord" } as const;

export const WELCOME_CHOICES = {
  new: { title: "Create new mod", detail: "Start from a short description." },
  existing: { title: "Import existing mod", detail: "Scan the project without changing it." },
} as const;

/** Shown wherever the free setup model is chosen: it works, but is not yet reliable enough to recommend. */
export const FREE_MODEL_NOTE = "The free model can be rate limited, which may stop the setup before it finishes, and it is not especially smart. For now, use your own AI login until the free model is fully reliable.";
