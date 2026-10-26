import { describe, expect, it } from "vitest";
import {
  adminActivityQuerySchema,
  activityDateRange,
  activityQueryParams,
  readActivitySearchParams,
} from "./admin-activity";

describe("activity filters", () => {
  it("round-trips multiple selections and special characters without losing values", () => {
    const query = adminActivityQuerySchema.parse({
      source: "events",
      search: "Cup & Player",
      take: 50,
      page: 3,
      days: 7,
      startDate: "2024-02-29",
      endDate: "2024-02-29",
      status: ["CONFIRMED", "SUBMITTED"],
      role: ["PLAYER", "REFEREE"],
      activity: ["REGISTERED", "FINALIZED"],
    });
    expect(
      adminActivityQuerySchema.parse(readActivitySearchParams(activityQueryParams(query))),
    ).toEqual(query);
    expect(activityDateRange(query)).toEqual({
      gte: new Date("2024-02-29T00:00:00Z"),
      lt: new Date("2024-03-01T00:00:00Z"),
    });
  });
  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: "invalid" },
    { page: 1_000_001 },
    { startDate: "2026-02-30" },
    { endDate: "2026-13-01" },
    { startDate: "2026-10-24", endDate: "2026-10-23" },
    { role: "SUPERADMIN" },
    { status: Array(31).fill("CONFIRMED") },
    { activity: "x".repeat(81) },
    { startDate: "2026-10-23' OR 1=1 --" },
  ])("rejects invalid filters %j", (input) => {
    expect(adminActivityQuerySchema.safeParse(input).success).toBe(false);
  });
  it("deduplicates selections and rejects repeated scalar query parameters", () => {
    expect(adminActivityQuerySchema.parse({ role: ["PLAYER", "PLAYER"] }).role).toEqual(["PLAYER"]);
    expect(
      adminActivityQuerySchema.safeParse(
        readActivitySearchParams(new URLSearchParams("source=events&source=wallets")),
      ).success,
    ).toBe(false);
  });
});
