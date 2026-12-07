import { describe, expect, it } from "vitest";
import { tokenUnits } from "./token-amount";
import { createTournamentSchema, sponsorshipActionSchema } from "./validation/tournament";

const terms = {
  name: "Free Cup",
  gameTitle: "SF6",
  asset: "XLM",
  organizerAddress: "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB",
  refereeAddress: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
  distributionBps: [10000],
  settlementDeadline: Math.floor(Date.now() / 1000) + 86400,
};

describe("exact sponsored token amounts", () => {
  it("converts seven-decimal XLM/USDC values without float arithmetic", () => {
    expect(tokenUnits("100")).toBe(1_000_000_000n);
    expect(tokenUnits("0.0000001")).toBe(1n);
    expect(tokenUnits("123456789.1234567")).toBe(1_234_567_891_234_567n);
    expect(tokenUnits("0")).toBe(0n);
  });
  it.each(["-1", "1.00000001", "1e2", "1.2.3", " 1", "", ".1", "999999999999"])(
    "rejects malformed/unsupported precision or storage overflow: %s",
    (value) => {
      expect(() => tokenUnits(value)).toThrow();
    },
  );
  it("allows free entry with or without an initial prize, and keeps paid entry positive", () => {
    expect(
      createTournamentSchema.parse({ ...terms, entryMode: "FREE", entryFee: "0" }).sponsoredPrize,
    ).toBe(0n);
    expect(
      createTournamentSchema.parse({
        ...terms,
        entryMode: "FREE",
        entryFee: "0",
        sponsoredPrize: "1000000000",
      }).sponsoredPrize,
    ).toBe(1_000_000_000n);
    expect(createTournamentSchema.safeParse({ ...terms, entryFee: "0" }).success).toBe(false);
    expect(
      createTournamentSchema.safeParse({ ...terms, entryMode: "FREE", entryFee: "1" }).success,
    ).toBe(false);
    expect(
      createTournamentSchema.safeParse({ ...terms, entryMode: "FREE", entryFee: "-1" }).success,
    ).toBe(false);
    expect(createTournamentSchema.parse({ ...terms, entryFee: "1" }).entryMode).toBe("PAID");
  });
  it.each(["-1", "1e3", "1.5", "0x10", "9223372036854775808"])(
    "rejects invalid sponsorship API amounts: %s",
    (amount) => {
      expect(
        createTournamentSchema.safeParse({
          ...terms,
          entryMode: "FREE",
          entryFee: "0",
          sponsoredPrize: amount,
        }).success,
      ).toBe(false);
      expect(sponsorshipActionSchema.safeParse({ action: "FUND", amount }).success).toBe(false);
    },
  );
  it("requires positive top-ups and accepts a return action without client-selected recipient", () => {
    expect(sponsorshipActionSchema.safeParse({ action: "FUND", amount: "0" }).success).toBe(false);
    expect(sponsorshipActionSchema.parse({ action: "FUND", amount: "1" })).toEqual({
      action: "FUND",
      amount: 1n,
    });
    expect(sponsorshipActionSchema.parse({ action: "REFUND", recipient: "attacker" })).toEqual({
      action: "REFUND",
    });
  });
});
