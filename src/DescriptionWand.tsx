// The magic wand on the description step: the selected setup assistant turns
// a rough note into a fuller description. The draft replaces the text only
// after it arrives, is labelled as a suggestion, and can be undone; the user
// still reviews and edits it like anything they typed.

import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui/Icon";

export interface DraftResult {
  value: string | null;
  error?: string;
}

interface Props {
  description: string;
  assistantName: string;
  onApply: (text: string) => void;
  draft: (note: string) => Promise<DraftResult>;
  disabled?: boolean;
}

export const MAX_NOTE_CHARS = 4000;

export default function DescriptionWand({ description, assistantName, onApply, draft, disabled }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const applied = useRef<string | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  // Once the user edits the draft, Undo would discard their edits.
  useEffect(() => {
    if (applied.current !== null && description !== applied.current) {
      applied.current = null;
      setPrevious(null);
    }
  }, [description]);
  const note = description.trim();
  const tooLong = note.length > MAX_NOTE_CHARS;
  const expand = async () => {
    setPending(true);
    setError(null);
    const result = await draft(note).catch((): DraftResult => ({ value: null, error: "The draft could not be written." }));
    if (!live.current) return;
    setPending(false);
    if (!result.value) {
      setError(result.error ?? "The draft could not be written. Your text is unchanged.");
      return;
    }
    setPrevious(description);
    applied.current = result.value;
    onApply(result.value);
  };
  const undo = () => {
    if (previous === null) return;
    applied.current = null;
    onApply(previous);
    setPrevious(null);
  };
  return (
    <div className="description-wand">
      <div className="description-wand-row">
        <button type="button" className="button secondary wand-button" onClick={() => void expand()} disabled={disabled || pending || !note || tooLong} aria-busy={pending} title={!note ? "Type a rough idea first." : tooLong ? `Shorten the note to ${MAX_NOTE_CHARS} characters.` : undefined}>
          <Icon name="wand" className="wand-icon" />
          {pending ? "Writing…" : "Expand description"}
        </button>
        {previous !== null && <button type="button" className="text-button" onClick={undo}>Undo</button>}
      </div>
      {tooLong && <p className="muted" role="status">Shorten the note to {MAX_NOTE_CHARS} characters to expand it.</p>}
      {previous !== null && <p className="muted" role="status">Suggested by {assistantName}. Review and edit it before you continue.</p>}
      {!previous && !error && !tooLong && <p className="muted wand-help">Type a rough idea, then let {assistantName} make it more thorough.</p>}
      {error && <p className="callout review" role="alert">{error}</p>}
    </div>
  );
}
