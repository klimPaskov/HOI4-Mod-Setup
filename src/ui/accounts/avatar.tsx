// The account's avatar: the profile picture when one is set, otherwise one
// plain initial on the app's neutral surface. There is no per-account colour.
// The initial's text and its circle use the app's tokens, at well over 4.5:1.

import { useEffect, useState } from "react";
import { useMaybeAccountServices } from "./AccountsContext";
import type { Account } from "../../accounts/client";

/** The initial's ink and circle, the app's --text-strong on --line. */
export const AVATAR_INK = "#f0f4fc";
export const AVATAR_BACKGROUND = "#26344a";

/** The name shown for the account: the display name, else the address's local part, as the server does. */
export function displayNameOf(account: Pick<Account, "email" | "display_name">): string {
  const name = account.display_name?.trim();
  if (name) return name;
  return account.email.split("@")[0] ?? "";
}

/** One letter: the first of the name, or "?" when there is none. */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0] ?? "";
  return first.toLocaleUpperCase() || "?";
}

/** The object URL of the account's picture, read with the token once per version, or null for the initial. */
function usePicture(version: number | null | undefined): string | null {
  const services = useMaybeAccountServices();
  const [url, setUrl] = useState<{ version: number; url: string } | null>(null);
  useEffect(() => {
    if (version == null || !services) return;
    let live = true;
    void services.controller.pictureUrl(version).then((value) => { if (live && value) setUrl({ version, url: value }); });
    return () => { live = false; };
  }, [services, version]);
  return version != null && url?.version === version ? url.url : null;
}

export function Avatar({ account, size = "large" }: { account: Pick<Account, "id" | "email" | "display_name" | "picture_version">; size?: "small" | "large" }) {
  // The picture shows wherever the avatar shows. The initial stays for no picture, or one that fails to load.
  const loaded = usePicture(account.picture_version);
  const [failed, setFailed] = useState<string | null>(null);
  const picture = loaded && failed !== loaded ? loaded : null;
  if (picture) return <span className={`account-avatar ${size} has-picture`} aria-hidden="true"><img src={picture} alt="" onError={() => setFailed(picture)} /></span>;
  return <span className={`account-avatar ${size}`} aria-hidden="true">{initialOf(displayNameOf(account))}</span>;
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((value) => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
