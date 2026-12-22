// @vitest-environment node
// Month 2 #446: owner-only report downloads. Anonymous and non-owner requests
// fail before any report data is read or rendered.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
  limitOk: true,
  collect: vi.fn(),
  pdf: vi.fn(async () => new TextEncoder().encode("%PDF-1.7")),
  xlsx: vi.fn(async () => new TextEncoder().encode("PK")),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async () => ({ ok: mocks.limitOk, remaining: 0 }),
}));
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
      if (!mocks.user) throw new AuthError("Sign in required", 401);
      return mocks.user;
    }),
  };
});
vi.mock("@/server/services/tournament-report", () => {
  class TournamentReportError extends Error {
    constructor(
      message: string,
      readonly status: 403 | 404,
    ) {
      super(message);
    }
  }
  return {
    TournamentReportError,
    collectTournamentReport: (...args: unknown[]) => mocks.collect(...args),
  };
});
vi.mock("@/server/reports/tournament-report", () => ({
  createTournamentReportPdf: mocks.pdf,
  createTournamentReportXlsx: mocks.xlsx,
}));

import { GET, POST } from "./route";
import { TournamentReportError } from "@/server/services/tournament-report";

const OWNER = { id: "owner", role: "ORGANIZER" };
const REPORT = {
  generatedAt: "2026-12-23T09:00:00.000Z",
  tournament: { id: "t1" },
};

const download = (format = "pdf", id = "t1") =>
  GET(new Request(`http://localhost/api/tournaments/${id}/report?format=${format}`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  mocks.user = OWNER;
  mocks.limitOk = true;
  mocks.collect.mockReset();
  mocks.collect.mockImplementation(async (_id: string, userId: string) => {
    if (userId !== OWNER.id) {
      throw new TournamentReportError(
        "Only the tournament organizer can download this report",
        403,
      );
    }
    return REPORT;
  });
  mocks.pdf.mockClear();
  mocks.xlsx.mockClear();
});

describe("GET /api/tournaments/[id]/report (#446)", () => {
  it.each([
    ["pdf", "application/pdf", "pdf"],
    ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
  ])("gives the owner a private, dated %s download", async (format, type, extension) => {
    const response = await download(format);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(type);
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="ggg-tournament-t1-testnet-2026-12-23T090000Z.${extension}"`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(mocks.collect).toHaveBeenCalledWith("t1", "owner");
  });

  it.each(["pdf", "xlsx"])(
    "refuses an anonymous %s request without reading data",
    async (format) => {
      mocks.user = null;
      const response = await download(format);
      expect(response.status).toBe(401);
      expect(mocks.collect).not.toHaveBeenCalled();
      expect(mocks.pdf).not.toHaveBeenCalled();
      expect(mocks.xlsx).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["another organizer", { id: "other", role: "ORGANIZER" }],
    ["a player", { id: "player", role: "PLAYER" }],
    ["an admin", { id: "admin", role: "ADMIN" }],
  ])("refuses %s with 403 and renders nothing", async (_, user) => {
    mocks.user = user;
    for (const format of ["pdf", "xlsx"]) {
      const response = await download(format);
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("FORBIDDEN");
      expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    }
    expect(mocks.pdf).not.toHaveBeenCalled();
    expect(mocks.xlsx).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown tournament", async () => {
    mocks.collect.mockRejectedValueOnce(new TournamentReportError("Tournament not found", 404));
    expect((await download("pdf", "missing")).status).toBe(404);
  });

  it("rejects an unknown format and a rate-limited caller before reading data", async () => {
    expect((await download("csv")).status).toBe(400);
    mocks.limitOk = false;
    expect((await download("pdf")).status).toBe(429);
    expect(mocks.collect).not.toHaveBeenCalled();
  });

  it("answers 503 without details when the report cannot be built", async () => {
    mocks.collect.mockRejectedValueOnce(new Error("database is down"));
    const response = await download("xlsx");
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("database is down");
  });

  it("allows only GET", async () => {
    expect((await POST()).status).toBe(405);
  });
});
