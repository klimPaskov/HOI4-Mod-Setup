import { useAccountServices, useSyncStatus } from "./AccountsContext";
import { ACCOUNT_COPY } from "./copy";
import "./accounts.css";

export interface SyncStatusLineProps {
  /** Opens the screen that lists the conflicts (SyncConflicts). Shows a Review button when there are any. */
  onReview?: () => void;
}

function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s(?=[AP]M\b)/i, "\u00a0");
}

export function SyncStatusLine({ onReview }: SyncStatusLineProps) {
  const { sync } = useAccountServices();
  const status = useSyncStatus();
  const copy = ACCOUNT_COPY.sync;
  const text = (() => {
    switch (status.kind) {
      case "signed-out": return copy.signedOut;
      case "idle": return copy.idle;
      case "syncing": return copy.syncing;
      case "synced": return copy.synced(when(status.at));
      case "offline": return copy.offline(status.queued);
      case "conflict": return copy.conflict(status.count);
      case "error": return status.message;
    }
  })();
  const canSync = status.kind !== "signed-out" && status.kind !== "syncing";
  const tone = status.kind === "conflict" ? " is-conflict" : status.kind === "error" ? " is-error" : status.kind === "offline" ? " is-offline" : "";
  const warn = status.kind === "offline" || status.kind === "error";
  return <div className={`sync-status-line${tone}`} role="status" aria-live="polite">
    {/* Offline or failed shows as a warning pill with an icon, so it is seen. */}
    {warn ? <span className="sync-pill"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.8 21 19.5H3L12 3.8Z" /><path d="M12 10v4.2" /><path d="M12 17h.01" /></svg><span>{text}</span></span> : <span>{text}</span>}
    {status.kind === "conflict" && onReview && <button type="button" className="account-link" onClick={onReview}>{copy.review}</button>}
    {canSync && <button type="button" className="account-link" onClick={() => void sync.sync()}>{warn ? copy.tryAgain : copy.syncNow}</button>}
  </div>;
}
