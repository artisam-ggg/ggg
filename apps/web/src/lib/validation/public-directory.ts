import { z } from "zod";
import { isValidTimeZone } from "@/lib/time-zone";
import {
  assetSchema,
  checkAmountOrder,
  emptyToUndefined,
  filterAmount,
  isZeroAmount,
} from "./tournament";

/**
 * Public directory sort orders (#440, #441). Each has a fixed tiebreaker in the
 * service (deadline, newest, then ID), so pages never repeat or skip a row.
 */
export const PUBLIC_SORTS = [
  "deadline_asc",
  "deadline_desc",
  "created_desc",
  "prize_desc",
  "prize_asc",
  "fee_asc",
  "fee_desc",
  "name_asc",
  "game_asc",
  "organizer_asc",
] as const;
export type PublicSort = (typeof PUBLIC_SORTS)[number];
export const DEFAULT_PUBLIC_SORT: PublicSort = "deadline_asc";
export const PUBLIC_PAGE_SIZES = [10, 20, 50] as const;
export const DEFAULT_PUBLIC_PAGE_SIZE = 20;
export const MAX_PUBLIC_PAGE = 10_000;

const optionalText = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().min(1).max(max).optional());

/**
 * Anonymous directory query, shared by GET /api/tournaments/public and /discover.
 * Only these keys are read; anything else in the query string (status,
 * visibility, organizer IDs) is dropped, so no parameter can widen eligibility.
 */
export const publicDirectoryQuerySchema = z
  .object({
    // Tournament name, game or organizer public name (contains, case-insensitive).
    search: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
    game: optionalText(120),
    organizer: optionalText(80),
    asset: z.preprocess(emptyToUndefined, assetSchema.optional()),
    // Inclusive calendar dates in `tz`, converted to UTC by the service.
    deadlineFrom: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    deadlineTo: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    tz: z.preprocess(
      emptyToUndefined,
      z.string().refine(isValidTimeZone, "Unknown timezone").default("UTC"),
    ),
    // Latest confirmed pool, including confirmed sponsorship, in asset units.
    prizeMin: z.preprocess(emptyToUndefined, filterAmount("Prize pool")),
    prizeMax: z.preprocess(emptyToUndefined, filterAmount("Prize pool")),
    feeMin: z.preprocess(emptyToUndefined, filterAmount("Entry fee")),
    feeMax: z.preprocess(emptyToUndefined, filterAmount("Entry fee")),
    // "Free entry only" checkbox.
    free: z.preprocess(
      (value) => value === "1" || value === "true" || value === "on" || value === true,
      z.boolean(),
    ),
    sort: z.preprocess(
      emptyToUndefined,
      z.enum(PUBLIC_SORTS, "Unknown sort order").default(DEFAULT_PUBLIC_SORT),
    ),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int()
        .min(1, "Page must be 1 or more")
        .max(MAX_PUBLIC_PAGE, "Page is too large")
        .default(1),
    ),
    pageSize: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(DEFAULT_PUBLIC_PAGE_SIZE),
    ),
  })
  .superRefine((value, ctx) => {
    if (value.deadlineFrom && value.deadlineTo && value.deadlineFrom > value.deadlineTo) {
      ctx.addIssue({
        code: "custom",
        path: ["deadlineTo"],
        message: "Deadline end date must be on or after the start date",
      });
    }
    // Amounts only compare within one asset.
    if ((value.prizeMin !== undefined || value.prizeMax !== undefined) && !value.asset) {
      ctx.addIssue({
        code: "custom",
        path: ["asset"],
        message: "Choose a currency to filter by prize pool",
      });
    }
    const hasFeeRange = value.feeMin !== undefined || value.feeMax !== undefined;
    if (value.free && hasFeeRange) {
      ctx.addIssue({
        code: "custom",
        path: ["free"],
        message: "Free entry only can't be combined with an entry fee range",
      });
    }
    // Free entry (a zero-only fee range) means the same thing in every asset.
    const freeEntryOnly =
      isZeroAmount(value.feeMax) && (value.feeMin === undefined || isZeroAmount(value.feeMin));
    if (hasFeeRange && !freeEntryOnly && !value.asset) {
      ctx.addIssue({
        code: "custom",
        path: ["asset"],
        message: "Choose a currency to filter by entry fee",
      });
    }
    checkAmountOrder(
      ctx,
      value.prizeMin,
      value.prizeMax,
      "prizeMax",
      "Maximum prize pool must be at least the minimum",
    );
    checkAmountOrder(
      ctx,
      value.feeMin,
      value.feeMax,
      "feeMax",
      "Maximum entry fee must be at least the minimum",
    );
  });
export type PublicDirectoryQuery = z.infer<typeof publicDirectoryQuerySchema>;
