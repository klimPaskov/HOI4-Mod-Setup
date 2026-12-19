import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, TextField, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

/** The settings override for the account server address. Mount it in Setup's settings. */
export function ServerAddress() {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [value, setValue] = useState(controller.config.overridden ? controller.config.url : "");
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const save = useSubmit(async (): Promise<void> => {
    const ok = await controller.setServerUrl(value);
    setNote(ok ? { tone: "success", text: copy.serverSaved } : { tone: "error", text: copy.serverBad });
  });
  return <section className="panel form-panel" aria-labelledby="account-server">
    <h2 className="panel-title" id="account-server">{copy.server}</h2>
    <p className="muted">{copy.serverSupporting}</p>
    {!controller.config.configured && <p className="muted">{copy.serverNone}</p>}
    <form className="account-form" onSubmit={save.submit} noValidate>
      <TextField label={copy.serverLabel} type="text" autoComplete="off" value={value} onChange={setValue} hint={controller.config.configured ? controller.config.url : undefined} />
      {note && <AccountMessage tone={note.tone} heading={note.text} />}
      <div className="button-row">
        <button type="submit" className="button secondary" disabled={save.busy}>{copy.serverSave}</button>
        <button type="button" className="button secondary" onClick={() => { setValue(""); void controller.setServerUrl(null).then(() => setNote({ tone: "success", text: copy.serverSaved })); }}>{copy.serverReset}</button>
      </div>
    </form>
  </section>;
}
