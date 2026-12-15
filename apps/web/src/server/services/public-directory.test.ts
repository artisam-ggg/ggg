import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: { tournament: { findMany: vi.fn() } } }));
vi.mock("@/lib/env", () => ({ env: { STELLAR_NETWORK: "testnet" } }));

import { prisma } from "@/lib/db";
import { publicDirectoryQuerySchema } from "@/lib/validation/public-directory";
import {
  PUBLIC_DIRECTORY_FIELDS,
  listPublicTournaments,
  publicDirectoryWhere,
} from "./public-directory";

const findMany = prisma.tournament.findMany as unknown as ReturnType<typeof vi.fn>;
const NOW = new Date("2026-12-15T00:00:00.000Z");
const XLM = 10_000_000n;

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Cup ${id}`,
    gameTitle: "SF6",
    organizerPublicName: "GGG Host",
    asset: "XLM",
    entryFee: XLM,
    settlementDeadline: new Date("2026-12-20T00:00:00.000Z"),
    maxParticipants: 16,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    _count: { participants: 0 },
    payouts: [],
    events: [],
    ...overrides,
  };
}

async function list(query: Record<string, string>, rows: ReturnType<typeof row>[]) {
  findMany.mockResolvedValue(rows);
  return listPublicTournaments(publicDirectoryQuerySchema.parse(query), NOW);
}
const ids = (page: { items: { id: string }[] }) => page.items.map((item) => item.id);

beforeEach(() => vi.clearAllMocks());

describe("listPublicTournaments eligibility", () => {
  it("asks the database only for listed, active, confirmed, unexpired tournaments with a host name", async () => {
    await list({}, []);
    const where = {
      visibility: "LISTED",
      status: "ACTIVE",
      contractId: { not: null },
      deadlineConfirmedAt: { not: null },
      settlementDeadline: { gt: NOW },
      organizerPublicName: { not: null },
    };
    expect(publicDirectoryWhere(NOW)).toEqual(where);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
  });

  it("never reads contact or private fields", async () => {
    await list({}, []);
    const args = findMany.mock.calls[0]![0] as Record<string, unknown>;
    expect(args).not.toHaveProperty("include");
    const selected = Object.keys(args.select as object);
    for (const field of [
      "email",
      "organizer",
      "organizerId",
      "organizerAddr",
      "refereeAddr",
      "participants",
      "joinSubmissions",
      "contractId",
    ]) {
      expect(selected).not.toContain(field);
    }
  });

  it("drops full tournaments and keeps ones with room or no cap", async () => {
    const page = await list({}, [
      row("full", { _count: { participants: 16 }, maxParticipants: 16 }),
      row("room", { _count: { participants: 15 }, maxParticipants: 16 }),
      row("nocap", { _count: { participants: 400 }, maxParticipants: null }),
    ]);
    expect(ids(page).sort()).toEqual(["nocap", "room"]);
    expect(page.total).toBe(2);
  });
});

describe("listPublicTournaments response shape", () => {
  it("returns only the allowlisted fields, with the confirmed pool", async () => {
    const page = await list({}, [
      {
        ...row("t1", {
          _count: { participants: 3 },
          events: [{ type: "PRIZE_FUNDED", payload: { amount: (7n * XLM).toString() } }],
        }),
        // Even if a future query widened the select, these must not leak.
        email: "organizer@gmail.com",
        organizerAddr: "GORGANIZER",
        contactNumber: "+639171234567",
      } as ReturnType<typeof row>,
    ]);
    expect(Object.keys(page.items[0]!).sort()).toEqual([...PUBLIC_DIRECTORY_FIELDS].sort());
    expect(page.items[0]).toEqual({
      id: "t1",
      name: "Cup t1",
      gameTitle: "SF6",
      organizerPublicName: "GGG Host",
      asset: "XLM",
      entryFee: "10000000",
      prizePool: "100000000",
      settlementDeadline: "2026-12-20T00:00:00.000Z",
      participantCount: 3,
      maxParticipants: 16,
    });
  });
});

describe("listPublicTournaments filters", () => {
  const rows = () => [
    row("spring", { name: "Spring Cup", gameTitle: "SF6", organizerPublicName: "Manila Esports" }),
    row("tekken", { name: "Iron Fist", gameTitle: "Tekken 8", organizerPublicName: "Cebu Arena" }),
    row("percent", { name: "100% Cup", gameTitle: "SF6", organizerPublicName: "Cebu Arena" }),
  ];

  it("searches name, game and organizer, case-insensitively and literally", async () => {
    expect(ids(await list({ search: "manila" }, rows()))).toEqual(["spring"]);
    expect(ids(await list({ search: "TEKKEN" }, rows()))).toEqual(["tekken"]);
    expect(ids(await list({ search: "iron fist" }, rows()))).toEqual(["tekken"]);
    expect(ids(await list({ search: "%" }, rows()))).toEqual(["percent"]);
    expect(ids(await list({ search: "S.6" }, rows()))).toEqual([]);
  });

  it("matches game and organizer case-insensitively", async () => {
    expect(ids(await list({ game: "sf6" }, rows())).sort()).toEqual(["percent", "spring"]);
    expect(ids(await list({ organizer: "CEBU ARENA" }, rows())).sort()).toEqual([
      "percent",
      "tekken",
    ]);
  });

  it("filters by currency", async () => {
    const page = await list({ asset: "USDC" }, [row("x"), row("u", { asset: "USDC" })]);
    expect(ids(page)).toEqual(["u"]);
  });

  it("includes whole deadline days in the chosen timezone at both ends", async () => {
    // 2026-12-20 in Asia/Manila (UTC+8) is 2026-12-19T16:00Z up to 2026-12-20T16:00Z.
    const page = await list(
      { deadlineFrom: "2026-12-20", deadlineTo: "2026-12-20", tz: "Asia/Manila" },
      [
        row("before", { settlementDeadline: new Date("2026-12-19T15:59:59.999Z") }),
        row("start", { settlementDeadline: new Date("2026-12-19T16:00:00.000Z") }),
        row("end", { settlementDeadline: new Date("2026-12-20T15:59:59.999Z") }),
        row("after", { settlementDeadline: new Date("2026-12-20T16:00:00.000Z") }),
      ],
    );
    expect(ids(page).sort()).toEqual(["end", "start"]);
  });

  const feeRows = () => [
    row("free", { entryFee: 0n }),
    row("freeUsdc", { entryFee: 0n, asset: "USDC" }),
    row("one", { entryFee: XLM }),
    row("two", { entryFee: 2n * XLM }),
    row("over", { entryFee: 2n * XLM + 1n }),
  ];

  it("includes both entry fee bounds", async () => {
    const page = await list({ asset: "XLM", feeMin: "1", feeMax: "2" }, feeRows());
    expect(ids(page).sort()).toEqual(["one", "two"]);
  });

  it("finds free-entry tournaments in every currency", async () => {
    expect(ids(await list({ free: "1" }, feeRows())).sort()).toEqual(["free", "freeUsdc"]);
    expect(ids(await list({ feeMax: "0" }, feeRows())).sort()).toEqual(["free", "freeUsdc"]);
    expect(ids(await list({ free: "1", asset: "USDC" }, feeRows()))).toEqual(["freeUsdc"]);
  });

  it("includes both prize pool bounds", async () => {
    const pool = (key: string, n: number) =>
      row(key, { entryFee: XLM, _count: { participants: n } });
    const page = await list({ asset: "XLM", prizeMin: "2", prizeMax: "3" }, [
      pool("p1", 1),
      pool("p2", 2),
      pool("p3", 3),
      pool("p4", 4),
    ]);
    expect(ids(page).sort()).toEqual(["p2", "p3"]);
  });
});

describe("listPublicTournaments sorting and pages", () => {
  it("defaults to the soonest settlement deadline", async () => {
    const page = await list({}, [
      row("late", { settlementDeadline: new Date("2026-12-30T00:00:00.000Z") }),
      row("soon", { settlementDeadline: new Date("2026-12-16T00:00:00.000Z") }),
    ]);
    expect(ids(page)).toEqual(["soon", "late"]);
  });

  it("never compares prize or fee amounts across currencies", async () => {
    const rows = [
      row("xlm5", { entryFee: 5n * XLM, _count: { participants: 1 } }),
      row("usdc10", { asset: "USDC", entryFee: 10n * XLM, _count: { participants: 1 } }),
      row("xlm20", { entryFee: 20n * XLM, _count: { participants: 1 } }),
    ];
    expect(ids(await list({ sort: "prize_desc" }, rows))).toEqual(["usdc10", "xlm20", "xlm5"]);
    expect(ids(await list({ sort: "fee_asc" }, rows))).toEqual(["usdc10", "xlm5", "xlm20"]);
  });

  it.each([
    ["deadline_desc", ["b", "c", "a"]],
    ["created_desc", ["c", "a", "b"]],
    ["fee_desc", ["c", "b", "a"]],
    ["name_asc", ["a", "c", "b"]],
    ["game_asc", ["c", "a", "b"]],
    ["organizer_asc", ["b", "a", "c"]],
  ] as const)("sorts by %s", async (sort, expected) => {
    const rows = [
      row("a", {
        name: "alpha",
        gameTitle: "Dota 2",
        organizerPublicName: "Manila",
        entryFee: XLM,
        settlementDeadline: new Date("2026-12-16T00:00:00.000Z"),
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
      }),
      row("b", {
        name: "Zulu",
        gameTitle: "Tekken 8",
        organizerPublicName: "cebu",
        entryFee: 2n * XLM,
        settlementDeadline: new Date("2026-12-30T00:00:00.000Z"),
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      }),
      row("c", {
        name: "Bravo",
        gameTitle: "Apex",
        organizerPublicName: "Pasig",
        entryFee: 3n * XLM,
        settlementDeadline: new Date("2026-12-20T00:00:00.000Z"),
        createdAt: new Date("2026-12-03T00:00:00.000Z"),
      }),
    ];
    expect(ids(await list({ sort }, rows))).toEqual(expected);
  });

  it("breaks ties by deadline, then newest, then ID", async () => {
    const same = { name: "Same" };
    const page = await list({ sort: "name_asc" }, [
      row("z-old", { ...same, createdAt: new Date("2026-12-01T00:00:00.000Z") }),
      row("later", { ...same, settlementDeadline: new Date("2026-12-25T00:00:00.000Z") }),
      row("b-new", { ...same, createdAt: new Date("2026-12-05T00:00:00.000Z") }),
      row("a-new", { ...same, createdAt: new Date("2026-12-05T00:00:00.000Z") }),
    ]);
    expect(ids(page)).toEqual(["a-new", "b-new", "z-old", "later"]);
  });

  it("pages results and reports the totals, past the last page too", async () => {
    const rows = ["1", "2", "3", "4", "5"].map((n) =>
      row(n, { settlementDeadline: new Date(`2026-12-2${n}T00:00:00.000Z`) }),
    );
    const second = await list({ page: "2", pageSize: "2" }, rows);
    expect(second).toMatchObject({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(ids(second)).toEqual(["3", "4"]);
    const past = await list({ page: "4", pageSize: "2" }, rows);
    expect(past).toMatchObject({ page: 4, total: 5, totalPages: 3, items: [] });
  });

  it("offers game and organizer choices from every open tournament, not just this page", async () => {
    const page = await list({ game: "Apex", pageSize: "10" }, [
      row("a", { gameTitle: "Tekken 8", organizerPublicName: "cebu" }),
      row("b", { gameTitle: "Apex", organizerPublicName: "Manila" }),
      row("c", { gameTitle: "apex", organizerPublicName: "Manila" }),
      row("full", {
        gameTitle: "Chess",
        organizerPublicName: "Hidden Host",
        _count: { participants: 16 },
      }),
    ]);
    expect(page.facets).toEqual({ games: ["Apex", "Tekken 8"], organizers: ["cebu", "Manila"] });
  });
});
