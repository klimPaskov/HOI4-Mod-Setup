// The layout rules every captured state is held to, kept in one place.
// Read-only: the capture reports findings (layout-report.json) and does not
// change the app. Edit the lists below, not the audit function.

/** What counts as a card: a bordered surface that groups content. */
export const CARD_SELECTOR = [
  ".panel", ".choice-card", ".tutorial-card", ".video-card", ".client-card", ".image-provider-card",
  ".recovery-card", ".banner", ".callout", ".ready-banner", ".home-assistant-card",
].join(", ");

/** Section headings and eyebrow labels that sit in a row beside each other. */
export const HEADING_SELECTOR = ".section-label, .eyebrow, .panel-title, h2, h3";

/** Text blocks that must live inside a card when cards are around them. */
export const LOOSE_TEXT_SELECTOR = "p, .muted";
/** Parts of the page where plain text is the layout (not a card grid). */
export const LOOSE_TEXT_EXEMPT = ".screen-heading, .screen-banner, .footer-bar, .phase-rail, .web-title, .web-steps, .web-step-summary, .web-source-line, .web-source, header, nav";

/**
 * The type scale. Sizes and weights come from the tokens in styles.css
 * (--text-body 14px, --text-caption 12px) and its heading sizes. Colours are
 * every colour custom property on :root plus the neutral text colours below.
 */
export const ALLOWED_FONT_SIZES = [12, 14, 16, 20, 24, 32];
export const ALLOWED_FONT_WEIGHTS = [400, 600, 700];
export const EXTRA_ALLOWED_COLORS = ["#e8edf6", "#f0f4fc", "#ffffff", "#a9bdff", "#cfd8e6", "#dce5f5", "#b3bfd0", "#a9b6c9", "#8c9ab0"];

/** The scrolling content area of the desktop app and of the web edition. */
export const SCROLLER_SELECTOR = ".content-scroll, .main-viewport";

export interface LayoutConfig {
  scroller: string;
  card: string;
  heading: string;
  loose: string;
  looseExempt: string;
  sizes: number[];
  weights: number[];
  colors: string[];
}

export interface LayoutFinding {
  rule: "card-row" | "heading-row" | "text-style" | "loose-text";
  detail: string;
  sample?: string;
}

/** Runs inside the page. Everything it needs comes through `config`. */
export function auditLayout(config: LayoutConfig): LayoutFinding[] {
  const findings: LayoutFinding[] = [];
  const scroller = document.querySelector(config.scroller);
  const visible = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && (element.checkVisibility?.({ checkVisibilityCSS: true, contentVisibilityAuto: true }) ?? true) && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0;
  };
  const label = (element: Element) => `${element.tagName.toLowerCase()}${element.className && typeof element.className === "string" ? "." + element.className.trim().split(/\s+/).join(".") : ""}`;
  const textOf = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
  const firstTextLeft = (element: Element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getClientRects()[0];
      if (rect && rect.width > 0) return rect.left - element.getBoundingClientRect().left;
    }
    return undefined;
  };
  const sideBySide = (a: DOMRect, b: DOMRect) => a.right <= b.left + 1 || b.right <= a.left + 1;
  const rows = <T extends Element>(items: T[]): T[][] => {
    const groups: T[][] = [];
    for (const item of items) {
      const rect = item.getBoundingClientRect();
      const group = groups.find((members) => members.every((member) => {
        const other = member.getBoundingClientRect();
        return Math.abs(other.top - rect.top) <= 60 && sideBySide(other, rect);
      }));
      if (group) group.push(item); else groups.push([item]);
    }
    return groups.filter((group) => group.length > 1);
  };

  // (a) Cards in one row: top, height and first text line must agree.
  if (scroller) {
    const cards = [...scroller.querySelectorAll(config.card)].filter((card) => visible(card) && !card.parentElement?.closest(config.card));
    for (const row of rows(cards)) {
      const rects = row.map((card) => card.getBoundingClientRect());
      const lefts = row.map(firstTextLeft);
      const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
      const names = row.map((card) => `${label(card)} "${textOf(card)}"`).join(" | ");
      const top = spread(rects.map((rect) => rect.top));
      const height = spread(rects.map((rect) => rect.height));
      const known = lefts.filter((value): value is number => value !== undefined);
      const left = known.length > 1 ? spread(known) : 0;
      if (top > 1) findings.push({ rule: "card-row", detail: `tops differ by ${top.toFixed(1)}px`, sample: names });
      if (height > 1) findings.push({ rule: "card-row", detail: `heights differ by ${height.toFixed(1)}px`, sample: names });
      if (left > 1) findings.push({ rule: "card-row", detail: `first text line starts ${left.toFixed(1)}px apart inside the cards`, sample: names });
    }

    // (b) Headings and eyebrow labels in one row share a top.
    const headings = [...scroller.querySelectorAll(config.heading)].filter(visible);
    for (const row of rows(headings)) {
      const tops = row.map((heading) => heading.getBoundingClientRect().top);
      const diff = Math.max(...tops) - Math.min(...tops);
      if (diff > 1) findings.push({ rule: "heading-row", detail: `tops differ by ${diff.toFixed(1)}px`, sample: row.map((heading) => `"${textOf(heading)}"`).join(" | ") });
    }

    // (d) Loose text: a text block beside or between cards and not inside one.
    const isCard = (element: Element | null) => element?.matches(config.card) ?? false;
    const seen = new Set<Element>();
    for (const block of scroller.querySelectorAll(config.loose)) {
      if (!visible(block) || seen.has(block) || block.closest(config.card) || block.closest(config.looseExempt) || !textOf(block)) continue;
      seen.add(block);
      const parent = block.parentElement;
      const around = parent ? [...parent.children].some((child) => child !== block && (isCard(child) || child.querySelector(config.card))) : false;
      if (around) findings.push({ rule: "loose-text", detail: "a text block sits beside cards and is not inside one", sample: `${label(block)} "${textOf(block)}"` });
    }
  }

  // (c) Text styles outside the type scale.
  const rootStyle = getComputedStyle(document.documentElement);
  const swatch = document.createElement("span");
  document.body.appendChild(swatch);
  const normalise = (value: string) => { swatch.style.color = ""; swatch.style.color = value; return getComputedStyle(swatch).color; };
  const allowedColors = new Set(config.colors.map(normalise));
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule) || rule.selectorText !== ":root") continue;
      for (const name of rule.style) {
        const value = rootStyle.getPropertyValue(name).trim();
        if (name.startsWith("--") && /^(#|rgb|hsl)/i.test(value)) allowedColors.add(normalise(value));
      }
    }
  }
  const styles = new Map<string, { count: number; sample: string }>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || !node.textContent?.trim() || !visible(parent) || parent.closest("script, style, .visually-hidden")) continue;
    const style = getComputedStyle(parent);
    const size = Math.round(parseFloat(style.fontSize) * 10) / 10;
    // Hidden labels are not text a person reads: font-size 0, or a box no bigger than a pixel (visually hidden).
    const box = parent.getBoundingClientRect();
    if (size === 0 || box.width <= 1 || box.height <= 1) continue;
    const weight = Number(style.fontWeight);
    const bad: string[] = [];
    if (!config.sizes.includes(size)) bad.push(`${size}px`);
    if (!config.weights.includes(weight)) bad.push(`weight ${weight}`);
    if (!allowedColors.has(style.color)) bad.push(style.color);
    if (!bad.length) continue;
    const key = `${size}px / ${weight} / ${style.color}`;
    const entry = styles.get(key) ?? { count: 0, sample: node.textContent.trim().replace(/\s+/g, " ").slice(0, 40) };
    entry.count += 1;
    styles.set(key, entry);
  }
  swatch.remove();
  for (const [key, entry] of styles) findings.push({ rule: "text-style", detail: `${key} (${entry.count} text runs)`, sample: `"${entry.sample}"` });
  return findings;
}
