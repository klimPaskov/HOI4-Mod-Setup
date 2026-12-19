// Names for the signed-in devices list. The server keeps each session's raw
// browser user agent, which no beginner reads, so it becomes "Chrome on Windows".

export type Edition = "desktop" | "web";

function systemName(agent: string): string | null {
  if (/Windows/i.test(agent)) return "Windows";
  if (/Android/i.test(agent)) return "Android";
  if (/iPhone|iPad/i.test(agent)) return "iOS";
  if (/Mac OS X|Macintosh/i.test(agent)) return "macOS";
  if (/CrOS/i.test(agent)) return "ChromeOS";
  if (/Linux/i.test(agent)) return "Linux";
  return null;
}

function browserName(agent: string): string | null {
  if (/Edg\//.test(agent)) return "Edge";
  if (/OPR\//.test(agent)) return "Opera";
  if (/Firefox\//.test(agent)) return "Firefox";
  if (/Chrome\//.test(agent)) return "Chrome";
  if (/Safari\//.test(agent)) return "Safari";
  return null;
}

/** A readable name for a session's user agent. A short name the server already holds is kept as it is. */
export function deviceLabel(agent: string | null | undefined): string | null {
  const text = agent?.trim();
  if (!text) return null;
  if (!/^Mozilla\//.test(text)) return text;
  const browser = browserName(text);
  const system = systemName(text);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? null;
}

/** The name of the device in front of the person, from the edition it runs and the browser engine it reports. */
export function thisDeviceLabel(edition: Edition, agent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  const system = systemName(agent);
  if (edition === "desktop") return system ? `HOI4 Agentic Setup on ${system}` : "HOI4 Agentic Setup";
  const browser = browserName(agent);
  return browser ? `Web edition in ${browser}` : "Web edition";
}
