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

describe("organizer dashboard search and filters (integration)", () => {
  beforeAll(async () => {
    await cleanup();
    ownerId = await organizer("owner");
    otherId = await organizer("other");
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
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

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
