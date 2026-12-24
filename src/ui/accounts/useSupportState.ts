// Writes the support state of the open project to the account, only while
// signed in, after each step change and on failure, a moment after the last
// change. A failed write is tried again and then shown in the account area's
// sync line. It never blocks or breaks the flow. The
// anonymous usage record and its switch are separate and not touched here.

import { useEffect, useMemo } from "react";
import { createSupportWriter } from "../../accounts/supportState";
import { useMaybeAccountServices } from "./AccountsContext";

export function useSupportState({ projectId, build, key, delayMs }: { projectId: string | undefined; build: () => Record<string, unknown> | null; key: string; delayMs?: number }) {
  const services = useMaybeAccountServices();
  const writer = useMemo(() => services ? createSupportWriter({ delayMs, put: (id, state) => services.controller.client.putSupportState(id, state), onResult: (problem) => services.sync.noteSupport(problem) }) : null, [services, delayMs]);
  useEffect(() => () => writer?.cancel(), [writer]);
  useEffect(() => {
    if (!writer || !services || !projectId || services.controller.state.status !== "signed-in") return;
    const state = build();
    if (state) writer.schedule(projectId, state);
    // key stands for what the state is built from.
  }, [writer, services, projectId, key]);
}
