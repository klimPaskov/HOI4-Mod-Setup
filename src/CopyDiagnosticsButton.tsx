import { useState } from "react";
import { readDiagnostics } from "./lib/tauri";

/** Copies the diagnostics text to the clipboard. Shared by the banner and the
 * account sign-in card, so a failure anywhere offers the same labelled button. */
export function CopyDiagnosticsButton() {
  const [status, setStatus] = useState("");
  const copy = async () => {
    const text = await readDiagnostics();
    if (!text) { setStatus("Diagnostics are unavailable."); return; }
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Diagnostics copied.");
    } catch {
      setStatus("Copying was blocked; the diagnostics file is listed in the message.");
    }
  };
  return <> <button type="button" className="text-button" onClick={() => void copy()}>Copy diagnostics</button><span className="visually-hidden" role="status">{status}</span>{status && <span aria-hidden="true" className="muted"> {status}</span>}</>;
}
