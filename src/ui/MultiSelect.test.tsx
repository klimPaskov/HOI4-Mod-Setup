import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MultiSelect, multiSelectSummary } from "./MultiSelect";

afterEach(cleanup);

const options = [{ id: "a", label: "Codex" }, { id: "b", label: "Cursor" }, { id: "c", label: "Qoder" }, { id: "d", label: "OpenCode" }];

function Host({ initial = null as string[] | null, onChange = vi.fn() }) {
  const [value, setValue] = useState(initial);
  return <><span id="lbl">Other clients</span><MultiSelect labelledBy="lbl" options={options} value={value} emptyText="Not chosen yet" noneText="None" onChange={(next) => { onChange(next); setValue(next); }} /></>;
}

describe("multi-select dropdown", () => {
  it("summarises the choice: names while short, a count when long, and the empty states", () => {
    expect(multiSelectSummary(options, null, "Not chosen yet")).toBe("Not chosen yet");
    expect(multiSelectSummary(options, [], "Not chosen yet", "None")).toBe("None");
    expect(multiSelectSummary(options, ["a", "b"], "x")).toBe("Codex, Cursor");
    expect(multiSelectSummary(options, ["a", "b", "c"], "x")).toBe("3 chosen");
    expect(multiSelectSummary([{ id: "x", label: "A very long client name here" }, { id: "y", label: "Another long name" }], ["x", "y"], "n")).toBe("2 chosen");
  });

  it("is a button that opens a multiselectable listbox with the ticks, named by its label", () => {
    render(<Host initial={["b"]} />);
    const button = screen.getByRole("button", { name: /Other clients/ });
    expect(button).toHaveAttribute("aria-haspopup", "listbox");
    expect(button).toHaveTextContent("Cursor");
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    const list = screen.getByRole("listbox", { name: "Other clients" });
    expect(list).toHaveAttribute("aria-multiselectable", "true");
    expect(list).toHaveFocus();
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("aria-selected"))).toEqual(["false", "true", "false", "false"]);
  });

  it("works from the keyboard: arrows move, Space and Enter toggle, Escape closes and focus returns", () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    const button = screen.getByRole("button", { name: /Other clients/ });
    button.focus();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    const list = screen.getByRole("listbox");
    const active = () => list.getAttribute("aria-activedescendant");
    expect(active()).toBe(screen.getAllByRole("option")[0].id);
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: " " });
    expect(onChange).toHaveBeenLastCalledWith(["b"]);
    fireEvent.keyDown(list, { key: "End" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(["b", "d"]);
    // The popup stays open while ticking, and the summary follows.
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(button).toHaveTextContent("Cursor, OpenCode");
    fireEvent.keyDown(list, { key: "Home" });
    fireEvent.keyDown(list, { key: "ArrowUp" });
    expect(active()).toBe(screen.getAllByRole("option")[0].id);
    fireEvent.keyDown(list, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("saves one change per tick and unticks again", () => {
    const onChange = vi.fn();
    render(<Host initial={["a"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Other clients/ }));
    fireEvent.click(screen.getByRole("option", { name: /Qoder/ }));
    fireEvent.click(screen.getByRole("option", { name: /Codex/ }));
    expect(onChange.mock.calls).toEqual([[["a", "c"]], [["c"]]]);
  });
});
