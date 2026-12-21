import { test, expect, type Page } from "@playwright/test";
import { accountScenes, openAccount, stubAccountServer } from "../capture/account-scenes";

// Checks from the 1.0.0 960x640 candidate review: the ChaosX chat panel and
// bubble, narrow account/conflict/identity/install layouts, and the grid
// polish on coding clients and image-generation.

const windowsAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const INSTALLING = `(f) => { const ids = ["preflight","repository source resolution","selective download","checksum verification","dry-run review","backup","staging","validation","apply","post-install checks","readiness report","rollback record"]; return { screen: "install", installProgress: 0, transaction: { schema_version: "1.0.0", transaction_id: "t1", transaction_kind: "installation", project_id: "atlantis_rising", project_root: f.identity.projectRoot, state: "applying", created_at: new Date(Date.now() - 90000).toISOString(), updated_at: new Date().toISOString(), last_checkpoint: "apply", stages: ids.map((id, i) => ({ id, status: i < 8 ? "complete" : i === 8 ? "active" : "pending" })), operations: [], recovery: { resume_allowed: true, rollback_allowed: false, discard_staging_allowed: true, project_apply_started: true, recommended_action: "resume" } } }; }`;
const CONFLICTS = `(f) => ({ screen: "conflict", plan: { ...f.plan, conflicts: [{ id: "c1", path: "CLAUDE.md", options: ["keep", "replace", "merge", "rename", "skip"], selected: null }] } })`;

async function openScene(page: Page, scene: string, patch?: string) {
  if (patch) await page.addInitScript(`window.__HOI4_FIXTURE_PATCH__ = ${patch};`);
  await page.goto(`/?screenshot=${scene}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
  await page.waitForTimeout(350);
}

test("ChaosX chat panel fits fully inside 960x640 and scrolls inside", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  const messages = Array.from({ length: 30 }, (_, index) => ({ role: index % 2 === 0 ? "user" : "assistant", text: `Message ${index + 1}`, at: new Date().toISOString() }));
  await page.route("https://api.hoi4factory.app/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (path === "/assistant/chats") return reply({ chats: [{ id: "c1", title: "Chat", updated_at: new Date().toISOString() }], limits: { day_left: 20, daily: 20 } });
    if (path === "/assistant/conversation") return reply({ messages, limits: { day_left: 20, daily: 20 } });
    return reply({ error: { code: "not_found" } }, 404);
  });
  await page.goto("/?screenshot=welcome", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
  const launcher = page.getByRole("button", { name: "Chat with ChaosX Bot" });
  await expect(launcher).toBeVisible();
  await launcher.click();
  await expect(page.locator(".cx-panel")).toBeVisible();
  await expect(page.locator(".cx-list .cx-me").first()).toBeVisible();
  const metrics = await page.evaluate(() => {
    const panel = document.querySelector(".cx-panel")!.getBoundingClientRect();
    const launch = document.querySelector(".cx-launch")!.getBoundingClientRect();
    const title = document.querySelector(".cx-title")!.getBoundingClientRect();
    const close = document.querySelector(".cx-close")!.getBoundingClientRect();
    const list = document.querySelector(".cx-list") as HTMLElement;
    return {
      viewport: { width: innerWidth, height: innerHeight },
      panel: { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom },
      launcher: { top: launch.top },
      title: { top: title.top, bottom: title.bottom },
      close: { top: close.top, right: close.right, bottom: close.bottom },
      list: { clientHeight: list.clientHeight, scrollHeight: list.scrollHeight, overflowY: getComputedStyle(list).overflowY },
    };
  });
  expect(metrics.panel.left).toBeGreaterThanOrEqual(0);
  expect(metrics.panel.right).toBeLessThanOrEqual(metrics.viewport.width);
  expect(metrics.panel.top).toBeGreaterThanOrEqual(0);
  expect(metrics.panel.bottom).toBeLessThanOrEqual(metrics.viewport.height);
  // The panel hangs above the launcher and leaves the header and close button inside it.
  expect(metrics.panel.bottom).toBeLessThanOrEqual(metrics.launcher.top - 8);
  expect(metrics.title.top).toBeGreaterThanOrEqual(metrics.panel.top);
  expect(metrics.close.top).toBeGreaterThanOrEqual(metrics.panel.top);
  expect(metrics.close.right).toBeLessThanOrEqual(metrics.panel.right);
  expect(metrics.close.bottom).toBeLessThanOrEqual(metrics.panel.bottom);
  // The conversation scrolls inside the panel.
  expect(metrics.list.overflowY).toBe("auto");
  expect(metrics.list.scrollHeight).toBeGreaterThan(metrics.list.clientHeight);
  expect(await page.locator(".cx-list").evaluate((element) => { element.scrollTop = 0; return element.scrollTop; })).toBe(0);
  await context.close();
});

for (const size of [{ width: 960, height: 640 }, { width: 1280, height: 820 }]) {
  test(`the ChaosX bubble does not overlap controls at ${size.width}x${size.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, reducedMotion: "reduce", userAgent: windowsAgent, baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    for (const scene of ["welcome", "ready", "components", "image-generation", "workflows"]) {
      await openScene(page, scene);
      const overlaps = await page.evaluate(() => {
        const launcher = document.querySelector(".cx-launch")!.getBoundingClientRect();
        const box = { left: launcher.left, right: launcher.right, top: launcher.top, bottom: launcher.bottom };
        const selector = "button, a, input, select, textarea, summary, .panel, .home-card, .component-row, .list-row, .radio-option, .image-backend-option, .coding-environment-option, .server-row, .toggle-row, .finding-row, .footer-bar";
        const found: string[] = [];
        for (const element of document.querySelectorAll(selector)) {
          if (element.closest(".cx-root")) continue;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (!rect.width || !rect.height || style.visibility === "hidden" || style.display === "none") continue;
          if (rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top) {
            found.push(`${element.tagName}.${String(element.className)} "${(element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}"`);
          }
        }
        return found;
      });
      expect(overlaps, `${scene} bubble overlaps`).toEqual([]);
    }
    await context.close();
  });
}

test("Account sign-in at 960x640 shows its fields, Sign in and links inside the dialog", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  await stubAccountServer(page, "signed-out");
  await page.goto("/?screenshot=description", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
  await openAccount(page, accountScenes.find((scene) => scene.id === "account-sign-in")!);
  const metrics = await page.evaluate(() => {
    const dialog = document.querySelector(".account-dialog") as HTMLElement;
    const box = dialog.getBoundingClientRect();
    const primary = dialog.querySelector('button[type="submit"]')!.getBoundingClientRect();
    const links = dialog.querySelector(".account-links")!.getBoundingClientRect();
    const controls = [...dialog.querySelectorAll<HTMLElement>(".text-input, .social-button")].map((element) => element.getBoundingClientRect());
    return {
      box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      clientWidth: dialog.clientWidth,
      scrollWidth: dialog.scrollWidth,
      scrollHeight: dialog.scrollHeight,
      clientHeight: dialog.clientHeight,
      primary: { top: primary.top, bottom: primary.bottom },
      links: { top: links.top, bottom: links.bottom },
      controls: controls.map((rect) => ({ left: rect.left, right: rect.right })),
    };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  for (const control of metrics.controls) {
    expect(control.left).toBeGreaterThanOrEqual(metrics.box.left);
    expect(control.right).toBeLessThanOrEqual(metrics.box.right);
  }
  expect(metrics.primary.top).toBeGreaterThanOrEqual(metrics.box.top);
  expect(metrics.primary.bottom).toBeLessThanOrEqual(metrics.box.bottom);
  expect(metrics.links.bottom).toBeLessThanOrEqual(metrics.box.bottom);
  // The card still scrolls for the rest, inside its own box.
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  await context.close();
});

for (const size of [{ width: 960, height: 640 }, { width: 1280, height: 820 }]) {
  test(`Install progress keeps the heading and panel top visible at ${size.width}x${size.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    await openScene(page, "dry-run", INSTALLING);
    expect(await page.evaluate(() => {
      const title = document.querySelector("#screen-title")!.getBoundingClientRect();
      const panel = document.querySelector(".install-panel")!.getBoundingClientRect();
      const timeline = document.querySelector(".timeline") as HTMLElement;
      const timelineBox = timeline.getBoundingClientRect();
      const active = document.querySelector(".timeline-row.active")!.getBoundingClientRect();
      const footer = document.querySelector(".footer-bar")!.getBoundingClientRect();
      const scroller = document.querySelector(".content-scroll") as HTMLElement;
      const checks = {
        titleInView: title.top >= 0 && title.bottom <= innerHeight,
        panelTopBelowTitle: panel.top >= title.bottom,
        panelInView: panel.top >= 0 && panel.bottom <= footer.top + 1,
        activeInTimeline: active.top >= timelineBox.top - 1 && active.bottom <= timelineBox.bottom + 1,
        activeAboveFooter: active.bottom <= footer.top + 1,
        timelineScrolls: timeline.scrollHeight > timeline.clientHeight,
        contentScrollerKeepsTop: scroller.scrollTop === 0,
      };
      return { ...checks, ok: Object.values(checks).every(Boolean) };
    })).toEqual({ titleInView: true, panelTopBelowTitle: true, panelInView: true, activeInTimeline: true, activeAboveFooter: true, timelineScrolls: true, contentScrollerKeepsTop: true, ok: true });
    await context.close();
  });
}

test("Conflicts use one readable diff column at 960 and three at 1280", async ({ browser }) => {
  const narrow = await browser.newContext({ viewport: { width: 960, height: 640 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await narrow.newPage();
  await openScene(page, "dry-run", CONFLICTS);
  const narrowPanes = await page.evaluate(() => [...document.querySelectorAll(".diff-pane")].map((element) => { const rect = element.getBoundingClientRect(); return { left: Math.round(rect.left), width: Math.round(rect.width), top: Math.round(rect.top) }; }));
  expect(new Set(narrowPanes.map((pane) => pane.left)).size).toBe(1);
  expect(narrowPanes[0].width).toBeGreaterThan(500);
  expect(new Set(narrowPanes.map((pane) => pane.top)).size).toBe(3);
  await narrow.close();
  const wide = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page2 = await wide.newPage();
  await openScene(page2, "dry-run", CONFLICTS);
  expect(new Set(await page2.evaluate(() => [...document.querySelectorAll(".diff-pane")].map((element) => Math.round(element.getBoundingClientRect().top)))).size).toBe(1);
  await wide.close();
});

test("Edit details fields use one column at 960 so none is squeezed", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  await openScene(page, "identity");
  await page.locator("details.identity-edit > summary").click();
  await expect(page.locator(".identity-edit .proposal-editor").first()).toBeVisible();
  const fields = await page.evaluate(() => [...document.querySelectorAll(".identity-edit .proposal-editor")].map((element) => { const rect = element.getBoundingClientRect(); return { left: Math.round(rect.left), width: Math.round(rect.width) }; }));
  expect(fields.length).toBeGreaterThan(4);
  expect(new Set(fields.map((field) => field.left)).size).toBe(1);
  expect(fields[0].width).toBeGreaterThan(450);
  for (const selector of [".identity-edit .two-column", ".identity-edit .form-grid", ".identity-edit .proposal-list"]) {
    expect(await page.locator(selector).first().evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length)).toBe(1);
  }
  await context.close();
});

for (const size of [{ width: 1280, height: 820 }, { width: 960, height: 640 }]) {
  test(`Coding clients and picture services fill their rows evenly at ${size.width}x${size.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: size, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    for (const [scene, selector] of [["environments", ".coding-environment-options"], ["image-generation", ".image-backend-grid"]] as const) {
      await openScene(page, scene);
      const rows = await page.evaluate((gridSelector) => {
        const grid = document.querySelector(gridSelector)!;
        const rects = [...grid.children].map((element) => { const rect = element.getBoundingClientRect(); return { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom) }; });
        const grouped: typeof rects[] = [];
        for (const rect of rects) {
          const row = grouped.find((group) => Math.abs(group[0].top - rect.top) <= 1);
          if (row) row.push(rect); else grouped.push([rect]);
        }
        return grouped.map((row) => ({ count: row.length, left: Math.min(...row.map((r) => r.left)), right: Math.max(...row.map((r) => r.right)), tops: row.map((r) => r.top) }));
      }, selector);
      expect(rows.map((row) => row.count)).toEqual(size.width === 1280 ? [3, 2] : [2, 2, 1]);
      // Every row spans the grid's full width and its cards share the same top.
      expect(new Set(rows.map((row) => row.left)).size).toBe(1);
      expect(new Set(rows.map((row) => row.right)).size).toBe(1);
      for (const row of rows) expect(new Set(row.tops).size).toBe(1);
    }
    await context.close();
  });
}

test("Workflows: a kit without the Tripo MCP route disables the MCP choice and selects the website", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  await openScene(page, "workflows");
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  const mcp = group.getByRole("radio", { name: /Tripo MCP/ });
  await expect(mcp).toBeDisabled();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group).toContainText("This version of the kit has only the website route.");
  expect(await mcp.locator("xpath=ancestor::label").first().evaluate((element) => ({ border: getComputedStyle(element).borderStyle, cursor: getComputedStyle(element).cursor }))).toEqual({ border: "dashed", cursor: "not-allowed" });
  await context.close();
});

test("MCP Integrations shows the selected server as one compact line", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce", userAgent: windowsAgent, baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  await openScene(page, "mcp");
  const row = page.locator(".mcp-review .server-row").first();
  await expect(row).toBeVisible();
  const metrics = await row.evaluate((element) => {
    const strong = element.querySelector("strong")!.getBoundingClientRect();
    const small = element.querySelector("small")!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return { height: box.height, strongCenter: strong.top + strong.height / 2, smallCenter: small.top + small.height / 2 };
  });
  expect(metrics.height).toBeLessThan(70);
  expect(Math.abs(metrics.strongCenter - metrics.smallCenter)).toBeLessThanOrEqual(3);
  await context.close();
});

test("Settings sections signed out say what they hold and show no fake controls", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce", baseURL: "http://127.0.0.1:1421" });
  const page = await context.newPage();
  await stubAccountServer(page, "signed-out");
  await page.goto("/?screenshot=description", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Image generation", exact: true }).click();
  await expect(dialog.locator(".setting-help").first()).toContainText("picture service, portraits and 3d models");
  await expect(dialog.locator("select, input")).toHaveCount(0);
  await dialog.getByRole("button", { name: "New mods", exact: true }).click();
  await expect(dialog.locator(".setting-help").first()).toContainText("git, components and workflows");
  await expect(dialog.locator("select, input")).toHaveCount(0);
  await context.close();
});
