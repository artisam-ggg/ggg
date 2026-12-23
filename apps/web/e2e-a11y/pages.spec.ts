import { expect, test } from "@playwright/test";
import { axeViolations, horizontalOverflow, keyboardProblems } from "./checks";
import { fixtureIds, PAGES, storageStateFor } from "./fixtures";

for (const item of PAGES) {
  test.describe(`${item.deliverable} ${item.name}`, () => {
    test.use({ storageState: storageStateFor(item.role) });

    test.beforeEach(async ({ page }) => {
      await page.goto(item.path(fixtureIds()));
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    });

    test("has no WCAG 2.2 A/AA violations, also with every panel open", async ({ page }) => {
      expect(await axeViolations(page)).toEqual([]);
      const panels = page.locator("details:not([open]) > summary");
      if ((await panels.count()) === 0) return;
      await page.evaluate(() => {
        for (const panel of document.querySelectorAll("details")) panel.open = true;
      });
      expect(await axeViolations(page)).toEqual([]);
    });

    test("does not scroll sideways", async ({ page }) => {
      await page.evaluate(() => {
        for (const panel of document.querySelectorAll("details")) panel.open = true;
      });
      expect(await horizontalOverflow(page)).toEqual([]);
    });

    test("works by keyboard with visible focus", async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === "mobile", "Covered at desktop width and at 320 px");
      expect(await keyboardProblems(page)).toEqual([]);
    });
  });
}

test("every page has its own title", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Titles do not depend on width");
  const ids = fixtureIds();
  const titles = new Map<string, string>();
  const problems: string[] = [];
  for (const role of ["anonymous", "organizer", "admin"] as const) {
    const context = await browser.newContext({ storageState: storageStateFor(role) });
    const page = await context.newPage();
    for (const item of PAGES.filter((entry) => entry.role === role)) {
      const path = item.path(ids);
      await page.goto(path, { waitUntil: "domcontentloaded" });
      const title = await page.title();
      const pathname = path.split(/[?#]/)[0]!;
      const other = titles.get(title);
      if (other && other !== pathname) problems.push(`"${title}" on ${other} and ${pathname}`);
      titles.set(title, pathname);
    }
    await context.close();
  }
  expect(problems).toEqual([]);
});
