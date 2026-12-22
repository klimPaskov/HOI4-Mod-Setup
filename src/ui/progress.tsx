// Progress bars and the card that waits for the setup assistant, shared by the
// desktop app and the web edition.

import type { ReactNode } from "react";

export function Progress({ value, label, valueText }: { value?: number; label: string; valueText?: string }) {
  const bounded = value === undefined ? undefined : Math.min(100, Math.max(0, value));
  return <div className={`progress ${bounded === undefined ? "indeterminate" : ""}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuetext={valueText ?? (bounded === undefined ? "In progress" : `${bounded}% complete`)} {...(bounded === undefined ? {} : { "aria-valuenow": bounded })}><span style={bounded === undefined ? undefined : { width: `${bounded}%` }} /></div>;
}

export function estimateSemanticPlanningProgress(stage: "preparing" | "analyzing" | "validating", startedAt = Date.now(), now = Date.now()): { percent: number; remaining: string } {
  const elapsedSeconds = Math.max(0, (now - startedAt) / 1_000);
  const bounds = stage === "preparing" ? { minimum: 5, maximum: 18 }
    : stage === "analyzing" ? { minimum: 20, maximum: 88 }
      : { minimum: 90, maximum: 98 };
  const estimatedTotalSeconds = 90;
  const timedProgress = bounds.minimum + (elapsedSeconds / estimatedTotalSeconds) * (bounds.maximum - bounds.minimum);
  const percent = Math.min(bounds.maximum, Math.max(bounds.minimum, Math.floor(timedProgress)));
  const remainingSeconds = Math.max(1, Math.ceil(estimatedTotalSeconds - elapsedSeconds));
  const remaining = remainingSeconds <= 10
    ? "Less than 10 seconds remaining"
    : remainingSeconds < 60
      ? `About ${Math.ceil(remainingSeconds / 10) * 10} seconds remaining`
      : `About ${Math.ceil(remainingSeconds / 60)} minutes remaining`;
  return { percent, remaining };
}

export function PlanningProgressCard({ line, percent, time, valueText, actions }: { line: string; percent: number; time: string; valueText: string; actions?: ReactNode }) {
  return <section className="panel semantic-planning-progress" role="status" aria-live="polite" aria-busy="true">
    <div><strong>Preparing your mod details</strong><span>{line}</span></div>
    <Progress value={percent} label="Mod detail preparation progress" valueText={valueText} />
    <div className="semantic-progress-meta" aria-hidden="true"><span>{percent}%</span><span>{time}</span></div>
    {actions && <div className="button-row">{actions}</div>}
  </section>;
}
