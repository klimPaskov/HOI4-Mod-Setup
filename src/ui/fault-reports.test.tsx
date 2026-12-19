import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectFaultReportsStatus } from "../lib/tauri";
import { FaultReportsBox, FaultReportsSetting, REPORT_TOOL_FAULTS_SENTENCE } from "./fault-reports";
import { FaultReportsChoice } from "../web/parts/ProjectChoices";

vi.mock("../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../lib/tauri")>("../lib/tauri");
  return { ...actual, isTauriRuntime: () => true, projectFaultReportsStatus: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function ControlledBox() {
  const [checked, setChecked] = useState<boolean | undefined>();
  return <><FaultReportsBox checked={checked} onChange={setChecked} /><output aria-label="choice">{String(checked)}</output></>;
}

describe("Report tool faults", () => {
  it("is ticked by default in the setup flow and can be unticked", () => {
    render(<ControlledBox />);
    const box = screen.getByRole("checkbox", { name: "Report tool faults" });
    expect(box).toBeChecked();
    expect(screen.getByText(REPORT_TOOL_FAULTS_SENTENCE)).toBeInTheDocument();
    expect(REPORT_TOOL_FAULTS_SENTENCE).toContain("from your account, with no mod content");
    fireEvent.click(box);
    expect(box).not.toBeChecked();
    expect(screen.getByLabelText("choice")).toHaveTextContent("false");
  });

  it("shows the mod's current value in Manage and records a change for the next plan", async () => {
    vi.mocked(projectFaultReportsStatus).mockResolvedValue(false);
    const onChange = vi.fn();
    render(<FaultReportsSetting projectRoot="C:/mods/example" value={undefined} onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: /Report tool faults/ });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    expect(projectFaultReportsStatus).toHaveBeenCalledWith("C:/mods/example");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("says a changed value is saved with the applied change", async () => {
    vi.mocked(projectFaultReportsStatus).mockResolvedValue(true);
    render(<FaultReportsSetting projectRoot="C:/mods/example" value={false} onChange={vi.fn()} />);
    expect(await screen.findByRole("status")).toHaveTextContent("Saved in this mod when you apply this change.");
    expect(screen.getByRole("switch", { name: /Report tool faults/ })).toHaveAttribute("aria-checked", "false");
  });

  it("is offered in the web edition, ticked by default", () => {
    function Controlled() {
      const [checked, setChecked] = useState(true);
      return <FaultReportsChoice checked={checked} onChange={setChecked} />;
    }
    render(<Controlled />);
    const box = screen.getByRole("checkbox", { name: /Report tool faults/ });
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(box).not.toBeChecked();
  });
});
