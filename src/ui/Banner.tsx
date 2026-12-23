// The one state message the desktop app and the web edition show in the content
// area: information, success, a warning or an error. Raw paths and ids go under
// "Show details", never in the heading or body.

import { useId } from "react";
import type { ReactNode } from "react";
import { Icon } from "./Icon";

export type BannerTone = "info" | "success" | "warning" | "error";

export interface BannerAction {
  label: string;
  onClick: () => void;
  /** The one action that fixes the problem. Others are secondary. */
  primary?: boolean;
  disabled?: boolean;
}

export interface BannerProps {
  tone: BannerTone;
  heading: string;
  children?: ReactNode;
  actions?: BannerAction[];
  /** Another control for the action row, such as Copy diagnostics, shown as a secondary button. */
  actionsExtra?: ReactNode;
  /** Help links, under the actions so the fix comes first. */
  footer?: ReactNode;
  /** Raw paths, ids and error text, shown only on request. */
  details?: ReactNode;
  detailsLabel?: string;
  className?: string;
  /** How a screen reader hears it: an alert interrupts, a status waits. Defaults by tone. */
  announce?: "alert" | "status";
}

const TONE_NAME: Record<BannerTone, string> = {
  info: "Information",
  success: "Done",
  warning: "Warning",
  error: "Problem",
};

export function BannerIcon({ tone }: { tone: BannerTone }) {
  return <span className={`banner-icon banner-icon-${tone}`} aria-hidden="true"><Icon name={tone} size={24} /></span>;
}

export function Banner({ tone, heading, children, actions = [], actionsExtra, footer, details, detailsLabel = "Show details", className, announce }: BannerProps) {
  const headingId = useId();
  // Errors and warnings interrupt a screen reader; progress and success wait their turn.
  const role = announce ?? (tone === "error" || tone === "warning" ? "alert" : "status");
  return <section className={["banner", `banner-${tone}`, className].filter(Boolean).join(" ")} role={role} aria-labelledby={headingId}>
    <BannerIcon tone={tone} />
    <div className="banner-copy">
      <h2 className="banner-heading" id={headingId}><span className="visually-hidden">{`${TONE_NAME[tone]}: `}</span><span>{heading}</span></h2>
      {children && <div className="banner-body">{children}</div>}
      {(actions.length > 0 || actionsExtra) && <div className="banner-actions">{actions.map((action) => <button key={action.label} type="button" className={`button ${action.primary ? "primary" : "secondary"}`} disabled={action.disabled} onClick={action.onClick}>{action.label}</button>)}{actionsExtra}</div>}
      {footer}
      {details && <details className="banner-details"><summary>{detailsLabel}</summary><div className="banner-details-body">{details}</div></details>}
    </div>
  </section>;
}
