// Keeps the account's synced copy in step with the app, only while signed in.
// The host passes what it owns (the current project draft and its preferences)
// and gets the remote copy back through onRemote. Signed out, it does nothing.

import { useEffect, useRef } from "react";
import type { ProjectDraft } from "../../accounts/client";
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
}

export function useAccountSync({ draft, preferences, removedProjectId, onRemote }: AccountSyncInput) {
  const services = useMaybeAccountServices();
  const remote = useRef(onRemote);
  remote.current = onRemote;
  const accountId = useRef<string | null>(null);

  // Sync once at start, follow the account, and hand the remote copy back.
  useEffect(() => {
    if (!services) return;
    const { controller, sync } = services;
    const signedInId = () => controller.state.status === "signed-in" ? controller.state.account.id || controller.state.account.email : null;
    accountId.current = signedInId();
    if (accountId.current) void sync.sync();
    const offController = controller.subscribe(() => {
      const next = signedInId();
      // Another account's data never mixes with this one.
      if (accountId.current && next && next !== accountId.current) void sync.reset();
      accountId.current = next;
    });
    const offSync = sync.subscribe(() => remote.current?.(sync.projects(), sync.preferences()));
    return () => { offController(); offSync(); };
  }, [services]);

  const draftKey = draft ? JSON.stringify(draft) : "";
  useEffect(() => {
    if (!services || !draft || services.controller.state.status !== "signed-in" || !draft.id) return;
    void services.sync.setProject(draft);
    // draftKey stands for the draft's content.
  }, [services, draftKey]);

  const preferencesKey = JSON.stringify(preferences);
  useEffect(() => {
    if (!services || services.controller.state.status !== "signed-in") return;
    void services.sync.setPreferences(preferences);
  }, [services, preferencesKey]);

  useEffect(() => {
    if (!services || !removedProjectId || services.controller.state.status !== "signed-in") return;
    void services.sync.removeProject(removedProjectId);
  }, [services, removedProjectId]);
}
