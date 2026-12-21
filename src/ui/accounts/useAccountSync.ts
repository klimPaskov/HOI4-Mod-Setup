// Keeps the account's synced copy in step with the app, only while signed in.
// The host passes what it owns (the current project draft and its preferences)
// and gets the remote copy back through onRemote. Signed out, it does nothing.
//
// Preferences follow one rule: the account's value wins over a choice the
// person never made. The value the app starts with is an untouched default, so
// it is never sent. Only a change the person makes afterwards goes up, and the
// account's stored value comes back through onRemotePreferences.

import { useEffect, useRef } from "react";
import type { ProjectDraft } from "../../accounts/client";
import { sameContent } from "../../accounts/sync";
import { useMaybeAccountServices } from "./AccountsContext";

export interface AccountSyncInput {
  /** The project the app has open, or null when none is. */
  draft: ProjectDraft | null;
  /** The person's app preferences (for example the chosen setup assistant). */
  preferences: Record<string, unknown>;
  /** The id of a project whose setup was removed, so its synced copy goes too. */
  removedProjectId?: string;
  /** Receives the synced projects and preferences whenever they change. */
  onRemote?: (projects: ProjectDraft[], preferences: Record<string, unknown>) => void;
  /**
   * Receives the account's stored preferences when they differ from the app's
   * and nothing changed here since the last sync. The host applies what it can
   * use on this edition and keeps its own value otherwise.
   */
  onRemotePreferences?: (preferences: Record<string, unknown>) => void;
}

export interface AccountSyncHandle {
  /** The preferences to adopt at sign-in: only a choice the person made here, never the untouched default. */
  localPreferences: () => Record<string, unknown> | undefined;
}

export function useAccountSync({ draft, preferences, removedProjectId, onRemote, onRemotePreferences }: AccountSyncInput): AccountSyncHandle {
  const services = useMaybeAccountServices();
  const remote = useRef(onRemote);
  remote.current = onRemote;
  const remotePreferences = useRef(onRemotePreferences);
  remotePreferences.current = onRemotePreferences;
  const local = useRef(preferences);
  local.current = preferences;
  const accountId = useRef<string | null>(null);
  // Whether the person changed the preferences here, and the account value last offered to the host.
  const touched = useRef(false);
  const offered = useRef<string | null>(null);

  // Sync once at start, follow the account, and hand the remote copy back.
  useEffect(() => {
    if (!services) return;
    const { controller, sync } = services;
    const signedInId = () => controller.state.status === "signed-in" ? controller.state.account.id || controller.state.account.email : null;
    const offerPreferences = () => {
      if (!sync.preferencesSettled()) return;
      const stored = sync.preferences();
      const key = JSON.stringify(stored);
      // Each account value is offered once: a host that keeps its own value is not asked again.
      if (offered.current === key || sameContent(stored, local.current)) { offered.current = key; return; }
      offered.current = key;
      remotePreferences.current?.(stored);
    };
    accountId.current = signedInId();
    if (accountId.current) {
      offerPreferences();
      // A page that opens after the account synced still gets the copy it holds, without waiting for the next change.
      if (sync.preferencesSettled()) remote.current?.(sync.projects(), sync.preferences());
      void sync.sync();
    }
    const offController = controller.subscribe(() => {
      const next = signedInId();
      // Another account's data never mixes with this one.
      if (accountId.current && next && next !== accountId.current) { offered.current = null; void sync.reset(); }
      accountId.current = next;
    });
    const offSync = sync.subscribe(() => {
      remote.current?.(sync.projects(), sync.preferences());
      if (controller.state.status === "signed-in") offerPreferences();
    });
    return () => { offController(); offSync(); };
  }, [services]);

  const draftKey = draft ? JSON.stringify(draft) : "";
  useEffect(() => {
    if (!services || !draft || services.controller.state.status !== "signed-in" || !draft.id) return;
    void services.sync.setProject(draft);
    // draftKey stands for the draft's content.
  }, [services, draftKey]);

  // The first value is the app's default, so it is only remembered. A later change is the person's.
  const preferencesKey = JSON.stringify(preferences);
  const lastPreferences = useRef<string | null>(null);
  useEffect(() => {
    const first = lastPreferences.current === null;
    if (preferencesKey === lastPreferences.current) return;
    lastPreferences.current = preferencesKey;
    if (first || !services) return;
    // A value taken from the account is not a change of the person's.
    if (!sameContent(preferences, services.sync.preferences()) || services.sync.preferencesConflict()) touched.current = true;
    if (services.controller.state.status !== "signed-in") return;
    // The host owns only its own keys: every other Setup default on the account stays as this device holds it.
    void services.sync.setPreferences({ ...services.sync.preferences(), ...preferences });
  }, [services, preferencesKey]);

  useEffect(() => {
    if (!services || !removedProjectId || services.controller.state.status !== "signed-in") return;
    void services.sync.removeProject(removedProjectId);
  }, [services, removedProjectId]);

  return { localPreferences: () => touched.current ? local.current : undefined };
}
