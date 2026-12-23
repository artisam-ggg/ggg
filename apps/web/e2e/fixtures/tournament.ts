import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { joinVerificationContext } from "../../src/lib/validation/email-verification";

const CODE = "123456";

type NewTournament = {
  name: string;
  game: string;
  entryFee: string;
  referee: string;
  hostName: string;
};

/** Fills the create form (Listed, Standard 60/30/10) and deploys. Returns the public path. */
export async function createListedTournament(page: Page, input: NewTournament): Promise<string> {
  await page.goto("/tournaments/new");
  await page.getByLabel("Tournament Name").fill(input.name);
  await page.getByLabel("Game Title").fill(input.game);
  await page.getByRole("radio", { name: /^Listed/ }).check();
  await page.locator("#organizerPublicName").fill(input.hostName);
  await page.locator("#entryFee").fill(input.entryFee);
  await page.locator("#maxParticipants").fill("8");
  await page.locator("#refereeAddress").fill(input.referee);
  const deadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const local = new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60_000);
  await page.locator("#settlementDeadline").fill(local.toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Standard 60/30/10" }).click();
  await expect(page.getByTestId("payout-vector")).toContainText("6000, 3000, 1000");
  await page.getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByRole("button", { name: "Deploy Soroban Contract" }).click();
  await expect(page.getByRole("heading", { name: "Your escrow is live" })).toBeVisible({
    timeout: 120_000,
  });
  const link = page.getByRole("link", { name: "View public tournament" });
  return (await link.getAttribute("href"))!;
}

/**
 * Joins through the real UI. Only the outgoing email is replaced: the request
 * endpoint answers with a challenge stored here under a known code. The code is
 * then confirmed, consumed and bound to this wallet by the real server.
 * Needs the app's DATABASE_URL and CSRF_SECRET.
 */
export async function joinAs(
  page: Page,
  path: string,
  player: { address: string; name: string },
  onStep: (step: "details" | "wallet" | "verify" | "confirmed") => Promise<void> = async () => {},
): Promise<void> {
  const tournamentId = path.split("/").pop()!;
  const email = `ggg.e2e.${randomBytes(8).toString("hex")}@gmail.com`;
  await page.route("**/api/email-verification/request", async (route) => {
    const id = randomUUID();
    await prisma.emailVerification.create({
      data: {
        id,
        email,
        context: joinVerificationContext(tournamentId, player.address),
        codeHash: createHmac("sha256", process.env.CSRF_SECRET ?? "")
          .update(`${id}:${CODE}`)
          .digest("hex"),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await route.fulfill({ json: { ok: true, data: { challengeId: id, resendAfter: 30 } } });
  });

  await page.goto(path);
  await page.getByRole("button", { name: "Join Tournament" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Participant Name").fill(player.name);
  await dialog.getByLabel("Contact Number").fill("+63 900 000 0000");
  await dialog.getByLabel("Email Address").fill(email);
  await onStep("details");
  await dialog.getByRole("button", { name: "Continue to Wallet" }).click();
  await onStep("wallet");
  await dialog.getByRole("button", { name: "Connect Varial" }).click();
  await dialog.getByRole("button", { name: "Send verification code" }).click();
  await dialog.getByLabel("Verification code").fill(CODE);
  await onStep("verify");
  // Nothing may claim a confirmed entry before the ledger does.
  await expect(page.getByText("Registration confirmed")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Verify code" }).click();
  await expect(page.getByText("Registration confirmed")).toBeVisible({ timeout: 120_000 });
  await onStep("confirmed");
  await page.unroute("**/api/email-verification/request");
}
