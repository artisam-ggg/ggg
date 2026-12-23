import axe, { type AxeResults } from "axe-core";
import type { Page } from "@playwright/test";

/** WCAG 2.2 level A and AA rules. */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Runs axe on the page as shown and returns one readable line per failing element. */
export async function axeViolations(page: Page): Promise<string[]> {
  // evaluate(), not a script tag, so the page's own CSP stays in force.
  await page.evaluate(axe.source);
  const results = await page.evaluate(async (tags) => {
    const runner = (window as unknown as { axe: typeof import("axe-core") }).axe;
    return (await runner.run(document, {
      runOnly: { type: "tag", values: tags },
      resultTypes: ["violations"],
    })) as AxeResults;
  }, WCAG_TAGS);
  return results.violations.flatMap((violation) =>
    violation.nodes.map((node) => {
      const detail = [...node.any, ...node.all, ...node.none][0]?.message ?? violation.help;
      return `${violation.id} [${violation.impact}] ${node.target.join(" ")}: ${detail}`;
    }),
  );
}

/** Elements that make the page scroll sideways (WCAG 1.4.10). */
export async function horizontalOverflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    return [...document.body.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .slice(0, 8)
      .map((el) => {
        const right = Math.round(el.getBoundingClientRect().right);
        return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} ends at ${right}px of ${width}px`;
      });
  });
}

type FocusStop = { key: string; label: string; indicator: boolean; visible: boolean };

/**
 * Tabs through the whole page. Reports controls Tab never reaches (2.1.1),
 * focus with no visible indicator (2.4.7) and focus on hidden elements.
 */
export async function keyboardProblems(page: Page): Promise<string[]> {
  const expected = await page.evaluate(() => {
    const selector =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';
    const seenRadios = new Set<string>();
    let index = 0;
    const labels: Record<string, string> = {};
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (el.tabIndex < 0 || !el.checkVisibility({ visibilityProperty: true })) continue;
      // A radio group is one Tab stop; arrow keys move inside it.
      if (el instanceof HTMLInputElement && el.type === "radio") {
        if (seenRadios.has(el.name)) continue;
        const group = document.querySelectorAll<HTMLInputElement>(
          `input[type="radio"][name="${CSS.escape(el.name)}"]`,
        );
        seenRadios.add(el.name);
        for (const radio of group) radio.dataset.a11yStop = String(index);
      }
      el.dataset.a11yStop = String(index);
      // The unfocused look, for controls that show focus with a border or shadow.
      el.style.transition = "none";
      const rest = getComputedStyle(el);
      el.dataset.a11yRest = `${rest.borderColor}|${rest.boxShadow}|${rest.backgroundColor}`;
      labels[index] =
        `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}" ${el.id || el.getAttribute("name") || ""}`;
      index += 1;
    }
    return labels;
  });

  const reached = new Map<string, FocusStop>();
  const problems: string[] = [];
  const total = Object.keys(expected).length;
  // Date fields take several Tab presses each, so allow well over one per control.
  for (let press = 0; press < total * 4 + 20 && reached.size < total; press += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate((): FocusStop | null => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const outlined = (node: Element) => {
        const look = getComputedStyle(node);
        return look.outlineStyle !== "none" && parseFloat(look.outlineWidth) > 0;
      };
      // A card can draw the ring for the link inside it (focus-within).
      const card = el.closest('[class*="focus-within:outline"]');
      const ring = outlined(el) || (card !== null && outlined(card));
      // Never blur here: it would send a date field back to its first segment.
      const changed =
        el.dataset.a11yRest !== undefined &&
        el.dataset.a11yRest !== `${style.borderColor}|${style.boxShadow}|${style.backgroundColor}`;
      return {
        key: el.dataset.a11yStop ?? "",
        label: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}" ${el.id || el.getAttribute("name") || ""}`,
        indicator: ring || changed,
        visible: box.width > 0 && box.height > 0,
      };
    });
    if (!stop || !stop.key || reached.has(stop.key)) continue;
    reached.set(stop.key, stop);
    if (!stop.indicator) problems.push(`no visible focus: ${stop.label}`);
    if (!stop.visible) problems.push(`focus on a hidden element: ${stop.label}`);
  }
  for (const [key, label] of Object.entries(expected))
    if (!reached.has(key)) problems.push(`not reachable with Tab: ${label}`);
  return problems;
}
