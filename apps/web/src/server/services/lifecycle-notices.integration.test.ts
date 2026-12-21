// Month 2 #438: lifecycle notice queue against a real Postgres.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { EventType } from "@/generated/prisma/client";
import { enqueueLifecycleNotices } from "./lifecycle-notices";

const PREFIX = "it_notice_";
const unique = () => `${PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const PLAYER_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const PLAYER_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

async function fixture(verified = true) {
  const organizer = await prisma.user.create({
    data: {
      username: unique(),
      passwordHash: "x",
      email: `${unique()}@Example.com`,
      emailVerifiedAt: verified ? new Date() : null,
    },
  });
  const tournament = await prisma.tournament.create({
    data: {
      name: unique(),
      gameTitle: "SF6",
      entryFee: 10_000_000n,
      distributionBps: [6_000, 3_000, 1_000],
      organizerId: organizer.id,
      organizerAddr: "GORG",
      refereeAddr: "GREF",
      status: "ACTIVE",
    },
  });
  await prisma.participant.createMany({
    data: [
      {
        tournamentId: tournament.id,
        playerAddr: PLAYER_A,
        email: "a@example.com",
        emailVerifiedAt: new Date(),
      },
      { tournamentId: tournament.id, playerAddr: PLAYER_B, email: null },
    ],
  });
  return { organizer, tournament };
}

async function confirmedEvent(tournamentId: string, type: EventType) {
  return prisma.contractEvent.create({
    data: {
      tournamentId,
      type,
      txHash: unique(),
      eventId: unique(),
      payload: {},
    },
  });
}

async function cleanup() {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: PREFIX } },
    select: { id: true },
  });
  const tournaments = await prisma.tournament.findMany({
    where: { organizerId: { in: users.map((u) => u.id) } },
    select: { id: true },
  });
  const ids = tournaments.map((t) => t.id);
  await prisma.lifecycleNotice.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.contractEvent.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.participant.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.tournament.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
}

describe("lifecycle notice queue (integration)", () => {
  beforeAll(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("creates PENDING notices for a confirmed event, keyed by (event, recipient)", async () => {
    const { organizer, tournament } = await fixture();
    const event = await confirmedEvent(tournament.id, "CANCELLED");
    const created = await enqueueLifecycleNotices(prisma, {
      tournamentId: tournament.id,
      contractEventId: event.id,
      type: "CANCELLED",
      data: {},
    });
    expect(created).toBe(2);
    const rows = await prisma.lifecycleNotice.findMany({
      where: { contractEventId: event.id },
      orderBy: { recipientRole: "asc" },
    });
    expect(rows.map((r) => [r.recipient, r.recipientRole, r.status, r.eventType])).toEqual([
      [organizer.email!.toLowerCase(), "ORGANIZER", "PENDING", "CANCELLED"],
      ["a@example.com", "PLAYER", "PENDING", "CANCELLED"],
    ]);
    expect(rows.every((r) => r.emailDeliveryId === null)).toBe(true);
  });

  it("emails only the player about a join, never the organizer", async () => {
    const { tournament } = await fixture();
    const event = await confirmedEvent(tournament.id, "REGISTERED");
    await enqueueLifecycleNotices(prisma, {
      tournamentId: tournament.id,
      contractEventId: event.id,
      type: "REGISTERED",
      data: { player: PLAYER_A },
    });
    const rows = await prisma.lifecycleNotice.findMany({ where: { contractEventId: event.id } });
    expect(rows.map((r) => [r.recipient, r.recipientRole])).toEqual([["a@example.com", "PLAYER"]]);
  });

  it("is idempotent: a replay adds no rows and the unique key rejects a duplicate", async () => {
    const { tournament } = await fixture();
    const event = await confirmedEvent(tournament.id, "FINALIZED");
    const input = {
      tournamentId: tournament.id,
      contractEventId: event.id,
      type: "FINALIZED" as const,
      data: { winners: [PLAYER_A, PLAYER_B] },
    };
    expect(await enqueueLifecycleNotices(prisma, input)).toBe(2);
    expect(await enqueueLifecycleNotices(prisma, input)).toBe(0);
    await expect(
      prisma.lifecycleNotice.create({
        data: {
          contractEventId: event.id,
          tournamentId: tournament.id,
          eventType: "FINALIZED",
          recipient: "a@example.com",
          recipientRole: "PLAYER",
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(await prisma.lifecycleNotice.count({ where: { contractEventId: event.id } })).toBe(2);
  });

  it("has no notices without a confirmed event, and skips an unverified organizer", async () => {
    const { tournament } = await fixture(false);
    expect(await prisma.lifecycleNotice.count({ where: { tournamentId: tournament.id } })).toBe(0);
    const event = await confirmedEvent(tournament.id, "PRIZE_FUNDED");
    await enqueueLifecycleNotices(prisma, {
      tournamentId: tournament.id,
      contractEventId: event.id,
      type: "PRIZE_FUNDED",
      data: {},
    });
    expect(await prisma.lifecycleNotice.count({ where: { tournamentId: tournament.id } })).toBe(0);
  });

  it("never queues a notice for a participant whose email was not verified (#444)", async () => {
    const { organizer, tournament } = await fixture();
    await prisma.participant.updateMany({
      where: { tournamentId: tournament.id, playerAddr: PLAYER_B },
      data: { email: "unverified@example.com", emailVerifiedAt: null },
    });
    for (const [type, data] of [
      ["REGISTERED", { player: PLAYER_B }],
      ["FINALIZED", { winners: [PLAYER_B] }],
      ["CANCELLED", {}],
      ["REFUND_CLAIMED", { player: PLAYER_B }],
    ] as const) {
      const event = await confirmedEvent(tournament.id, type);
      await enqueueLifecycleNotices(prisma, {
        tournamentId: tournament.id,
        contractEventId: event.id,
        type,
        data,
      });
    }
    const recipients = await prisma.lifecycleNotice.findMany({
      where: { tournamentId: tournament.id },
      select: { recipient: true },
    });
    expect(new Set(recipients.map((r) => r.recipient))).toEqual(
      new Set([organizer.email!.toLowerCase(), "a@example.com"]),
    );
  });

  it("tells every verified participant the confirmed results, not only winners (#444)", async () => {
    const { tournament } = await fixture();
    await prisma.participant.updateMany({
      where: { tournamentId: tournament.id, playerAddr: PLAYER_B },
      data: { email: "b@example.com", emailVerifiedAt: new Date() },
    });
    const event = await confirmedEvent(tournament.id, "FINALIZED");
    await enqueueLifecycleNotices(prisma, {
      tournamentId: tournament.id,
      contractEventId: event.id,
      type: "FINALIZED",
      data: { winners: [PLAYER_A] },
    });
    const players = await prisma.lifecycleNotice.findMany({
      where: { contractEventId: event.id, recipientRole: "PLAYER" },
      orderBy: { recipient: "asc" },
    });
    expect(players.map((p) => p.recipient)).toEqual(["a@example.com", "b@example.com"]);
  });

  it("rolls notices back with their confirmed event in one transaction", async () => {
    const { tournament } = await fixture();
    const txHash = unique();
    await expect(
      prisma.$transaction(async (tx) => {
        const event = await tx.contractEvent.create({
          data: {
            tournamentId: tournament.id,
            type: "REGISTERED",
            txHash,
            eventId: txHash,
            payload: {},
          },
        });
        await enqueueLifecycleNotices(tx, {
          tournamentId: tournament.id,
          contractEventId: event.id,
          type: "REGISTERED",
          data: { player: PLAYER_A },
        });
        throw new Error("reconcile failed later in the transaction");
      }),
    ).rejects.toThrow("reconcile failed");
    expect(await prisma.contractEvent.count({ where: { txHash } })).toBe(0);
    expect(await prisma.lifecycleNotice.count({ where: { tournamentId: tournament.id } })).toBe(0);
  });
});
