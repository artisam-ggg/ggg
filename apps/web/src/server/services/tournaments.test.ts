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
  listOrganizerGames,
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
  beforeEach(() => vi.clearAllMocks());
  const base = { take: 20, tz: "UTC" };

  it("combines owner scope with search, status, game, asset, deadline days and fee bounds", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-1", {
      ...base,
      search: "Cup",
      status: "ACTIVE",
      game: "SF6",
      asset: "XLM",
      deadlineFrom: "2026-11-01",
      deadlineTo: "2026-11-03",
      minPrice: "0",
      maxPrice: "1.0000001",
    });
    expect(prisma.tournament.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          organizerId: "organizer-1",
          status: "ACTIVE",
          asset: "XLM",
          gameTitle: { equals: "SF6", mode: "insensitive" },
          OR: [
            { id: "Cup" },
            { name: { contains: "Cup", mode: "insensitive" } },
            { gameTitle: { contains: "Cup", mode: "insensitive" } },
          ],
          settlementDeadline: {
            gte: new Date("2026-11-01T00:00:00.000Z"),
            lt: new Date("2026-11-04T00:00:00.000Z"),
          },
          entryFee: { gte: 0n, lte: 10_000_001n },
        },
        take: 21,
      }),
    );
  });

  it("finds a tournament by its exact ID through search", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-1", { ...base, search: "cmabc123xyz" });
    const where = vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!.where!;
    expect(where.organizerId).toBe("organizer-1");
    expect(where.OR).toContainEqual({ id: "cmabc123xyz" });
  });

  it("converts inclusive deadline days from the displayed timezone to UTC", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-1", {
      ...base,
      tz: "Asia/Manila",
      deadlineFrom: "2026-12-07",
      deadlineTo: "2026-12-07",
    });
    const where = vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!.where!;
    expect(where.settlementDeadline).toEqual({
      gte: new Date("2026-12-06T16:00:00.000Z"),
      lt: new Date("2026-12-07T16:00:00.000Z"),
    });
  });

  it("keeps organizer scope as the first condition even with no filters", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-2", base);
    expect(vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!.where).toEqual({
      organizerId: "organizer-2",
    });
  });

  it("uses the last displayed row as cursor so the next page does not skip a match", async () => {
    const rows = ["one", "two", "three"].map((id) =>
      tournament({ id, _count: { participants: 1 } }),
    );
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", { ...base, take: 2 });
    expect(result.items.map((item) => item.id)).toEqual(["one", "two"]);
    expect(result.nextCursor).toBe("two");
  });
});

describe("listTournaments confirmed-prize range", () => {
  beforeEach(() => vi.clearAllMocks());
  const XLM = 10_000_000n;

  // Pool = entry fee x confirmed participants + confirmed sponsorship - paid out/refunded.
  function pooled(id: string, participants: number, sponsored = 0n) {
    return tournament({
      id,
      entryFee: XLM,
      _count: { participants },
      participants: [],
      events: sponsored
        ? [{ type: "PRIZE_FUNDED", payload: { amount: sponsored.toString() } }]
        : [],
    });
  }

  const rows = [
    pooled("p0", 0), // 0 XLM
    pooled("p5", 5), // 5 XLM
    pooled("p10", 3, 7n * XLM), // 3 + 7 sponsored = 10 XLM
    pooled("p10b", 10), // 10 XLM
    pooled("p15", 15), // 15 XLM
  ];

  it("includes pools exactly at the min and max (inclusive) and counts confirmed sponsorship", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", {
      take: 20,
      tz: "UTC",
      asset: "XLM",
      prizeMin: "5",
      prizeMax: "10",
    });
    expect(result.items.map((i) => [i.id, i.pool])).toEqual([
      ["p5", "50000000"],
      ["p10", "100000000"],
      ["p10b", "100000000"],
    ]);
    expect(result.nextCursor).toBeNull();
  });

  it("excludes a pool one stroop outside either bound", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", {
      take: 20,
      tz: "UTC",
      asset: "XLM",
      prizeMin: "5.0000001",
      prizeMax: "9.9999999",
    });
    expect(result.items).toEqual([]);
  });

  it("queries the owner's rows without a DB page and pages the filtered list instead", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const first = await listTournaments("organizer-1", {
      take: 2,
      tz: "UTC",
      asset: "XLM",
      prizeMin: "5",
    });
    const call = vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!;
    expect(call.where).toEqual({ organizerId: "organizer-1", asset: "XLM" });
    expect(call.take).toBeUndefined();
    expect(call.cursor).toBeUndefined();
    expect(first.items.map((i) => i.id)).toEqual(["p5", "p10"]);
    expect(first.nextCursor).toBe("p10");

    const second = await listTournaments("organizer-1", {
      take: 2,
      tz: "UTC",
      asset: "XLM",
      prizeMin: "5",
      cursor: "p10",
    });
    expect(second.items.map((i) => i.id)).toEqual(["p10b", "p15"]);
    expect(second.nextCursor).toBeNull();
  });

  it("returns an empty page for a cursor that is not in the filtered list", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", {
      take: 2,
      tz: "UTC",
      asset: "XLM",
      prizeMin: "5",
      cursor: "someone-elses-id",
    });
    expect(result).toEqual({ items: [], nextCursor: null });
  });
});

describe("listOrganizerGames", () => {
  it("returns distinct game titles from the organizer's own tournaments only", async () => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([
      { gameTitle: "SF6" },
      { gameTitle: "Tekken 8" },
    ] as never);
    await expect(listOrganizerGames("organizer-1")).resolves.toEqual(["SF6", "Tekken 8"]);
    expect(prisma.tournament.findMany).toHaveBeenLastCalledWith({
      where: { organizerId: "organizer-1" },
      distinct: ["gameTitle"],
      select: { gameTitle: true },
      orderBy: { gameTitle: "asc" },
    });
  });
});
