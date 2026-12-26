// Pure rules for the settings a hoi4-imagegen backend reads from
// .hoi4-imagegen/config.toml, matching the core's check so a page never offers
// a value the core will refuse.

const SETTING_WORDS: Record<string, string> = { endpoint: "address", base_url: "address", workflow: "workflow file" };

/** A field's label: the service and what to enter, from the last part of its TOML key. */
export function imageSettingLabel(key: string, service: string): string {
  const name = key.split(".").pop() ?? key;
  return `${service} ${SETTING_WORDS[name] ?? name.replace(/_/g, " ")}`;
}

/** An address on this computer, without credentials. */
export function isLoopbackUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** An address is https anywhere or http on this computer; a path stays inside the project. */
export function imageSettingProblem(kind: string, value: string): string | null {
  if (!value) return null;
  if (value.length > 300 || /[\s\u0000-\u001f]/.test(value)) return "Enter a value without spaces.";
  if (kind === "url") {
    try {
      const url = new URL(value);
      if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return "Enter an http or https address without a user name.";
      if (url.protocol === "http:" && !isLoopbackUrl(value)) return "An address outside this computer must use https.";
      return null;
    } catch {
      return "Enter an http or https address without a user name.";
    }
  }
  if (kind === "text") return /^[A-Za-z0-9._:/-]+$/.test(value) ? null : "Use letters, digits and . _ : / - only.";
  if (kind === "project_path") {
    const ok = !value.startsWith("/") && !value.includes("\\") && !value.includes(":") && !value.split("/").some((part) => part === ".." || part === "") && value.toLowerCase().endsWith(".json");
    return ok ? null : "Enter a .json path inside the project, with forward slashes.";
  }
  return "This setting kind is not supported.";
}

interface BackendLike {
  id: string;
  display_name: string;
  default?: boolean;
  settings: Array<{ key: string; kind: string; required: boolean; default?: string | null }>;
}

/** The services chosen besides the first one, comma-separated in the route settings. Mirrors ALSO_SETTING in image_backends.rs. */
const ALSO_SETTING = "also";

/** The chosen backends, the first choice first. A project from before several could be chosen has just that one. */
export function chosenBackends<T extends BackendLike>(backends: T[], values: Record<string, string> | undefined): T[] {
  const first = backends.find((option) => option.id === values?.backend) ?? backends.find((option) => option.default) ?? backends[0];
  const also = new Set((values?.[ALSO_SETTING] ?? "").split(","));
  return first ? [first, ...backends.filter((option) => option !== first && also.has(option.id))] : [];
}

/** The route settings for these services, the first choice first. A setting of a service no longer chosen goes. */
export function chooseBackends(backends: BackendLike[], values: Record<string, string> | undefined, ids: string[]): Record<string, string> {
  const [first, ...also] = ids;
  const keep = new Set(backends.filter((option) => ids.includes(option.id)).flatMap((option) => option.settings.map((setting) => setting.key)));
  const settings = Object.fromEntries(Object.entries(values ?? {}).filter(([key]) => keep.has(key)));
  return { ...settings, backend: first, ...(also.length ? { [ALSO_SETTING]: also.join(",") } : {}) };
}

/** The first problem in the chosen backends' settings: a refused value, or a required one left empty. */
export function backendSettingsProblem(backends: BackendLike[], values: Record<string, string> | undefined): string | null {
  for (const [backend, setting] of chosenBackends(backends, values).flatMap((backend) => backend.settings.map((setting) => [backend, setting] as const))) {
    const value = values?.[setting.key] ?? "";
    if (!value && setting.required && !setting.default) return `${imageSettingLabel(setting.key, backend.display_name)} is required.`;
    const problem = imageSettingProblem(setting.kind, value);
    if (problem) return `${imageSettingLabel(setting.key, backend.display_name)}: ${problem}`;
  }
  return null;
}
