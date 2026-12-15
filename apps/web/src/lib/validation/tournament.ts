import { z } from "zod";
import {
  isValidEscrowPublicKey,
  isValidEscrowContractId,
  isValidEscrowAmount,
  isValidEscrowDistribution,
} from "@goodgameguild/escrow-sdk";
import { Asset, TournamentStatus, TournamentVisibility } from "@/generated/prisma/enums";
import { gmailSchema, emailVerificationTokenSchema } from "./email-verification";
import { isValidTimeZone } from "@/lib/time-zone";
import {
  containsProfanityOrHateSpeech,
  validateContactNumber,
  validateParticipantName,
} from "./name-filter";

/** Conservative, uniform maximum settlement window for every supported network. */
export const MIN_SETTLEMENT_LEAD_TIME_SECS = 60 * 60;
/** Matches the Testnet-safe horizon enforced by the escrow contract (#215). */
export const MAX_SETTLEMENT_HORIZON_SECS = 90 * 24 * 60 * 60;

export const stellarPublicKey = z
  .string()
  .refine(isValidEscrowPublicKey, "Invalid Stellar public key");
export const stellarContractId = z.string().refine(isValidEscrowContractId, "Invalid contract ID");
export const i128Amount = z.bigint().refine(isValidEscrowAmount, "Amount must be a positive i128");
export const signedXdr = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/);

// --- Enums ---

export const assetSchema = z.enum(Asset);
export type AssetValue = z.infer<typeof assetSchema>;

export const statusSchema = z.enum(TournamentStatus);
export type TournamentStatusValue = z.infer<typeof statusSchema>;

// --- Coercing amount: JSON sends strings; BigInt end-to-end ---

export const i128AmountFromString = z
  .string()
  .min(1, "Amount required")
  .transform((s, ctx) => {
    try {
      return BigInt(s);
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid integer string" });
      return z.NEVER;
    }
  })
  .pipe(i128Amount);

const nonnegativeAmountFromString = z
  .string()
  .regex(/^\d{1,19}$/, "Amount must be an unsigned integer in token units")
  .transform((s) => BigInt(s))
  .pipe(z.bigint().min(0n).max(9_223_372_036_854_775_807n));
export const fundPrizeSchema = z.object({
  amount: nonnegativeAmountFromString.pipe(z.bigint().positive()),
});
export const sponsorshipActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("FUND"), amount: fundPrizeSchema.shape.amount }),
  z.object({ action: z.literal("REFUND") }),
]);

// --- Public discovery (#439) ---

export const visibilitySchema = z.enum(TournamentVisibility);
export type TournamentVisibilityValue = z.infer<typeof visibilitySchema>;

export const ORGANIZER_PUBLIC_NAME_MAX = 50;

/**
 * The host name shown on public tournament pages. It must not double as a
 * private contact channel, so emails, URLs and phone-like digit runs are rejected.
 */
export const organizerPublicNameSchema = z
  .string()
  .trim()
  .min(2, "Public organizer name must be at least 2 characters")
  .max(
    ORGANIZER_PUBLIC_NAME_MAX,
    `Public organizer name must be at most ${ORGANIZER_PUBLIC_NAME_MAX} characters`,
  )
  .refine(
    (value) => !/@|https?:\/\/|www\./i.test(value),
    "Public organizer name cannot contain an email address or link",
  )
  .refine(
    (value) => (value.match(/\d/g) ?? []).length < 7,
    "Public organizer name cannot contain a phone number",
  )
  .refine(
    (value) => !containsProfanityOrHateSpeech(value),
    "Public organizer name contains inappropriate language",
  );

// --- createTournamentSchema ---

export const coverImageKeySchema = z
  .string()
  .regex(/^covers\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/);

export const createTournamentSchema = z
  .object({
    name: z.string().min(1).max(120),
    gameTitle: z.string().min(1).max(120),
    entryMode: z.enum(["PAID", "FREE"]).default("PAID"),
    entryFee: nonnegativeAmountFromString,
    sponsoredPrize: nonnegativeAmountFromString.default(0n),
    maxParticipants: z.number().int().min(1).max(100).default(100),
    asset: assetSchema,
    refereeAddress: stellarPublicKey,
    organizerAddress: stellarPublicKey,
    // An integer UTC Unix timestamp is unambiguous and can be passed to Soroban unchanged.
    settlementDeadline: z.coerce.number().int().nonnegative(),
    distributionBps: z.array(z.number()).min(1).max(10).refine(isValidEscrowDistribution, {
      message: "Split must contain 1–10 positive ranks totaling 10000 basis points",
    }),
    coverImageKey: coverImageKeySchema.optional(),
    // Opt-in: omitted means UNLISTED, matching the migration default for old rows.
    visibility: visibilitySchema.default("UNLISTED"),
    organizerPublicName: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      organizerPublicNameSchema.optional(),
    ),
  })
  .refine((v) => v.organizerAddress !== v.refereeAddress, {
    message: "Organizer and referee must differ",
    path: ["refereeAddress"],
  })
  .superRefine((v, ctx) => {
    if (v.visibility === "LISTED" && !v.organizerPublicName) {
      ctx.addIssue({
        code: "custom",
        path: ["organizerPublicName"],
        message: "Listed tournaments need a public organizer name",
      });
    }
    if (
      (v.entryMode === "FREE" && v.entryFee !== 0n) ||
      (v.entryMode === "PAID" && v.entryFee <= 0n)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["entryFee"],
        message: "Free entry requires zero; paid entry requires a positive fee",
      });
    }
    if (v.maxParticipants < v.distributionBps.length) {
      ctx.addIssue({
        code: "custom",
        message: "Participant cap must accommodate every payout rank",
        path: ["maxParticipants"],
      });
    }
    const now = Math.floor(Date.now() / 1000);
    if (v.settlementDeadline <= now) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Settlement deadline must be in the future",
        path: ["settlementDeadline"],
      });
    } else if (v.settlementDeadline - now < MIN_SETTLEMENT_LEAD_TIME_SECS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Settlement deadline must be at least one hour away",
        path: ["settlementDeadline"],
      });
    } else if (v.settlementDeadline - now > MAX_SETTLEMENT_HORIZON_SECS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Settlement deadline must be within 90 days",
        path: ["settlementDeadline"],
      });
    }
  });

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

// --- submitSchema ---

export const submitSchema = z.object({
  signedXdr,
  intent: z.enum([
    "deploy",
    "join",
    "claim_refund",
    "finalize",
    "cancel",
    "fund_prize",
    "claim_sponsorship_refund",
  ]),
});
export type SubmitInput = z.infer<typeof submitSchema>;

// --- joinSchema ---

export const participantNameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(50, "Name must be at most 50 characters")
  .superRefine((val, ctx) => {
    const res = validateParticipantName(val);
    if (!res.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error ?? "Invalid name" });
    }
  });

export const participantContactSchema = z
  .string()
  .trim()
  .min(5, "Contact number must be at least 5 characters")
  .max(30, "Contact number must be at most 30 characters")
  .superRefine((val, ctx) => {
    const res = validateContactNumber(val);
    if (!res.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error ?? "Invalid contact number" });
    }
  });

export const participantEmailSchema = gmailSchema;

export const joinSchema = z.object({
  playerAddress: stellarPublicKey,
  name: participantNameSchema,
  contactNumber: participantContactSchema,
  email: participantEmailSchema,
  emailVerificationToken: emailVerificationTokenSchema,
});
export type JoinInput = z.infer<typeof joinSchema>;

export const participationQuerySchema = z.object({ playerAddress: stellarPublicKey });

export const refundClaimSchema = z.object({
  playerAddress: stellarPublicKey,
  submitterAddress: stellarPublicKey,
});
export type RefundClaimInput = z.infer<typeof refundClaimSchema>;

export const tournamentParamsSchema = z.object({ id: z.string().cuid() });

// --- finalizeSchema ---

export const finalizeSchema = z
  .object({ winners: z.array(stellarPublicKey).min(1).max(10) })
  .refine((v) => new Set(v.winners).size === v.winners.length, {
    message: "Winners must be distinct",
  });
export type FinalizeInput = z.infer<typeof finalizeSchema>;

// --- listQuerySchema ---

/** Convert a validated decimal token amount without floating-point rounding. */
export function filterPriceToStroops(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 10_000_000n + BigInt(fraction.padEnd(7, "0"));
}

const FILTER_AMOUNT = /^\d{1,12}(\.\d{1,7})?$/;
const MAX_I64 = 9_223_372_036_854_775_807n;

export const filterAmount = (label: string) =>
  z
    .string()
    .trim()
    .regex(FILTER_AMOUNT, `${label} must be nonnegative with at most 7 decimal places`)
    .refine(
      (value) => !FILTER_AMOUNT.test(value) || filterPriceToStroops(value) <= MAX_I64,
      `${label} is too large`,
    )
    .optional();
export const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

/** Adds an issue when both bounds parse and min > max. */
export function checkAmountOrder(
  ctx: z.RefinementCtx,
  min: string | undefined,
  max: string | undefined,
  path: string,
  message: string,
) {
  if (
    min !== undefined &&
    max !== undefined &&
    FILTER_AMOUNT.test(min) &&
    FILTER_AMOUNT.test(max) &&
    filterPriceToStroops(min) > filterPriceToStroops(max)
  ) {
    ctx.addIssue({ code: "custom", path: [path], message });
  }
}

/**
 * Dashboard sort orders (#435). Each has a fixed tiebreaker in the service, so
 * pages never repeat or skip a row when the sort values tie.
 */
export const DASHBOARD_SORTS = [
  "created_desc",
  "created_asc",
  "deadline_asc",
  "deadline_desc",
  "prize_desc",
  "prize_asc",
  "status_asc",
  "status_desc",
] as const;
export type DashboardSort = (typeof DASHBOARD_SORTS)[number];
export const DEFAULT_DASHBOARD_SORT: DashboardSort = "created_desc";
export const DASHBOARD_PAGE_SIZES = [10, 20, 50] as const;
export const DEFAULT_DASHBOARD_PAGE_SIZE = 20;

export const isZeroAmount = (value: string | undefined) =>
  value !== undefined && FILTER_AMOUNT.test(value) && filterPriceToStroops(value) === 0n;

/**
 * Organizer dashboard query (#434). One schema serves the page and
 * GET /api/tournaments; the service always adds `organizerId = session user`.
 */
export const listQuerySchema = z
  .object({
    status: z.preprocess(emptyToUndefined, statusSchema.optional()),
    cursor: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(64).optional()),
    take: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).default(DEFAULT_DASHBOARD_PAGE_SIZE),
    ),
    sort: z.preprocess(
      emptyToUndefined,
      z.enum(DASHBOARD_SORTS, "Unknown sort order").default(DEFAULT_DASHBOARD_SORT),
    ),
    // Matches tournament name or game (contains), or a tournament ID (exact).
    search: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
    game: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(120).optional()),
    asset: z.preprocess(emptyToUndefined, assetSchema.optional()),
    // Inclusive calendar dates in `tz`, converted to UTC by the service.
    deadlineFrom: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    deadlineTo: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    tz: z.preprocess(
      emptyToUndefined,
      z.string().refine(isValidTimeZone, "Unknown timezone").default("UTC"),
    ),
    // Latest confirmed pool, including confirmed sponsorship, in asset units.
    prizeMin: z.preprocess(emptyToUndefined, filterAmount("Confirmed prize")),
    prizeMax: z.preprocess(emptyToUndefined, filterAmount("Confirmed prize")),
    minPrice: z.preprocess(emptyToUndefined, filterAmount("Entry fee")),
    maxPrice: z.preprocess(emptyToUndefined, filterAmount("Entry fee")),
  })
  .superRefine((value, ctx) => {
    if (value.deadlineFrom && value.deadlineTo && value.deadlineFrom > value.deadlineTo) {
      ctx.addIssue({
        code: "custom",
        path: ["deadlineTo"],
        message: "Deadline end date must be on or after the start date",
      });
    }
    // Amounts only compare within one asset (SOW §4.2).
    if ((value.prizeMin !== undefined || value.prizeMax !== undefined) && !value.asset) {
      ctx.addIssue({
        code: "custom",
        path: ["asset"],
        message: "Choose a currency to filter by confirmed prize",
      });
    }
    // Free entry (a zero-only fee range) means the same thing in every asset.
    const freeEntryOnly =
      isZeroAmount(value.maxPrice) &&
      (value.minPrice === undefined || isZeroAmount(value.minPrice));
    if (
      (value.minPrice !== undefined || value.maxPrice !== undefined) &&
      !freeEntryOnly &&
      !value.asset
    ) {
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
      "Maximum confirmed prize must be at least the minimum",
    );
    checkAmountOrder(
      ctx,
      value.minPrice,
      value.maxPrice,
      "maxPrice",
      "Maximum entry fee must be at least the minimum",
    );
  });
export type ListQueryInput = z.infer<typeof listQuerySchema>;

export const uploadFileSchema = z
  .custom<Blob>(
    (value): value is Blob =>
      typeof value === "object" &&
      value !== null &&
      "arrayBuffer" in value &&
      "size" in value &&
      "type" in value,
    "An image file is required",
  )
  .refine(
    (file) => ["image/png", "image/jpeg", "image/webp"].includes(file.type),
    "Invalid file type. Upload a PNG, JPEG, or WEBP image.",
  )
  .refine(
    (file) => file.size > 0 && file.size <= 5 * 1024 * 1024,
    "Image must be no larger than 5 MB.",
  );
