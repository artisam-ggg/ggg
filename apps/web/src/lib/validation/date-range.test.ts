import { describe, expect, it } from "vitest";
import { adminUserListQuerySchema, adminTournamentListQuerySchema } from "./admin";
import { utcDateRange } from "./date-range";

describe.each([adminUserListQuerySchema, adminTournamentListQuerySchema])(
  "management date ranges",
  (schema) => {
    it.each([
      { startDate: "2026-02-30" },
      { endDate: "2026-13-01" },
      { startDate: "2026-10-26", endDate: "2026-10-01" },
      { startDate: ["2026-10-01", "2026-10-02"] },
    ])("rejects invalid dates: %j", (query) => {
      expect(schema.safeParse(query).success).toBe(false);
    });
    it.each([
      { startDate: "2026-10-01" },
      { endDate: "2026-10-26" },
      { startDate: "", endDate: "" },
      { startDate: "2024-02-29", endDate: "2024-02-29" },
    ])("accepts one-sided, empty and inclusive ranges: %j", (query) => {
      expect(schema.safeParse(query).success).toBe(true);
    });
  },
);

it("includes the entire selected UTC end date, including leap days", () => {
  expect(utcDateRange({ startDate: "2024-02-29", endDate: "2024-02-29" })).toEqual({
    gte: new Date("2024-02-29T00:00:00Z"),
    lt: new Date("2024-03-01T00:00:00Z"),
  });
  expect(utcDateRange({ endDate: "2026-10-26" })).toEqual({ lt: new Date("2026-10-27T00:00:00Z") });
});
