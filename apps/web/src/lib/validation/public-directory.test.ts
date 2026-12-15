import { describe, expect, it } from "vitest";
import {
  DEFAULT_PUBLIC_PAGE_SIZE,
  PUBLIC_SORTS,
  publicDirectoryQuerySchema,
} from "./public-directory";

const parse = (query: Record<string, string>) => publicDirectoryQuerySchema.safeParse(query);
const firstIssue = (query: Record<string, string>) => {
  const result = parse(query);
  expect(result.success).toBe(false);
  return result.success ? undefined : result.error.issues[0];
};

describe("publicDirectoryQuerySchema", () => {
  it("defaults to page 1 of 20, soonest deadline first, in UTC", () => {
    expect(publicDirectoryQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sort: "deadline_asc",
      tz: "UTC",
      free: false,
    });
    expect(DEFAULT_PUBLIC_PAGE_SIZE).toBe(20);
    expect(PUBLIC_SORTS[0]).toBe("deadline_asc");
  });

  it("treats empty form fields as unset", () => {
    const value = publicDirectoryQuerySchema.parse({
      search: "",
      game: "",
      organizer: "",
      asset: "",
      feeMin: "",
      prizeMax: "",
      page: "",
    });
    expect(value).toEqual(publicDirectoryQuerySchema.parse({}));
  });

  it("trims search text and keeps it literal", () => {
    expect(publicDirectoryQuerySchema.parse({ search: "  50%_off (cup)  " }).search).toBe(
      "50%_off (cup)",
    );
  });

  it("ignores parameters that could widen eligibility", () => {
    const value = publicDirectoryQuerySchema.parse({
      status: "CANCELLED",
      visibility: "UNLISTED",
      organizerId: "someone",
      includeFull: "true",
    });
    expect(value).not.toHaveProperty("status");
    expect(value).not.toHaveProperty("visibility");
    expect(value).not.toHaveProperty("organizerId");
    expect(value).not.toHaveProperty("includeFull");
  });

  it("requires a currency for a prize range", () => {
    expect(firstIssue({ prizeMin: "5" })).toMatchObject({
      path: ["asset"],
      message: "Choose a currency to filter by prize pool",
    });
    expect(parse({ prizeMin: "5", asset: "XLM" }).success).toBe(true);
  });

  it("requires a currency for a fee range, except free entry", () => {
    expect(firstIssue({ feeMin: "1" })).toMatchObject({
      path: ["asset"],
      message: "Choose a currency to filter by entry fee",
    });
    expect(parse({ feeMax: "0" }).success).toBe(true);
    expect(parse({ feeMin: "0", feeMax: "0" }).success).toBe(true);
    expect(parse({ free: "1" }).success).toBe(true);
    expect(publicDirectoryQuerySchema.parse({ free: "1" }).free).toBe(true);
  });

  it("does not combine free entry with a fee range", () => {
    expect(firstIssue({ free: "1", feeMin: "1", asset: "XLM" })).toMatchObject({
      path: ["free"],
      message: "Free entry only can't be combined with an entry fee range",
    });
  });

  it("rejects a minimum above the maximum", () => {
    expect(firstIssue({ asset: "XLM", prizeMin: "5", prizeMax: "4.9999999" })).toMatchObject({
      path: ["prizeMax"],
    });
    expect(firstIssue({ asset: "XLM", feeMin: "2", feeMax: "1" })).toMatchObject({
      path: ["feeMax"],
    });
    expect(parse({ asset: "XLM", feeMin: "1", feeMax: "1" }).success).toBe(true);
  });

  it("rejects amounts with more than 7 decimal places or a sign", () => {
    expect(parse({ asset: "XLM", feeMin: "0.00000001" }).success).toBe(false);
    expect(parse({ asset: "XLM", feeMin: "-1" }).success).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(firstIssue({ deadlineFrom: "2026-12-20", deadlineTo: "2026-12-19" })).toMatchObject({
      path: ["deadlineTo"],
    });
    expect(parse({ deadlineFrom: "2026-12-20", deadlineTo: "2026-12-20" }).success).toBe(true);
  });

  it("rejects an unknown sort, timezone or page size and out-of-range pages", () => {
    expect(parse({ sort: "status_asc" }).success).toBe(false);
    expect(parse({ tz: "Mars/Olympus" }).success).toBe(false);
    expect(parse({ page: "0" }).success).toBe(false);
    expect(parse({ page: "10001" }).success).toBe(false);
    expect(parse({ pageSize: "51" }).success).toBe(false);
    expect(publicDirectoryQuerySchema.parse({ page: "3", pageSize: "50" })).toMatchObject({
      page: 3,
      pageSize: 50,
    });
  });
});
