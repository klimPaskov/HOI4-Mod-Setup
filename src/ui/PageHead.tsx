// The head of a page that opens over the app (Settings, Help): the way back
// and the page's name as one line, on the same grid as the page below it.

import "./page-head.css";
import { Icon } from "./Icon";

export function PageHead({ title, titleId, onBack }: { title: string; titleId?: string; onBack: () => void }) {
  return <header className="page-head">
    <button type="button" className="page-back" aria-label="Back" title="Back (Esc)" onClick={onBack}><Icon name="back" size={24} /></button>
    <h1 id={titleId} className="page-title">{title}</h1>
  </header>;
}
