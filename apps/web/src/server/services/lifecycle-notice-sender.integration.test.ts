// Lifecycle notice delivery against a real Postgres (Month 2 #443, #444, #445).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { applyEvent } from "../../../../subscriber/src/reconcile";
import { prisma as subscriberDb } from "../../../../subscriber/src/db";
import { prisma } from "@/lib/db";
import type { EventType } from "@/generated/prisma/client";
import { recordEmailReceipt } from "./email-delivery";
import { enqueueLifecycleNotices } from "./lifecycle-notices";
import {
  MAX_NOTICE_ATTEMPTS,
  sendDueLifecycleNotices,
  type NoticeMailer,
} from "./lifecycle-notice-sender";

const PREFIX = `it_noticesend_${Date.now()}_`;
const PLAYER_A = `G${"A".repeat(55)}`;
const PLAYER_B = `G${"B".repeat(55)}`;
const CONTROLLED = `${PREFIX}controlled@gmail.com`;
const OUTSIDER = `${PREFIX}outsider@gmail.com`;
const ORGANIZER = `${PREFIX}host@gmail.com`;
const HOUR = 3_600_000;
let tournamentId = "";
let organizerId = "";

async function clearEvents() {
  const where = { tournament: { organizer: { username: { startsWith: PREFIX } } } };
  await prisma.lifecycleNotice.deleteMany({ where });
  await prisma.emailDelivery.deleteMany({ where: { recipient: { startsWith: PREFIX } } });
  await prisma.payout.deleteMany({ where });
  await prisma.contractEvent.deleteMany({ where });
}

async function cleanup() {
  await clearEvents();
  const organizer = { username: { startsWith: PREFIX } };
  await prisma.participant.deleteMany({ where: { tournament: { organizer } } });
  await prisma.tournament.deleteMany({ where: { organizer } });
  await prisma.user.deleteMany({ where: organizer });
}

async function confirmed(type: EventType, data: Record<string, unknown>) {
  const id = `${PREFIX}${Math.random().toString(36).slice(2, 10)}`;
  const event = await prisma.contractEvent.create({
    data: { tournamentId, type, txHash: id, eventId: id, payload: data as object },
  });
  await enqueueLifecycleNotices(prisma, { tournamentId, contractEventId: event.id, type, data });
  return event;
}

const accepted = () =>
  vi.fn<NoticeMailer>(async ({ to }) => ({ accepted: [to], messageId: "<provider@test>" }));
const down = () =>
  vi.fn<NoticeMailer>(async () => {
    throw Object.assign(new Error("connect failed for sender@gmail.com"), { code: "ECONNECTION" });
  });

const send = (mailer: NoticeMailer, options: { now?: Date } = {}) =>
  sendDueLifecycleNotices({
    db: prisma,
    appUrl: "https://ggg.example",
    network: "testnet",
    mailer,
    ...(options.now ? { now: () => options.now! } : {}),
  });

/** The organizer starts unverified, so a test counts player notices unless it calls this. */
const verifyOrganizer = () =>
  prisma.user.update({ where: { id: organizerId }, data: { emailVerifiedAt: new Date() } });

const noticeFor = (recipient: string) =>
  prisma.lifecycleNotice.findFirstOrThrow({ where: { tournamentId, recipient } });

beforeAll(async () => {
  await cleanup();
  const organizer = await prisma.user.create({
    data: {
      username: `${PREFIX}host`,
      passwordHash: "x",
      email: ORGANIZER,
      emailVerifiedAt: new Date(),
    },
  });
  organizerId = organizer.id;
});

beforeEach(async () => {
  await clearEvents();
  await prisma.participant.deleteMany({ where: { tournament: { organizerId } } });
  await prisma.tournament.deleteMany({ where: { organizerId } });
  await prisma.user.update({
    where: { id: organizerId },
    data: { email: ORGANIZER, emailVerifiedAt: null },
  });
  tournamentId = (
    await prisma.tournament.create({
      data: {
        name: `${PREFIX}Cup`,
        gameTitle: "SF6",
        entryFee: 10_000_000n,
        distributionBps: [10_000],
        organizerId,
        organizerPublicName: "Night Owl Events",
        organizerAddr: "GORG",
        refereeAddr: "GREF",
        status: "ACTIVE",
      },
    })
  ).id;
  await prisma.participant.createMany({
    data: [
      { tournamentId, playerAddr: PLAYER_A, email: CONTROLLED, emailVerifiedAt: new Date() },
      { tournamentId, playerAddr: PLAYER_B, email: OUTSIDER, emailVerifiedAt: new Date() },
    ],
  });
});

afterAll(async () => {
  await cleanup();
  await Promise.all([prisma.$disconnect(), subscriberDb.$disconnect()]);
});

describe("who is emailed (#443, #444)", () => {
  it("emails every verified player and organizer and records provider acceptance", async () => {
    await verifyOrganizer();
    const event = await confirmed("REGISTERED", { player: PLAYER_A });
    await confirmed("REGISTERED", { player: PLAYER_B });
    await confirmed("PRIZE_FUNDED", {});
    const mailer = accepted();

    expect(await send(mailer)).toMatchObject({ sent: 3, retrying: 0, failed: 0 });
    expect(mailer.mock.calls.map(([{ to }]) => to).sort()).toEqual(
      [CONTROLLED, OUTSIDER, ORGANIZER].sort(),
    );
    const message = mailer.mock.calls.find(([{ to }]) => to === CONTROLLED)![0];
    expect(message.subject).toContain("Registration confirmed");
    expect(message.text).toContain(event.txHash!);

    const notice = await noticeFor(CONTROLLED);
    expect(notice).toMatchObject({ status: "SENT", attempts: 1, lastErrorCode: null });
    expect(
      await prisma.emailDelivery.findUniqueOrThrow({ where: { id: notice.emailDeliveryId! } }),
    ).toMatchObject({ kind: "NOTICE", status: "ACCEPTED", recipient: CONTROLLED });
  });

  it("never emails a player or organizer whose address is not verified", async () => {
    await prisma.participant.updateMany({
      where: { tournamentId, playerAddr: PLAYER_A },
      data: { emailVerifiedAt: null },
    });
    await confirmed("CANCELLED", {});
    const mailer = accepted();
    expect(await send(mailer)).toMatchObject({ sent: 1 });
    expect(mailer.mock.calls.map(([{ to }]) => to)).toEqual([OUTSIDER]);
  });

  it("sends each recipient their own email for every supported notice type", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    await confirmed("FINALIZED", { winners: [PLAYER_A], amounts: ["1"] });
    await confirmed("CANCELLED", {});
    await confirmed("REFUND_CLAIMED", { player: PLAYER_A, amount: "1" });
    const mailer = accepted();
    await send(mailer);

    const messages = mailer.mock.calls.map(([message]) => message);
    const subjects = (to: string) =>
      messages
        .filter((message) => message.to === to)
        .map((message) => message.subject.replace(/^\[Testnet\] (.*?):.*$/, "$1"))
        .sort();
    expect(subjects(CONTROLLED)).toEqual([
      "Refund confirmed",
      "Registration confirmed",
      "Results confirmed",
      "Tournament cancelled",
    ]);
    expect(subjects(OUTSIDER)).toEqual(["Results confirmed", "Tournament cancelled"]);
    for (const message of messages) {
      // One recipient each; no other participant's email or wallet.
      expect(Object.keys(message).sort()).toEqual(["messageId", "subject", "text", "to"]);
      expect(message.text).not.toMatch(/@gmail\.com|G[AB]{55}/);
      expect(message.text).toContain("Organizer: Night Owl Events");
    }
    const results = (to: string) =>
      messages.find((message) => message.to === to && message.subject.includes("Results"))!.text;
    expect(results(CONTROLLED)).toContain("you are listed as a winner");
    expect(results(OUTSIDER)).toContain("not in a paid place");
  });

  it("skips queued recipients who are not verified when the notice is sent", async () => {
    await verifyOrganizer();
    await confirmed("CANCELLED", {});
    await prisma.participant.updateMany({
      where: { tournamentId, playerAddr: PLAYER_A },
      data: { emailVerifiedAt: null },
    });
    await prisma.user.update({
      where: { id: organizerId },
      data: { email: `${PREFIX}moved@gmail.com` },
    });
    const mailer = accepted();
    expect(await send(mailer)).toMatchObject({ sent: 1, skipped: 2 });
    expect(mailer.mock.calls.map(([message]) => message.to)).toEqual([OUTSIDER]);
    expect(await noticeFor(CONTROLLED)).toMatchObject({
      status: "SKIPPED",
      lastErrorCode: "RECIPIENT_NOT_VERIFIED",
    });
    expect(await noticeFor(ORGANIZER)).toMatchObject({ status: "SKIPPED" });
  });
});

describe("deduplication (#445)", () => {
  it("never sends the same (event, recipient) twice, on a replay or a second run", async () => {
    const event = await confirmed("REGISTERED", { player: PLAYER_A });
    const mailer = accepted();
    await send(mailer);
    await enqueueLifecycleNotices(prisma, {
      tournamentId,
      contractEventId: event.id,
      type: "REGISTERED",
      data: { player: PLAYER_A },
    });
    expect(await send(mailer, { now: new Date(Date.now() + 24 * HOUR) })).toMatchObject({
      sent: 0,
    });
    expect(mailer).toHaveBeenCalledTimes(1);
  });

  it("sends once when two workers run at the same time", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    const mailer = vi.fn<NoticeMailer>(async ({ to }) => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { accepted: [to] };
    });
    const runs = await Promise.all([send(mailer), send(mailer), send(mailer)]);
    expect(mailer).toHaveBeenCalledTimes(1);
    expect(runs.reduce((total, run) => total + run.sent, 0)).toBe(1);
  });

  it.each([
    ["ACCEPTED", { status: "SENT" }],
    ["PENDING", { status: "FAILED", lastErrorCode: "OUTCOME_UNKNOWN" }],
  ] as const)(
    "does not resend after a crash that left the delivery %s",
    async (deliveryStatus, expected) => {
      await confirmed("REGISTERED", { player: PLAYER_A });
      const delivery = await prisma.emailDelivery.create({
        data: { kind: "NOTICE", recipient: CONTROLLED, status: deliveryStatus },
      });
      await prisma.lifecycleNotice.update({
        where: { id: (await noticeFor(CONTROLLED)).id },
        data: { attempts: 1, emailDeliveryId: delivery.id },
      });
      const mailer = accepted();
      await send(mailer);
      expect(mailer).not.toHaveBeenCalled();
      expect(await noticeFor(CONTROLLED)).toMatchObject(expected);
    },
  );
});

describe("bounded retry (#445)", () => {
  it("backs off after a failure and then delivers, reusing one message id", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    const start = new Date();
    expect(await send(down(), { now: start })).toMatchObject({ sent: 0, retrying: 1, failed: 0 });
    const waiting = await noticeFor(CONTROLLED);
    expect(waiting).toMatchObject({
      status: "PENDING",
      attempts: 1,
      lastErrorCode: "CONNECTION_FAILED",
    });
    expect(waiting.nextAttemptAt.getTime()).toBeGreaterThan(start.getTime());

    const early = accepted();
    await send(early, { now: new Date(waiting.nextAttemptAt.getTime() - 1) });
    expect(early).not.toHaveBeenCalled();

    const mailer = accepted();
    expect(await send(mailer, { now: waiting.nextAttemptAt })).toMatchObject({ sent: 1 });
    expect(await noticeFor(CONTROLLED)).toMatchObject({
      status: "SENT",
      attempts: 2,
      lastErrorCode: null,
    });
    expect(mailer.mock.calls[0]![0].messageId).toBe(`<notice-${waiting.id}@ggg.example>`);
  });

  it("stops at the retry ceiling and leaves a terminal failure for review", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    const mailer = down();
    const waits: number[] = [];
    let now = new Date();
    for (let attempt = 0; attempt < MAX_NOTICE_ATTEMPTS + 3; attempt += 1) {
      await send(mailer, { now });
      const { status, nextAttemptAt } = await noticeFor(CONTROLLED);
      if (status === "PENDING") waits.push(nextAttemptAt.getTime() - now.getTime());
      now = new Date(now.getTime() + 24 * HOUR);
    }
    expect(mailer).toHaveBeenCalledTimes(MAX_NOTICE_ATTEMPTS);
    expect(waits).toEqual([...waits].sort((a, b) => a - b));
    expect(new Set(waits).size).toBe(MAX_NOTICE_ATTEMPTS - 1);
    expect(await noticeFor(CONTROLLED)).toMatchObject({
      status: "FAILED",
      attempts: MAX_NOTICE_ATTEMPTS,
      lastErrorCode: "CONNECTION_FAILED",
      reviewedAt: null,
    });
    expect(
      await prisma.emailDelivery.count({ where: { recipient: CONTROLLED, status: "FAILED" } }),
    ).toBe(MAX_NOTICE_ATTEMPTS);
  });

  it("does not retry an address the provider permanently rejects", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    const mailer = vi.fn<NoticeMailer>(async () => {
      throw Object.assign(new Error("rejected"), {
        code: "EENVELOPE",
        command: "RCPT TO",
        responseCode: 550,
      });
    });
    expect(await send(mailer)).toMatchObject({ retrying: 0, failed: 1 });
    expect(await noticeFor(CONTROLLED)).toMatchObject({
      status: "FAILED",
      attempts: 1,
      lastErrorCode: "RECIPIENT_REJECTED",
    });
  });
});

describe("acceptance, receipt and the ledger (#445)", () => {
  it("records provider acceptance separately from observed receipt", async () => {
    await confirmed("REGISTERED", { player: PLAYER_A });
    await send(accepted());
    const { emailDeliveryId } = await noticeFor(CONTROLLED);
    const delivery = () =>
      prisma.emailDelivery.findUniqueOrThrow({ where: { id: emailDeliveryId! } });
    expect((await delivery()).acceptedAt).toBeInstanceOf(Date);
    expect((await delivery()).receivedAt).toBeNull();
    expect(await recordEmailReceipt(emailDeliveryId!)).toBe(true);
    expect((await delivery()).receivedAt).toBeInstanceOf(Date);
  });

  it("leaves a confirmed settlement intact when every email fails", async () => {
    await verifyOrganizer();
    const event = {
      eventId: `${PREFIX}fin`,
      type: "FINALIZED" as const,
      ledger: 77,
      txHash: `${PREFIX}fin`,
      data: { winners: [PLAYER_A], amounts: ["20000000"] },
    };
    const target = { id: tournamentId, contractId: "CTEST" };
    expect(await applyEvent(target, event)).toMatchObject({ type: "FINALIZED" });
    const ledger = () =>
      prisma.tournament.findUniqueOrThrow({
        where: { id: tournamentId },
        select: { status: true, finalizedAt: true, payouts: true, events: true },
      });
    const before = await ledger();
    expect(before).toMatchObject({
      status: "FINISHED",
      payouts: [{ rank: 1, playerAddr: PLAYER_A, amount: 20_000_000n }],
    });

    let now = new Date();
    for (let attempt = 0; attempt < MAX_NOTICE_ATTEMPTS; attempt += 1) {
      await send(down(), { now });
      now = new Date(now.getTime() + 24 * HOUR);
    }
    expect(await prisma.lifecycleNotice.count({ where: { tournamentId, status: "FAILED" } })).toBe(
      3,
    );
    expect(await ledger()).toEqual(before);
    // The event stays processed: a replay neither re-applies it nor re-queues email.
    expect(await applyEvent(target, event)).toBeNull();
    expect(await prisma.lifecycleNotice.count({ where: { tournamentId } })).toBe(3);
  });
});
