import { describe, expect, it } from "vitest";
import fixtureText from "../../../contracts/escrow/test-fixtures/payout-parity.txt?raw";
import { buildPayoutReview, calculatePayoutAmounts } from "../src/distribution.js";

interface ParityCase {
  line: string;
  pool: bigint;
  bps: number[];
  amounts: bigint[];
}

// Same fixture the contract test `payout_amounts_match_shared_sdk_parity_fixture` asserts.
const fixture: ParityCase[] = fixtureText
  .split("\n")
  .map((line: string) => line.trim())
  .filter((line: string) => line && !line.startsWith("#"))
  .map((line: string) => {
    const [pool, bps, amounts] = line.split(";");
    return {
      line,
      pool: BigInt(pool!),
      bps: bps!.split(",").map(Number),
      amounts: amounts!.split(",").map(BigInt),
    };
  });

describe("calculatePayoutAmounts", () => {
  it("covers winner-takes-all, Standard 60/30/10 and Custom vectors", () => {
    expect(fixture.length).toBeGreaterThanOrEqual(60);
    const vectors = new Set(fixture.map(({ bps }) => bps.join(",")));
    expect(vectors).toContain("10000");
    expect(vectors).toContain("6000,3000,1000");
    expect(vectors).toContain("5000,1667,1667,1666");
  });

  it.each(fixture)("matches the contract for $line", ({ pool, bps, amounts }) => {
    const result = calculatePayoutAmounts(pool, bps);
    expect(result).toEqual(amounts);
    expect(result.reduce((sum, amount) => sum + amount, 0n)).toBe(pool);
  });

  it("gives indivisible dust to rank 1", () => {
    expect(calculatePayoutAmounts(1n, [6_000, 3_000, 1_000])).toEqual([1n, 0n, 0n]);
    expect(calculatePayoutAmounts(15_000_001n, [6_000, 3_000, 1_000])).toEqual([
      9_000_001n,
      4_500_000n,
      1_500_000n,
    ]);
  });

  it.each([
    [-1n, [10_000]],
    [1n << 127n, [10_000]],
    [1n, [6_000, 3_000, 999]],
    [1n, []],
    [1n, [5_000.5, 4_999.5]],
    [1n, Array.from({ length: 11 }, () => 909)],
  ])("rejects pool %s with distribution %j", (pool, bps) => {
    expect(() => calculatePayoutAmounts(pool, bps)).toThrow(RangeError);
  });
});

describe("buildPayoutReview", () => {
  it("returns rank-ordered rows matching the payout vector", () => {
    expect(buildPayoutReview(100_000_000n, [6_000, 3_000, 1_000])).toEqual([
      { rank: 1, bps: 6_000, amount: 60_000_000n },
      { rank: 2, bps: 3_000, amount: 30_000_000n },
      { rank: 3, bps: 1_000, amount: 10_000_000n },
    ]);
  });
});
