// A multi-select dropdown, in the style of the single-choice dropdowns: a button
// that shows a short summary, and a listbox of options with ticks that opens
// under it. Arrow keys move, Space or Enter toggle, Escape closes and returns
// focus to the button. Every toggle is reported at once (onChange), so a host
// saves per change. The popup stays open while the person ticks several.

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Icon } from "./Icon";

export interface MultiSelectOption { id: string; label: string }

export interface MultiSelectProps {
  /** The id of the element that names the control (its label). */
  labelledBy: string;
  describedBy?: string;
  options: MultiSelectOption[];
  /** The chosen ids, or null when nothing is saved. */
  value: string[] | null;
  onChange: (next: string[]) => void;
  /** The summary when nothing is saved. */
  emptyText: string;
  /** The summary for a saved empty list. */
  noneText?: string;
  /** The suffix of "3 chosen". */
  chosenText?: (count: number) => string;
  /** The line at the top of the open list. */
  hintText?: string;
}

/** "Codex, Cursor" while it fits, otherwise "3 chosen". */
export function multiSelectSummary(options: MultiSelectOption[], value: string[] | null, emptyText: string, noneText = emptyText, chosenText: (count: number) => string = (count) => `${count} chosen`): string {
  if (value === null) return emptyText;
  const labels = options.filter((option) => value.includes(option.id)).map((option) => option.label);
  if (labels.length === 0) return value.length === 0 ? noneText : chosenText(value.length);
  const joined = labels.join(", ");
  return labels.length <= 2 && joined.length <= 32 ? joined : chosenText(labels.length);
}

export function MultiSelect({ labelledBy, describedBy, options, value, onChange, emptyText, noneText, chosenText, hintText = "Choose any" }: MultiSelectProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const chosen = value ?? [];

  useEffect(() => {
    if (open) { list.current?.focus({ preventScroll: true }); list.current?.scrollIntoView?.({ block: "nearest" }); }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const toggle = (optionId: string) => onChange(chosen.includes(optionId) ? chosen.filter((item) => item !== optionId) : [...chosen, optionId]);
  const close = () => { setOpen(false); button.current?.focus(); };
  const openList = () => {
    const first = options.findIndex((option) => chosen.includes(option.id));
    setActive(first < 0 ? 0 : first);
    setOpen(true);
  };

  const onButtonKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); openList(); }
  };
  const onListKey = (event: KeyboardEvent) => {
    const last = options.length - 1;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((index) => Math.min(last, index + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((index) => Math.max(0, index - 1)); }
    else if (event.key === "Home") { event.preventDefault(); setActive(0); }
    else if (event.key === "End") { event.preventDefault(); setActive(last); }
    else if (event.key === " " || event.key === "Enter") { event.preventDefault(); if (options[active]) toggle(options[active].id); }
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === "Tab") setOpen(false);
  };

  return <div className="multi-select" ref={root}>
    <button type="button" ref={button} className="text-input multi-select-button" aria-haspopup="listbox" aria-expanded={open}
      aria-labelledby={`${labelledBy} ${id}-summary`} aria-describedby={describedBy} onClick={() => (open ? close() : openList())} onKeyDown={onButtonKey}>
      <span id={`${id}-summary`}>{multiSelectSummary(options, value, emptyText, noneText, chosenText)}</span>
    </button>
    {open && <ul ref={list} className="multi-select-list" role="listbox" aria-multiselectable="true" aria-labelledby={labelledBy} tabIndex={0}
      aria-activedescendant={options[active] ? `${id}-${options[active].id}` : undefined} onKeyDown={onListKey}>
      <li role="presentation" className="multi-select-hint" aria-hidden="true">{hintText}</li>
      {options.map((option, index) => {
        const on = chosen.includes(option.id);
        return <li key={option.id} id={`${id}-${option.id}`} role="option" aria-selected={on} className={`multi-select-option${index === active ? " active" : ""}`}
          onMouseEnter={() => setActive(index)} onClick={() => toggle(option.id)}>
          <span className="multi-select-tick" aria-hidden="true">{on && <Icon name="check" />}</span>{option.label}
        </li>;
      })}
    </ul>}
  </div>;
}
