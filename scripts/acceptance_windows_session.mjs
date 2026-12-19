import { writeFile } from "node:fs/promises";
import { PRELUDE, WebDriverSession } from "./linux_webdriver.mjs";

// The Linux WebDriver session's element API over Playwright, for the Windows app driven through WebView2's CDP
// endpoint. Scenario code then runs unchanged on both platforms. Each script is installed once as a named page
// function by a CDP string evaluation (which the page's Content Security Policy does not govern) and called with
// element handles, so the page never needs eval or new Function.
export class PlaywrightSession extends WebDriverSession {
  constructor(page) {
    super(undefined, undefined);
    this.page = page;
    this.scripts = new Map();
  }

  async install(script) {
    let key = this.scripts.get(script);
    if (key) {
      const present = await this.page.evaluate(`!!(window.__e2eScripts && window.__e2eScripts[${JSON.stringify(key)}])`);
      if (present) return key;
    }
    key = key ?? `s${this.scripts.size}`;
    this.scripts.set(script, key);
    await this.page.evaluate(`(() => { ${PRELUDE}\nwindow.__e2eScripts = window.__e2eScripts || {}; window.__e2eScripts[${JSON.stringify(key)}] = function () { ${script}\n}; return true; })()`);
    return key;
  }

  async run(script, ...args) {
    const key = await this.install(script);
    const handle = await this.page.evaluateHandle(([name, values]) => window.__e2eScripts[name].apply(null, values), [key, args]);
    const element = handle.asElement();
    if (element) return element;
    const value = await handle.jsonValue();
    await handle.dispose();
    return value;
  }

  async nativeClick(element) {
    try { await element.click({ timeout: 10_000 }); } catch { await this.run("arguments[0].click();", element); }
  }

  async screenshot(path) {
    try { await writeFile(path, await this.page.screenshot()); return true; } catch { return false; }
  }

  driverReport() { return { url: this.page?.url() }; }
  async url() { return this.page.url(); }
  // The owner stops the app and closes the CDP connection.
  async close() {}
}
