import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { createTournamentSchema } from "./tournament";

const input = {
  name: "Capacity cup",
  gameTitle: "Chess",
  entryFee: "1",
  asset: "XLM",
  organizerAddress: Keypair.random().publicKey(),
  refereeAddress: Keypair.random().publicKey(),
  settlementDeadline: Math.floor(Date.now() / 1000) + 7200,
  distributionBps: [6000, 3000, 1000],
};
describe("participant capacity", () => {
  it("defaults new tournaments to the contract ceiling", () => {
    expect(createTournamentSchema.parse(input).maxParticipants).toBe(100);
  });
  it.each([0, -1, 101, 3.5, "32", 2, Number.NaN])("rejects invalid cap %s", (maxParticipants) => {
    expect(createTournamentSchema.safeParse({ ...input, maxParticipants }).success).toBe(false);
  });
  it.each([3, 32, 100])("accepts cap %s", (maxParticipants) => {
    expect(createTournamentSchema.parse({ ...input, maxParticipants }).maxParticipants).toBe(
      maxParticipants,
    );
  });
});
