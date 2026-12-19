import { test, expect, type Page } from "@playwright/test";
import { DOCUMENTATION_SCENARIOS } from "../../src/documentation-scenarios";

// Layout regression for every documented screen at the default window
// (1280x820) and the minimum window (960x640), at 100% and 150% scaling.
// These checks hold on every OS and font set, so CI on Linux and local runs on
// Windows or macOS agree without stored pixel baselines.
const sizes = [
  { width: 1280, height: 820, scale: 1 },
  { width: 960, height: 640, scale: 1 },
  { width: 960, height: 640, scale: 1.5 },
];

async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) faults.push("horizontal page overflow");
    // Footer actions must stay inside the window: they are the only way on.
    for (const button of document.querySelectorAll<HTMLElement>(".footer-bar button")) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      if (box.right > window.innerWidth + 1 || box.bottom > window.innerHeight + 1) faults.push(`footer button outside the window: ${button.textContent?.trim()}`);
      if (button.scrollWidth > button.clientWidth + 1) faults.push(`button label clipped: ${button.textContent?.trim()}`);
    }
    // Visible headings never clip their text horizontally.
    for (const heading of document.querySelectorAll<HTMLElement>("h1, h2, h3, .panel-title")) {
      if (heading.offsetParent === null) continue;
      if (heading.scrollWidth > heading.clientWidth + 1) faults.push(`heading clipped: ${heading.textContent?.trim()}`);
    }
    return faults;
  });
}

for (const size of sizes) {
  test.describe(`${size.width}x${size.height} at ${size.scale * 100}%`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale });
    for (const scenario of DOCUMENTATION_SCENARIOS) {
      test(`${scenario} keeps its layout`, async ({ page }) => {
        await page.goto(`/?screenshot=${scenario}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#screen-title")).toBeVisible();
        expect(await layoutFaults(page)).toEqual([]);
      });
    }
  });
}

test("a finished install offers no Back button", async ({ page }) => {
  await page.goto("/?screenshot=ready");
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
});

test("the description step ends with its content, not decorative chips", async ({ page }) => {
  await page.goto("/?screenshot=description");
  await expect(page.locator("#screen-title")).toBeVisible();
  await expect(page.getByText("Natural-language brief", { exact: true })).toHaveCount(0);
});

test("the change review uses body text and a green Ready", async ({ page }) => {
  await page.goto("/?screenshot=dry-run");
  const detail = page.locator(".change-row small").first();
  await expect(detail).toBeVisible();
  expect(await detail.evaluate((element) => getComputedStyle(element).fontFamily)).not.toMatch(/mono|consol|courier/i);
  await expect(page.locator(".change-row .status").filter({ hasText: "Ready" }).first()).toHaveClass(/status-pass/);
});

test("scrollbars follow the dark theme", async ({ page }) => {
  await page.goto("/?screenshot=maintenance");
  await expect(page.locator("#screen-title")).toBeVisible();
  // scrollbar-color is inherited, so every scrolling panel uses the dark thumb.
  expect(await page.locator("#screen-title").evaluate((element) => getComputedStyle(element).scrollbarColor)).not.toBe("auto");
});
