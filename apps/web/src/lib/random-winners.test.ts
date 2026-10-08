import { describe, expect, it, vi } from "vitest";
import { selectRandomWinners } from "./random-winners";

describe("referee-assisted random selection", () => {
  it("selects ordered distinct winners without mutating the roster", () => {
    const roster = ["A", "B", "C", "D", "B"];
    expect(selectRandomWinners(roster, 3, () => 1)).toEqual(["B", "C", "D"]);
    expect(roster).toEqual(["A", "B", "C", "D", "B"]);
  });
  it("discards the biased remainder of the uint32 range", () => {
    const random = vi.fn().mockReturnValueOnce(0xffffffff).mockReturnValueOnce(2);
    expect(selectRandomWinners(["A", "B", "C"], 1, random)).toEqual(["C"]);
    expect(random).toHaveBeenCalledTimes(2);
  });
  it.each([1, 10])("supports %s payout ranks", (count) => {
    const winners = selectRandomWinners(
      Array.from({ length: 10 }, (_, i) => String(i)),
      count,
      () => 0,
    );
    expect(winners).toHaveLength(count);
    expect(new Set(winners).size).toBe(count);
  });
  it.each([0, 11, 1.5, 3])("rejects impossible count %s", (count) => {
    expect(() => selectRandomWinners(["A", "B", "A"], count, () => 0)).toThrow();
  });
  it("uses cryptographically secure browser randomness by default", () => {
    const random = vi.spyOn(crypto, "getRandomValues");
    expect(selectRandomWinners(["A"], 1)).toEqual(["A"]);
    expect(random).toHaveBeenCalled();
    random.mockRestore();
  });
});
