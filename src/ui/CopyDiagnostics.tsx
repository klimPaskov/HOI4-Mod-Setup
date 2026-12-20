// The Copy diagnostics action, shared by the desktop app's banners and the Help page.

import { useState } from "react";
import { readDiagnostics } from "../lib/tauri";

export function CopyDiagnosticsButton({ read = readDiagnostics }: { read?: () => Promise<string | null> } = {}) {
  const [status, setStatus] = useState("");
  const copy = async () => {
    const text = await read();
    if (!text) { setStatus("Diagnostics are unavailable."); return; }
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Diagnostics copied.");
    } catch {
      setStatus("Copying was blocked; the diagnostics file is listed in the message.");
    }
  };
  return <> <button type="button" className="button secondary" onClick={() => void copy()}>Copy diagnostics</button><span className="visually-hidden" role="status">{status}</span>{status && <span aria-hidden="true" className="muted"> {status}</span>}</>;
}
