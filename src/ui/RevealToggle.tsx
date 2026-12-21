/** The eye inside a secret field (password or key) that shows or hides what was typed. */
export function RevealToggle({ shown, onToggle, label, controls }: { shown: boolean; onToggle: () => void; label: string; controls?: string }) {
  return <button type="button" className="input-reveal" aria-controls={controls} aria-pressed={shown} aria-label={label} title={label} onClick={onToggle}>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {shown && <path d="M4 4l16 16" />}
    </svg>
  </button>;
}
