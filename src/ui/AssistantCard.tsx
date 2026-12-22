// The Setup assistant card on Home and in Settings. Three modes share one
// card: Free model, Your account and API key. All provider state and
// callbacks stay in the app; this file only presents them.

import { useState, type ReactNode } from "react";
import { AccountProviderAccess } from "../AccountProviderAccess";
import { RevealToggle } from "./RevealToggle";
import { Banner } from "./Banner";
import { PendingSignInLink, SignInLink } from "./SignInLink";
import { OFFICIAL_INSTALL_PAGES } from "./clients";
import { BEST_FREE_MODEL, OPENROUTER_ANY_FREE, BEST_FREE_LABEL, freeModelHint, freeModelLabel, freeModelsFromOptions } from "../freeModels";
import { readOpenRouterSignInLink } from "../lib/tauri";
import { ACCOUNT_PROVIDERS, apiKeyLinkLabel, assistantMode, isAccountProvider, modeTileLabel, providerForMode, type AssistantMode } from "../providerMethods";
import type { AiAccountStatus, AiModelCatalogStatus, AiModelOption, AiProviderId, AiProviderProfile, WizardState } from "../types";

export interface AssistantCardProps {
  state: WizardState;
  update: (patch: Partial<WizardState>) => void;
  profiles: AiProviderProfile[];
  profile: AiProviderProfile | undefined;
  selectedProvider: AiProviderId;
  selectedLabel: string;
  keyOwnerLabel: string;
  providerStatus: string;
  /** Connect was pressed and the service has not answered yet. */
  providerChecking?: boolean;
  /** Whether a failed check may show as a warning yet. */
  showProviderError?: boolean;
  desktopRuntime: boolean;
  aiModels: AiModelOption[];
  modelListStatus: AiModelCatalogStatus;
  reasoningEfforts: readonly string[];
  showReasoningEffort: boolean;
  effortLabel: (effort: string) => string;
  providerNeedsManualDetails: boolean;
  assistantProblem?: { heading: string; body: string };
  aiKeyDraft: string;
  setAiKeyDraft: (value: string) => void;
  claudeAccount: AiAccountStatus | null;
  claudeLoginPending: boolean;
  claudeNotInstalled: boolean;
  openRouterPending: boolean;
  onSelectProvider: (provider: AiProviderId) => void;
  onSelectModel: (model: string) => void;
  onReasoningEffort: (effort: string) => void;
  onConnectProvider: () => void | Promise<void>;
  onRemoveCredential: () => void | Promise<void>;
  onOpenProviderAccount: () => void | Promise<void>;
  onSignInWithOpenRouter: () => void | Promise<void>;
  onCancelOpenRouter: () => void | Promise<void>;
  onRefreshClaude: () => void | Promise<void>;
  onSignInClaude: () => void | Promise<void>;
  onCancelClaude: () => void | Promise<void>;
  onSignOutClaude: () => void | Promise<void>;
  onOpenClaudeSetup: () => void | Promise<void>;
  onSignInCodex: (mode: "browser" | "device") => void | Promise<void>;
  onCancelCodex: () => void | Promise<void>;
  onRefreshCodex: () => void | Promise<void>;
  onSignOutCodex: () => void | Promise<void>;
  onOpenCodexLoginUrl: (url: string) => void | Promise<void>;
  onOpenExternal: (url: string) => void;
}

const MODES: AssistantMode[] = ["free", "account", "apikey"];

function SparkleIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="setup-assistant-sparkle" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#6ea8ff" />
        <stop offset="100%" stopColor="#a06bff" />
      </linearGradient>
    </defs>
    <path d="m12 2.5 1.7 6.1a2.6 2.6 0 0 0 1.8 1.8l6 1.6-6 1.7a2.6 2.6 0 0 0-1.8 1.8l-1.7 6-1.7-6a2.6 2.6 0 0 0-1.8-1.8l-6-1.7 6-1.6a2.6 2.6 0 0 0 1.8-1.8L12 2.5Z" fill="url(#setup-assistant-sparkle)" stroke="none" />
  </svg>;
}

function ProviderSelect({ label, profiles, selectedProvider, selectedLabel, onChange }: {
  label: string;
  profiles: AiProviderProfile[];
  selectedProvider: AiProviderId;
  selectedLabel: string;
  onChange: (provider: AiProviderId) => void;
}) {
  const selectable = profiles.filter((profile) => profile.id !== "free");
  const hasCurrent = selectable.some((profile) => profile.id === selectedProvider);
  const options = hasCurrent || selectedProvider === "free" ? selectable : [...selectable, { id: selectedProvider, display_name: selectedLabel } as AiProviderProfile];
  const accountOptions = options.filter((profile) => ACCOUNT_PROVIDERS.includes(profile.id));
  const keyOptions = options.filter((profile) => !ACCOUNT_PROVIDERS.includes(profile.id));
  const option = (profile: AiProviderProfile) => <option key={profile.id} value={profile.id}>{profile.display_name}</option>;
  return <div className="field setup-provider-field">
    <label className="setup-field-label" htmlFor="setup-assistant-provider">{label}</label>
    <select id="setup-assistant-provider" className="text-input setup-select" aria-label="AI provider" value={selectedProvider} onChange={(event) => onChange(event.target.value as AiProviderId)}>
      {accountOptions.length > 0 && <optgroup label="Your account">{accountOptions.map(option)}</optgroup>}
      {keyOptions.length > 0 && <optgroup label="API key">{keyOptions.map(option)}</optgroup>}
    </select>
  </div>;
}

function StatusRow({ state, children, text, problem = false }: { state: "idle" | "ready" | "problem"; children?: ReactNode; text: string; problem?: boolean }) {
  return <div className={`setup-status-row${state === "ready" ? " is-ready" : state === "problem" ? " is-problem" : ""}`}>
    <span className="setup-status-dot" aria-hidden="true" />
    <p className={problem ? "setup-status-text callout review" : "setup-status-text"}>{text}</p>
    {children && <div className="setup-status-actions">{children}</div>}
  </div>;
}

function AdvancedDetails({ children }: { children: ReactNode }) {
  return <details className="setup-provider-advanced"><summary>Advanced</summary><div className="provider-advanced">{children}</div></details>;
}

/** Only the local model may use http; a half-typed "https://" is not called wrong yet. */
export function providerAddressProblem(provider: string, address: string): string | undefined {
  const value = address.trim().toLowerCase();
  if (provider === "local" || "https://".startsWith(value) || value.startsWith("https://")) return undefined;
  return "The address must start with https://";
}

function EndpointField({ label, value, placeholder, problem, onChange }: { label: string; value: string; placeholder: string; problem?: string; onChange: (value: string) => void }) {
  const id = `setup-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return <div className="field"><label className="field-label" htmlFor={id}>{label}</label><span className="input-with-action"><input id={id} className="text-input mono" value={value} placeholder={placeholder} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-error` : undefined} onChange={(event) => onChange(event.target.value)} /></span>{problem && <small className="field-error" id={`${id}-error`} aria-live="polite">{problem}</small>}</div>;
}

function SecretKeyField({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  const [shown, setShown] = useState(false);
  return <span className="secret-input">
    <input id={id} className="text-input has-reveal" type={shown ? "text" : "password"} autoComplete="off" spellCheck={false} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    <RevealToggle shown={shown} controls={id} label={shown ? "Hide key" : "Show key"} onToggle={() => setShown(!shown)} />
  </span>;
}

export function AssistantCard(props: AssistantCardProps) {
  const {
    state, update, profiles, profile, selectedProvider, selectedLabel, keyOwnerLabel, providerStatus, desktopRuntime,
    aiModels, modelListStatus, reasoningEfforts, showReasoningEffort, effortLabel, providerNeedsManualDetails,
    assistantProblem, aiKeyDraft, setAiKeyDraft, claudeAccount, claudeLoginPending, claudeNotInstalled, openRouterPending, providerChecking, showProviderError = true,
  } = props;
  const keyUnchecked = state.aiAccount?.auth_mode === "api_key_unchecked";
  // The service refused the stored key or did not answer, so Connect can ask again without a new key.
  const serviceRefused = Boolean(state.aiAccount && !state.aiAccount.authenticated && state.aiAccount.error && !state.aiAccount.error.includes("credential is not available"));
  const mode = assistantMode(selectedProvider);
  // Said once, at the address field, instead of the service's own message further down.
  const addressProblem = mode === "apikey" ? providerAddressProblem(state.aiProvider, state.aiEndpoint) : undefined;
  const hasFree = selectedProvider === "free" || profiles.some((candidate) => candidate.id === "free");
  const switchMode = (next: AssistantMode) => {
    if (next === mode) return;
    if (next === "free" && !hasFree) return;
    const nextProvider = providerForMode(next, selectedProvider, profiles);
    if (nextProvider !== selectedProvider) props.onSelectProvider(nextProvider);
  };

  // OpenRouter has free and paid models: the free ones come first, and its own choice among them leads.
  const option = (model: AiModelOption) => <option key={model.id} value={model.id}>{model.id === OPENROUTER_ANY_FREE ? "Any free model, chosen by OpenRouter" : model.display_name}</option>;
  const freeOptions = aiModels.filter((model) => model.free || model.id === OPENROUTER_ANY_FREE).sort((left, right) => Number(right.id === OPENROUTER_ANY_FREE) - Number(left.id === OPENROUTER_ANY_FREE));
  const modelOptions = selectedProvider === "openrouter" && aiModels.some((model) => model.free === false)
    ? <><optgroup label="Free">{freeOptions.map(option)}</optgroup><optgroup label="Paid with your credit">{aiModels.filter((model) => !freeOptions.includes(model)).map(option)}</optgroup></>
    : aiModels.map(option);

  const modelFields = <div className="provider-manual-details setup-model-fields">
    <label className="field"><span className="field-label">Model</span>{providerNeedsManualDetails
      ? <><input aria-label="Model" className="text-input mono" list="provider-model-options" value={state.aiModel} onChange={(event) => props.onSelectModel(event.target.value)} placeholder={modelListStatus === "loading" ? "Loading models…" : "Model name"} /><datalist id="provider-model-options">{aiModels.map((model) => <option key={model.id} value={model.id}>{model.display_name}</option>)}</datalist></>
      : <select className="text-input" value={state.aiModel} onChange={(event) => props.onSelectModel(event.target.value)}>{modelOptions}</select>}</label>
    {showReasoningEffort && <label className="field"><span className="field-label">Reasoning effort</span><select className="text-input" value={state.aiReasoningEffort} onChange={(event) => props.onReasoningEffort(event.target.value)}>{reasoningEfforts.map((effort) => <option key={effort} value={effort}>{effortLabel(effort)}</option>)}</select></label>}
  </div>;

  const modelStatusNotes = <>
    {selectedProvider === "claude_account" && <p className="muted provider-help" role="status">Built-in Claude model choices are available; Claude Code does not provide a live model catalog.</p>}
    {modelListStatus === "fallback-empty" && selectedProvider !== "free" && <p className="muted provider-help" role="status">{providerNeedsManualDetails ? "No live model suggestions were returned. Enter the model name used by this provider." : "Using the built-in model list."}</p>}
    {modelListStatus === "fallback-error" && selectedProvider !== "free" && <p className="muted provider-help" role="status">{providerNeedsManualDetails ? "Live model suggestions could not be refreshed. Enter the model name used by this provider." : "Using the built-in model while live choices refresh."}</p>}
    {modelListStatus === "live-missing" && selectedProvider !== "claude_account" && selectedProvider !== "gemini_account" && selectedProvider !== "grok_account" && <p className="callout review" role="alert">The selected model is not in the live catalog. Choose a listed model before continuing.</p>}
  </>;

  const accountModelAdvanced = (selectedProvider === "claude_account" || (isAccountProvider(selectedProvider) && selectedProvider !== "codex"))
    ? <AdvancedDetails>
      {modelFields}
      <label className="field"><span className="field-label">{selectedProvider === "claude_account" ? "Claude model ID" : "Model ID"}</span><input aria-label={selectedProvider === "claude_account" ? "Claude model ID" : "Model ID"} className="text-input mono" list="provider-model-options" value={state.aiModel} onChange={(event) => props.onSelectModel(event.target.value)} placeholder={selectedProvider === "claude_account" ? "claude-…" : "Model ID"} maxLength={128} /><span className="muted">Enter another model ID supported by your provider.</span></label>
    </AdvancedDetails>
    : null;

  const codexAccount = state.codexAccount;
  const codexSignedIn = Boolean(codexAccount?.available && codexAccount.authenticated && codexAccount.auth_mode === "chatgpt");
  const codexStatus = !desktopRuntime ? "Not signed in yet"
    : !codexAccount ? "Checking Codex…"
      : codexSignedIn ? `Signed in with ChatGPT${codexAccount.email ? ` · ${codexAccount.email}` : ""}`
        : "Not signed in yet";
  const codexAdvanced = selectedProvider === "codex"
    ? <AdvancedDetails>{modelFields}</AdvancedDetails>
    : null;

  const claudeSignedIn = Boolean(claudeAccount?.authenticated);
  const claudeStatus = !desktopRuntime ? "Not signed in yet"
    : !claudeAccount ? "Checking Claude Code…"
      : claudeSignedIn ? "Signed in to Claude"
        : !claudeAccount.available ? (claudeAccount.error ?? "Claude Code could not be reached.")
          : "Not signed in yet";
  const claudeProblem = Boolean(claudeAccount && !claudeSignedIn && (!claudeAccount.available || (claudeAccount.error && !claudeAccount.error.startsWith("Sign in to Claude"))));
  const claudeErrorNote = claudeAccount?.error && claudeSignedIn === false && claudeAccount.available && !claudeAccount.error.startsWith("Sign in to Claude");
  const apiKeyLink = apiKeyLinkLabel(selectedProvider);

  const accountPanel = <>
    {selectedProvider === "claude_account" && <div className="provider-access setup-account-access" role="group" aria-label="Claude access">
      <StatusRow state={claudeSignedIn ? "ready" : claudeProblem ? "problem" : "idle"} text={claudeStatus} problem={claudeProblem && !claudeAccount?.available && Boolean(claudeAccount?.error)}>
        {desktopRuntime && claudeSignedIn && <>
          <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshClaude()}>Check again</button>
          <button type="button" className="text-button" onClick={() => void props.onSignOutClaude()}>Sign out</button>
        </>}
        {desktopRuntime && !claudeSignedIn && claudeAccount?.available && <>
          <button type="button" className="button primary setup-sign-in" onClick={() => void props.onSignInClaude()} disabled={claudeLoginPending} aria-busy={claudeLoginPending || undefined}>{claudeLoginPending ? "Waiting for browser sign-in…" : "Sign in to Claude"}</button>
          {claudeLoginPending && <button type="button" className="text-button" onClick={() => void props.onCancelClaude()}>Cancel sign-in</button>}
          <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshClaude()} disabled={claudeLoginPending}>Check again</button>
        </>}
        {desktopRuntime && !claudeSignedIn && claudeAccount && !claudeAccount.available && <>
          {claudeNotInstalled && <button type="button" className="button secondary" onClick={() => void props.onOpenClaudeSetup()}>Install Claude Code ↗</button>}
          <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshClaude()}>Check again</button>
        </>}
        {desktopRuntime && !claudeAccount && <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshClaude()}>Check again</button>}
      </StatusRow>
      {!desktopRuntime && <p className="muted">Open the installed desktop app to sign in to Claude.</p>}
      {desktopRuntime && claudeSignedIn && <>
        <p className="muted setup-account-note">Setup analysis uses your Claude plan through Claude Code.</p>
        {claudeAccount?.usage_limited && <p className="callout review" role="status">Claude usage is currently limited. Planning is paused until usage is available again; recovery remains available.</p>}
      </>}
      {desktopRuntime && !claudeSignedIn && claudeAccount?.available && <>
        <p className="muted setup-account-note">Claude Code opens your browser to sign in. This app never sees your Claude credentials.</p>
        {claudeErrorNote && <p className="callout review" role="status">{claudeAccount?.error}</p>}
        {claudeLoginPending && <p className="muted" role="status">Finish signing in in your browser. If it did not open, run <code>claude auth login</code> in a terminal, then choose Check again.</p>}
      </>}
      {desktopRuntime && !claudeSignedIn && claudeAccount && !claudeAccount.available && claudeNotInstalled && <p className="muted setup-account-note">Install Claude Code, then choose Check again.</p>}
      {desktopRuntime && !claudeAccount && <p className="muted setup-account-note">Claude Code is checked on this computer.</p>}
      {!claudeSignedIn && apiKeyLink && <button type="button" className="setup-use-key" onClick={() => props.onSelectProvider("claude")}>{apiKeyLink}</button>}
      {modelStatusNotes}
    </div>}
    {selectedProvider === "codex" && <div className="provider-access setup-account-access" role="group" aria-label="Codex access">
      <StatusRow state={codexSignedIn ? "ready" : codexAccount?.error ? "problem" : "idle"} text={codexStatus}>
        {desktopRuntime && codexSignedIn && <>
          <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshCodex()}>Refresh account status</button>
          <button type="button" className="text-button" onClick={() => void props.onSignOutCodex()}>Sign out</button>
        </>}
        {desktopRuntime && !codexSignedIn && <>
          <button type="button" className="button primary setup-sign-in" onClick={() => void props.onSignInCodex("browser")} disabled={state.codexLoginPending}>{state.codexLoginPending ? "Opening sign-in…" : "Sign in with ChatGPT"}</button>
          <button type="button" className="text-button" onClick={() => void props.onSignInCodex("device")} disabled={state.codexLoginPending}>Use device code</button>
          {state.codexLoginPending && <button type="button" className="text-button" onClick={() => void props.onCancelCodex()}>Cancel sign-in</button>}
          <button type="button" className="button secondary setup-check-again" onClick={() => void props.onRefreshCodex()}>Check again</button>
        </>}
      </StatusRow>
      {!desktopRuntime && <p className="muted">Open the installed desktop app to sign in with ChatGPT.</p>}
      {desktopRuntime && codexSignedIn && <>
        {codexAccount?.usage_limited && <p className="callout review" role="status">Codex usage is currently limited. Planning is paused until usage is available again; recovery remains available.</p>}
        {codexAccount?.email && <p className="muted setup-account-note">{codexAccount.email}</p>}
      </>}
      {desktopRuntime && !codexSignedIn && <>
        <p className="muted setup-account-note">Create, Import, Update, and Repair use your ChatGPT Codex access. No API key is requested.</p>
        {codexAccount?.error && <p className="callout review" role="status">{codexAccount.error}</p>}
        {!codexAccount?.available && OFFICIAL_INSTALL_PAGES.codex && <p className="muted"><a className="external-link" href={OFFICIAL_INSTALL_PAGES.codex} target="_blank" rel="noreferrer noopener" onClick={(event) => { event.preventDefault(); props.onOpenExternal(OFFICIAL_INSTALL_PAGES.codex ?? ""); }}>Get Codex<span className="visually-hidden"> (opens the official install page)</span></a></p>}
        {state.codexLogin?.auth_url && <SignInLink url={state.codexLogin.auth_url} site="ChatGPT" openLabel="Open the ChatGPT sign-in page" onOpen={() => void props.onOpenCodexLoginUrl(state.codexLogin?.auth_url ?? "")} />}
        {state.codexLogin?.verification_url && <p className="muted"><button type="button" className="text-button" onClick={() => void props.onOpenCodexLoginUrl(state.codexLogin?.verification_url ?? "")}>Open the device-code page</button> and enter <strong>{state.codexLogin.user_code}</strong>.</p>}
      </>}
      {modelStatusNotes}
    </div>}
    {isAccountProvider(selectedProvider) && selectedProvider !== "claude_account" && selectedProvider !== "codex" && <>
      <AccountProviderAccess key={selectedProvider} state={state} update={update} desktop={desktopRuntime} onUseApi={() => props.onSelectProvider(selectedProvider === "gemini_account" ? "gemini" : "grok")} />
      {modelStatusNotes}
    </>}
  </>;

  const apiKeyPanel = <>
    {selectedProvider === "openrouter" && desktopRuntime && <div className="button-row setup-openrouter-row">
      <button type="button" className="button secondary" onClick={() => void props.onSignInWithOpenRouter()} disabled={openRouterPending}>{openRouterPending ? "Waiting for OpenRouter…" : "Sign in with OpenRouter"}</button>
      {openRouterPending && <button type="button" className="text-button" onClick={() => void props.onCancelOpenRouter()}>Cancel</button>}
    </div>}
    {selectedProvider === "openrouter" && desktopRuntime && <PendingSignInLink pending={openRouterPending} site="OpenRouter" read={readOpenRouterSignInLink} />}
    {profile?.account_url && <div className="provider-connect-intro"><span>Use an API key from your {keyOwnerLabel} account.</span>{desktopRuntime ? <button type="button" className="text-button" onClick={() => void props.onOpenProviderAccount()}>Get {keyOwnerLabel} API key</button> : <a href={profile.account_url} target="_blank" rel="noreferrer noopener">Get {keyOwnerLabel} API key</a>}</div>}
    {profile?.requires_credential && <div className="field setup-key-field">
      <label className="field-label" htmlFor="ai-provider-key">{keyOwnerLabel} API key</label>
      <span className="input-with-action"><SecretKeyField id="ai-provider-key" value={aiKeyDraft} onChange={setAiKeyDraft} placeholder="Paste your key here" /></span>
    </div>}
    {modelFields}
    {providerNeedsManualDetails
      ? <div className="provider-manual-details"><EndpointField label={state.aiProvider === "local" ? "Local model address" : "Provider address"} value={state.aiEndpoint} onChange={(value) => update({ aiEndpoint: value, aiAccount: null, codexAnalysis: undefined, codexAnalysisRecord: undefined })} placeholder={state.aiProvider === "local" ? "http://127.0.0.1:…" : "https://…"} problem={addressProblem} /></div>
      : <AdvancedDetails><EndpointField label="Provider address" value={state.aiEndpoint} onChange={(value) => update({ aiEndpoint: value, aiAccount: null, codexAnalysis: undefined, codexAnalysisRecord: undefined })} placeholder="Filled automatically" problem={addressProblem} /></AdvancedDetails>}
    {state.aiProvider === "local" && <p className="muted provider-help">Enter the address shown by your local model app. No online account is needed.</p>}
    {modelStatusNotes}
    <div className="button-row setup-connect-row">
      <button type="button" className="button primary setup-connect" onClick={() => void props.onConnectProvider()} disabled={providerChecking || Boolean(addressProblem) || !state.aiModel.trim() || !state.aiEndpoint.trim() || (profile?.requires_credential === true && !aiKeyDraft.trim() && !state.aiAccount?.authenticated && !serviceRefused)} aria-busy={providerChecking || undefined}>{providerChecking ? "Checking…" : state.aiAccount?.authenticated ? `Check ${selectedLabel}` : `Connect ${selectedLabel}`}</button>
      {state.aiAccount?.authenticated && profile?.requires_credential && <button type="button" className="text-button" onClick={() => void props.onRemoveCredential()}>Disconnect</button>}
    </div>
    {!addressProblem && state.aiAccount && (state.aiAccount.authenticated
      ? keyUnchecked
        ? <p className="callout info" role="status">{providerStatus}</p>
        : <p className="callout pass" role="status"><span className="status-pass" aria-hidden="true">✓ </span>{providerStatus}</p>
      : <p className={state.aiAccount.error && showProviderError ? "callout review" : "muted"} role="status">{providerStatus}</p>)}
  </>;

  // The relay picks the model and publishes its list. Without a list only its own choice is offered.
  const freeList = freeModelsFromOptions(aiModels);
  const chosenFree = freeList?.models.find((model) => model.id === state.aiModel)?.id ?? BEST_FREE_MODEL;
  const freePanel = <>
    <p className="setup-free-line">No account or key is needed. The free model is ready; it may be rate limited.</p>
    {freeList
      ? <label className="field"><span className="field-label">Model</span><select aria-label="Model" className="text-input" value={chosenFree} onChange={(event) => props.onSelectModel(event.target.value)}>
        <option value={BEST_FREE_MODEL}>{BEST_FREE_LABEL}</option>
        {freeList.models.map((model) => <option key={model.id} value={model.id} disabled={model.state === "used_up"}>{freeModelLabel(model)}</option>)}
      </select><span className="muted">{freeModelHint(freeList, chosenFree)}</span></label>
      : <p className="setup-free-model"><span className="field-label">Model</span> {BEST_FREE_LABEL}</p>}
    {modelStatusNotes}
  </>;

  return <section className="panel setup-assistant home-assistant" aria-labelledby="home-assistant-label">
    <span className="setup-assistant-label" id="home-assistant-label">Setup assistant</span>
    <div className="setup-assistant-head">
      <span className="setup-assistant-icon" aria-hidden="true"><SparkleIcon /></span>
      <div className="setup-assistant-heading">
        <span className="setup-assistant-title">{selectedLabel}</span>
        <p className="setup-assistant-line">Reads your description and fills in the mod's details for you.</p>
      </div>
    </div>
    <div className="setup-assistant-modes" role="group" aria-label="Setup assistant mode">
      {MODES.map((id) => {
        const active = id === mode;
        const disabled = id === "free" && !hasFree;
        return <button key={id} type="button" className={`setup-mode-tile${active ? " selected" : ""}`} aria-pressed={active} disabled={disabled} title={disabled ? "The free model is not available in this build." : undefined} onClick={() => switchMode(id)}>
          <span className="setup-mode-title">{modeTileLabel(id)}</span>
          {id === "free" && <span className="setup-mode-pill">May be rate limited</span>}
        </button>;
      })}
    </div>
    {mode !== "free" && <ProviderSelect label={mode === "account" ? "Account" : "API key provider"} profiles={profiles} selectedProvider={selectedProvider} selectedLabel={selectedLabel} onChange={props.onSelectProvider} />}
    <div className="setup-assistant-body">
      {mode === "free" ? freePanel : mode === "account" ? accountPanel : apiKeyPanel}
    </div>
    {assistantProblem && <Banner tone="error" heading={assistantProblem.heading}><p>{assistantProblem.body}</p></Banner>}
    <div className="setup-assistant-footer">
      <p className="setup-assistant-note">Only used to prepare the mod. It does not choose the AI you build the mod with.</p>
      <div className="setup-assistant-links">
        {mode === "account" && (codexAdvanced ?? accountModelAdvanced)}
        <details className="home-card-more setup-assistant-how"><summary>How this works</summary><p>{state.aiProvider === "free" ? "Setup sends your description through its relay to a free model at Cloudflare or OpenRouter. Free models may keep what you send, and everyone shares one daily limit." : "Setup sends your description to the AI you chose, with your own account or key. It is only used to prepare the mod, not to build it."}</p></details>
      </div>
    </div>
  </section>;
}
