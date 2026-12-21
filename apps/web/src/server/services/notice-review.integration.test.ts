// Admin review of failed lifecycle notices, against a real Postgres (Month 2 #445).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { actOnNotice, listNotices } from "./notice-review";

const PREFIX = `it_noticereview_${Date.now()}_`;
const EMAIL = `${PREFIX}player@gmail.com`;
let tournamentId = "";

async function clear() {
  const where = { tournament: { organizer: { username: { startsWith: PREFIX } } } };
  await prisma.lifecycleNotice.deleteMany({ where });
  await prisma.emailDelivery.deleteMany({ where: { recipient: { startsWith: PREFIX } } });
  await prisma.contractEvent.deleteMany({ where });
}
async function cleanup() {
  await clear();
  const organizer = { username: { startsWith: PREFIX } };
  await prisma.tournament.deleteMany({ where: { organizer } });
  await prisma.user.deleteMany({ where: organizer });
}
async function notice(data: Partial<Prisma.LifecycleNoticeUncheckedCreateInput>) {
  const id = `${PREFIX}${Math.random().toString(36).slice(2, 10)}`;
  const event = await prisma.contractEvent.create({
    data: { tournamentId, type: "REGISTERED", txHash: id, eventId: id, payload: {} },
  });
  return prisma.lifecycleNotice.create({
    data: {
      contractEventId: event.id,
      tournamentId,
      eventType: "REGISTERED",
      recipient: EMAIL,
      recipientRole: "PLAYER",
      ...data,
    },
  });
}
const failed = () => notice({ status: "FAILED", attempts: 5, lastErrorCode: "CONNECTION_FAILED" });
const mine = async (view: "failed" | "reviewed" | "sent" | "pending" | "skipped") =>
  (await listNotices({ view, page: 1, take: 100 })).items.filter(
    (item) => item.recipient === EMAIL,
  );

beforeAll(async () => {
  await cleanup();
  const organizer = await prisma.user.create({
    data: { username: `${PREFIX}host`, passwordHash: "x" },
  });
  tournamentId = (
    await prisma.tournament.create({
      data: {
        name: `${PREFIX}Cup`,
        gameTitle: "SF6",
        entryFee: 0n,
        distributionBps: [10_000],
        organizerId: organizer.id,
        organizerAddr: "GORG",
        refereeAddr: "GREF",
      },
    })
  ).id;
});
beforeEach(clear);
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("notice failure review (#445)", () => {
  it("lists only terminal failures, with the attempts and fixed error code", async () => {
    const row = await failed();
    await notice({ status: "PENDING", attempts: 2, lastErrorCode: "SEND_ERROR" });
    await notice({ status: "SENT" });
    expect(await mine("failed")).toEqual([
      expect.objectContaining({
        id: row.id,
        attempts: 5,
        lastErrorCode: "CONNECTION_FAILED",
        tournamentName: `${PREFIX}Cup`,
      }),
    ]);
  });

  it("moves a reviewed failure out of the open list and records who reviewed it", async () => {
    const { id } = await failed();
    expect(await actOnNotice(id, "review", "root_admin")).toBe(true);
    expect(await mine("failed")).toEqual([]);
    expect(await mine("reviewed")).toEqual([
      expect.objectContaining({ id, reviewedBy: "root_admin", reviewedAt: expect.any(Date) }),
    ]);
  });

  it("re-queues a failure for one new bounded round of attempts", async () => {
    const delivery = await prisma.emailDelivery.create({
      data: { kind: "NOTICE", recipient: EMAIL, status: "FAILED" },
    });
    const { id } = await notice({
      status: "FAILED",
      attempts: 5,
      lastErrorCode: "OUTCOME_UNKNOWN",
      emailDeliveryId: delivery.id,
    });
    expect(await actOnNotice(id, "retry", "root_admin")).toBe(true);
    expect(await prisma.lifecycleNotice.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "PENDING",
      attempts: 0,
      emailDeliveryId: null,
    });
  });

  it.each(["SENT", "PENDING", "SKIPPED"] as const)(
    "refuses to re-queue or review a %s notice",
    async (status) => {
      const { id } = await notice({ status });
      expect(await actOnNotice(id, "retry", "root_admin")).toBe(false);
      expect(await actOnNotice(id, "review", "root_admin")).toBe(false);
      expect((await prisma.lifecycleNotice.findUniqueOrThrow({ where: { id } })).status).toBe(
        status,
      );
    },
  );

  it("records an observed inbox receipt once, separately from acceptance", async () => {
    const delivery = await prisma.emailDelivery.create({
      data: { kind: "NOTICE", recipient: EMAIL, status: "ACCEPTED", acceptedAt: new Date() },
    });
    const { id } = await notice({ status: "SENT", emailDeliveryId: delivery.id });
    expect((await mine("sent"))[0]).toMatchObject({
      acceptedAt: expect.any(Date),
      receivedAt: null,
    });
    expect(await actOnNotice(id, "received", "root_admin")).toBe(true);
    expect((await mine("sent"))[0]!.receivedAt).toBeInstanceOf(Date);
    expect(await actOnNotice(id, "received", "root_admin")).toBe(false);
  });
});
