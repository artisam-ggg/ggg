import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAYER = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const OTHER_PLAYER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

vi.mock("@/lib/db", () => ({
  prisma: {
    tournament: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    participant: { findMany: vi.fn() },
    joinSubmission: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/env", () => ({
  env: { STELLAR_NETWORK: "testnet" },
}));

import { prisma } from "@/lib/db";
import {
  confirmedLedgerTotals,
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
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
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
  const base = { take: 20, tz: "UTC", sort: "created_desc" as const };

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
  // Each row is one minute older than the last, so newest-first keeps array order.
  let created = Date.parse("2026-12-01T00:00:00.000Z");
  function pooled(id: string, participants: number, sponsored = 0n) {
    created -= 60_000;
    return tournament({
      id,
      createdAt: new Date(created),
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
      sort: "created_desc",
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
      sort: "created_desc",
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
      sort: "created_desc",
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
      sort: "created_desc",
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
      sort: "created_desc",
      asset: "XLM",
      prizeMin: "5",
      cursor: "someone-elses-id",
    });
    expect(result).toEqual({ items: [], nextCursor: null, staleCursor: true });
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

describe("listTournaments sorting and pagination (#435)", () => {
  beforeEach(() => vi.clearAllMocks());
  const XLM = 10_000_000n;
  const query = (overrides: Record<string, unknown> = {}) =>
    ({ take: 20, tz: "UTC", sort: "created_desc", ...overrides }) as Parameters<
      typeof listTournaments
    >[1];

  it.each([
    ["created_desc", [{ createdAt: "desc" }, { id: "desc" }]],
    ["created_asc", [{ createdAt: "asc" }, { id: "asc" }]],
    ["status_asc", [{ status: "asc" }, { createdAt: "desc" }, { id: "asc" }]],
    ["status_desc", [{ status: "desc" }, { createdAt: "desc" }, { id: "asc" }]],
  ])("pages %s in the database with a unique tiebreaker", async (sort, orderBy) => {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue([]);
    await listTournaments("organizer-1", query({ sort }));
    const call = vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!;
    expect(call.orderBy).toEqual(orderBy);
    expect(call.take).toBe(21);
    expect(call.where).toEqual({ organizerId: "organizer-1" });
  });

  it("returns a stale page, without listing, when the cursor is not the caller's row", async () => {
    vi.mocked(prisma.tournament.findFirst).mockResolvedValue(null);
    const result = await listTournaments(
      "organizer-1",
      query({ cursor: "foreign", status: "ACTIVE" }),
    );
    expect(result).toEqual({ items: [], nextCursor: null, staleCursor: true });
    expect(vi.mocked(prisma.tournament.findFirst).mock.lastCall![0]!.where).toEqual({
      AND: [{ organizerId: "organizer-1", status: "ACTIVE" }, { id: "foreign" }],
    });
    expect(prisma.tournament.findMany).not.toHaveBeenCalled();
  });

  const row = (
    id: string,
    opts: {
      created: string;
      deadline?: string | null;
      participants?: number;
      asset?: string;
      status?: string;
    },
  ) =>
    tournament({
      id,
      createdAt: new Date(opts.created),
      settlementDeadline: opts.deadline === null ? null : new Date(opts.deadline ?? "2027-01-01"),
      asset: opts.asset ?? "XLM",
      status: opts.status ?? "ACTIVE",
      entryFee: XLM,
      participants: [],
      _count: { participants: opts.participants ?? 0 },
    });

  // Returned in an arbitrary order: the service must sort, not the mock.
  const rows = [
    row("d_null", { created: "2026-12-05", deadline: null, status: "DRAFT" }),
    row("d_late", { created: "2026-12-01", deadline: "2026-12-20", participants: 2 }),
    row("d_tie_a", { created: "2026-12-02", deadline: "2026-12-10", participants: 5 }),
    row("d_tie_b", { created: "2026-12-03", deadline: "2026-12-10", participants: 5 }),
    row("usdc", { created: "2026-12-04", deadline: "2026-12-09", participants: 9, asset: "USDC" }),
  ];

  async function sorted(sort: string, take = 20) {
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
    const result = await listTournaments("organizer-1", query({ sort, take }));
    return result.items.map((item) => item.id);
  }

  it("sorts by deadline soonest first, ties newest first, drafts without a deadline last", async () => {
    expect(await sorted("deadline_asc")).toEqual([
      "usdc",
      "d_tie_b",
      "d_tie_a",
      "d_late",
      "d_null",
    ]);
  });

  it("sorts by deadline latest first and still puts a missing deadline last", async () => {
    expect(await sorted("deadline_desc")).toEqual([
      "d_late",
      "d_tie_b",
      "d_tie_a",
      "usdc",
      "d_null",
    ]);
  });

  it("sorts confirmed prize within each currency, never across currencies", async () => {
    // USDC < XLM alphabetically; within XLM 5 = 5 > 2 > 0, ties newest first.
    expect(await sorted("prize_desc")).toEqual(["usdc", "d_tie_b", "d_tie_a", "d_late", "d_null"]);
    expect(await sorted("prize_asc")).toEqual(["usdc", "d_null", "d_late", "d_tie_b", "d_tie_a"]);
  });

  it("queries every owner row without a DB page for an in-memory sort", async () => {
    await sorted("deadline_asc");
    const call = vi.mocked(prisma.tournament.findMany).mock.lastCall![0]!;
    expect(call.where).toEqual({ organizerId: "organizer-1" });
    expect(call.take).toBeUndefined();
    expect(call.orderBy).toBeUndefined();
  });

  it.each(["deadline_asc", "deadline_desc", "prize_desc", "prize_asc"])(
    "walks every %s page once, with no repeats or gaps across ties",
    async (sort) => {
      const all = await sorted(sort);
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 10; guard++) {
        vi.mocked(prisma.tournament.findMany).mockResolvedValue(rows as never);
        const page = await listTournaments(
          "organizer-1",
          query({ sort, take: 2, ...(cursor ? { cursor } : {}) }),
        );
        seen.push(...page.items.map((item) => item.id));
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      expect(seen).toEqual(all);
    },
  );

  it("orders status in lifecycle order when a prize filter forces in-memory paging", async () => {
    const lifecycle = [
      row("cancelled", { created: "2026-12-04", status: "CANCELLED" }),
      row("draft", { created: "2026-12-01", status: "DRAFT" }),
      row("finished", { created: "2026-12-03", status: "FINISHED" }),
      row("active", { created: "2026-12-02", status: "ACTIVE" }),
    ];
    vi.mocked(prisma.tournament.findMany).mockResolvedValue(lifecycle as never);
    const asc = await listTournaments(
      "organizer-1",
      query({ sort: "status_asc", asset: "XLM", prizeMin: "0" }),
    );
    expect(asc.items.map((item) => item.id)).toEqual(["draft", "active", "finished", "cancelled"]);
    const desc = await listTournaments(
      "organizer-1",
      query({ sort: "status_desc", asset: "XLM", prizeMin: "0" }),
    );
    expect(desc.items.map((item) => item.id)).toEqual(["cancelled", "finished", "active", "draft"]);
  });
});

describe("confirmedLedgerTotals", () => {
  const XLM = 10_000_000n;

  it("adds confirmed entry fees and sponsorship, less confirmed distributions", () => {
    const totals = confirmedLedgerTotals({
      entryFee: XLM,
      participantCount: 3,
      payouts: [],
      events: [
        { type: "PRIZE_FUNDED", payload: { amount: (7n * XLM).toString() } },
        { type: "SPONSOR_REFUNDED", payload: { amount: (2n * XLM).toString() } },
        { type: "REFUND_CLAIMED", payload: { player: PLAYER, amount: XLM.toString() } },
      ],
    });
    expect(totals.totalCollected).toBe(3n * XLM);
    expect(totals.sponsorship).toEqual({ funded: 7n * XLM, returned: 2n * XLM });
    expect(totals.totalRefunded).toBe(XLM);
    expect(totals.pool).toBe(7n * XLM); // 3 + 7 - 2 - 1
  });

  it("never reports a negative pool", () => {
    const totals = confirmedLedgerTotals({
      entryFee: XLM,
      participantCount: 1,
      payouts: [{ amount: 5n * XLM }],
      events: [],
    });
    expect(totals.totalPaidOut).toBe(5n * XLM);
    expect(totals.pool).toBe(0n);
  });
});
