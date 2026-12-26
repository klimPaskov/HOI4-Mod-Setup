// Tests reach the setup the way a person does: the app opens on Home, and New
// mod or Import a mod opens the Project step's first page.

import { fireEvent, screen } from "@testing-library/react";

const BUTTON = { new: "New mod", existing: "Import a mod" } as const;

/** Picks New mod or Import a mod on Home, going Home first from a later screen. */
export function chooseOnHome(mode: "new" | "existing") {
  if (!screen.queryByRole("button", { name: BUTTON[mode] })) fireEvent.click(screen.getByRole("button", { name: "Home" }));
  fireEvent.click(screen.getByRole("button", { name: BUTTON[mode] }));
}

/** From a fresh start on Home to the Project step's first page. A test that starts on a later screen stays there. */
export function openProjectStep() {
  const button = screen.queryByRole("button", { name: BUTTON.new });
  if (button) fireEvent.click(button);
}
