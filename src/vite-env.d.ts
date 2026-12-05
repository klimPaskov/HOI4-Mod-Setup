/// <reference types="vite/client" />

import type { ScanFinding, ScanProgress, WizardState } from "./types";

declare global {
  interface Window {
    __HOI4_DOCUMENTATION_STATE__?: WizardState;
    /** Development fixture only: a patch merged over the chosen scenario's state. */
    __HOI4_FIXTURE_PATCH__?: Partial<WizardState> | ((state: WizardState) => Partial<WizardState>);
    /** Development fixture only: the scan screens' own state, which lives outside the wizard state. */
    __HOI4_FIXTURE_SCAN__?: { findings?: ScanFinding[]; complete?: boolean; error?: string; partial?: boolean; limitsHit?: string[]; progress?: Partial<ScanProgress>; canCancel?: boolean };
  }
}
