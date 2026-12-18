// Month 2 #440: public directory eligibility and response shape against a real
// Postgres. One eligible tournament sits beside one of every excluded state;
// only the eligible one may come back, through the service or the API route.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true, remaining: 1 }) }));

import { prisma } from "@/lib/db";
import { publicDirectoryQuerySchema } from "@/lib/validation/public-directory";
import { GET } from "@/app/api/tournaments/public/route";
import { PUBLIC_DIRECTORY_FIELDS, listPublicTournaments } from "./public-directory";

const PREFIX = `it_pubdir_${Date.now()}_`;
const HOST = `IT Host ${Date.now()}`;
const XLM = 10_000_000n;
const ORGANIZER_ADDR = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const REFEREE_ADDR = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
const PLAYER_EMAIL = `${PREFIX}player@gmail.com`;
const PLAYER_CONTACT = "+639171234567";
const ORGANIZER_EMAIL = `${PREFIX}host@gmail.com`;
const DAY = 24 * 60 * 60 * 1000;

const ids: Record<string, string> = {};

async function fixture(
  key: string,
  organizerId: string,
  overrides: Record<string, unknown> = {},
  participants = 1,
) {
  const t = await prisma.tournament.create({
    data: {
      name: `${PREFIX}${key}`,
      gameTitle: "SF6",
      asset: "XLM",
      entryFee: XLM,
      maxParticipants: 4,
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
      organizerPublicName: HOST,
      ...overrides,
    },
    select: { id: true },
  });
  for (let i = 0; i < participants; i++) {
    await prisma.participant.create({
      data: {
        tournamentId: t.id,
        playerAddr: `${PREFIX}${key}_player_${i}`,
        name: `Player ${i}`,
        email: PLAYER_EMAIL,
        contactNumber: PLAYER_CONTACT,
      },
    });
  }
  ids[key] = t.id;
}

async function cleanup() {
  const where = { organizer: { username: { startsWith: PREFIX } } };
  await prisma.participant.deleteMany({ where: { tournament: where } });
  await prisma.tournament.deleteMany({ where });
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

beforeAll(async () => {
  await cleanup();
  const organizer = await prisma.user.create({
    data: {
      username: `${PREFIX}host`,
      email: ORGANIZER_EMAIL,
      passwordHash: "x",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  const id = organizer.id;
  await fixture("eligible", id);
  await fixture("unlisted", id, { visibility: "UNLISTED" });
  await fixture(
    "draft",
    id,
    { status: "DRAFT", contractId: null, deployTxHash: null, deadlineConfirmedAt: null },
    0,
  );
  await fixture(
    "pendingDeploy",
    id,
    {
      status: "DRAFT",
      contractId: null,
      deployTxHash: null,
      deadlineConfirmedAt: null,
      pendingDeployTxHash: `${PREFIX}PENDING`,
    },
    0,
  );
  await fixture("unconfirmedDeadline", id, { deadlineConfirmedAt: null });
  await fixture("full", id, { maxParticipants: 2 }, 2);
  await fixture("expired", id, { settlementDeadline: new Date(Date.now() - 60_000) });
  await fixture("finished", id, { status: "FINISHED", finalizedAt: new Date() });
  await fixture("cancelled", id, { status: "CANCELLED", cancelledAt: new Date() });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("public directory eligibility (real database)", () => {
  it("returns only the listed, confirmed, active, unexpired tournament with room", async () => {
    const page = await listPublicTournaments(
      publicDirectoryQuerySchema.parse({ organizer: HOST, pageSize: "50" }),
    );
    expect(page.items.map((item) => item.id)).toEqual([ids.eligible]);
    expect(page.total).toBe(1);
  });

  it.each([
    "unlisted",
    "draft",
    "pendingDeploy",
    "unconfirmedDeadline",
    "full",
    "expired",
    "finished",
    "cancelled",
  ])("never returns the %s tournament, even when searched by name", async (key) => {
    const page = await listPublicTournaments(
      publicDirectoryQuerySchema.parse({ search: `${PREFIX}${key}` }),
    );
    expect(page.items).toEqual([]);
  });

  it("ignores query parameters that try to widen eligibility on a direct API request", async () => {
    const query = new URLSearchParams({
      organizer: HOST,
      pageSize: "50",
      status: "CANCELLED",
      visibility: "UNLISTED",
      includeFull: "true",
      organizerId: "x",
    });
    const res = await GET(new Request(`http://localhost/api/tournaments/public?${query}`));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: { id: string }[] } };
    expect(body.data.items.map((item) => item.id)).toEqual([ids.eligible]);
  });
});

describe("public directory response shape (real database)", () => {
  it("contains only allowlisted fields and no contact or account data", async () => {
    const res = await GET(
      new Request(`http://localhost/api/tournaments/public?organizer=${encodeURIComponent(HOST)}`),
    );
    const text = await res.text();
    const body = JSON.parse(text) as { data: { items: Record<string, unknown>[] } };
    expect(Object.keys(body.data.items[0]!).sort()).toEqual([...PUBLIC_DIRECTORY_FIELDS].sort());
    expect(body.data.items[0]).toMatchObject({
      organizerPublicName: HOST,
      entryFee: "10000000",
      prizePool: "10000000",
      participantCount: 1,
      maxParticipants: 4,
    });
    for (const secret of [
      PLAYER_EMAIL,
      PLAYER_CONTACT,
      ORGANIZER_EMAIL,
      `${PREFIX}host`,
      ORGANIZER_ADDR,
      REFEREE_ADDR,
      `${PREFIX}eligible_player_0`,
      `${PREFIX}C_eligible`,
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});
