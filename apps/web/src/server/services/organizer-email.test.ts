import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
  updateUser: vi.fn(),
  consume: vi.fn(),
  requireProof: vi.fn(),
  accounts: vi.fn(),
}));
vi.mock("@/lib/db", () => {
  const tx = {
    emailVerification: { updateMany: mocks.consume },
    user: { update: mocks.updateUser },
  };
  return {
    prisma: {
      user: { findUnique: mocks.findUser },
      $queryRaw: mocks.accounts,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});
vi.mock("./email-verification", async () => {
  class EmailVerificationError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status = 400,
    ) {
      super(message);
    }
  }
  return { EmailVerificationError, requireEmailVerification: mocks.requireProof };
});
import { getOrganizerEmailStatus, saveVerifiedOrganizerEmail } from "./organizer-email";

const verifiedAt = new Date("2026-12-05T10:00:00.000Z");
const token = "c".repeat(64);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.accounts.mockResolvedValue([]);
  mocks.requireProof.mockResolvedValue({ id: "proof-1", email: "org@gmail.com", verifiedAt });
  mocks.consume.mockResolvedValue({ count: 1 });
  mocks.updateUser.mockResolvedValue({ email: "org@gmail.com", emailVerifiedAt: verifiedAt });
});

describe("organizer email enrollment (#432)", () => {
  it("enrolls an existing organizer: consumes the proof and sets email with emailVerifiedAt", async () => {
    const result = await saveVerifiedOrganizerEmail("u1", "org@gmail.com", token);
    expect(mocks.requireProof).toHaveBeenCalledWith(
      "org@gmail.com",
      token,
      "organizer-enrollment:u1",
      expect.anything(),
    );
    expect(mocks.consume).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "proof-1", consumedAt: null }),
      }),
    );
    expect(mocks.updateUser).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: { email: "org@gmail.com", emailVerifiedAt: verifiedAt },
      }),
    );
    expect(result).toEqual({ email: "org@gmail.com", emailVerifiedAt: verifiedAt.toISOString() });
  });

  it("rejects a proof made for a different account or purpose", async () => {
    mocks.requireProof.mockRejectedValue(
      Object.assign(new Error("Verify again"), {
        code: "EMAIL_VERIFICATION_REQUIRED",
        status: 403,
      }),
    );
    await expect(saveVerifiedOrganizerEmail("u1", "org@gmail.com", token)).rejects.toMatchObject({
      status: 403,
    });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("refuses a proof that was consumed in parallel", async () => {
    mocks.consume.mockResolvedValue({ count: 0 });
    await expect(saveVerifiedOrganizerEmail("u1", "org@gmail.com", token)).rejects.toMatchObject({
      code: "EMAIL_VERIFICATION_REQUIRED",
    });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("says an address (or a dot/+tag variant) is used by another account, after the proof", async () => {
    mocks.accounts.mockResolvedValue([{ id: "u2" }]);
    const error = await saveVerifiedOrganizerEmail("u1", "t.aken+x@gmail.com", token).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: "EMAIL_ALREADY_REGISTERED", status: 409 });
    expect((error as Error).message).toBe(
      "This Gmail address is already used by another account. Use a different Gmail address.",
    );
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("reports a unique-constraint race the same way", async () => {
    mocks.updateUser.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    const error = await saveVerifiedOrganizerEmail("u1", "taken@gmail.com", token).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: "EMAIL_ALREADY_REGISTERED", status: 409 });
  });

  it("reports an unverified stored email as no email, so it can't be used for recovery", async () => {
    mocks.findUser.mockResolvedValue({ email: "legacy@gmail.com", emailVerifiedAt: null });
    expect(await getOrganizerEmailStatus("u1")).toEqual({ email: null, emailVerifiedAt: null });
    mocks.findUser.mockResolvedValue({ email: "org@gmail.com", emailVerifiedAt: verifiedAt });
    expect(await getOrganizerEmailStatus("u1")).toEqual({
      email: "org@gmail.com",
      emailVerifiedAt: verifiedAt.toISOString(),
    });
  });

  it("treats legacy organizer rows (email and emailVerifiedAt NULL) as not enrolled", async () => {
    mocks.findUser.mockResolvedValue({ email: null, emailVerifiedAt: null });
    expect(await getOrganizerEmailStatus("legacy")).toEqual({ email: null, emailVerifiedAt: null });
  });
});
