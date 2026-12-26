// The Settings screen: every app-level setting in one place, opened from the
// gear in the title bar. A list of sections on the left, the chosen section's
// rows on the right. It opens over the wizard and closes with Back or Escape,
// so the step underneath, and everything typed there, stays as it was.

import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type Ref } from "react";
import "./settings.css";
import { keepFocusInside } from "../focus";
import { Icon, type IconName } from "../Icon";
import { PageHead } from "../PageHead";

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

const ICONS: Record<SettingsSectionId | "gear", IconName> = {
  gear: "settings", account: "account", assistant: "assistant", images: "image", clients: "clients", "new-mods": "newMod",
  privacy: "privacy", updates: "refresh", advanced: "sliders", about: "about",
};

export function SettingsIcon({ id }: { id: SettingsSectionId | "gear" }) {
  return <Icon name={ICONS[id]} size={id === "gear" ? 20 : 24} className="settings-icon" />;
}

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
  // Another section starts at its top.
  useEffect(() => { const page = root.current?.parentElement; if (page) page.scrollTop = 0; }, [section]);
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
  return <div className="settings-backdrop">
    <div ref={root} className="settings-window" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={keepFocusInside}>
      <PageHead title="Settings" titleId={titleId} onBack={onClose} />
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
  const symbol: IconName | null = tone === "pass" ? "check" : tone === "review" ? "notice" : null;
  return <span className={`status status-${tone}`}>{symbol && <Icon name={symbol} />}{label}</span>;
}
