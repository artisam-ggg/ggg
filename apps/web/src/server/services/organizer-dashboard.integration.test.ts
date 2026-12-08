// Month 2 #434: owner-only dashboard search and combined filters against a real
// Postgres. Two organizers share names and games; only the caller's rows return.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { listQuerySchema } from "@/lib/validation/tournament";
import { listOrganizerGames, listTournaments } from "./tournaments";

const PREFIX = `it_dash_${Date.now()}_`;
const XLM = 10_000_000n;
const ORGANIZER_ADDR = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const REFEREE_ADDR = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";

let ownerId: string;
let otherId: string;
let tiesId: string;
const ids: Record<string, string> = {};

async function organizer(name: string) {
  const user = await prisma.user.create({
    data: { username: `${PREFIX}${name}`, passwordHash: "x", role: "ORGANIZER" },
    select: { id: true },
  });
  return user.id;
}

/** A tournament whose confirmed pool is `participants x 1 XLM + sponsored`. */
async function fixture(
  key: string,
  organizerId: string,
  opts: {
    name: string;
    gameTitle: string;
    deadline: string;
    participants?: number;
    sponsored?: bigint;
    asset?: "XLM" | "USDC";
    createdAt?: Date;
  },
) {
  const t = await prisma.tournament.create({
    data: {
      name: opts.name,
      gameTitle: opts.gameTitle,
      asset: opts.asset ?? "XLM",
      entryFee: XLM,
      distributionBps: [10000],
      organizerId,
      organizerAddr: ORGANIZER_ADDR,
      refereeAddr: REFEREE_ADDR,
      settlementDeadline: new Date(opts.deadline),
      status: "ACTIVE",
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    },
    select: { id: true },
  });
  for (let i = 0; i < (opts.participants ?? 0); i++) {
    await prisma.participant.create({
      data: { tournamentId: t.id, playerAddr: `${PREFIX}${key}_player_${i}` },
    });
  }
  if (opts.sponsored) {
    await prisma.contractEvent.create({
      data: {
        tournamentId: t.id,
        type: "PRIZE_FUNDED",
        payload: { amount: opts.sponsored.toString() },
      },
    });
  }
  ids[key] = t.id;
}

async function list(userId: string, query: Record<string, string>) {
  const result = await listTournaments(userId, listQuerySchema.parse(query));
  return result.items.map((item) => item.id).sort();
}

const idsOf = (...keys: string[]) => keys.map((key) => ids[key]!).sort();

async function cleanup() {
  const where = { organizer: { username: { startsWith: PREFIX } } };
  await prisma.contractEvent.deleteMany({ where: { tournament: where } });
  await prisma.participant.deleteMany({ where: { tournament: where } });
  await prisma.tournament.deleteMany({ where });
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

// Shared fixtures for every describe below; created once, removed once at the end.
beforeAll(async () => {
  await cleanup();
  ownerId = await organizer("owner");
  otherId = await organizer("other");
  tiesId = await organizer("ties");
  // Deadlines around Mon Dec 7 2026 in Asia/Manila (UTC+8): 2026-12-06T16:00Z – 2026-12-07T16:00Z.
  await fixture("dayStart", ownerId, {
    name: "Owner Cup Alpha",
    gameTitle: "SF6",
    deadline: "2026-12-06T16:00:00.000Z",
    participants: 5,
  });
  await fixture("dayEnd", ownerId, {
    name: "Owner Cup Beta",
    gameTitle: "SF6",
    deadline: "2026-12-07T15:59:59.999Z",
    participants: 3,
    sponsored: 7n * XLM,
  });
  await fixture("nextDay", ownerId, {
    name: "Owner Cup Gamma",
    gameTitle: "SF6",
    deadline: "2026-12-07T16:00:00.000Z",
    participants: 11,
  });
  await fixture("usdc", ownerId, {
    name: "Owner Cup USDC",
    gameTitle: "Tekken 8",
    deadline: "2026-12-07T00:00:00.000Z",
    participants: 5,
    asset: "USDC",
  });
  // Same name, game, deadline and pool as the owner's rows, different organizer.
  await fixture("foreign", otherId, {
    name: "Owner Cup Alpha",
    gameTitle: "SF6",
    deadline: "2026-12-07T00:00:00.000Z",
    participants: 5,
  });
  // Three rows that tie on every sort value: same creation time, deadline,
  // status, asset and pool. Only the ID tiebreaker can order them.
  const sameInstant = new Date("2026-12-01T00:00:00.000Z");
  for (const key of ["tieA", "tieB", "tieC"]) {
    await fixture(key, tiesId, {
      name: "Tie Cup",
      gameTitle: "SF6",
      deadline: "2026-12-10T00:00:00.000Z",
      participants: 2,
      createdAt: sameInstant,
    });
  }
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("organizer dashboard search and filters (integration)", () => {
  it("returns only the caller's tournaments when every filter is combined", async () => {
    const query = {
      search: "owner cup",
      status: "ACTIVE",
      game: "sf6",
      asset: "XLM",
      deadlineFrom: "2026-12-07",
      deadlineTo: "2026-12-07",
      tz: "Asia/Manila",
      prizeMin: "5",
      prizeMax: "10",
    };
    expect(await list(ownerId, query)).toEqual(idsOf("dayStart", "dayEnd"));
    expect(await list(otherId, query)).toEqual(idsOf("foreign"));
  });

  it("finds a tournament by ID for its owner and never for another organizer", async () => {
    expect(await list(ownerId, { search: ids.dayStart! })).toEqual(idsOf("dayStart"));
    expect(await list(ownerId, { search: ids.foreign! })).toEqual([]);
  });

  it("includes both ends of an inclusive deadline day in the displayed timezone", async () => {
    const day = { deadlineFrom: "2026-12-07", deadlineTo: "2026-12-07", asset: "XLM" };
    expect(await list(ownerId, { ...day, tz: "Asia/Manila" })).toEqual(idsOf("dayStart", "dayEnd"));
    // The same calendar day in UTC is a different window.
    expect(await list(ownerId, { ...day, tz: "UTC" })).toEqual(idsOf("dayEnd", "nextDay"));
  });

  it("includes exact prize bounds, counts confirmed sponsorship, and excludes one stroop past", async () => {
    expect(await list(ownerId, { asset: "XLM", prizeMin: "5", prizeMax: "10" })).toEqual(
      idsOf("dayStart", "dayEnd"),
    );
    expect(await list(ownerId, { asset: "XLM", prizeMin: "10", prizeMax: "10" })).toEqual(
      idsOf("dayEnd"),
    );
    expect(
      await list(ownerId, { asset: "XLM", prizeMin: "5.0000001", prizeMax: "9.9999999" }),
    ).toEqual([]);
  });

  it("lists only the caller's game titles for the Game filter", async () => {
    expect(await listOrganizerGames(ownerId)).toEqual(["SF6", "Tekken 8"]);
    expect(await listOrganizerGames(otherId)).toEqual(["SF6"]);
  });
});

// --- #435: sorting and pagination return each owner row once, in order ---

const SORTS = [
  "created_desc",
  "created_asc",
  "deadline_asc",
  "deadline_desc",
  "prize_desc",
  "prize_asc",
  "status_asc",
  "status_desc",
] as const;

/** Follows nextCursor one row at a time, the way "Next page" does. */
async function walk(userId: string, query: Record<string, string>) {
  const seen: string[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 20; guard++) {
    const page = await listTournaments(
      userId,
      listQuerySchema.parse({ ...query, take: "1", ...(cursor ? { cursor } : {}) }),
    );
    expect(page.staleCursor).toBeUndefined();
    seen.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return seen;
}

async function ordered(userId: string, query: Record<string, string>) {
  const page = await listTournaments(userId, listQuerySchema.parse({ ...query, take: "50" }));
  return page.items.map((item) => item.id);
}

describe("organizer dashboard sorting and pagination (integration)", () => {
  const order = (...keys: string[]) => keys.map((key) => ids[key]!);

  it("orders the owner's rows by each sort field", async () => {
    expect(await ordered(ownerId, { sort: "created_desc" })).toEqual(
      order("usdc", "nextDay", "dayEnd", "dayStart"),
    );
    expect(await ordered(ownerId, { sort: "created_asc" })).toEqual(
      order("dayStart", "dayEnd", "nextDay", "usdc"),
    );
    expect(await ordered(ownerId, { sort: "deadline_asc" })).toEqual(
      order("dayStart", "usdc", "dayEnd", "nextDay"),
    );
    expect(await ordered(ownerId, { sort: "deadline_desc" })).toEqual(
      order("nextDay", "dayEnd", "usdc", "dayStart"),
    );
    // Prize is grouped by currency (USDC, then XLM): 11 > 10 (3 + 7 sponsored) > 5 XLM.
    expect(await ordered(ownerId, { sort: "prize_desc" })).toEqual(
      order("usdc", "nextDay", "dayEnd", "dayStart"),
    );
    expect(await ordered(ownerId, { sort: "prize_asc", asset: "XLM" })).toEqual(
      order("dayStart", "dayEnd", "nextDay"),
    );
  });

  it.each(SORTS)(
    "pages %s one row at a time with only the owner's rows, each once",
    async (sort) => {
      const all = await ordered(ownerId, { sort });
      expect([...all].sort()).toEqual(idsOf("dayStart", "dayEnd", "nextDay", "usdc"));
      expect(await walk(ownerId, { sort })).toEqual(all);
    },
  );

  it.each(SORTS)("keeps filters on every %s page", async (sort) => {
    const query = { sort, asset: "XLM", game: "SF6" };
    const pages = await walk(ownerId, query);
    expect([...pages].sort()).toEqual(idsOf("dayStart", "dayEnd", "nextDay"));
    expect(pages).toEqual(await ordered(ownerId, query));
  });

  it.each(SORTS)(
    "breaks a full tie on %s by ID, so no page repeats or skips a row",
    async (sort) => {
      // Ties are ordered by ID: descending for newest first, ascending otherwise.
      const byId = idsOf("tieA", "tieB", "tieC");
      const expected = sort === "created_desc" ? [...byId].reverse() : byId;
      expect(await walk(tiesId, { sort })).toEqual(expected);
      expect(await ordered(tiesId, { sort })).toEqual(expected);
    },
  );

  it.each(SORTS)("refuses another organizer's tournament ID as a %s cursor", async (sort) => {
    const page = await listTournaments(
      ownerId,
      listQuerySchema.parse({ sort, cursor: ids.foreign! }),
    );
    expect(page).toEqual({ items: [], nextCursor: null, staleCursor: true });
  });

  it("marks an owner's own cursor stale once a filter excludes it", async () => {
    const page = await listTournaments(
      ownerId,
      listQuerySchema.parse({ asset: "USDC", cursor: ids.dayStart! }),
    );
    expect(page.staleCursor).toBe(true);
  });

  it("defaults (Reset to defaults) to newest first, 20 per page, owner only", async () => {
    const page = await listTournaments(ownerId, listQuerySchema.parse({}));
    expect(page.items.map((item) => item.id)).toEqual(
      order("usdc", "nextDay", "dayEnd", "dayStart"),
    );
    expect(page.nextCursor).toBeNull();
  });
});
