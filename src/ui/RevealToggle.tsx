import { Icon } from "./Icon";

/** The eye inside a secret field (password or key) that shows or hides what was typed. */
export function RevealToggle({ shown, onToggle, label, controls }: { shown: boolean; onToggle: () => void; label: string; controls?: string }) {
  return <button type="button" className="input-reveal" aria-controls={controls} aria-pressed={shown} aria-label={label} title={label} onClick={onToggle}>
    <Icon name={shown ? "eyeOff" : "eye"} />
  </button>;
}
