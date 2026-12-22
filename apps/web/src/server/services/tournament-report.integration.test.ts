// @vitest-environment node
// Month 2 #443/#446/#447: owner-only tournament report against a real
// Postgres. Only the organizer can download it (not other organizers, not
// admins, not anonymous visitors); only confirmed records appear in it; every
// participant page is read; empty events still download.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ userId: "" as string | null }));
const adminIdRef = vi.hoisted(() => ({ id: "" }));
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
      return { id: auth.userId, role: auth.userId === adminIdRef.id ? "ADMIN" : "ORGANIZER" };
    }),
  };
});

import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/db";
import { GET } from "@/app/api/tournaments/[id]/report/route";
import { collectTournamentReport, PARTICIPANT_PAGE_SIZE } from "./tournament-report";
import { reportFacts } from "@/server/reports/tournament-report";
import { readWorkbook } from "@/server/reports/xlsx-test-utils";

const PREFIX = `it_treport_${Date.now()}_`;
const PLAYER = `G${"A".repeat(55)}`;
let ownerId = "";
let otherId = "";
let adminId = "";
let tournamentId = "";
let emptyId = "";
let crowdedId = "";
/** More participants than one page, so the report must read several pages. */
const CROWD = PARTICIPANT_PAGE_SIZE * 2 + 5;

async function cleanup() {
  const where = { organizer: { username: { startsWith: PREFIX } } };
  const ids = (await prisma.tournament.findMany({ where, select: { id: true } })).map((t) => t.id);
  await prisma.lifecycleNotice.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.contractEvent.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.joinSubmission.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.participant.deleteMany({ where: { tournamentId: { in: ids } } });
  await prisma.payout.deleteMany({ where: { tournamentId: { in: ids } } });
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
  adminId = (
    await prisma.user.create({
      data: { username: `${PREFIX}admin`, passwordHash: "x", role: "ADMIN" },
      select: { id: true },
    })
  ).id;
  adminIdRef.id = adminId;
  const base = {
    gameTitle: "SF6",
    asset: "XLM" as const,
    entryFee: 50_000_000n,
    distributionBps: [10_000],
    organizerId: ownerId,
    organizerAddr: "GORG",
    refereeAddr: "GREF",
    status: "ACTIVE" as const,
  };
  emptyId = (
    await prisma.tournament.create({
      data: { ...base, name: `${PREFIX}Empty`, contractId: `${PREFIX}CE` },
    })
  ).id;
  crowdedId = (
    await prisma.tournament.create({
      data: { ...base, name: `${PREFIX}Crowd`, contractId: `${PREFIX}CC` },
    })
  ).id;
  const joined = new Date("2026-12-20T00:00:00.000Z").getTime();
  await prisma.participant.createMany({
    data: Array.from({ length: CROWD }, (_, index) => ({
      tournamentId: crowdedId,
      playerAddr: `G${String(index).padStart(55, "0")}`,
      name: `Crowd ${index}`,
      email: `${PREFIX}crowd${index}@gmail.com`,
      // Every tenth pair shares a join time, so the id tie-break decides the page order.
      joinedAt: new Date(joined + Math.floor(index / 2) * 1000),
    })),
  });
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
      emailVerifiedAt: new Date("2026-12-21T10:00:00.000Z"),
      contactNumber: "+10000000001",
      joinTxHash: `${PREFIX}jointx`,
    },
  });
  // Confirmed sponsorship (with a 1-stroop top-up) and its partial return.
  for (const [type, amount, suffix] of [
    ["PRIZE_FUNDED", "200000000", "fund"],
    ["PRIZE_FUNDED", "1", "fund2"],
    ["SPONSOR_REFUNDED", "100000000", "return"],
  ] as const) {
    await prisma.contractEvent.create({
      data: {
        tournamentId,
        type,
        ledger: 50,
        txHash: `${PREFIX}${suffix}`,
        eventId: `${PREFIX}${suffix}`,
        payload: { organizer: "GORG", amount },
      },
    });
  }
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
      sponsorshipFunded: "20.0000001 XLM",
      prizePool: "15.0000001 XLM",
      participantCount: 1,
      maxParticipants: 8,
      visibility: "LISTED",
    });
    expect(report.totals.prizePool).toEqual({
      stroops: "150000001",
      display: "15.0000001 XLM",
    });
    expect(report.totals.sponsorshipReturned.stroops).toBe("100000000");
    expect(report.escrow).toMatchObject({
      deployment: "Deployed (confirmed)",
      contractId: `${PREFIX}C`,
      organizerAddress: "GORG",
      refereeAddress: "GREF",
      payoutSplit: "#1 100%",
    });
    // The deadline was never confirmed on-chain, so it is labelled pending.
    expect(report.escrow.settlementDeadline).toContain("(pending (not confirmed))");
    expect(report.pending.joins).toBe(1);
    expect(report.funding.map((f) => [f.type, f.amount])).toEqual([
      ["Sponsorship funded", "20.0000000 XLM"],
      ["Sponsorship funded", "0.0000001 XLM"],
      ["Sponsorship returned", "10.0000000 XLM"],
    ]);
    // Ledger order (the setup records the funding events before the join event).
    expect(report.transactions.map((x) => x.kind)).toEqual([
      "Sponsorship funding",
      "Sponsorship funding",
      "Sponsorship return",
      "Join",
    ]);
    expect(report.participants[0]!.emailVerifiedAt).toBe("2026-12-21T10:00:00.000Z");
    expect(report.participants).toEqual([
      expect.objectContaining({ name: "Confirmed Player", contactNumber: "+10000000001" }),
    ]);
    expect(JSON.stringify(report)).not.toContain("Pending Player");
    expect(report.events.at(-1)).toEqual(
      expect.objectContaining({ type: "REGISTERED", ledger: 42, details: `player: ${PLAYER}` }),
    );
    expect(report.events).toHaveLength(4);
    expect(report.notices).toEqual([
      expect.objectContaining({ eventType: "REGISTERED", status: "PENDING" }),
    ]);
  });

  it("reads every participant page, in a stable order, with no duplicates", async () => {
    const report = await collectTournamentReport(crowdedId, ownerId);
    expect(report.participants).toHaveLength(CROWD);
    expect(new Set(report.participants.map((p) => p.playerAddr)).size).toBe(CROWD);
    // A small page size gives the same rows in the same order.
    const paged = await collectTournamentReport(crowdedId, ownerId, { pageSize: 7 });
    expect(paged.participants.map((p) => p.playerAddr)).toEqual(
      report.participants.map((p) => p.playerAddr),
    );
    expect(report.tournament.totalCollected).toBe(`${(5 * CROWD).toFixed(7)} XLM`);
    auth.userId = ownerId;
    const sheets = readWorkbook(
      new Uint8Array(await (await download("xlsx", crowdedId)).arrayBuffer()),
    );
    expect(sheets[0]!.rows).toHaveLength(1 + CROWD);
  }, 60000);

  it.each(["pdf", "xlsx"])(
    "refuses anonymous, other-organizer and admin %s requests",
    async (format) => {
      await expect(collectTournamentReport(tournamentId, otherId)).rejects.toMatchObject({
        status: 403,
      });
      await expect(collectTournamentReport(tournamentId, adminId)).rejects.toMatchObject({
        status: 403,
      });
      for (const [user, status] of [
        [otherId, 403],
        [adminId, 403],
        [null, 401],
      ] as const) {
        auth.userId = user;
        const response = await download(format);
        expect(response.status, String(user)).toBe(status);
        expect(response.headers.get("content-type")).toContain("application/json");
        const body = await response.text();
        // A refusal never carries report data.
        expect(body).not.toContain("Confirmed Player");
        expect(body).not.toContain(`${PREFIX}player@gmail.com`);
        expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
      }
      // The refusals hold for the empty event too.
      auth.userId = otherId;
      expect((await download(format, emptyId)).status).toBe(403);
    },
  );

  it.each(["pdf", "xlsx"])(
    "downloads the %s file for an event with no confirmed records",
    async (format) => {
      auth.userId = ownerId;
      const response = await download(format, emptyId);
      expect(response.status).toBe(200);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (format === "pdf") {
        expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
      } else {
        const sheets = readWorkbook(bytes);
        expect(sheets[0]!.rows[1]![0]).toBe("No confirmed participants yet.");
        expect(sheets.at(-1)!.rows).toContainEqual(["Confirmed participants", "0"]);
      }
    },
    30000,
  );

  it("gives the PDF and the .xlsx of one snapshot the same facts", async () => {
    const report = await collectTournamentReport(tournamentId, ownerId);
    const facts = reportFacts(report);
    auth.userId = ownerId;
    const xlsx = readWorkbook(new Uint8Array(await (await download("xlsx")).arrayBuffer()));
    const summary = xlsx.at(-1)!.rows.slice(1, 1 + facts.length);
    // Each download is its own snapshot; apart from the timestamp, the facts match.
    expect(summary.slice(1)).toEqual(facts.slice(1).map(([label, value]) => [label, value]));
    const pdf = await PDFDocument.load(new Uint8Array(await (await download("pdf")).arrayBuffer()));
    expect(pdf.getKeywords()).toContain(
      "Prize pool (confirmed): 15.0000001 XLM (150000001 stroops)",
    );
  }, 30000);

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
