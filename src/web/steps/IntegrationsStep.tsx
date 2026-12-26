// Image generation, portraits, and live testing: the desktop's Integrations
// choices, minus anything only the desktop can install or store.

import type { ImageChoice, ImageProvider, LiveTestingProvider, PortraitChoice } from "../protocol";
import { DesktopAppLink, DesktopOnlyNote } from "../parts/DesktopOnly";
import { RunPodSignup } from "../../ui/community";
import { imageSettingLabel, NO_IMAGE_PROVIDER, RETIRED_CLOUD_PORTRAIT_NOTICE } from "../integrations";

interface Props {
  providers: ImageProvider[];
  image: ImageChoice;
  onImage: (choice: ImageChoice) => void;
  portraitsAvailable: boolean;
  portrait: PortraitChoice;
  onPortrait: (choice: PortraitChoice) => void;
  liveProviders: LiveTestingProvider[];
}

export default function IntegrationsStep({ providers, image, onImage, portraitsAvailable, portrait, onPortrait, liveProviders }: Props) {
  const imagegen = providers.find((provider) => provider.route_kind === "release_binary");
  const backends = imagegen?.backends ?? [];
  const recorded = imagegen ? image.route_settings[imagegen.id]?.backend : undefined;
  const backend = backends.find((option) => option.id === recorded) ?? backends.find((option) => option.default) ?? backends[0];
  const selected = [image.primary_provider, ...image.additional_providers].filter((id) => id !== NO_IMAGE_PROVIDER);
  const legacy = selected.map((id) => providers.find((provider) => provider.id === id)).filter((provider): provider is ImageProvider => Boolean(provider) && provider!.id !== imagegen?.id);
  const usingImagegen = Boolean(imagegen) && image.primary_provider === imagegen!.id;
  const setSetting = (id: string, key: string, value: string) => {
    const current = { ...(image.route_settings[id] ?? {}) };
    if (value) current[key] = value;
    else delete current[key];
    onImage({ ...image, route_settings: { ...image.route_settings, [id]: current } });
  };
  const chooseBackend = (id: string) => {
    if (!imagegen) return;
    const current: Record<string, string> = { ...(image.route_settings[imagegen.id] ?? {}), backend: id };
    // A setting belongs to the backend that declared it.
    const keep = new Set(backends.find((option) => option.id === id)?.settings.map((setting) => setting.key));
    for (const key of Object.keys(current)) if (key !== "backend" && !keep.has(key)) delete current[key];
    onImage({ ...image, route_settings: { ...image.route_settings, [imagegen.id]: current } });
  };
  const moveToImagegen = (legacyId: string, backendId: string) => {
    if (!imagegen) return;
    const settings = { ...image.route_settings };
    delete settings[legacyId];
    settings[imagegen.id] = { ...(settings[imagegen.id] ?? {}), backend: backendId };
    const wasPrimary = image.primary_provider === legacyId;
    onImage({
      primary_provider: wasPrimary ? imagegen.id : image.primary_provider,
      additional_providers: [...new Set([...image.additional_providers.filter((id) => id !== legacyId), ...(wasPrimary ? [] : [imagegen.id])])].filter((id) => id !== (wasPrimary ? imagegen.id : image.primary_provider)),
      route_settings: settings,
    });
  };
  const liveTools = liveProviders.find((provider) => provider.id === "hoi4_live_tools");
  return (
    <div className="stack">
      {providers.length > 0 && (
        <section className="panel form-panel" aria-labelledby="images-title">
          <h2 id="images-title" className="panel-title">Image generation</h2>
          {!imagegen && legacy.length === 0 && <p className="muted">This setup version has no image generator to install. You make the art yourself.</p>}
          {imagegen && legacy.length === 0 && (
            <label className="check-row web-top">
              <input type="checkbox" name="web-image-generation" checked={usingImagegen} onChange={(event) => onImage({ ...image, primary_provider: event.target.checked ? imagegen.id : NO_IMAGE_PROVIDER, additional_providers: [] })} />
              <span><strong>Install hoi4-imagegen</strong><small> {imagegen.description} Uncheck it to make the art yourself.</small></span>
            </label>
          )}
          {imagegen && usingImagegen && legacy.length === 0 && backends.length > 0 && (
            // The backend is a choice of this step, so it is shown, not folded away.
            <div className="web-additional">
              <div className="web-provider-detail">
                <span className="field-label" id="web-image-backend-label">Generate with</span>
                {/* The same tiles as the desktop app: name and pill on one line, one short line under it. */}
                <div className="image-backend-grid" role="radiogroup" aria-labelledby="web-image-backend-label">
                  {backends.map((option) => (
                    <div className="image-backend-option" key={option.id}>
                      <input id={`web-image-backend-${option.id}`} type="radio" name="web-image-backend" value={option.id} checked={backend?.id === option.id} onChange={() => chooseBackend(option.id)} aria-describedby={`web-image-backend-hint-${option.id}`} />
                      <span className="image-backend-copy">
                        <span className="image-backend-title"><label className="image-backend-name" htmlFor={`web-image-backend-${option.id}`}>{option.display_name}</label>{option.default && <span className="image-backend-pill">Default</span>}</span>
                        <small id={`web-image-backend-hint-${option.id}`}>{option.default ? "Signs in with your ChatGPT account." : option.live_verified === false ? "Not yet tested with the real service." : "Uses your own key or server."}</small>
                      </span>
                    </div>
                  ))}
                </div>
                {backend && backend.credential_field && <DesktopOnlyNote className="web-needs">Its key is kept in the computer's credential store, which a browser cannot reach. Add the key later with the desktop app.</DesktopOnlyNote>}
                {backend?.settings.map((setting) => (
                  <label className="field" key={setting.key}>
                    <span className="field-label">{imageSettingLabel(setting.key)}{setting.required ? "" : " (optional)"}</span>
                    <input className="text-input mono" value={image.route_settings[imagegen.id]?.[setting.key] ?? ""} placeholder={setting.default ?? undefined} onChange={(event) => setSetting(imagegen.id, setting.key, event.target.value.trim())} />
                  </label>
                ))}
              </div>
            </div>
          )}
          {legacy.map((provider) => {
            const target = provider.replaced_by ? backends.find((option) => option.id === provider.replaced_by?.backend) : undefined;
            return (
              <div className="web-provider-detail" key={provider.id} role="group" aria-label={`${provider.display_name} image provider`}>
                <p><strong>{provider.display_name}</strong> is set up in this project. It keeps working.</p>
                {imagegen && target
                  ? <>
                    <p className="muted">hoi4-imagegen now covers it with the {target.display_name} backend. Its key stays where it is; add it for hoi4-imagegen with the desktop app.</p>
                    <button type="button" className="button secondary" onClick={() => moveToImagegen(provider.id, target.id)}>Move to hoi4-imagegen ({target.display_name})</button>
                  </>
                  : <p className="muted">hoi4-imagegen does not cover it yet. Nothing changes until it does.</p>}
              </div>
            );
          })}
        </section>
      )}

      {portraitsAvailable && (
        <section className="panel form-panel" aria-labelledby="portraits-title">
          <h2 id="portraits-title" className="panel-title">Portrait workflow</h2>
          <p className="muted">Leader portraits with ComfyUI. Credentials stay with the provider.</p>
          {portrait.portraitsKeptFromRetiredCloud && portrait.provider === "disabled" && (
            <p className="muted" role="status">{RETIRED_CLOUD_PORTRAIT_NOTICE}</p>
          )}
          <div className="web-radio-group" role="radiogroup" aria-label="Portrait provider">
            {([["disabled", "Off"], ["local", "ComfyUI on this computer"], ["runpod", "RunPod"]] as Array<[PortraitChoice["provider"], string]>).map(([value, label]) => (
              <label key={value} className="radio-row">
                <input type="radio" name="portrait-provider" checked={portrait.provider === value && !(value === "disabled" && portrait.portraitsKeptFromRetiredCloud)} onChange={() => onPortrait({ ...portrait, provider: value, portraitsKeptFromRetiredCloud: false })} />
                {label}
              </label>
            ))}
          </div>
          {portrait.provider === "local" && (
            <div className="form-grid">
              <label className="field">
                <span className="field-label">ComfyUI folder (optional)</span>
                <input className="text-input mono" value={portrait.localComfyuiRoot ?? ""} onChange={(event) => onPortrait({ ...portrait, localComfyuiRoot: event.target.value })} />
              </label>
              <label className="field">
                <span className="field-label">Server address</span>
                <input className="text-input mono" value={portrait.localServerUrl ?? "http://127.0.0.1:8188"} onChange={(event) => onPortrait({ ...portrait, localServerUrl: event.target.value.trim() })} />
              </label>
            </div>
          )}
          {portrait.provider === "runpod" && <RunPodSignup />}
          {portrait.provider === "runpod" && (
            <div className="form-grid">
              <label className="field">
                <span className="field-label">RunPod address (optional)</span>
                <input className="text-input mono" value={portrait.runpodUrl ?? ""} placeholder="https://" onChange={(event) => onPortrait({ ...portrait, runpodUrl: event.target.value.trim() })} />
              </label>
              <label className="field">
                <span className="field-label">Workspace folder</span>
                <input className="text-input mono" value={portrait.runpodWorkspace ?? "/workspace/comfyui-hoi4-portraits"} onChange={(event) => onPortrait({ ...portrait, runpodWorkspace: event.target.value })} />
              </label>
            </div>
          )}
        </section>
      )}

      {liveTools && (
        <section className="panel form-panel" aria-labelledby="live-title">
          <h2 id="live-title" className="panel-title">Live testing</h2>
          <p className="muted">{liveTools.description ?? "Test the running game from your coding client."}</p>
          <div className="web-radio-group" role="radiogroup" aria-label="Live testing provider">
            <label className="radio-row">
              <input type="radio" name="live-testing-provider" checked readOnly />
              Off
            </label>
            <label className="radio-row web-disabled-choice">
              <input type="radio" name="live-testing-provider" disabled checked={false} onChange={() => undefined} />
              <span>{liveTools.display_name}<span className="web-desktop-only web-row-note">Needs the desktop app, which installs a program that tests the running game. <DesktopAppLink /></span></span>
            </label>
          </div>
        </section>
      )}
    </div>
  );
}
