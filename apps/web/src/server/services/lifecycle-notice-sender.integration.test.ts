// Month 2 #443: first lifecycle notice sends against a real Postgres. Only
// allowlisted (controlled) inboxes are emailed; everyone else stays PENDING.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { enqueueLifecycleNotices } from "./lifecycle-notices";
import { sendPendingLifecycleNotices, type NoticeMailer } from "./lifecycle-notice-sender";

const PREFIX = `it_noticesend_${Date.now()}_`;
const PLAYER_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const PLAYER_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
const CONTROLLED = `${PREFIX}controlled@gmail.com`;
const OUTSIDER = `${PREFIX}outsider@gmail.com`;
const ORGANIZER = `${PREFIX}host@gmail.com`;
let tournamentId = "";

async function cleanup() {
  const tournaments = await prisma.tournament.findMany({
    where: { organizer: { username: { startsWith: PREFIX } } },
    select: { id: true },
  });
  const ids = tournaments.map((t) => t.id);
  const notices = await prisma.lifecycleNotice.findMany({
    where: { tournamentId: { in: ids } },
    select: { emailDeliveryId: true },
  });
  await prisma.lifecycleNotice.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.emailDelivery.deleteMany({
    where: {
      OR: [
        { id: { in: notices.flatMap((n) => (n.emailDeliveryId ? [n.emailDeliveryId] : [])) } },
        { recipient: { startsWith: PREFIX } },
      ],
    },
  });
  await prisma.contractEvent.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.participant.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.tournament.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

async function registered(player: string) {
  const event = await prisma.contractEvent.create({
    data: {
      tournamentId,
      type: "REGISTERED",
      txHash: `${PREFIX}${player.slice(0, 4)}_${Math.random().toString(36).slice(2, 8)}`,
      eventId: `${PREFIX}${Math.random().toString(36).slice(2, 10)}`,
      payload: { player },
    },
  });
  await enqueueLifecycleNotices(prisma, {
    tournamentId,
    contractEventId: event.id,
    type: "REGISTERED",
    data: { player },
  });
  return event;
}

const accepted: NoticeMailer = async () => ({ accepted: ["ok"], messageId: "<msg@test>" });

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
  tournamentId = (
    await prisma.tournament.create({
      data: {
        name: `${PREFIX}Cup`,
        gameTitle: "SF6",
        entryFee: 10_000_000n,
        distributionBps: [10_000],
        organizerId: organizer.id,
        organizerAddr: "GORG",
        refereeAddr: "GREF",
        status: "ACTIVE",
      },
    })
  ).id;
  await prisma.participant.createMany({
    data: [
      { tournamentId, playerAddr: PLAYER_A, email: CONTROLLED },
      { tournamentId, playerAddr: PLAYER_B, email: OUTSIDER },
    ],
  });
});

beforeEach(async () => {
  await prisma.lifecycleNotice.deleteMany({ where: { tournamentId } });
  await prisma.contractEvent.deleteMany({ where: { tournamentId } });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("sendPendingLifecycleNotices (#443)", () => {
  it("emails only allowlisted inboxes and records the delivery", async () => {
    const event = await registered(PLAYER_A);
    await registered(PLAYER_B);
    const mailer = vi.fn(accepted);

    const result = await sendPendingLifecycleNotices({
      allowlist: new Set([CONTROLLED]),
      mailer,
    });

    expect(result).toMatchObject({ sent: 1, failed: 0 });
    expect(mailer).toHaveBeenCalledTimes(1);
    const message = mailer.mock.calls[0]![0];
    expect(message.to).toBe(CONTROLLED);
    expect(message.subject).toContain("Registration confirmed");
    expect(message.text).toContain(event.txHash!);

    const notices = await prisma.lifecycleNotice.findMany({ where: { tournamentId } });
    const sent = notices.find((n) => n.recipient === CONTROLLED)!;
    expect(sent.status).toBe("SENT");
    const delivery = await prisma.emailDelivery.findUniqueOrThrow({
      where: { id: sent.emailDeliveryId! },
    });
    expect(delivery).toMatchObject({ kind: "NOTICE", status: "ACCEPTED", recipient: CONTROLLED });
    // The organizer and the other player are not allowlisted: still pending, never emailed.
    expect(
      notices.filter((n) => n.recipient !== CONTROLLED).every((n) => n.status === "PENDING"),
    ).toBe(true);
    expect(result.skipped).toBeGreaterThanOrEqual(3);
  });

  it("never sends the same notice twice", async () => {
    await registered(PLAYER_A);
    const mailer = vi.fn(accepted);
    await sendPendingLifecycleNotices({ allowlist: new Set([CONTROLLED]), mailer });
    const again = await sendPendingLifecycleNotices({ allowlist: new Set([CONTROLLED]), mailer });
    expect(again.sent).toBe(0);
    expect(mailer).toHaveBeenCalledTimes(1);
  });

  it("marks a rejected send FAILED", async () => {
    await registered(PLAYER_A);
    const result = await sendPendingLifecycleNotices({
      allowlist: new Set([CONTROLLED]),
      mailer: async () => ({ accepted: [] }),
    });
    expect(result).toMatchObject({ sent: 0, failed: 1 });
    const notice = await prisma.lifecycleNotice.findFirstOrThrow({
      where: { tournamentId, recipient: CONTROLLED },
    });
    expect(notice.status).toBe("FAILED");
  });

  it("sends nothing when no controlled inbox is configured", async () => {
    await registered(PLAYER_A);
    const mailer = vi.fn(accepted);
    const result = await sendPendingLifecycleNotices({ allowlist: new Set(), mailer });
    expect(result.sent).toBe(0);
    expect(mailer).not.toHaveBeenCalled();
  });
});
