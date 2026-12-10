import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PreviewGalleryAction } from "./App";
import { openPreviewGalleryResult, previewGalleryPageResult } from "./lib/tauri";

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, previewGalleryPageResult: vi.fn(), openPreviewGalleryResult: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.mocked(previewGalleryPageResult).mockReset();
  vi.mocked(openPreviewGalleryResult).mockReset();
});

describe("Open preview gallery", () => {
  it("is disabled with the hint while the agent has written no page", async () => {
    vi.mocked(previewGalleryPageResult).mockResolvedValue({ value: null });
    render(<PreviewGalleryAction projectRoot="C:/mods/example" />);
    await waitFor(() => expect(previewGalleryPageResult).toHaveBeenCalledWith("C:/mods/example"));
    expect(screen.getByRole("button", { name: /Open preview gallery/ })).toBeDisabled();
    expect(screen.getByText("Ask the agent for a preview or a prototype.")).toBeInTheDocument();
  });

  it("opens the gallery once a page exists, and looks again when the window gets the focus back", async () => {
    vi.mocked(previewGalleryPageResult).mockResolvedValue({ value: null });
    vi.mocked(openPreviewGalleryResult).mockResolvedValue({ value: null });
    render(<PreviewGalleryAction projectRoot="C:/mods/example" />);
    const button = screen.getByRole("button", { name: /Open preview gallery/ });
    await waitFor(() => expect(previewGalleryPageResult).toHaveBeenCalledTimes(1));
    expect(button).toBeDisabled();
    vi.mocked(previewGalleryPageResult).mockResolvedValue({ value: "prototypes.html" });
    fireEvent.focus(window);
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByText(/Previews, prototype pages and image batches/)).toBeInTheDocument();
    fireEvent.click(button);
    await waitFor(() => expect(openPreviewGalleryResult).toHaveBeenCalledWith("C:/mods/example"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows why the gallery did not open", async () => {
    vi.mocked(previewGalleryPageResult).mockResolvedValue({ value: "index.html" });
    vi.mocked(openPreviewGalleryResult).mockResolvedValue({ value: null, error: "No supported system-browser opener is available" });
    render(<PreviewGalleryAction projectRoot="C:/mods/example" />);
    const button = screen.getByRole("button", { name: /Open preview gallery/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("No supported system-browser opener is available");
  });
});
