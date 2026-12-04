import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { SOROBAN_RPC_URL: "https://rpc.test", HORIZON_URL: "https://horizon.test/" },
}));

import { decimalToStroops, probeBalance, probeRpc } from "./testnet-readiness";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";

describe("probeRpc", () => {
  it("is ok when getHealth reports healthy, using a read-only JSON-RPC call", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ result: { status: "healthy" } }));
    await expect(probeRpc(fetchImpl as unknown as typeof fetch)).resolves.toEqual({ status: "ok" });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ method: "getHealth" });
  });
  it.each([
    ["unhealthy", async () => Response.json({ result: { status: "unhealthy" } }), "error"],
    ["HTTP 503", async () => new Response("down", { status: 503 }), "error"],
    ["network failure", async () => Promise.reject(new TypeError("fetch failed")), "error"],
    [
      "timeout",
      async () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
      "timeout",
    ],
  ])("maps %s", async (_label, impl, status) => {
    await expect(probeRpc(vi.fn(impl) as unknown as typeof fetch)).resolves.toEqual({ status });
  });
});

describe("probeBalance", () => {
  it("returns the native balance in stroops", async () => {
    const fetchImpl = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({
        balances: [
          { asset_type: "credit_alphanum4", balance: "5.0000000" },
          { asset_type: "native", balance: "9999.5000001" },
        ],
      }),
    );
    await expect(probeBalance(ADDRESS, fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      status: "funded",
      balanceStroops: "99995000001",
    });
    expect(fetchImpl.mock.calls[0]![0]).toBe(`https://horizon.test/accounts/${ADDRESS}`);
  });
  it("treats 404 as an unfunded account", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 404 }));
    await expect(probeBalance(ADDRESS, fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      status: "unfunded",
    });
  });
  it("returns error on outage", async () => {
    const fetchImpl = vi.fn(async () => Promise.reject(new TypeError("fetch failed")));
    await expect(probeBalance(ADDRESS, fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      status: "error",
    });
  });
});

describe("decimalToStroops", () => {
  it.each([
    ["0", "0"],
    ["1", "10000000"],
    ["1.5", "15000000"],
    ["10000.0000001", "100000000001"],
  ])("%s → %s", (input, out) => expect(decimalToStroops(input)).toBe(out));
  it("rejects malformed amounts", () => expect(() => decimalToStroops("1e5")).toThrow());
});
