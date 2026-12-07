import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  participant: vi.fn(),
  submission: vi.fn(),
  event: vi.fn(),
  participantCount: vi.fn(),
  submissionCount: vi.fn(),
  eventCount: vi.fn(),
  requireUser: vi.fn(),
  rateLimit: vi.fn(),
  env: {
    POSTHOG_PERSONAL_API_KEY: "phx_private",
    POSTHOG_PROJECT_ID: "123",
    POSTHOG_API_HOST: "https://us.posthog.com",
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    participant: { findMany: mocks.participant, count: mocks.participantCount },
    joinSubmission: { findMany: mocks.submission, count: mocks.submissionCount },
    contractEvent: { findMany: mocks.event, count: mocks.eventCount },
  },
}));
vi.mock("@/lib/auth-guards", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));

import { getAdminActivity } from "./admin-activity";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";

const registration = (id: string) => ({
  id,
  playerAddr: "GPLAYER",
  name: "Player",
  email: "private@example.com",
  contactNumber: "+123456789",
  joinedAt: new Date(0),
  joinTxHash: "hash",
  tournament: { id: "t1", name: "Cup", status: "ACTIVE" },
});
const uuid = "123e4567-e89b-42d3-a456-426614174000";
const analyticsRow = [
  "2026-10-23 01:02:03.123456",
  uuid,
  "wallet_transaction_succeeded",
  "GPLAYER",
  "PLAYER",
  "Player",
  "private@example.com",
  "+123456789",
  null,
  "t1",
  "hash",
  "join",
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "admin", role: "ADMIN" });
  mocks.rateLimit.mockResolvedValue({ ok: true });
  mocks.env.POSTHOG_PERSONAL_API_KEY = "phx_private";
});
afterEach(() => vi.unstubAllGlobals());

describe("private admin activity", () => {
  it.each(["registrations", "submissions", "events"])(
    "counts all filtered %s, independently of the displayed page",
    async (source) => {
      const find =
        source === "registrations"
          ? mocks.participant
          : source === "submissions"
            ? mocks.submission
            : mocks.event;
      const count =
        source === "registrations"
          ? mocks.participantCount
          : source === "submissions"
            ? mocks.submissionCount
            : mocks.eventCount;
      find.mockResolvedValue([]);
      count.mockResolvedValue(81);
      const result = await getAdminActivity(
        adminActivityQuerySchema.parse({
          source,
          page: 3,
          take: 10,
          search: "Cup",
          startDate: "2026-10-01",
        }),
        { includeTotal: true },
      );
      expect(result.total).toBe(81);
      expect(count).toHaveBeenCalledWith({ where: find.mock.calls[0]?.[0].where });
      expect(count.mock.calls[0]?.[0]).not.toHaveProperty("skip");
    },
  );

  it("counts analytics using all filters without applying the display offset or cursor", async () => {
    const fetchMock = vi.fn().mockImplementation((_url, options) => {
      const query = JSON.parse(options.body).query.query;
      return Promise.resolve(
        Response.json({ results: query.startsWith("SELECT count()") ? [[81]] : [analyticsRow] }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({
        source: "analytics",
        page: 3,
        take: 10,
        search: "Cup",
        role: "PLAYER",
      }),
      { includeTotal: true },
    );
    expect(result.total).toBe(81);
    const queries = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).query);
    expect(queries[1].values).toEqual(queries[0].values);
    expect(queries[1].query).not.toMatch(/OFFSET|LIMIT/);
  });

  it("counts only matching event roles across the complete report", async () => {
    const event = (id: string, organizer: boolean) => ({
      id,
      createdAt: new Date(0),
      type: "PRIZE_FUNDED",
      txHash: "hash",
      ledger: 1,
      payload: organizer ? { organizer: "GORGANIZER" } : { player: "GPLAYER" },
      tournament: registration("p").tournament,
    });
    mocks.event.mockResolvedValueOnce([
      event("a", true),
      event("b", false),
      event("c", true),
      event("d", true),
    ]);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "events", page: 2, take: 1, role: "ORGANIZER" }),
      { includeTotal: true },
    );
    expect(result.items.map((item) => item.id)).toEqual(["c"]);
    expect(result.total).toBe(3);
    expect(result.nextCursor).toBe("c");
    expect(mocks.eventCount).not.toHaveBeenCalled();
  });
  it.each(["registrations", "submissions"])(
    "fetches only the requested page of %s",
    async (source) => {
      const mock = source === "registrations" ? mocks.participant : mocks.submission;
      mock.mockResolvedValue([]);
      await getAdminActivity(
        adminActivityQuerySchema.parse({ source, page: 3, take: 10, search: "Player" }),
      );
      expect(mock).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 11 }));
      expect(mock.mock.calls[0]?.[0]).not.toHaveProperty("cursor");
    },
  );

  it("applies the requested page to analytics while retaining its filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "analytics", page: 3, take: 10, search: "Player" }),
    );
    const query = JSON.parse(fetchMock.mock.calls[0]?.[1].body).query;
    expect(query.query).toContain("LIMIT 11 OFFSET 20");
    expect(query.values.search).toBe("Player");
  });

  it("counts matching event roles before skipping earlier pages", async () => {
    const event = (id: string, organizer: boolean) => ({
      id,
      createdAt: new Date(0),
      type: "PRIZE_FUNDED",
      txHash: "hash",
      ledger: 1,
      payload: organizer ? { organizer: "GORGANIZER" } : { player: "GPLAYER" },
      tournament: registration("p").tournament,
    });
    mocks.event
      .mockResolvedValueOnce([event("a", false), event("b", true)])
      .mockResolvedValueOnce([event("c", false), event("d", true)])
      .mockResolvedValueOnce([event("e", true)]);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "events", page: 2, take: 1, role: "ORGANIZER" }),
    );
    expect(result.items.map((item) => item.id)).toEqual(["d"]);
    expect(result.nextCursor).toBe("d");
    expect(mocks.event.mock.calls[0]?.[0]).not.toHaveProperty("skip");
  });

  it("skips directly to later event pages when there is no payload role filter", async () => {
    mocks.event.mockResolvedValue([]);
    await getAdminActivity(adminActivityQuerySchema.parse({ source: "events", page: 3, take: 10 }));
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 11 }));
  });
  it.each(["registrations", "submissions", "events"])(
    "applies inclusive UTC dates before paginating %s",
    async (source) => {
      const mock =
        source === "registrations"
          ? mocks.participant
          : source === "submissions"
            ? mocks.submission
            : mocks.event;
      mock.mockResolvedValue([]);
      await getAdminActivity(
        adminActivityQuerySchema.parse({ source, startDate: "2026-10-20", endDate: "2026-10-23" }),
      );
      const field =
        source === "registrations"
          ? "joinedAt"
          : source === "submissions"
            ? "submittedAt"
            : "createdAt";
      expect(mock.mock.calls[0]?.[0].where[field]).toEqual({
        gte: new Date("2026-10-20T00:00:00Z"),
        lt: new Date("2026-10-24T00:00:00Z"),
      });
    },
  );
  it.each([{ role: "ORGANIZER" }, { status: "SUBMITTED" }, { activity: "FINALIZED" }])(
    "returns no registrations for incompatible filters %j",
    async (filters) => {
      expect(await getAdminActivity(adminActivityQuerySchema.parse(filters))).toEqual({
        items: [],
        nextCursor: null,
      });
      expect(mocks.participant).not.toHaveBeenCalled();
    },
  );
  it("fills event pages across nonmatching roles and keeps the last matching cursor", async () => {
    const event = (id: string, organizer: boolean) => ({
      id,
      createdAt: new Date(0),
      type: "PRIZE_FUNDED",
      txHash: "hash",
      ledger: 1,
      payload: organizer ? { organizer: "GORGANIZER" } : { player: "GPLAYER" },
      tournament: registration("p").tournament,
    });
    mocks.event
      .mockResolvedValueOnce([event("a", false), event("b", false)])
      .mockResolvedValueOnce([event("c", true), event("d", false)])
      .mockResolvedValueOnce([event("e", true)]);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({
        source: "events",
        role: ["ORGANIZER", "REFEREE"],
        activity: "PRIZE_FUNDED",
        take: 1,
      }),
    );
    expect(result.items.map((item) => item.id)).toEqual(["c"]);
    expect(result.nextCursor).toBe("c");
    expect(mocks.event.mock.calls[1]?.[0].cursor).toEqual({ id: "b" });
    expect(mocks.event.mock.calls[2]?.[0].cursor).toEqual({ id: "d" });
    expect(mocks.event.mock.calls[0]?.[0].where.type).toEqual({ in: ["PRIZE_FUNDED"] });
  });
  it("binds analytics selections and search as data, with explicit dates overriding last days", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const search = "' OR 1=1 --";
    await getAdminActivity(
      adminActivityQuerySchema.parse({
        source: "analytics",
        search,
        startDate: "2026-10-01",
        endDate: "2026-10-23",
        role: ["PLAYER", "REFEREE"],
        status: "REPORTED",
        activity: "wallet_connected",
      }),
    );
    const query = JSON.parse(fetchMock.mock.calls[0]?.[1].body).query;
    expect(query.values).toEqual({
      startDate: "2026-10-01 00:00:00",
      endDate: "2026-10-24 00:00:00",
      role0: "PLAYER",
      role1: "REFEREE",
      status0: "REPORTED",
      activity0: "wallet_connected",
      search,
    });
    expect(query.query).toContain("timestamp < toDateTime({endDate}, 'UTC')");
    expect(query.query).toContain("IN ({role0}, {role1})");
    expect(query.query).not.toContain(search);
    expect(query.query).not.toContain("INTERVAL");
  });
  it("checks authorization before accessing any database or analytics", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mocks.requireUser.mockRejectedValue(new Error("Forbidden"));
    await expect(getAdminActivity(adminActivityQuerySchema.parse({}))).rejects.toThrow("Forbidden");
    expect(mocks.requireUser).toHaveBeenCalledWith("ADMIN", false);
    expect(mocks.participant).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows stored contact details and uses the last displayed row as the pagination cursor", async () => {
    mocks.participant.mockResolvedValue([
      registration("p1"),
      registration("p2"),
      registration("p3"),
    ]);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({ take: 2, search: "private@example.com" }),
    );
    expect(result.items).toHaveLength(2);
    expect(result.nextCursor).toBe("p2");
    expect(result.items[0]).toMatchObject({
      email: "private@example.com",
      contactNumber: "+123456789",
      role: "PLAYER",
      status: "CONFIRMED",
      txHash: "hash",
    });
    expect(mocks.participant.mock.calls[0]?.[0].where.OR).toContainEqual({
      email: { contains: "private@example.com", mode: "insensitive" },
    });
    await getAdminActivity(adminActivityQuerySchema.parse({ cursor: result.nextCursor }));
    expect(mocks.participant.mock.calls[1]?.[0]).toMatchObject({ cursor: { id: "p2" }, skip: 1 });
  });

  it("labels unverified submissions separately from confirmed registrations", async () => {
    mocks.submission.mockResolvedValue([
      { ...registration("unused"), txHash: "submitted", submittedAt: new Date(0) },
    ]);
    const result = await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "submissions" }),
    );
    expect(result.items[0]).toMatchObject({ status: "SUBMITTED", txHash: "submitted" });
  });

  it("extracts only known contract fields and does not expose the raw payload", async () => {
    mocks.event.mockResolvedValue([
      {
        id: "e1",
        createdAt: new Date(0),
        type: "REFUND_CLAIMED",
        txHash: "hash",
        ledger: 123,
        payload: { player: "GPLAYER", amount: "10000000000000000000", secret: "do not forward" },
        tournament: registration("p").tournament,
      },
    ]);
    const result = await getAdminActivity(adminActivityQuerySchema.parse({ source: "events" }));
    expect(result.items[0]).toMatchObject({
      walletAddress: "GPLAYER",
      role: "PLAYER",
      status: "CONFIRMED",
    });
    expect(JSON.stringify(result)).toContain("10000000000000000000");
    expect(JSON.stringify(result)).not.toContain("do not forward");
  });

  it("reads PostHog on the server and returns only the selected event fields", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ results: [analyticsRow], secret: "upstream metadata" }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await getAdminActivity(adminActivityQuerySchema.parse({ source: "analytics" }));
    expect(result.items[0]).toMatchObject({
      email: "private@example.com",
      status: "REPORTED",
      txHash: "hash",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://us.posthog.com/api/projects/123/query/",
      expect.objectContaining({
        cache: "no-store",
        redirect: "error",
        headers: expect.objectContaining({ Authorization: "Bearer phx_private" }),
      }),
    );
    expect(JSON.stringify(result)).not.toMatch(/phx_private|upstream metadata/);
  });

  it("paginates PostHog with a timestamp and UUID without losing timestamp precision", async () => {
    const secondRow = [...analyticsRow];
    secondRow[1] = uuid.replace(/0$/, "1");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ results: [analyticsRow, secondRow] }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "analytics", take: 1 }),
    );
    expect(first.nextCursor).toBeTruthy();
    await getAdminActivity(
      adminActivityQuerySchema.parse({ source: "analytics", take: 1, cursor: first.nextCursor }),
    );
    const query = JSON.parse(fetchMock.mock.calls[1]?.[1].body).query.query;
    expect(query).toContain("timestamp < '2026-10-23 01:02:03.123456'");
    expect(query).toContain(`uuid < '${uuid}'`);
    expect(query).not.toContain("OFFSET");
  });

  it("rejects a malicious analytics cursor before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const cursor = Buffer.from(JSON.stringify({ timestamp: "' OR 1=1 --", id: uuid })).toString(
      "base64url",
    );
    await expect(
      getAdminActivity(adminActivityQuerySchema.parse({ source: "analytics", cursor })),
    ).rejects.toThrow("Invalid analytics cursor");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["unconfigured", "failed", "malformed", "rate-limited"])(
    "handles %s analytics without returning credentials or upstream errors",
    async (condition) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          condition === "failed"
            ? new Response("phx_private SQL error", { status: 500 })
            : Response.json({ results: [["bad"]] }),
        );
      vi.stubGlobal("fetch", fetchMock);
      if (condition === "unconfigured") mocks.env.POSTHOG_PERSONAL_API_KEY = "";
      if (condition === "rate-limited") mocks.rateLimit.mockResolvedValue({ ok: false });
      const result = await getAdminActivity(
        adminActivityQuerySchema.parse({ source: "analytics" }),
      );
      expect(result.items).toEqual([]);
      expect(result.notice).toBeTruthy();
      expect(JSON.stringify(result)).not.toContain("phx_private");
      if (condition === "unconfigured" || condition === "rate-limited")
        expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
