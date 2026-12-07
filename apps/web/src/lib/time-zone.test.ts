import { describe, expect, it } from "vitest";
import { isValidTimeZone, zonedDateRangeToUtc } from "./time-zone";

describe("isValidTimeZone", () => {
  it.each(["UTC", "Asia/Manila", "America/New_York", "Asia/Kolkata"])("accepts %s", (tz) => {
    expect(isValidTimeZone(tz)).toBe(true);
  });

  it.each(["", "Mars/Olympus", "GMT+99", "Asia/Manila; DROP"])("rejects %j", (tz) => {
    expect(isValidTimeZone(tz)).toBe(false);
  });
});

describe("zonedDateRangeToUtc", () => {
  it("treats UTC dates as whole UTC days, end exclusive at the next midnight", () => {
    expect(zonedDateRangeToUtc("2026-12-07", "2026-12-09", "UTC")).toEqual({
      gte: new Date("2026-12-07T00:00:00.000Z"),
      lt: new Date("2026-12-10T00:00:00.000Z"),
    });
  });

  it("converts calendar days in a positive-offset zone (Asia/Manila, UTC+8)", () => {
    expect(zonedDateRangeToUtc("2026-12-07", "2026-12-07", "Asia/Manila")).toEqual({
      gte: new Date("2026-12-06T16:00:00.000Z"),
      lt: new Date("2026-12-07T16:00:00.000Z"),
    });
  });

  it("converts calendar days in a negative-offset zone (America/New_York, UTC-5 in winter)", () => {
    expect(zonedDateRangeToUtc("2026-12-07", undefined, "America/New_York")).toEqual({
      gte: new Date("2026-12-07T05:00:00.000Z"),
    });
  });

  it("handles a half-hour offset (Asia/Kolkata, UTC+5:30)", () => {
    expect(zonedDateRangeToUtc(undefined, "2026-12-07", "Asia/Kolkata")).toEqual({
      lt: new Date("2026-12-07T18:30:00.000Z"),
    });
  });

  it("uses each day's own offset across a DST change (New York, 2026-03-08 is 23h long)", () => {
    expect(zonedDateRangeToUtc("2026-03-08", "2026-03-08", "America/New_York")).toEqual({
      gte: new Date("2026-03-08T05:00:00.000Z"),
      lt: new Date("2026-03-09T04:00:00.000Z"),
    });
  });

  it("returns an empty range when no bounds are given", () => {
    expect(zonedDateRangeToUtc(undefined, undefined, "UTC")).toEqual({});
  });
});
