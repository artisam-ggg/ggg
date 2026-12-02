import { describe, expect, it } from "vitest";
import {
  evaluateReadiness,
  MIN_TESTNET_XLM_STROOPS,
  requiredReadinessStroops,
  TESTNET_PASSPHRASE,
  type BalanceSignal,
  type ReadinessInput,
  type RpcSignal,
  type WalletSignal,
} from "./testnet-readiness";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const PUBLIC = "Public Global Stellar Network ; September 2015";
const connected: WalletSignal = {
  status: "connected",
  address: ADDRESS,
  passphrase: TESTNET_PASSPHRASE,
};
const base: ReadinessInput = {
  expectedPassphrase: TESTNET_PASSPHRASE,
  wallet: connected,
  balance: { status: "funded", balanceStroops: "100000000" },
  rpc: { status: "ok" },
  requiredStroops: MIN_TESTNET_XLM_STROOPS,
};
const item = (input: Partial<ReadinessInput>, key: string) =>
  evaluateReadiness({ ...base, ...input }).items.find((i) => i.key === key)!;

describe("evaluateReadiness — 4 signals × ok/failure matrix", () => {
  it("is ready only when all four signals are ok", () => {
    const r = evaluateReadiness(base);
    expect(r.ready).toBe(true);
    expect(r.items.map((i) => [i.key, i.state])).toEqual([
      ["wallet", "ok"],
      ["network", "ok"],
      ["balance", "ok"],
      ["rpc", "ok"],
    ]);
    expect(r.summary).toMatch(/^Ready/);
  });

  describe("wallet", () => {
    it("ok shows a shortened address", () => {
      expect(item({}, "wallet")).toMatchObject({ state: "ok", value: "GBZXN7…NMADI" });
    });
    it("disconnected fails with recovery and blocks network + balance", () => {
      const r = evaluateReadiness({ ...base, wallet: { status: "disconnected" } });
      expect(r.items[0]).toMatchObject({ state: "failure", reason: "disconnected" });
      expect(r.items[0]!.recovery).toMatch(/Re-check/);
      expect(r.items[1]!.state).toBe("waiting");
      expect(r.items[2]!.state).toBe("waiting");
      expect(r.ready).toBe(false);
      expect(r.summary).toBe("Not ready: 1 check needs attention.");
    });
    it("checking propagates to dependent signals", () => {
      const r = evaluateReadiness({ ...base, wallet: { status: "checking" } });
      expect(r.items.slice(0, 3).map((i) => i.state)).toEqual(["checking", "checking", "checking"]);
      expect(r.summary).toMatch(/Checking/);
    });
  });

  describe("network", () => {
    it("ok on the expected passphrase", () => {
      expect(item({}, "network")).toMatchObject({ state: "ok", value: "Stellar Testnet" });
    });
    it.each([
      [PUBLIC, "Stellar Public Network"],
      [null, "Unknown network"],
    ])("wrong network (%s) fails with switch guidance", (passphrase, value) => {
      const n = item({ wallet: { ...connected, passphrase } }, "network");
      expect(n).toMatchObject({ state: "failure", reason: "wrong-network", value });
      expect(n.recovery).toMatch(/switch the network to Stellar Testnet/);
    });
  });

  describe("balance", () => {
    it("ok when at or above the requirement", () => {
      expect(
        item(
          { balance: { status: "funded", balanceStroops: MIN_TESTNET_XLM_STROOPS.toString() } },
          "balance",
        ),
      ).toMatchObject({ state: "ok", value: "2 XLM" });
    });
    it.each<[BalanceSignal, string]>([
      [{ status: "funded", balanceStroops: "10000000" }, "low-balance"],
      [{ status: "unfunded" }, "unfunded"],
      [{ status: "error" }, "unavailable"],
    ])("fails for %j", (balance, reason) => {
      const b = item({ balance }, "balance");
      expect(b).toMatchObject({ state: "failure", reason });
      expect(b.recovery).toBeTruthy();
    });
    it("low-balance guidance mentions the entry fee and never claims GGG funds wallets", () => {
      const b = item(
        {
          balance: { status: "funded", balanceStroops: "20000000" },
          requiredStroops: requiredReadinessStroops("10000000", "XLM"),
        },
        "balance",
      );
      expect(b.recovery).toMatch(/at least 3 XLM for fees and the entry fee/);
      expect(item({ balance: { status: "unfunded" } }, "balance").recovery).toMatch(
        /GGG never funds wallets/,
      );
    });
    it("checking while the balance loads", () => {
      expect(item({ balance: { status: "checking" } }, "balance").state).toBe("checking");
    });
  });

  describe("rpc", () => {
    it("ok", () => expect(item({}, "rpc")).toMatchObject({ state: "ok", value: "Available" }));
    it.each<[RpcSignal, string, string]>([
      [{ status: "timeout" }, "timeout", "Timed out"],
      [{ status: "error" }, "unavailable", "Unavailable"],
    ])("fails for %j", (rpc, reason, value) => {
      const r = item({ rpc }, "rpc");
      expect(r).toMatchObject({ state: "failure", reason, value });
      expect(r.recovery).toMatch(/Nothing was sent/);
    });
    it("is independent of the wallet", () => {
      expect(item({ wallet: { status: "disconnected" } }, "rpc").state).toBe("ok");
    });
  });

  it("counts multiple failures in the summary", () => {
    const r = evaluateReadiness({
      ...base,
      balance: { status: "unfunded" },
      rpc: { status: "error" },
    });
    expect(r.summary).toBe("Not ready: 2 checks need attention.");
  });
});

describe("requiredReadinessStroops", () => {
  it("adds XLM entry fees but not USDC fees", () => {
    expect(requiredReadinessStroops("10000000", "XLM")).toBe(MIN_TESTNET_XLM_STROOPS + 10_000_000n);
    expect(requiredReadinessStroops("10000000", "USDC")).toBe(MIN_TESTNET_XLM_STROOPS);
    expect(requiredReadinessStroops(0n)).toBe(MIN_TESTNET_XLM_STROOPS);
  });
});
