// The picture services of hoi4-imagegen, shared by both editions: any number can
// be chosen and one of them is the first choice.

import type { ReactNode } from "react";
import { chooseBackends, chosenBackends } from "../lib/imageSettings";

interface PickerBackend {
  id: string;
  display_name: string;
  default?: boolean;
  settings: Array<{ key: string; kind: string; required: boolean; default?: string | null }>;
}

export function ImageBackendPicker<T extends PickerBackend>({ idPrefix, labelledBy, backends, settings, onChange, hint }: {
  idPrefix: string;
  labelledBy: string;
  backends: T[];
  settings: Record<string, string> | undefined;
  onChange: (settings: Record<string, string>) => void;
  hint: (backend: T) => ReactNode;
}) {
  const ids = chosenBackends(backends, settings).map((backend) => backend.id);
  const choose = (next: string[]) => onChange(chooseBackends(backends, settings, next));
  return <div className="image-backend-grid" role="group" aria-labelledby={labelledBy}>{backends.map((option) => {
    const chosen = ids.includes(option.id);
    const id = `${idPrefix}-${option.id}`;
    return <div className="image-backend-option" key={option.id}>
      {/* The last chosen service stays: none at all is the switch above. */}
      <input id={id} type="checkbox" value={option.id} checked={chosen} disabled={chosen && ids.length === 1} onChange={() => choose(chosen ? ids.filter((other) => other !== option.id) : [...ids, option.id])} aria-describedby={`${id}-hint`} />
      {/* Only the name labels the box; the whole tile is clickable through the label's overlay. */}
      <span className="image-backend-copy">
        <span className="image-backend-title"><label className="image-backend-name" htmlFor={id}>{option.display_name}</label>{ids[0] === option.id && <span className="image-backend-pill">First choice</span>}</span>
        <small id={`${id}-hint`}>{hint(option)}</small>
        {chosen && ids[0] !== option.id && <button type="button" className="text-button image-backend-first" aria-label={`Make ${option.display_name} the first choice`} onClick={() => choose([option.id, ...ids.filter((other) => other !== option.id)])}>Make first choice</button>}
      </span>
    </div>;
  })}</div>;
}
