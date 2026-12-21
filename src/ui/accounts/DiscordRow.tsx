// The Discord row of the Profile: link or unlink the Discord account, and the
// one switch that lets ChaosX Bot see this account's setup state. The switch
// stays off and disabled until Discord is linked, and the text beside it says
// exactly what is shared and what is not.

import { useId, useState } from "react";
import type { Account, ApiError } from "../../accounts/client";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, describeError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { openInBrowser } from "./openUrl";

/** The server's words, or a plain line while the Discord routes are not live yet (404). */
export function discordProblem(error: ApiError): string {
  if (error.status === 404) return ACCOUNT_COPY.account.discordUnavailable;
  if (error.status === 409 && error.code === "discord_not_linked") return ACCOUNT_COPY.account.supportNeedsLink;
  return describeError(error);
}

/** Starts the Discord link for a signed-in account: opens Discord's page, which returns to hoi4factory.app/account. */
export async function startDiscordLink(client: { startDiscordLink: () => Promise<{ ok: true; value: string } | { ok: false; error: ApiError }> }, open: (url: string) => void = (url) => openInBrowser(url, true)): Promise<ApiError | null> {
  const result = await client.startDiscordLink();
  if (!result.ok) return result.error;
  open(result.value);
  return null;
}

export function DiscordRow({ account, offline = false, reasonId }: { account: Account; offline?: boolean; reasonId?: string }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const switchId = useId();
  const helpId = useId();
  const linked = account.discord ?? null;
  const sharing = account.support_sharing === true;

  const link = useSubmit(async () => {
    setNote(null);
    const problem = await startDiscordLink(controller.client);
    if (problem) setNote({ tone: "error", text: discordProblem(problem) });
  });
  const unlink = useSubmit(async () => {
    setNote(null);
    const result = await controller.client.unlinkDiscord();
    if (!result.ok) { setNote({ tone: "error", text: discordProblem(result.error) }); return; }
    await controller.refreshAccount();
    setNote({ tone: "success", text: copy.discordUnlinked });
  });
  const toggle = async (enabled: boolean) => {
    setNote(null);
    const result = await controller.client.setSupportSharing(enabled);
    if (!result.ok) { setNote({ tone: "error", text: discordProblem(result.error) }); return; }
    await controller.refreshAccount();
    setNote({ tone: "success", text: enabled ? copy.supportOn : copy.supportOff });
  };

  return <div className="account-discord">
    <span className="account-name-label">{copy.discord}</span>
    <span className="account-name-row">
      {linked
        ? <><strong className="account-name-value">{copy.discordLinked(linked.username)}</strong>
          <button type="button" className="button secondary" disabled={unlink.busy || offline} aria-describedby={offline ? reasonId : undefined} onClick={() => void unlink.submit()}>{unlink.busy ? copy.discordUnlinking : copy.discordUnlink}</button></>
        : <><span className="muted account-discord-help">{copy.discordHelp}</span>
          <button type="button" className="button secondary" disabled={link.busy || offline} aria-describedby={offline ? reasonId : undefined} onClick={() => void link.submit()}>{link.busy ? copy.discordLinking : copy.discordLink}</button></>}
    </span>
    <label className={`account-switch${!linked || offline ? " is-waiting" : ""}`} htmlFor={switchId}>
      <input id={switchId} type="checkbox" role="switch" checked={sharing && linked !== null} disabled={!linked || offline} aria-describedby={helpId} onChange={(event) => void toggle(event.target.checked)} />
      <span>{copy.supportSwitch}</span>
    </label>
    <p id={helpId} className="muted account-switch-help">{copy.supportHelp}{linked ? "" : ` ${copy.supportNeedsLink}`}</p>
    <p className="muted account-switch-help">{copy.supportShares}</p>
    {note && <AccountMessage tone={note.tone} heading={note.text} compact />}
  </div>;
}
