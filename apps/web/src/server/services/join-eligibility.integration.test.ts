// Month 2 #442: join-time eligibility against a real Postgres. The directory
// (#440) can be stale by the time a player joins; the recheck reads the live
// tournament row and confirmed participant count, and keeps Unlisted
// tournaments joinable through their direct link.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true, remaining: 1 }) }));

import { prisma } from "@/lib/db";
import { GET } from "@/app/api/tournaments/[id]/join/eligibility/route";
import { publicDirectoryQuerySchema } from "@/lib/validation/public-directory";
import { listPublicTournaments } from "./public-directory";
import { assertJoinEligible, getJoinEligibility, JoinEligibilityError } from "./join-eligibility";

const PREFIX = `it_joinelig_${Date.now()}_`;
const ORGANIZER_ADDR = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const REFEREE_ADDR = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
const DAY = 24 * 60 * 60 * 1000;
const ids: Record<string, string> = {};
let organizerId = "";

async function fixture(key: string, overrides: Record<string, unknown> = {}, participants = 0) {
  const t = await prisma.tournament.create({
    data: {
      name: `${PREFIX}${key}`,
      gameTitle: "SF6",
      asset: "XLM",
      entryFee: 10_000_000n,
      maxParticipants: 2,
      distributionBps: [10000],
      organizerId,
      organizerAddr: ORGANIZER_ADDR,
      refereeAddr: REFEREE_ADDR,
      settlementDeadline: new Date(Date.now() + 5 * DAY),
      deadlineConfirmedAt: new Date(),
      contractId: `${PREFIX}C_${key}`,
      deployTxHash: `${PREFIX}TX_${key}`,
      status: "ACTIVE",
      visibility: "LISTED",
      organizerPublicName: `${PREFIX}Host`,
      ...overrides,
    },
    select: { id: true },
  });
  for (let i = 0; i < participants; i++) await addParticipant(t.id, `${key}_${i}`);
  ids[key] = t.id;
}

async function addParticipant(tournamentId: string, suffix: string) {
  await prisma.participant.create({
    data: {
      tournamentId,
      playerAddr: `${PREFIX}${suffix}`,
      name: "Player",
      email: `${PREFIX}${suffix}@gmail.com`,
      contactNumber: "+639171234567",
    },
  });
}

async function cleanup() {
  const where = { organizer: { username: { startsWith: PREFIX } } };
  await prisma.participant.deleteMany({ where: { tournament: where } });
  await prisma.tournament.deleteMany({ where });
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

const eligibility = async (key: string) =>
  (
    await GET(
      new Request(`http://localhost/api/tournaments/${ids[key]}/join/eligibility`) as never,
      {
        params: Promise.resolve({ id: ids[key]! }),
      },
    )
  ).json();

beforeAll(async () => {
  await cleanup();
  organizerId = (
    await prisma.user.create({
      data: {
        username: `${PREFIX}host`,
        email: `${PREFIX}host@gmail.com`,
        passwordHash: "x",
        role: "ORGANIZER",
      },
      select: { id: true },
    })
  ).id;
  await fixture("open", {}, 1);
  await fixture("unlisted", { visibility: "UNLISTED" });
  await fixture("full", {}, 2);
  await fixture("expired", { settlementDeadline: new Date(Date.now() - DAY) });
  await fixture("cancelled", { status: "CANCELLED" });
  await fixture("racing", {}, 1);
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("join-time eligibility (#442)", () => {
  it("reports an open tournament with room as joinable", async () => {
    expect(await eligibility("open")).toEqual({ ok: true, data: { eligible: true } });
  });

  it("keeps an Unlisted tournament joinable by direct link while the directory hides it", async () => {
    expect(await eligibility("unlisted")).toEqual({ ok: true, data: { eligible: true } });
    const page = await listPublicTournaments(
      publicDirectoryQuerySchema.parse({ search: PREFIX, pageSize: 50 }),
    );
    expect(page.items.map((item) => item.id)).not.toContain(ids.unlisted);
  });

  it.each([
    ["full", "FULL"],
    ["expired", "DEADLINE_PASSED"],
    ["cancelled", "CANCELLED"],
  ])("refuses a %s tournament with reason %s", async (key, reason) => {
    expect(await eligibility(key)).toMatchObject({ ok: true, data: { eligible: false, reason } });
  });

  it("returns 404 for an unknown tournament", async () => {
    const response = await GET(new Request("http://localhost/x") as never, {
      params: Promise.resolve({ id: `${PREFIX}missing` }),
    });
    expect(response.status).toBe(404);
  });

  it("sees a place taken after the page was loaded (stale listing)", async () => {
    expect(await getJoinEligibility(ids.racing!)).toEqual({ eligible: true });
    await addParticipant(ids.racing!, "racing_late");
    const row = await prisma.tournament.findUniqueOrThrow({ where: { id: ids.racing! } });
    await expect(assertJoinEligible(prisma, ids.racing!, row)).rejects.toMatchObject({
      reason: "FULL",
      code: "JOIN_INELIGIBLE",
      status: 409,
    });
    await expect(assertJoinEligible(prisma, ids.racing!, row)).rejects.toBeInstanceOf(
      JoinEligibilityError,
    );
  });
});
