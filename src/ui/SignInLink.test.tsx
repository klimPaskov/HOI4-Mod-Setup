import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PendingSignInLink, SignInLink } from "./SignInLink";

afterEach(() => { cleanup(); vi.useRealTimers(); });

const LINK = "https://auth.openai.com/oauth/authorize?response_type=code&client_id=app_example&redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback&state=s";

describe("sign-in link fallback", () => {
  it("shows the whole link with Open and Copy link", async () => {
    const onOpen = vi.fn();
    const copyText = vi.fn(async () => undefined);
    render(<SignInLink url={LINK} site="ChatGPT" onOpen={onOpen} openLabel="Open the ChatGPT sign-in page" copyText={copyText} />);
    const group = screen.getByRole("group", { name: "ChatGPT sign-in link" });
    expect(group).toHaveTextContent(LINK);
    fireEvent.click(screen.getByRole("button", { name: "Open the ChatGPT sign-in page" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });
    expect(copyText).toHaveBeenCalledWith(LINK);
    expect(group).toHaveTextContent("Link copied.");
  });

  it("says how to copy by hand when the clipboard is blocked, and offers only Copy without an opener", async () => {
    render(<SignInLink url={LINK} site="OpenRouter" copyText={async () => { throw new Error("blocked"); }} />);
    expect(screen.queryByRole("button", { name: /Open/ })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });
    expect(screen.getByRole("group", { name: "OpenRouter sign-in link" })).toHaveTextContent("Select the link and copy it.");
  });

  it("reads a waiting sign-in's link until it exists and hides it when the sign-in ends", async () => {
    vi.useFakeTimers();
    const read = vi.fn<() => Promise<string | null>>().mockResolvedValueOnce(null).mockResolvedValue(LINK);
    const { rerender } = render(<PendingSignInLink pending site="OpenRouter" read={read} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("group")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.getByRole("group", { name: "OpenRouter sign-in link" })).toHaveTextContent(LINK);
    expect(read).toHaveBeenCalledTimes(2);
    rerender(<PendingSignInLink pending={false} site="OpenRouter" read={read} />);
    expect(screen.queryByRole("group")).toBeNull();
  });
});
