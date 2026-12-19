import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usageDataConsent, usageDataRecordSetupRun, usageDataReset, usageDataSent, usageDataStatus } from "../lib/tauri";
import type { UsageDataStatus } from "../lib/tauri";
import { USAGE_CONFIRM_LINE, USAGE_PARAGRAPH, UsageConsentBox, UsageDataSettings, confirmUsageConsent, recordSetupRun, setupRunKind } from "./usage-data";

vi.mock("../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../lib/tauri")>("../lib/tauri");
  return {
    ...actual,
    isTauriRuntime: () => true,
    usageDataStatus: vi.fn(),
    usageDataConsent: vi.fn(),
    usageDataReset: vi.fn(),
    usageDataSent: vi.fn(),
    usageDataRecordSetupRun: vi.fn(async () => ({ value: true })),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const status = (patch: Partial<UsageDataStatus> = {}): UsageDataStatus => ({
  share_usage_data: null, install_id: null, pending: 0, sent: 0, sent_file: "~/.hoi4-agent/usage-data/sent.jsonl", ...patch,
});

/** The contract's paragraph, word for word (improvement loop contract, section 2). */
const CONTRACT_PARAGRAPH = "Help improve these tools. When this is on, the tools send short anonymous reports: the kind of task, whether it worked, which tool step failed with its error code, counts such as retries, your system and agent type, a random id you can reset, and sometimes one generic sentence about a feature you missed, shown to you first. They never send your prompts or conversations, your mod's files or names, file paths, account names or keys. Reports are kept for 180 days. You can turn this off at any time, and ~/.hoi4-agent/usage-data/sent.jsonl lists every report sent.";

function Controlled({ initial }: { initial?: boolean }) {
  const [checked, setChecked] = useState<boolean | undefined>(initial);
  return <><UsageConsentBox checked={checked} onChange={setChecked} /><output aria-label="answer">{String(checked)}</output></>;
}

describe("the consent box of the setup flow", () => {
  it("is ticked by default and shows the contract's paragraph word for word", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status() });
    render(<Controlled />);
    const box = screen.getByRole("checkbox", { name: "Help improve these tools" });
    expect(box).toBeChecked();
    expect(USAGE_PARAGRAPH).toBe(CONTRACT_PARAGRAPH);
    expect(screen.getByText((_, element) => element?.classList.contains("usage-paragraph") === true).textContent).toBe(CONTRACT_PARAGRAPH);
    expect(screen.getByText(USAGE_CONFIRM_LINE)).toBeInTheDocument();
    await waitFor(() => expect(usageDataStatus).toHaveBeenCalledTimes(1));
    // Showing the box writes nothing.
    expect(usageDataConsent).not.toHaveBeenCalled();
    expect(screen.getByLabelText("answer")).toHaveTextContent("undefined");
  });

  it("can be unticked, and saves only when the flow confirms", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status() });
    vi.mocked(usageDataConsent).mockResolvedValue({ value: status({ share_usage_data: false }) });
    render(<Controlled />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Help improve these tools" }));
    expect(screen.getByRole("checkbox", { name: "Help improve these tools" })).not.toBeChecked();
    expect(usageDataConsent).not.toHaveBeenCalled();
    await confirmUsageConsent(false);
    expect(usageDataConsent).toHaveBeenCalledWith(false);
    await confirmUsageConsent(undefined);
    expect(usageDataConsent).toHaveBeenLastCalledWith(true);
  });

  it("shows an earlier answer from this computer", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: false }) });
    render(<Controlled />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Help improve these tools" })).not.toBeChecked());
    expect(usageDataConsent).not.toHaveBeenCalled();
  });
});

describe("the setting in Manage", () => {
  it("turns reports off with the switch", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: true, install_id: "1a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d", sent: 3 }) });
    vi.mocked(usageDataConsent).mockResolvedValue({ value: status({ share_usage_data: false, install_id: "1a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d" }) });
    render(<UsageDataSettings />);
    const toggle = await screen.findByRole("switch", { name: /Help improve these tools/ });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    fireEvent.click(toggle);
    await waitFor(() => expect(usageDataConsent).toHaveBeenCalledWith(false));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByRole("status")).toHaveTextContent("Reports are off.");
  });

  it("lists what was sent and resets the id", async () => {
    vi.mocked(usageDataStatus).mockResolvedValue({ value: status({ share_usage_data: true, install_id: "1a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d", sent: 1 }) });
    vi.mocked(usageDataSent).mockResolvedValue({ value: "{\"record\":{\"client\":\"setup\"},\"sent\":\"2026-12-19\"}\n" });
    vi.mocked(usageDataReset).mockResolvedValue({ value: { old_deleted: true, install_id: "0b6f1d2e-3c4a-4b5c-8d6e-7f8091a2b3c4" } });
    render(<UsageDataSettings />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Show what was sent" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Show what was sent" }));
    expect(await screen.findByLabelText("Reports sent")).toHaveTextContent("\"client\":\"setup\"");
    fireEvent.click(screen.getByRole("button", { name: "Reset id" }));
    await waitFor(() => expect(usageDataReset).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent("You have a new id.");
  });
});

describe("the record of a setup run", () => {
  it("names the run and never records a removal", () => {
    expect(setupRunKind(undefined)).toBe("install");
    expect(setupRunKind("update")).toBe("update");
    expect(setupRunKind("repair")).toBe("repair");
    expect(setupRunKind("reinstall")).toBe("repair");
    expect(setupRunKind("remove")).toBeUndefined();
    recordSetupRun("remove", "worked", "codex", Date.now());
    expect(usageDataRecordSetupRun).not.toHaveBeenCalled();
    recordSetupRun(undefined, "worked", "claude_code", Date.now() - 4000);
    expect(usageDataRecordSetupRun).toHaveBeenCalledWith({ run: "install", outcome: "worked", primaryEnvironment: "claude_code", retries: 0, durationS: 4 });
  });
});

describe("the web edition", () => {
  it("shows no box and says who asks for the setting", async () => {
    const { UsageNote } = await import("../web/parts/ProjectChoices");
    render(<UsageNote />);
    expect(screen.getByRole("heading", { name: "Help improve these tools" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(/This page sends no usage reports/)).toHaveTextContent("The desktop app asks for this setting");
  });
});
