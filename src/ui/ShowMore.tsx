import { useState, type ReactNode } from "react";

/**
 * A long list opens on its first few items, the rest one click away, so it never
 * towers over the column beside it. The button says how many are hidden.
 */
export function ShowMore({ items, first = 8 }: { items: ReactNode[]; first?: number }) {
  const [all, setAll] = useState(false);
  const hidden = items.length - first;
  if (hidden <= 0) return <>{items}</>;
  return <>
    {all ? items : items.slice(0, first)}
    <button type="button" className="button secondary show-more" aria-expanded={all} onClick={() => setAll((shown) => !shown)}>{all ? "Show fewer" : `Show ${hidden} more`}</button>
  </>;
}
