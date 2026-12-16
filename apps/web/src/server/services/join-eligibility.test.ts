import { describe, expect, it } from "vitest";
import { evaluateJoinEligibility, type JoinEligibilityInput } from "./join-eligibility";

const now = new Date("2026-12-17T12:00:00Z");
const open: JoinEligibilityInput = {
  status: "ACTIVE",
  contractId: "CCONTRACT",
  settlementDeadline: new Date("2026-12-18T12:00:00Z"),
  maxParticipants: 4,
};

describe("evaluateJoinEligibility (#442)", () => {
  it("accepts an active, deployed, unexpired tournament with room", () => {
    expect(evaluateJoinEligibility(open, 3, now)).toEqual({ eligible: true });
  });

  it("accepts an uncapped tournament however many have joined", () => {
    expect(evaluateJoinEligibility({ ...open, maxParticipants: null }, 500, now)).toEqual({
      eligible: true,
    });
  });

  it.each([
    ["CANCELLED", { status: "CANCELLED" }, 0],
    ["FINISHED", { status: "FINISHED" }, 0],
    ["NOT_DEPLOYED", { status: "DRAFT", contractId: null }, 0],
    ["NOT_ACTIVE", { status: "DRAFT" }, 0],
    ["NOT_DEPLOYED", { contractId: null }, 0],
    ["DEADLINE_PASSED", { settlementDeadline: now }, 0],
    ["DEADLINE_PASSED", { settlementDeadline: new Date("2026-12-01T00:00:00Z") }, 0],
    ["FULL", {}, 4],
    ["FULL", { maxParticipants: 2 }, 3],
  ] as const)("refuses with %s", (reason, patch, confirmed) => {
    const result = evaluateJoinEligibility({ ...open, ...patch }, confirmed, now);
    expect(result).toMatchObject({ eligible: false, reason });
    if (!result.eligible) expect(result.message.length).toBeGreaterThan(0);
  });

  it("reports a cancelled tournament as cancelled even when it is also past its deadline", () => {
    const result = evaluateJoinEligibility(
      { ...open, status: "CANCELLED", settlementDeadline: new Date(0) },
      9,
      now,
    );
    expect(result).toMatchObject({ reason: "CANCELLED" });
  });
});
