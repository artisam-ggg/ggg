import { describe, it, expect } from "vitest";
import {
  createTournamentSchema,
  submitSchema,
  joinSchema,
  finalizeSchema,
  listQuerySchema,
  assetSchema,
  statusSchema,
  stellarPublicKey,
  stellarContractId,
  i128Amount,
  signedXdr,
} from "./tournament";

// Valid Stellar addresses for testing
const G = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const G2 = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
const G3 = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

const validCreate = {
  name: "Cup",
  gameTitle: "SF6",
  entryFee: "1000",
  asset: "XLM" as const,
  refereeAddress: G,
  organizerAddress: G2,
  settlementDeadline: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
  distributionBps: [6000, 3000, 1000] as [number, number, number],
};

// --- Re-exported Stellar validators ---

describe("re-exported stellar validators", () => {
  it("stellarPublicKey is re-exported and works", () => {
    expect(stellarPublicKey.parse(G)).toBe(G);
    expect(stellarPublicKey.safeParse("bad").success).toBe(false);
  });

  it("stellarContractId is re-exported and works", () => {
    const C = "CCJZ5DGASBWQXR5MPFCJXMBI333XE5U3FSJTNQU7RIKE3P5GN2K2WYD5";
    expect(stellarContractId.parse(C)).toBe(C);
    expect(stellarContractId.safeParse(G).success).toBe(false);
  });

  it("i128Amount is re-exported and works", () => {
    expect(i128Amount.parse(1000n)).toBe(1000n);
    expect(i128Amount.safeParse(0n).success).toBe(false);
    expect(i128Amount.safeParse(-1n).success).toBe(false);
  });

  it("signedXdr is re-exported and works", () => {
    expect(signedXdr.parse("AAAAAgAAAAA=")).toBe("AAAAAgAAAAA=");
    expect(signedXdr.safeParse("").success).toBe(false);
  });
});

// --- assetSchema ---

describe("assetSchema", () => {
  it("accepts XLM and USDC", () => {
    expect(assetSchema.parse("XLM")).toBe("XLM");
    expect(assetSchema.parse("USDC")).toBe("USDC");
  });

  it("rejects unknown assets", () => {
    expect(assetSchema.safeParse("BTC").success).toBe(false);
    expect(assetSchema.safeParse("").success).toBe(false);
  });
});

// --- statusSchema ---

describe("statusSchema", () => {
  it("accepts valid statuses", () => {
    for (const s of ["DRAFT", "ACTIVE", "FINISHED", "CANCELLED"] as const) {
      expect(statusSchema.parse(s)).toBe(s);
    }
  });

  it("rejects invalid status", () => {
    expect(statusSchema.safeParse("PENDING").success).toBe(false);
  });
});

// --- createTournamentSchema ---

describe("createTournamentSchema", () => {
  it("accepts a valid payload", () => {
    const r = createTournamentSchema.safeParse(validCreate);
    expect(r.success).toBe(true);
    if (r.success) {
      // entryFee coerced to bigint
      expect(r.data.entryFee).toBe(1000n);
      expect(r.data.settlementDeadline).toBe(validCreate.settlementDeadline);
    }
  });

  it("rejects bps that do not sum to 10000", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      distributionBps: [6000, 3000, 500],
    });
    expect(r.success).toBe(false);
  });

  it("rejects organizer == referee", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      refereeAddress: G,
      organizerAddress: G,
    });
    expect(r.success).toBe(false);
  });

  it("rejects a past settlement deadline", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      settlementDeadline: Math.floor(Date.now() / 1000) - 1,
    });
    expect(r.success).toBe(false);
  });

  it("rejects a settlement deadline beyond the 90-day horizon", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      settlementDeadline: Math.floor(Date.now() / 1000) + 91 * 24 * 60 * 60,
    });
    expect(r.success).toBe(false);
  });

  it("rejects malformed, fractional, and under-one-hour Unix deadlines", () => {
    const now = Math.floor(Date.now() / 1000);
    for (const settlementDeadline of ["tomorrow", now + 1.5, now + 59 * 60]) {
      expect(createTournamentSchema.safeParse({ ...validCreate, settlementDeadline }).success).toBe(
        false,
      );
    }
  });

  it("rejects missing name", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, name: "" });
    expect(r.success).toBe(false);
  });

  it("rejects name exceeding 120 chars", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, name: "a".repeat(121) });
    expect(r.success).toBe(false);
  });

  it("rejects entryFee of zero (string)", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, entryFee: "0" });
    expect(r.success).toBe(false);
  });

  it("rejects negative entryFee", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, entryFee: "-1" });
    expect(r.success).toBe(false);
  });

  it("rejects non-numeric entryFee string", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, entryFee: "abc" });
    expect(r.success).toBe(false);
  });

  it("accepts optional coverImageKey", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      coverImageKey: "covers/00000000-0000-0000-0000-000000000000.png",
    });
    expect(r.success).toBe(true);
  });

  it("rejects legacy coverImageKey paths", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      coverImageKey: "uploads/abc.png",
    });
    expect(r.success).toBe(false);
  });

  it("rejects a coverImageKey with an invalid UUID shape", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      coverImageKey: "covers/------------------------------------.png",
    });
    expect(r.success).toBe(false);
  });

  it("rejects coverImageKey > 256 chars", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      coverImageKey: "x".repeat(257),
    });
    expect(r.success).toBe(false);
  });

  it("rejects invalid refereeAddress", () => {
    const r = createTournamentSchema.safeParse({ ...validCreate, refereeAddress: "notakey" });
    expect(r.success).toBe(false);
  });

  it("accepts two positive payout ranks", () => {
    const r = createTournamentSchema.safeParse({
      ...validCreate,
      distributionBps: [5000, 5000],
    });
    expect(r.success).toBe(true);
  });

  it("distributionBps summing exactly to 10000 passes", () => {
    const cases: number[][] = [[10000], [5000, 5000], [5000, 3000, 2000], [3334, 3333, 3333]];
    for (const bps of cases) {
      const r = createTournamentSchema.safeParse({ ...validCreate, distributionBps: bps });
      expect(r.success).toBe(true);
    }
  });
});

// --- submitSchema ---

describe("submitSchema", () => {
  it("accepts valid intents", () => {
    for (const intent of ["deploy", "join", "finalize", "cancel"] as const) {
      const r = submitSchema.safeParse({ signedXdr: "AAAAAgAAAAA=", intent });
      expect(r.success).toBe(true);
    }
  });

  it("rejects empty signedXdr", () => {
    expect(submitSchema.safeParse({ signedXdr: "", intent: "join" }).success).toBe(false);
  });

  it("rejects unknown intent", () => {
    expect(submitSchema.safeParse({ signedXdr: "AAAAAgAAAAA=", intent: "unknown" }).success).toBe(
      false,
    );
  });

  it("rejects malformed (non-base64) XDR", () => {
    expect(submitSchema.safeParse({ signedXdr: "!!!", intent: "join" }).success).toBe(false);
  });

  it("accepts a valid base64 XDR string", () => {
    expect(submitSchema.safeParse({ signedXdr: "AAAAAgAAAAA=", intent: "deploy" }).success).toBe(
      true,
    );
  });
});

// --- joinSchema ---

describe("joinSchema", () => {
  it.each([undefined, "", "invalid", "player@", "a".repeat(255) + "@example.com"])(
    "rejects missing or invalid email %s",
    (email) => {
      expect(
        joinSchema.safeParse({
          emailVerificationToken: "a".repeat(64),
          playerAddress: G,
          name: "Player One",
          contactNumber: "+1234567890",
          email,
        }).success,
      ).toBe(false);
    },
  );
  it("trims email addresses", () => {
    expect(
      joinSchema.parse({
        emailVerificationToken: "a".repeat(64),
        playerAddress: G,
        name: "Player One",
        contactNumber: "+1234567890",
        email: "  player@gmail.com  ",
      }).email,
    ).toBe("player@gmail.com");
  });
  it("accepts a valid player address, name, and contact number", () => {
    const r = joinSchema.safeParse({
      emailVerificationToken: "a".repeat(64),
      playerAddress: G,
      name: "Player One",
      contactNumber: "+1-555-123-4567",
      email: "player@gmail.com",
    });
    expect(r.success).toBe(true);
  });

  it("rejects missing or invalid player address", () => {
    expect(
      joinSchema.safeParse({
        emailVerificationToken: "a".repeat(64),
        playerAddress: "bad",
        name: "Player One",
        contactNumber: "+1-555-123-4567",
        email: "player@gmail.com",
      }).success,
    ).toBe(false);
  });

  it("rejects missing or empty name", () => {
    expect(
      joinSchema.safeParse({
        emailVerificationToken: "a".repeat(64),
        playerAddress: G,
        name: "",
        contactNumber: "+1-555-123-4567",
        email: "player@gmail.com",
      }).success,
    ).toBe(false);
  });

  it("rejects names containing offensive language", () => {
    expect(
      joinSchema.safeParse({
        emailVerificationToken: "a".repeat(64),
        playerAddress: G,
        name: "bad_f_u_c_k",
        contactNumber: "+1-555-123-4567",
        email: "player@gmail.com",
      }).success,
    ).toBe(false);
  });

  it("rejects missing or invalid contact number", () => {
    expect(
      joinSchema.safeParse({
        emailVerificationToken: "a".repeat(64),
        playerAddress: G,
        name: "Player One",
        contactNumber: "12",
        email: "player@gmail.com",
      }).success,
    ).toBe(false);
  });
});

// --- finalizeSchema ---

describe("finalizeSchema", () => {
  it("accepts three distinct winners", () => {
    const r = finalizeSchema.safeParse({ winners: [G, G2, G3] });
    expect(r.success).toBe(true);
  });

  it("rejects non-distinct winners (first == second)", () => {
    expect(finalizeSchema.safeParse({ winners: [G, G, G2] }).success).toBe(false);
  });

  it("rejects non-distinct winners (all same)", () => {
    expect(finalizeSchema.safeParse({ winners: [G, G, G] }).success).toBe(false);
  });

  it("rejects non-distinct winners (second == third)", () => {
    expect(finalizeSchema.safeParse({ winners: [G, G2, G2] }).success).toBe(false);
  });

  it("rejects invalid addresses", () => {
    expect(finalizeSchema.safeParse({ winners: ["bad", G2, G3] }).success).toBe(false);
  });
});

// --- listQuerySchema ---

describe("listQuerySchema", () => {
  it("defaults to newest first and 20 per page, also for empty form values", () => {
    expect(listQuerySchema.parse({})).toMatchObject({ sort: "created_desc", take: 20 });
    expect(listQuerySchema.parse({ sort: "", take: "", cursor: "" })).toMatchObject({
      sort: "created_desc",
      take: 20,
      cursor: undefined,
    });
  });

  it.each([
    "created_desc",
    "created_asc",
    "deadline_asc",
    "deadline_desc",
    "prize_desc",
    "prize_asc",
    "status_asc",
    "status_desc",
  ])("accepts the %s sort", (sort) => {
    expect(listQuerySchema.parse({ sort }).sort).toBe(sort);
  });

  it("rejects an unknown sort and an oversized cursor", () => {
    expect(listQuerySchema.safeParse({ sort: "pool" }).error?.issues[0]?.message).toBe(
      "Unknown sort order",
    );
    expect(listQuerySchema.safeParse({ cursor: "x".repeat(65) }).success).toBe(false);
  });

  it("defaults take to 20 and coerces", () => {
    const r = listQuerySchema.parse({});
    expect(r.take).toBe(20);
  });

  it("coerces take from string", () => {
    const r = listQuerySchema.parse({ take: "10" });
    expect(r.take).toBe(10);
  });

  it("rejects take > 50", () => {
    expect(listQuerySchema.safeParse({ take: 51 }).success).toBe(false);
  });

  it("rejects take < 1", () => {
    expect(listQuerySchema.safeParse({ take: 0 }).success).toBe(false);
  });

  it("accepts a valid status filter", () => {
    const r = listQuerySchema.parse({ status: "ACTIVE" });
    expect(r.status).toBe("ACTIVE");
  });

  it("rejects invalid status filter", () => {
    expect(listQuerySchema.safeParse({ status: "PENDING" }).success).toBe(false);
  });

  it("accepts cursor as string", () => {
    const r = listQuerySchema.parse({ cursor: "abc123" });
    expect(r.cursor).toBe("abc123");
  });
});

describe("tournament list filters", () => {
  it("accepts blank bounds, trimmed searches and free-entry prices", () => {
    expect(
      listQuerySchema.parse({
        search: "  Tekken  ",
        game: "  SF6 ",
        deadlineFrom: "",
        minPrice: "",
        maxPrice: "0",
        prizeMin: "",
        asset: "",
        tz: "",
      }),
    ).toMatchObject({
      search: "Tekken",
      game: "SF6",
      deadlineFrom: undefined,
      minPrice: undefined,
      maxPrice: "0",
      prizeMin: undefined,
      asset: undefined,
      tz: "UTC",
    });
  });

  it("accepts every combined filter at once", () => {
    expect(
      listQuerySchema.parse({
        search: "cup",
        status: "ACTIVE",
        game: "SF6",
        asset: "USDC",
        deadlineFrom: "2026-12-07",
        deadlineTo: "2026-12-07",
        tz: "Asia/Manila",
        prizeMin: "10",
        prizeMax: "10",
        minPrice: "1",
        maxPrice: "2",
      }),
    ).toMatchObject({
      status: "ACTIVE",
      asset: "USDC",
      tz: "Asia/Manila",
      prizeMin: "10",
      prizeMax: "10",
    });
  });

  it.each([{ prizeMin: "1" }, { prizeMax: "0" }, { prizeMin: "1", prizeMax: "5" }])(
    "rejects a prize range without a currency %j",
    (input) => {
      const result = listQuerySchema.safeParse(input);
      expect(result.success).toBe(false);
      expect(result.error?.issues).toContainEqual(
        expect.objectContaining({
          path: ["asset"],
          message: "Choose a currency to filter by confirmed prize",
        }),
      );
    },
  );

  it.each([{ minPrice: "1" }, { minPrice: "0", maxPrice: "5" }])(
    "rejects a paid entry-fee range without a currency %j",
    (input) => {
      const result = listQuerySchema.safeParse(input);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Choose a currency to filter by entry fee");
    },
  );

  it.each([{ maxPrice: "0" }, { minPrice: "0", maxPrice: "0" }])(
    "allows the free-entry fee range without a currency %j",
    (input) => {
      expect(listQuerySchema.safeParse(input).success).toBe(true);
    },
  );

  it.each([
    { deadlineFrom: "2026-02-30" },
    { deadlineFrom: "2026-11-04", deadlineTo: "2026-11-03" },
    { minPrice: "2", maxPrice: "1.9999999", asset: "XLM" },
    { prizeMin: "2", prizeMax: "1.9999999", asset: "XLM" },
    { prizeMin: "-1", asset: "XLM" },
    { minPrice: "-1", asset: "XLM" },
    { maxPrice: "1.00000001", asset: "XLM" },
    { prizeMax: "1.00000001", asset: "XLM" },
    { maxPrice: "1e3", asset: "XLM" },
    { minPrice: "abc", maxPrice: "2", asset: "XLM" },
    { maxPrice: "922337203685.4775808", asset: "XLM" },
    { asset: "USD" },
    { tz: "Mars/Olympus" },
    { game: "x".repeat(121) },
    { search: ["foo", "bar"] },
  ])("rejects invalid filters %j", (input) => {
    expect(listQuerySchema.safeParse(input).success).toBe(false);
  });
});

// --- Public discovery (#439) ---

describe("createTournamentSchema — Listed/Unlisted and public organizer name", () => {
  it("defaults to UNLISTED when the choice is omitted", () => {
    const result = createTournamentSchema.safeParse(validCreate);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.visibility).toBe("UNLISTED");
      expect(result.data.organizerPublicName).toBeUndefined();
    }
  });

  it("keeps an explicit UNLISTED choice without a public name", () => {
    const result = createTournamentSchema.safeParse({
      ...validCreate,
      visibility: "UNLISTED",
      organizerPublicName: "   ",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.organizerPublicName).toBeUndefined();
  });

  it("accepts LISTED with a trimmed public organizer name", () => {
    const result = createTournamentSchema.safeParse({
      ...validCreate,
      visibility: "LISTED",
      organizerPublicName: "  Manila Fight Club  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.visibility).toBe("LISTED");
      expect(result.data.organizerPublicName).toBe("Manila Fight Club");
    }
  });

  it("requires a public organizer name for LISTED tournaments", () => {
    const result = createTournamentSchema.safeParse({ ...validCreate, visibility: "LISTED" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path[0] === "organizerPublicName");
      expect(issue?.message).toMatch(/listed tournaments need a public organizer name/i);
    }
  });

  it("rejects an unknown visibility value", () => {
    expect(createTournamentSchema.safeParse({ ...validCreate, visibility: "PUBLIC" }).success).toBe(
      false,
    );
  });

  it.each([
    ["an email address", "host@example.com", /email address or link/i],
    ["a link", "https://example.com/me", /email address or link/i],
    ["a phone number", "Call 0917 555 1234", /phone number/i],
    ["a single character", "A", /at least 2/i],
    ["more than 50 characters", "x".repeat(51), /at most 50/i],
    ["profanity", "fuck club", /inappropriate/i],
  ])("rejects a public organizer name containing %s", (_label, name, message) => {
    const result = createTournamentSchema.safeParse({
      ...validCreate,
      visibility: "UNLISTED",
      organizerPublicName: name,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path[0] === "organizerPublicName");
      expect(issue?.message).toMatch(message);
    }
  });
});
