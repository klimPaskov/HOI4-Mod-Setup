import { describe, expect, it } from "vitest";
import { wizardKeyAction } from "./wizard-keys";

const key = (init: Partial<Parameters<typeof wizardKeyAction>[0]>) => ({ key: "", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: document.body, ...init });

describe("wizard shortcuts", () => {
  it("reads Alt+Left and Alt+Right on Windows and Linux, Cmd+[ and Cmd+] on a Mac", () => {
    expect(wizardKeyAction(key({ key: "ArrowLeft", altKey: true }), false)).toBe("back");
    expect(wizardKeyAction(key({ key: "ArrowRight", altKey: true }), false)).toBe("forward");
    expect(wizardKeyAction(key({ key: "ArrowLeft", altKey: true, shiftKey: true }), false)).toBeNull();
    expect(wizardKeyAction(key({ key: "[", metaKey: true }), true)).toBe("back");
    expect(wizardKeyAction(key({ key: "]", metaKey: true }), true)).toBe("forward");
    // Option+Left moves by word in a Mac text field.
    expect(wizardKeyAction(key({ key: "ArrowLeft", altKey: true }), true)).toBeNull();
  });

  it("continues with Enter only where Enter has no meaning of its own", () => {
    const field = document.createElement("input");
    const box = document.createElement("input");
    box.type = "checkbox";
    const area = document.createElement("textarea");
    const button = document.createElement("button");
    const form = document.createElement("form");
    const inForm = document.createElement("input");
    form.append(inForm);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const inDialog = document.createElement("input");
    dialog.append(inDialog);
    document.body.append(field, box, area, button, form, dialog);
    expect(wizardKeyAction(key({ key: "Enter" }), false)).toBe("continue");
    expect(wizardKeyAction(key({ key: "Enter", target: field }), false)).toBe("continue");
    for (const target of [box, area, button, inForm, inDialog]) expect(wizardKeyAction(key({ key: "Enter", target }), false)).toBeNull();
    expect(wizardKeyAction(key({ key: "Enter", shiftKey: true }), false)).toBeNull();
    expect(wizardKeyAction(key({ key: "Enter", repeat: true }), false)).toBeNull();
    expect(wizardKeyAction(key({ key: "Enter", isComposing: true }), false)).toBeNull();
    document.body.replaceChildren();
  });
});
