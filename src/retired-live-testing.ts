// The live testing option that earlier releases offered and this one retired.
// Project states, plans and locks written by those releases still name it, so
// the tests that open them need the identifier. Nothing else reads this file.
export const RETIRED_LIVE_PROVIDER = "clausewitz_mcp";

/** The keys an earlier release wrote next to a live testing provider. */
export const RETIRED_LIVE_KEYS = { linux_ready: true, wsl_distribution: "Ubuntu", ssh_host: "" };
