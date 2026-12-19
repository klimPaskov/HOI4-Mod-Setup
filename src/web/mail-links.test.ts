import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetMailLink, readMailLink, takeMailLink } from "./mail-links";

afterEach(() => forgetMailLink());

describe("account mail links", () => {
  it("reads a reset or a verify token, decoded", () => {
    expect(readMailLink("?reset_token=ab-c_d%3D")).toEqual({ kind: "reset", token: "ab-c_d=" });
    expect(readMailLink("?verify_token=x1")).toEqual({ kind: "verify", token: "x1" });
    expect(readMailLink("?signin=1")).toEqual({ kind: "signin" });
    expect(readMailLink("?signin=0")).toBeNull();
    expect(readMailLink("?other=1")).toBeNull();
    expect(readMailLink("?reset_token=")).toBeNull();
  });

  it("takes the link once, removes the query and keeps the path", () => {
    const replaceState = vi.fn();
    const location = { search: "?reset_token=tok", pathname: "/setup/", hash: "" };
    expect(takeMailLink(location, { replaceState })).toEqual({ kind: "reset", token: "tok" });
    expect(replaceState).toHaveBeenCalledWith(null, "", "/setup/");
    // A second render reads the same link and does not touch the address again.
    expect(takeMailLink({ ...location, search: "" }, { replaceState })).toEqual({ kind: "reset", token: "tok" });
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it("leaves an address without a mail link alone", () => {
    const replaceState = vi.fn();
    expect(takeMailLink({ search: "", pathname: "/setup/", hash: "" }, { replaceState })).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
