import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test as setup } from "@playwright/test";
import { StrKey } from "@stellar/stellar-sdk";
import { registerAndLogin } from "../e2e/fixtures/auth";
import { prisma } from "../src/lib/db";
import { AUTH_DIR, FIXTURE_FILE, storageStateFor } from "./fixtures";

const USERNAME = `a11y-org-${Date.now()}`;
const PASSWORD = "Password123!";
const HOUR = 60 * 60 * 1000;

// Made-up but well-formed identifiers: nothing here exists on Testnet.
const wallet = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const contract = (n: number) => {
  const raw = Buffer.alloc(32, n);
  raw.writeUInt32BE(Date.now() % 0xffffffff, 0);
  return StrKey.encodeContract(raw);
};
const hash = (n: number) => n.toString(16).padStart(2, "0").repeat(32);

setup("seed synthetic tournaments and sign in", async ({ browser }) => {
  const host = new URL(process.env.DATABASE_URL ?? "").hostname;
  // The seed writes rows and removes only its own. Never point it at a real database.
  expect(["localhost", "127.0.0.1"], "DATABASE_URL must be a local throwaway database").toContain(
    host,
  );
  mkdirSync(AUTH_DIR, { recursive: true });

  const organizerContext = await browser.newContext();
  await registerAndLogin(organizerContext, USERNAME, PASSWORD);
  await organizerContext.storageState({ path: storageStateFor("organizer") as string });
  await organizerContext.close();
  const organizer = await prisma.user.findUniqueOrThrow({ where: { username: USERNAME } });

  const adminContext = await browser.newContext();
  const origin = process.env.APP_URL ?? "http://localhost:3100";
  const csrf = (await (await adminContext.request.get("/api/auth/csrf")).json()) as {
    csrfToken: string;
  };
  await adminContext.request.post("/api/auth/callback/credentials", {
    headers: { origin },
    form: {
      csrfToken: csrf.csrfToken,
      username: process.env.ADMIN_USERNAME ?? "",
      password: process.env.ADMIN_PASSWORD ?? "",
      callbackUrl: origin,
      json: "true",
    },
  });
  expect((await adminContext.request.get("/api/auth/me")).ok(), "admin sign-in").toBe(true);
  await adminContext.storageState({ path: storageStateFor("admin") as string });
  await adminContext.close();

  // Earlier runs would add pages of old rows to the public directory.
  const stale = await prisma.tournament.findMany({
    where: { organizer: { username: { startsWith: "a11y-org-" } } },
    select: { id: true },
  });
  const staleIds = { tournamentId: { in: stale.map((row) => row.id) } };
  await prisma.lifecycleNotice.deleteMany({ where: staleIds });
  await prisma.contractEvent.deleteMany({ where: staleIds });
  await prisma.payout.deleteMany({ where: staleIds });
  await prisma.participant.deleteMany({ where: staleIds });
  await prisma.tournament.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });

  const base = {
    organizerId: organizer.id,
    organizerAddr: wallet(1),
    refereeAddr: wallet(2),
    tokenAddr: contract(200),
    distributionBps: [6000, 3000, 1000],
    organizerPublicName: "Sample Esports",
    visibility: "LISTED" as const,
    deadlineConfirmedAt: new Date(),
  };
  const players = [10, 11, 12].map((n) => ({
    playerAddr: wallet(n),
    name: `Sample Player ${n - 9}`,
    email: `sample.player${n - 9}@gmail.com`,
    emailVerifiedAt: new Date(),
    contactNumber: "+63 900 000 0000",
    joinTxHash: hash(n),
  }));

  // Enough listed events for a second page at the default page size.
  let active = "";
  for (let n = 0; n < 24; n += 1) {
    const row = await prisma.tournament.create({
      data: {
        ...base,
        name: `Sample Cup ${n + 1}`,
        gameTitle: n % 2 ? "Tekken 8" : "Street Fighter 6",
        asset: n % 3 ? "XLM" : "USDC",
        entryFee: n % 4 ? 50_000_000n : 0n,
        maxParticipants: 16,
        status: "ACTIVE",
        contractId: contract(20 + n),
        deployTxHash: hash(20 + n),
        settlementDeadline: new Date(Date.now() + (n + 24) * HOUR),
        ...(n === 0 ? { participants: { create: players } } : {}),
      },
    });
    if (n === 0) active = row.id;
  }

  const finished = await prisma.tournament.create({
    data: {
      ...base,
      name: "Sample Finals",
      gameTitle: "Tekken 8",
      entryFee: 10_000_000n,
      status: "FINISHED",
      contractId: contract(60),
      deployTxHash: hash(60),
      settlementDeadline: new Date(Date.now() + 24 * HOUR),
      finalizedAt: new Date(),
      participants: { create: players },
      payouts: {
        create: [18_000_000n, 9_000_000n, 3_000_000n].map((amount, index) => ({
          rank: index + 1,
          playerAddr: players[index]!.playerAddr,
          amount,
          txHash: hash(61),
        })),
      },
    },
  });
  const event = await prisma.contractEvent.create({
    data: {
      tournamentId: finished.id,
      type: "FINALIZED",
      ledger: 1000,
      txHash: hash(61),
      eventId: `a11y-${finished.id}`,
      payload: {},
    },
  });
  await prisma.lifecycleNotice.create({
    data: {
      contractEventId: event.id,
      tournamentId: finished.id,
      eventType: "FINALIZED",
      recipient: players[0]!.email,
      recipientRole: "PLAYER",
      status: "FAILED",
      attempts: 5,
      lastErrorCode: "CONNECTION_FAILED",
    },
  });

  const cancelled = await prisma.tournament.create({
    data: {
      ...base,
      name: "Sample Cancelled Cup",
      gameTitle: "Street Fighter 6",
      entryFee: 20_000_000n,
      status: "CANCELLED",
      contractId: contract(70),
      deployTxHash: hash(70),
      settlementDeadline: new Date(Date.now() + 24 * HOUR),
      cancelledAt: new Date(),
      participants: { create: players.slice(0, 2) },
    },
  });

  writeFileSync(
    FIXTURE_FILE,
    JSON.stringify({ active, finished: finished.id, cancelled: cancelled.id }),
  );
  await prisma.$disconnect();
});
