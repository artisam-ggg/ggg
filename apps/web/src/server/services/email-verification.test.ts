import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
  limit: vi.fn(),
  send: vi.fn(),
  accounts: vi.fn(),
  mailbox: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: mocks.accounts,
    emailVerification: {
      create: mocks.create,
      findUnique: mocks.find,
      updateMany: mocks.update,
      deleteMany: mocks.remove,
    },
  },
}));
vi.mock("@/lib/redis", () => ({ redis: { set: mocks.set, del: mocks.del } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("@/lib/env", () => ({ env: { CSRF_SECRET: "verification-test-secret" } }));
vi.mock("./verification-email", () => ({ sendVerificationEmail: mocks.send }));
vi.mock("./gmail-mailbox", () => ({ checkGmailMailbox: mocks.mailbox }));
import {
  confirmEmailVerification,
  requestEmailVerification,
  requireEmailVerification,
  verificationRateLimit,
  verificationTokenHash,
} from "./email-verification";

const id = "77ef88a5-e9ca-4e99-b4aa-cddfac73e010";
const token = "b".repeat(64);
function record() {
  return {
    id,
    email: "player@gmail.com",
    context: "signup",
    attempts: 0,
    verifiedAt: null,
    consumedAt: null,
    tokenHash: null,
    codeHash: createHmac("sha256", "verification-test-secret").update(`${id}:123456`).digest("hex"),
    expiresAt: new Date(Date.now() + 600_000),
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.accounts.mockResolvedValue([]);
  mocks.mailbox.mockResolvedValue("exists");
  mocks.set.mockResolvedValue("OK");
  mocks.del.mockResolvedValue(1);
  mocks.limit.mockResolvedValue({ ok: true });
  mocks.send.mockResolvedValue(undefined);
  mocks.create.mockResolvedValue({});
  mocks.update.mockResolvedValue({ count: 1 });
  mocks.remove.mockResolvedValue({ count: 1 });
  mocks.find.mockResolvedValue(record());
});

describe("email ownership verification", () => {
  it("sends a six-digit code, stores only its hash, and returns no code or secret", async () => {
    const result = await requestEmailVerification({ purpose: "signup", email: "player@gmail.com" });
    const sentCode = mocks.send.mock.calls[0]?.[1];
    expect(sentCode).toMatch(/^\d{6}$/);
    expect(mocks.send).toHaveBeenCalledWith("player@gmail.com", sentCode, "signup");
    const stored = mocks.create.mock.calls[0]?.[0].data;
    expect(stored.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.codeHash).not.toBe(sentCode);
    expect(result).toMatchObject({ expiresIn: 600, resendAfter: 60 });
    expect(result).not.toHaveProperty("code");
    expect(result).not.toHaveProperty("token");
  });

  it("binds player verification to the tournament and wallet", async () => {
    await requestEmailVerification({
      purpose: "join",
      email: "player@gmail.com",
      tournamentId: "t1",
      playerAddress: "GPLAYER",
    });
    expect(mocks.create.mock.calls[0]?.[0].data.context).toBe("join:t1:GPLAYER");
  });

  it("binds a player challenge to (tournament, wallet) and stores only hashes", async () => {
    await requestEmailVerification({
      purpose: "join",
      email: "player@gmail.com",
      tournamentId: "t1",
      playerAddress: "GPLAYER",
    });
    const data = mocks.create.mock.calls[0]?.[0].data;
    expect(data.context).toBe("join:t1:GPLAYER");
    expect(data.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(data)).not.toMatch(/"code"/);
  });

  it("shares send limits across Gmail dot and plus aliases without storing emails in Redis keys", async () => {
    await requestEmailVerification({ purpose: "signup", email: "p.l.a.y.e.r+test@gmail.com" });
    const firstKey = mocks.set.mock.calls[0]?.[0];
    await requestEmailVerification({ purpose: "signup", email: "player@gmail.com" });
    expect(mocks.set.mock.calls[1]?.[0]).toBe(firstKey);
    expect(firstKey).not.toContain("gmail");
  });

  it.each(["recipient", "cooldown"])(
    "blocks excessive sends through the %s limit",
    async (limit) => {
      if (limit === "recipient") mocks.limit.mockResolvedValue({ ok: false });
      else mocks.set.mockResolvedValue(null);
      await expect(
        requestEmailVerification({ purpose: "signup", email: "player@gmail.com" }),
      ).rejects.toMatchObject({ status: 429 });
      expect(mocks.send).not.toHaveBeenCalled();
    },
  );

  it("throttles a wallet that requests codes for many inboxes (#432)", async () => {
    mocks.limit.mockImplementation(async (key: string) => ({ ok: !key.includes(":wallet:") }));
    await expect(
      requestEmailVerification({
        purpose: "join",
        email: "other@gmail.com",
        tournamentId: "t1",
        playerAddress: "GPLAYER",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", status: 429 });
    const walletKey = mocks.limit.mock.calls.find(([key]) => key.includes(":wallet:"))?.[0];
    expect(walletKey).toBeDefined();
    expect(walletKey).not.toContain("GPLAYER");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("throttles organizer enrollment per account (#432)", async () => {
    mocks.limit.mockImplementation(async (key: string) => ({ ok: !key.includes(":account:") }));
    await expect(
      requestEmailVerification({ purpose: "organizer-enrollment", email: "org@gmail.com" }, "u1"),
    ).rejects.toMatchObject({ status: 429 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("returns one generic response whichever send limit is hit (#432)", async () => {
    const messages = new Set<string>();
    for (const limited of ["recipient", "wallet", "cooldown"]) {
      mocks.limit.mockImplementation(async (key: string) => ({
        ok: !key.includes(`:${limited}:`),
      }));
      mocks.set.mockResolvedValue(limited === "cooldown" ? null : "OK");
      const error = await requestEmailVerification({
        purpose: "join",
        email: "player@gmail.com",
        tournamentId: "t1",
        playerAddress: "GPLAYER",
      }).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: "TOO_MANY_REQUESTS", status: 429 });
      messages.add((error as Error).message);
    }
    mocks.limit.mockResolvedValue({ ok: false });
    const ipError = await verificationRateLimit("127.0.0.1", "confirm").catch((e: unknown) => e);
    messages.add((ipError as Error).message);
    expect(messages.size).toBe(1);
    expect([...messages][0]).not.toMatch(/email|account|wallet|exist/i);
  });

  it("binds organizer enrollment to the signed-in account and requires one", async () => {
    await requestEmailVerification(
      { purpose: "organizer-enrollment", email: "org@gmail.com" },
      "user-1",
    );
    expect(mocks.create.mock.calls[0]?.[0].data.context).toBe("organizer-enrollment:user-1");
    expect(mocks.send).toHaveBeenCalledWith(
      "org@gmail.com",
      expect.any(String),
      "organizer-enrollment",
    );
    await expect(
      requestEmailVerification({ purpose: "organizer-enrollment", email: "org@gmail.com" }),
    ).rejects.toThrow();
  });

  it("refuses a signup code for a Gmail address that does not exist, before creating or sending one", async () => {
    mocks.mailbox.mockResolvedValue("missing");
    await expect(
      requestEmailVerification({ purpose: "signup", email: "typo@gmail.com" }),
    ).rejects.toMatchObject({
      code: "GMAIL_NOT_FOUND",
      status: 422,
      message: expect.stringMatching(/couldn't find that Gmail address/i),
    });
    expect(mocks.mailbox).toHaveBeenCalledWith("typo@gmail.com");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    // No email went out, so the resend cooldown must not block a retry.
    expect(mocks.del).toHaveBeenCalledWith(mocks.set.mock.calls[0]![0]);
  });

  it("refuses a signup code for a Gmail that already has an account, before creating or sending one", async () => {
    mocks.accounts.mockResolvedValue([{ id: "existing" }]);
    await expect(
      requestEmailVerification({ purpose: "signup", email: "player@gmail.com" }),
    ).rejects.toMatchObject({
      code: "EMAIL_ALREADY_REGISTERED",
      status: 409,
      message: expect.stringMatching(/already used by another account.*Sign in/),
    });
    expect(mocks.mailbox).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    // No email went out, so the resend cooldown must not block a retry.
    expect(mocks.del).toHaveBeenCalledWith(mocks.set.mock.calls[0]![0]);
  });

  it("sends no signup code when the account check fails, and hides the reason", async () => {
    mocks.accounts.mockRejectedValue(new Error("private database error"));
    await expect(
      requestEmailVerification({ purpose: "signup", email: "player@gmail.com" }),
    ).rejects.toMatchObject({ code: "VERIFICATION_UNAVAILABLE", status: 503 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.del).toHaveBeenCalledWith(mocks.set.mock.calls[0]![0]);
  });

  it("still lets a Gmail with an account receive a tournament join code", async () => {
    mocks.accounts.mockResolvedValue([{ id: "existing" }]);
    await requestEmailVerification({
      purpose: "join",
      email: "player@gmail.com",
      tournamentId: "t1",
      playerAddress: "GPLAYER",
    });
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("still sends the signup code when Gmail gives no clear answer", async () => {
    mocks.mailbox.mockResolvedValue("unknown");
    await requestEmailVerification({ purpose: "signup", email: "player@gmail.com" });
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("applies send limits before looking up a mailbox or account, so it cannot be used to probe addresses", async () => {
    mocks.limit.mockResolvedValue({ ok: false });
    await expect(
      requestEmailVerification({ purpose: "signup", email: "player@gmail.com" }),
    ).rejects.toMatchObject({ status: 429 });
    expect(mocks.mailbox).not.toHaveBeenCalled();
    expect(mocks.accounts).not.toHaveBeenCalled();
  });

  it("looks up the mailbox for signup only", async () => {
    await requestEmailVerification({
      purpose: "join",
      email: "player@gmail.com",
      tournamentId: "t1",
      playerAddress: "GPLAYER",
    });
    await requestEmailVerification({ purpose: "organizer-enrollment", email: "o@gmail.com" }, "u1");
    expect(mocks.mailbox).not.toHaveBeenCalled();
  });

  it("fails closed when Redis is unavailable", async () => {
    mocks.limit.mockRejectedValue(new Error("private infrastructure error"));
    await expect(verificationRateLimit("127.0.0.1", "send")).rejects.toMatchObject({ status: 503 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("removes unusable challenges after delivery failure without exposing SMTP errors", async () => {
    mocks.send.mockRejectedValue(new Error("SMTP credentials must not leak"));
    await expect(
      requestEmailVerification({ purpose: "signup", email: "player@gmail.com" }),
    ).rejects.toMatchObject({ code: "EMAIL_DELIVERY_FAILED", status: 503 });
    expect(mocks.remove).toHaveBeenCalledWith({ where: { id: expect.any(String) } });
    expect(mocks.del).toHaveBeenCalled();
  });

  it("converts a correct code into an opaque, hashed, short-lived proof", async () => {
    const result = await confirmEmailVerification(id, "123456");
    expect(result.email).toBe("player@gmail.com");
    expect(result.token).toMatch(/^[a-f0-9]{64}$/);
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { verifiedAt: expect.any(Date), tokenHash: verificationTokenHash(result.token) },
      }),
    );
  });

  it("checks again after a correct code, in case the Gmail was registered since, and issues no proof", async () => {
    mocks.accounts.mockResolvedValue([{ id: "existing" }]);
    const error = await confirmEmailVerification(id, "123456").catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "EMAIL_ALREADY_REGISTERED", status: 409 });
    expect((error as Error).message).toMatch(/already used by another account.*Sign in/);
    expect(mocks.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tokenHash: expect.anything() }) }),
    );
  });

  it("never reveals an existing account to a wrong code", async () => {
    mocks.accounts.mockResolvedValue([{ id: "existing" }]);
    await expect(confirmEmailVerification(id, "999999")).rejects.toMatchObject({
      code: "INVALID_VERIFICATION_CODE",
    });
    expect(mocks.accounts).not.toHaveBeenCalled();
  });

  it("checks enrollment against other accounts only, excluding the signed-in organizer", async () => {
    mocks.find.mockResolvedValue({ ...record(), context: "organizer-enrollment:u1" });
    mocks.accounts.mockResolvedValue([{ id: "someone-else" }]);
    await expect(confirmEmailVerification(id, "123456")).rejects.toMatchObject({
      code: "EMAIL_ALREADY_REGISTERED",
      message: expect.stringMatching(/Use a different Gmail address\.$/),
    });
    const sql = mocks.accounts.mock.calls[0]![0] as { values: unknown[] };
    expect(sql.values).toContain("u1");
  });

  it("does not check accounts for a tournament join verification", async () => {
    mocks.find.mockResolvedValue({ ...record(), context: "join:t1:GABC" });
    mocks.accounts.mockResolvedValue([{ id: "existing" }]);
    await expect(confirmEmailVerification(id, "123456")).resolves.toMatchObject({
      email: "player@gmail.com",
    });
    expect(mocks.accounts).not.toHaveBeenCalled();
  });

  it("counts an incorrect guess atomically and returns no proof", async () => {
    await expect(confirmEmailVerification(id, "999999")).rejects.toMatchObject({
      code: "INVALID_VERIFICATION_CODE",
    });
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ attempts: { lt: 5 } }),
        data: { attempts: { increment: 1 } },
      }),
    );
  });

  it.each(["expired", "used", "locked", "missing"])("rejects %s challenges", async (kind) => {
    const value = record();
    mocks.find.mockResolvedValue(
      kind === "missing"
        ? null
        : {
            ...value,
            ...(kind === "expired" ? { expiresAt: new Date(0) } : {}),
            ...(kind === "used" ? { verifiedAt: new Date() } : {}),
            ...(kind === "locked" ? { attempts: 5 } : {}),
          },
    );
    await expect(confirmEmailVerification(id, "123456")).rejects.toMatchObject({
      code: "INVALID_VERIFICATION_CODE",
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects a parallel attempt after the challenge was claimed", async () => {
    mocks.update.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(confirmEmailVerification(id, "123456")).rejects.toMatchObject({
      code: "INVALID_VERIFICATION_CODE",
    });
  });

  it("accepts a proof only for its verified email and context", async () => {
    mocks.find.mockResolvedValue({
      ...record(),
      verifiedAt: new Date(),
      tokenHash: verificationTokenHash(token),
    });
    expect((await requireEmailVerification("PLAYER@gmail.com", token, "signup")).email).toBe(
      "player@gmail.com",
    );
    expect(mocks.find).toHaveBeenCalledWith({ where: { tokenHash: verificationTokenHash(token) } });
  });

  it("accepts a player proof only for the exact tournament and wallet", async () => {
    mocks.find.mockResolvedValue({
      ...record(),
      context: "join:t1:GPLAYER",
      verifiedAt: new Date(),
    });
    await expect(
      requireEmailVerification("player@gmail.com", token, "join:t1:GPLAYER"),
    ).resolves.toMatchObject({ context: "join:t1:GPLAYER" });
  });

  it.each([
    ["signup", "signup"],
    ["another tournament", "join:other:GPLAYER"],
    ["another wallet", "join:t1:OTHERWALLET"],
    ["a wallet-less legacy scope", "join:t1"],
  ])("rejects a player proof scoped to %s", async (_label, context) => {
    mocks.find.mockResolvedValue({ ...record(), context, verifiedAt: new Date() });
    await expect(
      requireEmailVerification("player@gmail.com", token, "join:t1:GPLAYER"),
    ).rejects.toMatchObject({ status: 403 });
  });

  it.each(["different email", "different context", "expired", "unverified", "consumed"])(
    "rejects a proof that is %s",
    async (kind) => {
      mocks.find.mockResolvedValue({
        ...record(),
        verifiedAt: new Date(),
        ...(kind === "different email" ? { email: "other@gmail.com" } : {}),
        ...(kind === "different context" ? { context: "join:other:wallet" } : {}),
        ...(kind === "expired" ? { expiresAt: new Date(0) } : {}),
        ...(kind === "unverified" ? { verifiedAt: null } : {}),
        ...(kind === "consumed" ? { consumedAt: new Date() } : {}),
      });
      await expect(
        requireEmailVerification("player@gmail.com", token, "signup"),
      ).rejects.toMatchObject({ status: 403 });
    },
  );
});
