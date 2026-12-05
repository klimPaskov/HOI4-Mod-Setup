import { test, expect, type Page } from "@playwright/test";

// The Tripo route sub-step under the 3D toggle. The fixture build has no
// desktop bridge, so the Check button reports that instead of a result.
async function openWorkflows(page: Page, patch: string) {
  await page.addInitScript(`window.__HOI4_FIXTURE_PATCH__ = ${patch};`);
  await page.goto("/?screenshot=workflows", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
}

test("the Tripo MCP route is the default and shows each client's sign-in line", async ({ page }) => {
  await openWorkflows(page, `(f) => ({ meshSelected: true, primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: ["codex", "qoder"], tripoRoute: undefined })`);
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio", { name: /Tripo MCP \(recommended\)/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).not.toBeChecked();
  await expect(group.getByText("https://msapi.tripo3d.ai/mcp", { exact: true })).toBeVisible();
  const signIn = group.getByRole("list", { name: "Sign in to Tripo" });
  await expect(signIn.locator("li[data-client]")).toHaveCount(2);
  await expect(signIn.locator('li[data-client="claude_code"] > span').first()).toHaveText("Now sign in to Tripo: open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve, then press Check.");
  await expect(group).toContainText("The last screen shows these lines again with a Check button.");
  await expect(signIn.locator('li[data-client="codex"]')).toContainText("codex mcp login tripo");
  // The technical notes stay folded until the user opens Details.
  const claudeDetails = signIn.locator('li[data-client="claude_code"] details');
  await expect(claudeDetails.getByText("Personal Tripo accounts only. Team accounts are not supported yet.")).toBeHidden();
  await claudeDetails.locator("summary").click();
  await expect(claudeDetails.getByText("Personal Tripo accounts only. Team accounts are not supported yet.")).toBeVisible();
  await expect(claudeDetails).toContainText("Pending approval");
  await expect(group).toContainText("Check asks each client to list its MCP servers.");
  await expect(group.getByRole("list", { name: "Clients on the website route" })).toContainText("Qoder");
  await expect(group).toContainText("free only on the website");

  await group.getByRole("button", { name: "Check" }).click();
  await expect(group.getByRole("alert")).toHaveText("The Tripo check runs in the desktop app.");

  await group.getByRole("radio", { name: /Tripo website/ }).check();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group).toContainText("Setup writes no Tripo MCP entry");
  await expect(group.getByRole("list", { name: "Sign in to Tripo" })).toHaveCount(0);
});

test("a client that cannot use the Tripo MCP falls to the website route with the reason", async ({ page }) => {
  await openWorkflows(page, `(f) => ({ meshSelected: true, primaryCodingEnvironment: "aider", additionalCodingEnvironments: [] })`);
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group.getByRole("list", { name: "Clients on the website route" })).toContainText("has no remote MCP sign-in");
});
