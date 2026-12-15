import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  listPublicTournaments: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/server/services/public-directory", () => ({
  listPublicTournaments: mocks.listPublicTournaments,
}));
// The directory is anonymous: the route must never consult the session.
vi.mock("@/lib/auth-guards", () => {
  throw new Error("the public directory must not import auth guards");
});

import { DELETE, GET, OPTIONS, PATCH, POST, PUT } from "./route";

const PAGE = {
  items: [],
  page: 1,
  pageSize: 20,
  total: 0,
  totalPages: 0,
  facets: { games: [], organizers: [] },
};

const get = (query = "", headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/api/tournaments/public${query}`, { headers }));

describe("GET /api/tournaments/public", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.rateLimit.mockResolvedValue({ ok: true, remaining: 100 });
    mocks.listPublicTournaments.mockResolvedValue(PAGE);
  });

  it("serves anonymous visitors with the parsed query", async () => {
    const res = await get("?search=Cup&asset=XLM&feeMax=0&page=2&status=CANCELLED");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: PAGE });
    const query = mocks.listPublicTournaments.mock.calls[0]![0];
    expect(query).toMatchObject({ search: "Cup", asset: "XLM", feeMax: "0", page: 2 });
    expect(query).not.toHaveProperty("status");
  });

  it("rejects an invalid query with the first validation message", async () => {
    const res = await get("?prizeMin=5");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "INVALID_REQUEST", message: "Choose a currency to filter by prize pool" },
    });
    expect(mocks.listPublicTournaments).not.toHaveBeenCalled();
  });

  it("rate-limits per hashed IP", async () => {
    mocks.rateLimit.mockResolvedValue({ ok: false, remaining: 0 });
    const res = await get("", { "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(res.status).toBe(429);
    const [key, policy] = mocks.rateLimit.mock.calls[0]!;
    expect(key).toMatch(/^public-directory:ip:[a-f0-9]{64}$/);
    expect(key).not.toContain("203.0.113.9");
    expect(policy).toEqual({ limit: 120, windowSec: 60 });
    expect(mocks.listPublicTournaments).not.toHaveBeenCalled();
  });

  it("still serves the directory when the rate-limit store is down", async () => {
    mocks.rateLimit.mockRejectedValue(new Error("redis down"));
    const res = await get();
    expect(res.status).toBe(200);
  });

  it("returns a generic error when the directory cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.listPublicTournaments.mockRejectedValue(new Error("db secret detail"));
    const res = await get();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "INTERNAL_ERROR", message: "Could not load tournaments" },
    });
  });

  it.each([
    ["POST", POST],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
    ["OPTIONS", OPTIONS],
  ])("answers %s with 405", async (_method, handler) => {
    const res = await handler();
    expect(res.status).toBe(405);
  });
});
