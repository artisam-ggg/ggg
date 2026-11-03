import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAYER = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const OTHER_PLAYER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

vi.mock("@/lib/db", () => ({
  prisma: {
    tournament: { findUnique: vi.fn(), findMany: vi.fn() },
    participant: { findMany: vi.fn() },
    joinSubmission: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/env", () => ({
  env: { STELLAR_NETWORK: "testnet" },
}));

import { prisma } from "@/lib/db";
import {
  listTournaments,
  listPendingJoinSubmissions,
  listPlayerParticipations,
  getOrganizerParticipants,
} from "./tournaments";

const findUnique = prisma.tournament.findUnique as unknown as ReturnType<typeof vi.fn>;
const findMany = prisma.participant.findMany as unknown as ReturnType<typeof vi.fn>;
const findPending = prisma.joinSubmission.findMany as unknown as ReturnType<typeof vi.fn>;

function tournament(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "t_registered",
    name: "Community Cup",
    gameTitle: "SF6",
    asset: "XLM",
    entryFee: 10_000_000n,
    status: "ACTIVE",
    settlementDeadline: new Date("2100-01-01T00:00:00.000Z"),
    deadlineConfirmedAt: new Date("2026-01-01T00:00:00.000Z"),
    participants: [{ playerAddr: PLAYER }],
    payouts: [],
    events: [],
    ...overrides,
  };
}

function participation(id: string, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    joinedAt: new Date("2026-09-29T00:00:00.000Z"),
    joinTxHash: `JOIN_${id}`,
    tournament: tournament({ id, ...overrides }),
  };
}

describe("listPlayerParticipations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("derives registered, payout, refund, and settlement lifecycle states", async () => {
    findMany.mockResolvedValue([
      participation("registered"),
      participation("payout", {
        status: "FINISHED",
        payouts: [{ playerAddr: PLAYER, rank: 1, amount: 25_000_000n, txHash: "PAYOUT_TX" }],
      }),
      participation("refund_available", { status: "CANCELLED" }),
      participation("refunded", {
        status: "CANCELLED",
        events: [{ payload: { player: PLAYER, amount: "10000000" }, txHash: "REFUND_TX" }],
      }),
      participation("payout_ready", { status: "FINISHED" }),
      participation("settled", {
        status: "FINISHED",
        payouts: [
          { playerAddr: OTHER_PLAYER, rank: 1, amount: 25_000_000n, txHash: "OTHER_PAYOUT" },
        ],
      }),
    ]);

    const items = await listPlayerParticipations(PLAYER);

    expect(items.map(({ state }) => state)).toEqual([
      "REGISTERED",
      "PAYOUT_CONFIRMED",
      "REFUND_AVAILABLE",
      "REFUNDED",
      "PAYOUT_READY",
      "SETTLED",
    ]);
    expect(items[1]?.payout).toMatchObject({ rank: 1, amount: "25000000" });
    expect(items[2]?.refundReason).toBe("CANCELLED");
    expect(items[3]?.refund).toMatchObject({ amount: "10000000" });
    expect(items[5]?.payout).toBeNull();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerAddr: PLAYER } }),
    );
  });
});

describe("listPendingJoinSubmissions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("queries and returns pending metadata for only the requested wallet", async () => {
    findPending.mockResolvedValue([{ tournamentId: "t_pending", txHash: "PENDING_TX" }]);

    await expect(listPendingJoinSubmissions(PLAYER)).resolves.toEqual([
      { tournamentId: "t_pending", txHash: "PENDING_TX" },
    ]);
    expect(findPending).toHaveBeenCalledWith({
      where: { playerAddr: PLAYER, submissionStartedAt: { not: null } },
      select: { tournamentId: true, txHash: true },
      orderBy: { submittedAt: "desc" },
    });
  });
});

it("free entrants never receive a refund entitlement after cancellation or expiry", async () => {
  findMany.mockResolvedValue([
    participation("free_cancel", { entryFee: 0n, status: "CANCELLED" }),
    participation("free_expired", { entryFee: 0n, settlementDeadline: new Date(0) }),
  ]);
  const items = await listPlayerParticipations(PLAYER);
  expect(items.map((item) => item.displayStatus)).toEqual(["CANCELLED", "EXPIRED"]);
  expect(
    items.every(
      (item) =>
        item.refundReason === null && item.refund === null && item.state !== "REFUND_AVAILABLE",
    ),
  ).toBe(true);
});

describe("getOrganizerParticipants", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns full participant details including confidential contact numbers for organizer", async () => {
    findUnique.mockResolvedValue({ id: "t_1", organizerId: "org_user" });
    findMany.mockResolvedValue([
      {
        playerAddr: PLAYER,
        name: "ProPlayer",
        contactNumber: "+1-555-0199",
        email: "player@example.com",
        joinedAt: new Date("2026-10-09T00:00:00.000Z"),
        joinTxHash: "TX_HASH_1",
      },
    ]);

    const result = await getOrganizerParticipants("t_1", "org_user");
    expect(result).toEqual([
      {
        playerAddr: PLAYER,
        name: "ProPlayer",
        contactNumber: "+1-555-0199",
        email: "player@example.com",
        joinedAt: "2026-10-09T00:00:00.000Z",
        joinTxHash: "TX_HASH_1",
      },
    ]);
  });

  it("throws 403 Forbidden if non-organizer attempts to access confidential contact numbers", async () => {
    findUnique.mockResolvedValue({ id: "t_1", organizerId: "org_user" });

    await expect(getOrganizerParticipants("t_1", "other_user")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("returns null if tournament does not exist", async () => {
    findUnique.mockResolvedValue(null);

    const result = await getOrganizerParticipants("non_existent", "org_user");
    expect(result).toBeNull();
  });
});

describe("listTournaments filters", () => {
  it("combines owner scope with name/game search, inclusive dates, and exact entry fee bounds", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-1", {
      take: 20,
      search: "Cup",
      dateFrom: "2026-11-01",
      dateTo: "2026-11-03",
      minPrice: "0",
      maxPrice: "1.0000001",
      asset: "XLM",
      status: "ACTIVE",
    });
    expect(prisma.tournament.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          organizerId: "organizer-1",
          status: "ACTIVE",
          asset: "XLM",
          OR: [
            { name: { contains: "Cup", mode: "insensitive" } },
            { gameTitle: { contains: "Cup", mode: "insensitive" } },
          ],
          createdAt: {
            gte: new Date("2026-11-01T00:00:00.000Z"),
            lte: new Date("2026-11-03T23:59:59.999Z"),
          },
          entryFee: { gte: 0n, lte: 10_000_001n },
        },
        take: 21,
      }),
    );
  });

  it("uses the last displayed row as cursor so the next page does not skip a match", async () => {
    const rows = ["one", "two", "three"].map((id) =>
      tournament({ id, _count: { participants: 1 } }),
    );
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", { take: 2 });
    expect(result.items.map((item) => item.id)).toEqual(["one", "two"]);
    expect(result.nextCursor).toBe("two");
  });
});
