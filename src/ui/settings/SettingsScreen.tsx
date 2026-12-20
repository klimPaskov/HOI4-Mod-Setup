// The Settings screen: every app-level setting in one place, opened from the
// gear in the title bar. A list of sections on the left, the chosen section's
// rows on the right. It opens over the wizard and closes with Back or Escape,
// so the step underneath, and everything typed there, stays as it was.

import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type Ref } from "react";
import "./settings.css";

export const SETTINGS_SECTIONS = [
  { id: "account", label: "Account", line: "Optional. It keeps your defaults and projects the same on every computer." },
  { id: "assistant", label: "Setup assistant", line: "The AI that reads your description and fills in a new mod's details. It only prepares the mod." },
  { id: "images", label: "Image generation", line: "Where pictures and models are made when you start a new mod. Each setup still lets you choose." },
  { id: "clients", label: "Coding clients", line: "The client your agent runs in, and the clients this computer has." },
  { id: "new-mods", label: "New mods", line: "What a new mod starts with. Each setup screen still lets you change it." },
  { id: "privacy", label: "Privacy", line: "What the tools may send, and what they never send." },
  { id: "updates", label: "Updates", line: "The app looks for a new version each time it starts." },
  { id: "advanced", label: "Advanced", line: "Help with a problem, and a fresh start for your defaults." },
  { id: "about", label: "About", line: "" },
] as const;

export type SettingsSectionId = typeof SETTINGS_SECTIONS[number]["id"];

/** The title bar's gear: the same shape and size as the Help button beside it. */
export function SettingsButton({ onClick, buttonRef }: { onClick: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  return <button ref={buttonRef} type="button" className="titlebar-help titlebar-settings" aria-haspopup="dialog" onClick={onClick}><SettingsIcon id="gear" /><span>Settings</span></button>;
}

const ICONS: Record<SettingsSectionId | "gear", ReactNode> = {
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5" /><circle cx="12" cy="12" r="6.4" /></>,
  account: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.8 19.5c1.4-3.3 4.1-4.8 7.2-4.8s5.8 1.5 7.2 4.8" /></>,
  assistant: <><path d="m12 3.5 1.7 5.3 5.3 1.7-5.3 1.7L12 17.5l-1.7-5.3L5 10.5l5.3-1.7L12 3.5Z" /><path d="M18.5 16v4M16.5 18h4" /></>,
  images: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17.5 4.8-4.6 3.4 3.1 2.6-2.4 4.2 3.9" /></>,
  clients: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="m8 10 2.5 2.2L8 14.4M13 14.5h3.5" /></>,
  "new-mods": <><path d="M4 7.5a2 2 0 0 1 2-2h3.6l2 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5Z" /><path d="M12 10.5v5M9.5 13h5" /></>,
  privacy: <><path d="M12 3.5 5 6.5v5c0 4.3 2.9 7.9 7 9 4.1-1.1 7-4.7 7-9v-5l-7-3Z" /><path d="m9.2 12 2 2 3.8-3.8" /></>,
  updates: <><path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M19 5v4h-4" /></>,
  advanced: <><path d="M5 7h9M18 7h1M5 17h3M12 17h7M5 12h5M14 12h5" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /><circle cx="12" cy="12" r="2" /></>,
  about: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.8v.1" /></>,
};

export function SettingsIcon({ id }: { id: SettingsSectionId | "gear" }) {
  return <svg className="settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[id]}</svg>;
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

/**
 * The frame. `content` renders the chosen section's rows; the host passes the
 * pieces each section needs. Escape closes unless another dialog (the account
 * window) or an open list has the focus.
 */
export function SettingsScreen({ section, onSection, onClose, content }: { section: SettingsSectionId; onSection: (id: SettingsSectionId) => void; onClose: () => void; content: (id: SettingsSectionId) => ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLUListElement>(null);
  const titleId = useId();
  const sectionTitleId = useId();
  const current = SETTINGS_SECTIONS.find((item) => item.id === section) ?? SETTINGS_SECTIONS[0];
  const latestClose = useRef(onClose);
  latestClose.current = onClose;

  // Opening puts the focus on the chosen section in the list, where the arrow keys move.
  useEffect(() => {
    nav.current?.querySelector<HTMLButtonElement>("[aria-current='page']")?.focus();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      // A dialog opened from here (the account window) closes first.
      if (active && active !== document.body && !root.current?.contains(active)) return;
      event.preventDefault();
      latestClose.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const moveInList = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = SETTINGS_SECTIONS.findIndex((item) => item.id === section);
    const last = SETTINGS_SECTIONS.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowDown" ? Math.min(last, index + 1) : Math.max(0, index - 1);
    onSection(SETTINGS_SECTIONS[next].id);
    nav.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };
  // Tab stays inside the screen while it is open.
  const keepFocusInside = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !root.current) return;
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null || item === document.activeElement);
    if (items.length === 0) return;
    const first = items[0];
    const lastItem = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); lastItem.focus(); }
    else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); first.focus(); }
  };

  return <div className="settings-backdrop">
    <div ref={root} className="settings-window" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={keepFocusInside}>
      <header className="settings-head">
        <button type="button" className="button secondary settings-back" onClick={onClose}><span aria-hidden="true">←</span> Back</button>
        <h1 id={titleId} className="settings-title">Settings</h1>
      </header>
      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          <ul ref={nav} onKeyDown={moveInList}>
            {SETTINGS_SECTIONS.map((item) => <li key={item.id}>
              <button type="button" className="settings-nav-item" aria-current={item.id === section ? "page" : undefined} onClick={() => onSection(item.id)}>
                <SettingsIcon id={item.id} /><span>{item.label}</span>
              </button>
            </li>)}
          </ul>
        </nav>
        <div className="settings-content">
          <section key={current.id} className="settings-section" aria-labelledby={sectionTitleId} data-section={current.id}>
            <div className="settings-section-head">
              <h2 id={sectionTitleId}>{current.label}</h2>
              {current.line && <p>{current.line}</p>}
            </div>
            {content(current.id)}
          </section>
        </div>
      </div>
    </div>
  </div>;
}

/** A titled card of setting rows. */
export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  const id = useId();
  return <div className="settings-group-block">
    {title && <h3 className="settings-group-title" id={id}>{title}</h3>}
    <div className="settings-group" role="group" aria-labelledby={title ? id : undefined}>{children}</div>
  </div>;
}

/**
 * One setting: its name and a short line on the left, the control on the
 * right, on one line. `stacked` puts a wide control (a form, a list) under
 * the words instead. `children` is a full-width part under both.
 */
export function SettingRow({ label, help, control, stacked, children, labelId, helpId }: { label: ReactNode; help?: ReactNode; control?: ReactNode; stacked?: boolean; children?: ReactNode; labelId?: string; helpId?: string }) {
  return <div className={`setting-row${stacked ? " stacked" : ""}`}>
    <div className="setting-copy">
      <span className="setting-label" id={labelId}>{label}</span>
      {help && <span className="setting-help" id={helpId}>{help}</span>}
    </div>
    {control && <div className="setting-control">{control}</div>}
    {children && <div className="setting-extra">{children}</div>}
  </div>;
}

/** An on and off switch row, named by its label and described by its line. */
export function SwitchRow({ label, help, checked, disabled, onChange, note }: { label: string; help?: ReactNode; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; note?: ReactNode }) {
  const id = useId();
  return <SettingRow label={label} help={help} labelId={`${id}-label`} helpId={help ? `${id}-help` : undefined}
    control={<button type="button" role="switch" className="settings-switch" aria-checked={checked} aria-labelledby={`${id}-label`} aria-describedby={help ? `${id}-help` : undefined} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className={`toggle ${checked ? "on" : ""}`} aria-hidden="true"><i /></span>
    </button>}>
    {note}
  </SettingRow>;
}

/** A short state word with its mark, as the setup screens show it. */
export function SettingsStatus({ label, tone }: { label: string; tone: "pass" | "muted" | "review" | "info" }) {
  const symbol = tone === "pass" ? "✓" : tone === "review" ? "!" : tone === "muted" ? "–" : "";
  return <span className={`status status-${tone}`}>{symbol && <span className="status-symbol" aria-hidden="true">{symbol}</span>}{label}</span>;
}
