// @vitest-environment node
// Month 2 #443: owner-only tournament report against a real Postgres. Only the
// organizer can download it; only confirmed records appear in it.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ userId: "" as string | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ ok: true, remaining: 1 }) }));
vi.mock("@/lib/auth-guards", () => {
  class AuthError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  }
  return {
    AuthError,
    requireUser: vi.fn(async () => {
      if (!auth.userId) throw new AuthError("Sign in required", 401);
      return { id: auth.userId };
    }),
  };
});

import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/db";
import { GET } from "@/app/api/tournaments/[id]/report/route";
import { collectTournamentReport } from "./tournament-report";

const PREFIX = `it_treport_${Date.now()}_`;
const PLAYER = `G${"A".repeat(55)}`;
let ownerId = "";
let otherId = "";
let tournamentId = "";

async function cleanup() {
  const where = { organizer: { username: { startsWith: PREFIX } } };
  const ids = (await prisma.tournament.findMany({ where, select: { id: true } })).map((t) => t.id);
  await prisma.lifecycleNotice.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.contractEvent.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.joinSubmission.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.participant.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.tournament.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
}

const download = (format: string, id = tournamentId) =>
  GET(new Request(`http://localhost/api/tournaments/${id}/report?format=${format}`), {
    params: Promise.resolve({ id }),
  });

beforeAll(async () => {
  await cleanup();
  const user = (name: string) =>
    prisma.user.create({
      data: { username: `${PREFIX}${name}`, passwordHash: "x", role: "ORGANIZER" },
      select: { id: true },
    });
  ownerId = (await user("owner")).id;
  otherId = (await user("other")).id;
  tournamentId = (
    await prisma.tournament.create({
      data: {
        name: `${PREFIX}Cup`,
        gameTitle: "SF6",
        asset: "XLM",
        entryFee: 50_000_000n,
        maxParticipants: 8,
        distributionBps: [10_000],
        organizerId: ownerId,
        organizerAddr: "GORG",
        refereeAddr: "GREF",
        status: "ACTIVE",
        visibility: "LISTED",
        organizerPublicName: "Report Host",
        contractId: `${PREFIX}C`,
        settlementDeadline: new Date(Date.now() + 86_400_000),
      },
    })
  ).id;
  await prisma.participant.create({
    data: {
      tournamentId,
      playerAddr: PLAYER,
      name: "Confirmed Player",
      email: `${PREFIX}player@gmail.com`,
      contactNumber: "+10000000001",
      joinTxHash: `${PREFIX}jointx`,
    },
  });
  // A join still awaiting confirmation must not appear in the report.
  await prisma.joinSubmission.create({
    data: {
      txHash: `${PREFIX}pending`,
      tournamentId,
      playerAddr: `G${"B".repeat(55)}`,
      name: "Pending Player",
      email: `${PREFIX}pending@gmail.com`,
      submittedAt: new Date(),
    },
  });
  const event = await prisma.contractEvent.create({
    data: {
      tournamentId,
      type: "REGISTERED",
      ledger: 42,
      txHash: `${PREFIX}jointx`,
      eventId: `${PREFIX}evt`,
      payload: { player: PLAYER },
    },
  });
  await prisma.lifecycleNotice.create({
    data: {
      contractEventId: event.id,
      tournamentId,
      eventType: "REGISTERED",
      recipient: `${PREFIX}player@gmail.com`,
      recipientRole: "PLAYER",
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("owner-only tournament report (#443)", () => {
  it("collects confirmed participants, events, totals and notices for the owner", async () => {
    const report = await collectTournamentReport(tournamentId, ownerId);
    expect(report.tournament).toMatchObject({
      name: `${PREFIX}Cup`,
      entryFee: "5.0000000 XLM",
      totalCollected: "5.0000000 XLM",
      prizePool: "5.0000000 XLM",
      participantCount: 1,
      maxParticipants: 8,
      visibility: "LISTED",
    });
    expect(report.participants).toEqual([
      expect.objectContaining({ name: "Confirmed Player", contactNumber: "+10000000001" }),
    ]);
    expect(JSON.stringify(report)).not.toContain("Pending Player");
    expect(report.events).toEqual([
      expect.objectContaining({ type: "REGISTERED", ledger: 42, details: `player: ${PLAYER}` }),
    ]);
    expect(report.notices).toEqual([
      expect.objectContaining({ eventType: "REGISTERED", status: "PENDING" }),
    ]);
  });

  it("refuses anyone but the organizer", async () => {
    await expect(collectTournamentReport(tournamentId, otherId)).rejects.toMatchObject({
      status: 403,
    });
    auth.userId = otherId;
    expect((await download("pdf")).status).toBe(403);
    auth.userId = null;
    expect((await download("pdf")).status).toBe(401);
  });

  it("returns 404 for an unknown tournament and 400 for an unknown format", async () => {
    auth.userId = ownerId;
    expect((await download("pdf", `${PREFIX}missing`)).status).toBe(404);
    expect((await download("csv")).status).toBe(400);
  });

  it.each([
    ["pdf", "application/pdf", "%PDF-"],
    ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "PK"],
  ])(
    "downloads the %s file privately",
    async (format, type, magic) => {
      auth.userId = ownerId;
      const response = await download(format);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(type);
      expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
      expect(response.headers.get("content-disposition")).toContain(
        `ggg-tournament-${tournamentId}-`,
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(Buffer.from(bytes).subarray(0, magic.length).toString()).toBe(magic);
      if (format === "pdf") {
        expect((await PDFDocument.load(bytes)).getTitle()).toBe("GGG tournament report");
      }
    },
    30000,
  );
});
