import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { assertJoinIdentityAvailable, withJoinIdentityLock } from "./join-identity";

let ownerId: string;
let tournamentId: string;
const tournaments: string[] = [];

beforeAll(async () => {
  const owner = await prisma.user.create({
    data: { username: `identity_${randomUUID()}`, passwordHash: "test-only" },
  });
  ownerId = owner.id;
});

beforeEach(async () => {
  const tournament = await prisma.tournament.create({
    data: {
      name: "Identity test",
      gameTitle: "Game",
      organizerId: ownerId,
      organizerAddr: "ORGANIZER",
      refereeAddr: "REFEREE",
      entryFee: 0n,
      distributionBps: [10000],
    },
  });
  tournamentId = tournament.id;
  tournaments.push(tournamentId);
});

afterAll(async () => {
  await prisma.participant.deleteMany({ where: { tournamentId: { in: tournaments } } });
  await prisma.joinSubmission.deleteMany({ where: { tournamentId: { in: tournaments } } });
  await prisma.tournament.deleteMany({ where: { id: { in: tournaments } } });
  await prisma.user.delete({ where: { id: ownerId } });
  await prisma.$disconnect();
});

describe("per-tournament join identities", () => {
  it.each(["player@gmail.com", " PLAYER@GMAIL.COM ", "p.l.a.y.e.r+second@gmail.com"])(
    "rejects a second wallet using the same Gmail mailbox: %s",
    async (email) => {
      await prisma.participant.create({
        data: { tournamentId, playerAddr: "FIRST", email: "P.l.a.y.e.r+first@GMAIL.COM" },
      });
      await expect(
        assertJoinIdentityAvailable(prisma, tournamentId, "SECOND", email),
      ).rejects.toMatchObject({ status: 409, code: "EMAIL_ALREADY_JOINED" });
    },
  );

  it("rejects the same wallet with a different Gmail, and permits a new wallet and Gmail", async () => {
    await prisma.participant.create({
      data: { tournamentId, playerAddr: "FIRST", email: "first@gmail.com" },
    });
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "FIRST", "new@gmail.com"),
    ).rejects.toMatchObject({ code: "ALREADY_JOINED" });
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "SECOND", "new@gmail.com"),
    ).resolves.toBeUndefined();
    await expect(
      assertJoinIdentityAvailable(prisma, "different-tournament", "FIRST", "first@gmail.com"),
    ).resolves.toBeUndefined();
  });

  it("leaves abandoned preparations available and reserves only started submissions", async () => {
    const txHash = randomUUID();
    await prisma.joinSubmission.create({
      data: {
        txHash,
        tournamentId,
        playerAddr: "FIRST",
        email: "first@gmail.com",
        submittedAt: new Date(),
        emailVerifiedAt: new Date(),
      },
    });
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "SECOND", "first@gmail.com"),
    ).resolves.toBeUndefined();
    await prisma.joinSubmission.update({
      where: { txHash },
      data: { submissionStartedAt: new Date() },
    });
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "SECOND", "f.i.r.s.t+tag@gmail.com"),
    ).rejects.toMatchObject({ code: "EMAIL_ALREADY_JOINED" });
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "FIRST", "other@gmail.com"),
    ).rejects.toMatchObject({ code: "JOIN_PENDING" });
    // The exact signed transaction remains retryable after an uncertain RPC result.
    await expect(
      assertJoinIdentityAvailable(prisma, tournamentId, "FIRST", "first@gmail.com", txHash),
    ).resolves.toBeUndefined();
  });

  it("allows only one simultaneous reservation for the same Gmail", async () => {
    const reserve = (playerAddr: string, email: string) =>
      withJoinIdentityLock(tournamentId, async (tx) => {
        await assertJoinIdentityAvailable(tx, tournamentId, playerAddr, email);
        await tx.joinSubmission.create({
          data: {
            txHash: randomUUID(),
            tournamentId,
            playerAddr,
            email,
            submittedAt: new Date(),
            emailVerifiedAt: new Date(),
            submissionStartedAt: new Date(),
          },
        });
      });
    const results = await Promise.allSettled([
      reserve("FIRST", "same@gmail.com"),
      reserve("SECOND", "s.a.m.e+alias@gmail.com"),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected).toMatchObject({ reason: { code: "EMAIL_ALREADY_JOINED" } });
    expect(await prisma.joinSubmission.count({ where: { tournamentId } })).toBe(1);
  });
});
