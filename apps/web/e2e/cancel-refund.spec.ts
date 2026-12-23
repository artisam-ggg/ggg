/**
 * P6.3 (#84), updated for Month 2 (#448) — cancel → refund on Testnet: two
 * verified joins, the organizer cancels, one player claims the refund.
 *
 *   APP_URL=<testnet-app-url> pnpm --filter web exec playwright test e2e/cancel-refund.spec.ts
 *
 * Prereqs: identical to demo-path.spec.ts.
 */
import { test, expect, keypairs } from "./fixtures/wallet";
import { registerAndLogin } from "./fixtures/auth";
import { createListedTournament, joinAs } from "./fixtures/tournament";
import { axeViolations } from "../e2e-a11y/checks";

const RUN = Date.now();
const SHOT = "test-results/cancel";

test("cancel → refund: CANCELLED, one refund per player at the entry fee, one claimed", async ({
  page,
  context,
  asWallet,
}) => {
  await registerAndLogin(context, `e2e-cancel-${RUN}`, "Password123!");
  await asWallet("cancelOrganizer");
  const path = await createListedTournament(page, {
    name: `E2E Cancel Cup ${RUN}`,
    game: "Refund Arena",
    entryFee: "2",
    referee: keypairs.cancelReferee!.public,
    hostName: "E2E Host",
  });
  await page.goto(path);
  const contract = await page.getByTestId("explorer-link").first().getAttribute("href");
  console.log(`[cancel-refund] contract: ${contract}`);

  for (const [index, role] of (["cancelPlayer1", "cancelPlayer2"] as const).entries()) {
    await asWallet(role);
    await joinAs(page, path, { address: keypairs[role]!.public, name: `E2E Player ${index + 1}` });
  }
  await expect(async () => {
    await page.goto(path);
    await expect(page.getByTestId("participant-row")).toHaveCount(2, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });

  // ── The organizer cancels. Focus lands on the safe choice and can go back. ──
  await asWallet("cancelOrganizer");
  await page.goto(path);
  await page.getByTestId("cancel-button").click();
  await expect(page.getByRole("button", { name: "Go Back" })).toBeFocused();
  expect.soft(await axeViolations(page), "cancel confirmation").toEqual([]);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cancel-button")).toBeFocused();
  await page.getByTestId("cancel-button").click();
  await page.getByTestId("confirm-cancel").click();
  await expect(page.getByTestId("refund-row")).toHaveCount(2, { timeout: 120_000 });
  await expect(page.getByTestId("refund-row").first()).toContainText("2.0000000 XLM");

  // ── A player claims. Only the player's own wallet can. ─────────────────────
  await asWallet("cancelPlayer1");
  await page.goto(path);
  await page.getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByRole("button", { name: "Claim Refund" }).click();
  await expect(page.getByText(/Refund completed successfully/)).toBeVisible({ timeout: 120_000 });
  expect.soft(await axeViolations(page), "refund confirmed").toEqual([]);
  await page.screenshot({ path: `${SHOT}-refunded.png`, fullPage: true });
});
