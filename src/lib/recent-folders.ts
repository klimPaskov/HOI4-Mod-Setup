// The folders the desktop pickers open in: the parent of the last mod folder
// chosen (so its sibling mods show) and the last HOI4 mod directory. Kept in
// this computer's local storage only; never synced to an account or written
// into a project.

const PROJECT_KEY = "hoi4-setup.last-project-folder";
const LAUNCHER_KEY = "hoi4-setup.last-launcher-folder";

function read(key: string): string | undefined {
  try {
    return globalThis.localStorage?.getItem(key)?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: string | null | undefined): void {
  if (!value) return;
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage can be off; the picker then opens where the system chooses.
  }
}

/** The folder above a path, or undefined for a root or an empty path. */
export function parentFolder(path: string): string | undefined {
  const trimmed = path.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  if (cut <= 0) return undefined;
  const parent = trimmed.slice(0, cut);
  // "C:" alone is the current folder on that drive, not its root.
  return /^[A-Za-z]:$/.test(parent) ? `${parent}\\` : parent;
}

/** Where the mod folder picker opens: beside the last mod folder chosen. */
export function projectPickerStart(): string | undefined {
  const last = read(PROJECT_KEY);
  return last ? parentFolder(last) ?? last : undefined;
}

/** Where the mod directory picker opens: the last one chosen. */
export function launcherPickerStart(): string | undefined {
  return read(LAUNCHER_KEY);
}

export function rememberProjectFolder(path: string | null | undefined): void {
  write(PROJECT_KEY, path);
}

export function rememberLauncherFolder(path: string | null | undefined): void {
  write(LAUNCHER_KEY, path);
}
