import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usageDataConsent, usageDataSent, usageDataStatus } from "../../lib/tauri";
import type { UsageDataStatus } from "../../lib/tauri";
import { UsageConsentBox } from "../usage-data";
import { PrivacySettings } from "./sections";

vi.mock("../../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../../lib/tauri")>("../../lib/tauri");
  return { ...actual, isTauriRuntime: () => true, usageDataStatus: vi.fn(), usageDataConsent: vi.fn(), usageDataSent: vi.fn(), usageDataReset: vi.fn(), projectFaultReportsStatus: vi.fn(async () => null) };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const status = (patch: Partial<UsageDataStatus> = {}): UsageDataStatus => ({ share_usage_data: null, install_id: "id-1", pending: 0, sent: 3, sent_file: "~/.hoi4-agent/usage-data/sent.jsonl", ...patch });

/** The workflows step's box and the Settings switch on one wizard answer, as the app holds them. */
function Both({ initial }: { initial?: boolean }) {
  const [usage, setUsage] = useState<boolean | undefined>(initial);
  const [faults, setFaults] = useState<boolean | undefined>(undefined);
  return <><UsageConsentBox checked={usage} onChange={setUsage} /><PrivacySettings usage={usage} onUsageChange={setUsage} faults={faults} onFaultsChange={setFaults} /></>;
}

describe("the Privacy section in the desktop app", () => {
  it("saves the usage answer in the same setting the workflows step saves, and updates the step's box", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: true }) });
    vi.mocked(usageDataConsent).mockResolvedValue({ value: status({ share_usage_data: false }) });
    render(<Both />);
    const usage = screen.getByRole("switch", { name: "Help improve these tools" });
    await waitFor(() => expect(usage).toHaveAttribute("aria-checked", "true"));
    fireEvent.click(usage);
    await waitFor(() => expect(usageDataConsent).toHaveBeenCalledWith(false));
    await waitFor(() => expect(usage).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByRole("checkbox", { name: "Help improve these tools" })).not.toBeChecked();
    expect(screen.getByText("Reports are off. Reports that were waiting were deleted.")).toBeInTheDocument();
  });

  it("keeps the switch where it was when the setting cannot be saved", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: true }) });
    vi.mocked(usageDataConsent).mockResolvedValue({ value: null, error: "The home folder is read-only." });
    render(<Both />);
    const usage = screen.getByRole("switch", { name: "Help improve these tools" });
    await waitFor(() => expect(usage).toHaveAttribute("aria-checked", "true"));
    fireEvent.click(usage);
    expect(await screen.findByText("The home folder is read-only.")).toBeInTheDocument();
    expect(usage).toHaveAttribute("aria-checked", "true");
  });

  it("says Setup asks first while nothing was chosen", () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status() });
    render(<PrivacySettings usage={undefined} onUsageChange={vi.fn()} faults={undefined} onFaultsChange={vi.fn()} />);
    expect(screen.getByText(/Not chosen yet\. Setup asks you before anything is sent\./)).toBeInTheDocument();
  });

  it("opens the sent-reports log in place", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: true }) });
    vi.mocked(usageDataSent).mockResolvedValue({ value: "{\"task\":\"setup\"}\n" });
    render(<Both />);
    fireEvent.click(screen.getByRole("button", { name: "Open the sent-reports log" }));
    expect(await screen.findByLabelText("Reports sent")).toHaveTextContent("{\"task\":\"setup\"}");
    fireEvent.click(screen.getByRole("button", { name: "Hide the sent-reports log" }));
    expect(screen.queryByLabelText("Reports sent")).toBeNull();
  });
});
