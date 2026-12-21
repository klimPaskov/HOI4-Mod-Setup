import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { normalizeServerUrl } from "../../accounts/config";
import { AccountMessage, TextField, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

/** The settings override for the account server address, as a panel with its heading. */
export function ServerAddress() {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  return <section className="panel form-panel" aria-labelledby="account-server">
    <h2 className="panel-title" id="account-server">{copy.server}</h2>
    <p className="muted">{copy.serverSupporting}</p>
    {!controller.config.configured && <p className="muted">{copy.serverNone}</p>}
    <ServerAddressForm />
  </section>;
}

/** The address field with Save and Use the default, without a heading. The Settings screen's Account section shows it. */
export function ServerAddressForm() {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const builtIn = controller.config.builtInUrl;
  // The field shows the address in use, so the default is there to read, never an empty box.
  const [value, setValue] = useState(controller.config.url);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const save = useSubmit(async (): Promise<void> => {
    // Saving the default address is the same as using the default, so no override is stored.
    const ok = await controller.setServerUrl(builtIn && normalizeServerUrl(value) === builtIn ? null : value);
    setNote(ok ? { tone: "success", text: copy.serverSaved } : { tone: "error", text: copy.serverBad });
  });
  return <form className="account-form" onSubmit={save.submit} noValidate>
    <TextField label={copy.serverLabel} type="text" autoComplete="off" value={value} onChange={setValue} hint={builtIn && normalizeServerUrl(value) !== builtIn ? copy.serverDefault(builtIn) : undefined} />
    {note && <AccountMessage tone={note.tone} heading={note.text} />}
    <div className="button-row">
      <button type="submit" className="button secondary" disabled={save.busy}>{copy.serverSave}</button>
      <button type="button" className="button secondary" onClick={() => { setValue(builtIn); void controller.setServerUrl(null).then(() => setNote({ tone: "success", text: copy.serverSaved })); }}>{copy.serverReset}</button>
    </div>
  </form>;
}
