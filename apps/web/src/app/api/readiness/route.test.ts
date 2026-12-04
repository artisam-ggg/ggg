import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rateLimit: vi.fn(),
  probeRpc: vi.fn(),
  probeBalance: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/server/services/testnet-readiness", () => ({
  probeRpc: mocks.probeRpc,
  probeBalance: mocks.probeBalance,
}));

import { GET } from "./route";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";

describe("GET /api/readiness", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.rateLimit.mockResolvedValue({ ok: true, remaining: 10 });
    mocks.probeRpc.mockResolvedValue({ status: "ok" });
    mocks.probeBalance.mockResolvedValue({ status: "funded", balanceStroops: "50000000" });
  });

  it("returns RPC status only when no address is given", async () => {
    const res = await GET(new Request("http://localhost/api/readiness"));
    expect(await res.json()).toEqual({ ok: true, data: { rpc: { status: "ok" }, balance: null } });
    expect(mocks.probeBalance).not.toHaveBeenCalled();
  });

  it("returns RPC and balance for a valid address", async () => {
    const res = await GET(new Request(`http://localhost/api/readiness?address=${ADDRESS}`));
    expect(await res.json()).toEqual({
      ok: true,
      data: { rpc: { status: "ok" }, balance: { status: "funded", balanceStroops: "50000000" } },
    });
    expect(mocks.probeBalance).toHaveBeenCalledWith(ADDRESS);
  });

  it("rejects an invalid address", async () => {
    const res = await GET(new Request("http://localhost/api/readiness?address=nope"));
    expect(res.status).toBe(400);
  });

  it("rate-limits per IP", async () => {
    mocks.rateLimit.mockResolvedValue({ ok: false, remaining: 0 });
    const res = await GET(new Request("http://localhost/api/readiness"));
    expect(res.status).toBe(429);
    expect(mocks.rateLimit.mock.calls[0]![0]).toMatch(/^readiness:ip:[a-f0-9]{64}$/);
  });

  it("still reports RPC when the rate-limit store is down", async () => {
    mocks.rateLimit.mockRejectedValue(new Error("redis down"));
    const res = await GET(new Request("http://localhost/api/readiness"));
    expect(res.status).toBe(200);
  });
});
