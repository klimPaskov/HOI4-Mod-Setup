// The account's avatar: initials on a colour circle. The server stores only a
// colour name (or null), and each client picks its own shade per name. Every
// shade here carries white initials at 4.5:1 or more (avatar.test.ts checks it).

import { useEffect, useState } from "react";
import { useMaybeAccountServices } from "./AccountsContext";
import type { Account } from "../../accounts/client";

export const AVATAR_COLORS = ["red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "slate"] as const;
export type AvatarColor = typeof AVATAR_COLORS[number];

/** Setup's shade for each colour name, dark enough for white initials. */
export const AVATAR_SHADES: Record<AvatarColor, string> = {
  red: "#b91c1c",
  orange: "#c2410c",
  amber: "#a16207",
  green: "#15803d",
  teal: "#0f766e",
  blue: "#1d4ed8",
  indigo: "#4338ca",
  purple: "#7e22ce",
  pink: "#be185d",
  slate: "#475569",
};
export const AVATAR_INK = "#ffffff";

export const AVATAR_COLOR_NAMES: Record<AvatarColor, string> = {
  red: "Red", orange: "Orange", amber: "Amber", green: "Green", teal: "Teal",
  blue: "Blue", indigo: "Indigo", purple: "Purple", pink: "Pink", slate: "Slate",
};

export function isAvatarColor(value: unknown): value is AvatarColor {
  return typeof value === "string" && (AVATAR_COLORS as readonly string[]).includes(value);
}

/** A stable colour from the account id (or the email when the id is not known), the same on every device. */
export function derivedAvatarColor(seed: string): AvatarColor {
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + (char.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** The chosen colour, or the derived one when none is chosen (null, absent or a name this build does not know). */
export function avatarColorOf(account: Pick<Account, "id" | "email" | "avatar_color">): AvatarColor {
  return isAvatarColor(account.avatar_color) ? account.avatar_color : derivedAvatarColor(account.id || account.email);
}

/** The name shown for the account: the display name, else the address's local part, as the server does. */
export function displayNameOf(account: Pick<Account, "email" | "display_name">): string {
  const name = account.display_name?.trim();
  if (name) return name;
  return account.email.split("@")[0] ?? "";
}

/** Up to two letters: the first of the first two words, or the first letter of a single word. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? "");
  const initials = letters.join("").toLocaleUpperCase();
  return initials || "?";
}

/** The object URL of the account's picture, read with the token once per version, or null for the initials. */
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

export function Avatar({ account, size = "large", color }: { account: Pick<Account, "id" | "email" | "display_name" | "avatar_color" | "picture_version">; size?: "small" | "large"; color?: AvatarColor }) {
  const shown = color ?? avatarColorOf(account);
  // The picture shows wherever the avatar shows. The initials on the colour stay for no picture, or one that fails to load.
  const loaded = usePicture(account.picture_version);
  const [failed, setFailed] = useState<string | null>(null);
  const picture = loaded && failed !== loaded ? loaded : null;
  if (picture) return <span className={`account-avatar ${size} has-picture`} data-color={shown} style={{ background: AVATAR_SHADES[shown] }} aria-hidden="true"><img src={picture} alt="" onError={() => setFailed(picture)} /></span>;
  return <span className={`account-avatar ${size}`} data-color={shown} style={{ background: AVATAR_SHADES[shown], color: AVATAR_INK }} aria-hidden="true">
    {initialsOf(displayNameOf(account))}
  </span>;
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
