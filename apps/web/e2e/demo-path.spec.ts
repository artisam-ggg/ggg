/**
 * P6.2 (#83), extended for Month 2 (#448) — the whole journey on Testnet:
 * create a Listed 60/30/10 tournament → find it in discovery → verify email →
 * join ×3 → settle → payouts → owner-only reports.
 *
 * Every wallet action is a real Testnet transaction, signed with Friendbot
 * keypairs through the wallet stub (`asWallet`). The outgoing email is the one
 * part that is replaced (see fixtures/tournament.ts), so this is regression
 * evidence and not proof that an inbox received a message.
 *
 *   APP_URL=<testnet-app-url> pnpm --filter web exec playwright test e2e/demo-path.spec.ts
 *
 * Prereqs: a running app and subscriber, and their DATABASE_URL and CSRF_SECRET.
 */
import { test, expect, keypairs } from "./fixtures/wallet";
import { registerAndLogin } from "./fixtures/auth";
import { createListedTournament, joinAs } from "./fixtures/tournament";
import { axeViolations } from "../e2e-a11y/checks";

const RUN = Date.now();
const PASSWORD = "Password123!";
const NAME = `E2E Demo Cup ${RUN}`;
const GAME = "Verification Arena";
const SHOT = "test-results/demo";

test("Month 2 journey: listed 60/30/10 event, discovery, verified joins, payouts, reports", async ({
  page,
  context,
  browser,
  asWallet,
}) => {
  await registerAndLogin(context, `e2e-org-${RUN}`, PASSWORD);

  // ── 1. Create and deploy. ──────────────────────────────────────────────────
  await asWallet("organizer");
  const path = await createListedTournament(page, {
    name: NAME,
    game: GAME,
    entryFee: "1",
    referee: keypairs.referee!.public,
    hostName: "E2E Host",
  });
  await page.goto(path);
  const contract = await page.getByTestId("explorer-link").first().getAttribute("href");
  console.log(`[demo-path] contract: ${contract}`);

  // ── 2. An anonymous visitor finds it with search and filters. ──────────────
  const visitor = await browser.newContext();
  const publicPage = await visitor.newPage();
  await expect(async () => {
    await publicPage.goto(`/discover?search=${RUN}&asset=XLM&feeMin=1&feeMax=1`);
    await expect(publicPage.getByRole("link", { name: NAME })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await expect(publicPage.getByText("E2E Host", { exact: true }).last()).toBeVisible();
  await publicPage.goto(`/discover?search=${RUN}&free=1`);
  await expect(publicPage.getByRole("link", { name: NAME })).toHaveCount(0);

  // ── 3. Three verified joins. The first also checks every join step with axe. ─
  for (const [index, role] of (["player1", "player2", "player3"] as const).entries()) {
    await asWallet(role);
    await joinAs(
      page,
      path,
      { address: keypairs[role]!.public, name: `E2E Player ${index + 1}` },
      async (step) => {
        if (index > 0) return;
        expect.soft(await axeViolations(page), `join step: ${step}`).toEqual([]);
        await page.screenshot({ path: `${SHOT}-join-${step}.png` });
      },
    );
    const receipt = page.getByRole("link", { name: "View transaction receipt" }).first();
    if (await receipt.isVisible())
      console.log(`[demo-path] join ${index + 1}: ${await receipt.getAttribute("href")}`);
  }
  await expect(async () => {
    await page.goto(path);
    await expect(page.getByTestId("participant-row")).toHaveCount(3, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });

  // ── 4. The referee settles. ────────────────────────────────────────────────
  await asWallet("referee");
  await page.goto(`${path}/settle`);
  expect.soft(await axeViolations(page), "settlement console").toEqual([]);
  for (const rank of ["1st", "2nd", "3rd"])
    await page
      .getByRole("button", { name: new RegExp(`^Assign ${rank}`) })
      .and(page.locator(":enabled"))
      .first()
      .click();
  await page.getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByRole("button", { name: "Finalize Payouts" }).click();
  await page.getByRole("button", { name: "Sign reviewed payouts" }).click();

  // ── 5. Payouts match the 60/30/10 review: 3 XLM → 1.8 / 0.9 / 0.3. ─────────
  await page.waitForURL((url) => url.pathname === path, { timeout: 120_000 });
  await expect(async () => {
    await page.goto(path);
    await expect(page.getByTestId("payout-row")).toHaveCount(3, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  for (const [index, amount] of ["1.8", "0.9", "0.3"].entries())
    await expect(page.getByTestId("payout-row").nth(index)).toContainText(amount);
  const links = await page
    .getByTestId("payout-row")
    .getByTestId("explorer-link")
    .evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).href));
  for (const href of new Set(links)) console.log(`[demo-path] settlement: ${href}`);
  await page.screenshot({ path: `${SHOT}-finished.png`, fullPage: true });

  // ── 6. Reports: owner only, both formats. Finished events leave discovery. ──
  const report = (format: string) => `/api${path}/report?format=${format}`;
  for (const [format, magic] of [
    ["pdf", "%PDF"],
    ["xlsx", "PK"],
  ] as const) {
    const own = await context.request.get(report(format));
    expect(own.status()).toBe(200);
    expect((await own.body()).subarray(0, magic.length).toString()).toBe(magic);
    expect((await visitor.request.get(report(format))).status()).toBe(401);
  }
  await registerAndLogin(visitor, `e2e-other-${RUN}`, PASSWORD);
  expect((await visitor.request.get(report("pdf"))).status()).toBe(403);
  await publicPage.goto(`/discover?search=${RUN}`);
  await expect(publicPage.getByRole("link", { name: NAME })).toHaveCount(0);
  await visitor.close();
});
