import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
  findToken: vi.fn(),
  createToken: vi.fn(),
  deleteTokens: vi.fn(),
  consumeToken: vi.fn(),
  updateUser: vi.fn(),
  limit: vi.fn(),
  send: vi.fn(),
  revokeAll: vi.fn(),
  hash: vi.fn(),
}));
vi.mock("@/lib/db", () => {
  const passwordResetToken = {
    findUnique: mocks.findToken,
    create: mocks.createToken,
    deleteMany: mocks.deleteTokens,
    updateMany: mocks.consumeToken,
  };
  const tx = { passwordResetToken, user: { update: mocks.updateUser } };
  return {
    prisma: {
      user: { findUnique: mocks.findUser },
      passwordResetToken,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://beta.app.ggg.quest" } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("@/lib/session-store", () => ({ revokeAllForUser: mocks.revokeAll }));
vi.mock("@/lib/password", () => ({ hashPassword: mocks.hash }));
vi.mock("./password-reset-email", () => ({ sendPasswordResetEmail: mocks.send }));
import { PASSWORD_RESET_TTL_MS, requestPasswordReset, resetPassword } from "./password-reset";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const verifiedAt = new Date("2026-12-05T10:00:00.000Z");
const organizer = { id: "u1", email: "org@gmail.com", emailVerifiedAt: verifiedAt };
const token = "e".repeat(64);
const liveToken = () => ({
  id: "t1",
  userId: "u1",
  tokenHash: sha(token),
  usedAt: null,
  expiresAt: new Date(Date.now() + 60_000),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findUser.mockResolvedValue(organizer);
  mocks.limit.mockResolvedValue({ ok: true, remaining: 2 });
  mocks.createToken.mockResolvedValue({ id: "t1" });
  mocks.deleteTokens.mockResolvedValue({ count: 0 });
  mocks.send.mockResolvedValue(undefined);
  mocks.findToken.mockResolvedValue(liveToken());
  mocks.consumeToken.mockResolvedValue({ count: 1 });
  mocks.updateUser.mockResolvedValue({ id: "u1" });
  mocks.revokeAll.mockResolvedValue(undefined);
  mocks.hash.mockResolvedValue("$argon2id$new");
});

describe("requestPasswordReset (#433)", () => {
  it("sends a reset link to the verified email and stores only the token hash", async () => {
    await requestPasswordReset("org_1");
    expect(mocks.findUser).toHaveBeenCalledWith(
      expect.objectContaining({ where: { username: "org_1" } }),
    );
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const [to, url] = mocks.send.mock.calls[0]!;
    expect(to).toBe("org@gmail.com");
    const raw = new URL(url).hash.replace("#token=", "");
    expect(url.startsWith("https://beta.app.ggg.quest/reset-password#token=")).toBe(true);
    expect(raw).toMatch(/^[a-f0-9]{64}$/);
    const data = mocks.createToken.mock.calls[0]![0].data;
    expect(data.tokenHash).toBe(sha(raw));
    expect(JSON.stringify(data)).not.toContain(raw);
    expect(data.userId).toBe("u1");
    const ttl = data.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(PASSWORD_RESET_TTL_MS - 5_000);
    expect(ttl).toBeLessThanOrEqual(PASSWORD_RESET_TTL_MS);
  });

  it("finds the account by verified email, lowercased", async () => {
    await requestPasswordReset("Org@Gmail.com");
    expect(mocks.findUser).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "org@gmail.com" } }),
    );
    expect(mocks.send).toHaveBeenCalledWith("org@gmail.com", expect.any(String));
  });

  it("invalidates earlier unused reset tokens for the account", async () => {
    await requestPasswordReset("org_1");
    expect(mocks.deleteTokens).toHaveBeenCalledWith({ where: { userId: "u1", usedAt: null } });
  });

  it("sends nothing when no account matches", async () => {
    mocks.findUser.mockResolvedValue(null);
    await expect(requestPasswordReset("ghost")).resolves.toBeUndefined();
    expect(mocks.createToken).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("sends nothing when the account has no verified email", async () => {
    mocks.findUser.mockResolvedValue({ id: "u1", email: "org@gmail.com", emailVerifiedAt: null });
    await requestPasswordReset("org_1");
    mocks.findUser.mockResolvedValue({ id: "u1", email: null, emailVerifiedAt: null });
    await requestPasswordReset("org_1");
    expect(mocks.createToken).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("silently stops sending once the per-account limit is hit", async () => {
    mocks.limit.mockResolvedValue({ ok: false, remaining: 0 });
    await expect(requestPasswordReset("org_1")).resolves.toBeUndefined();
    expect(mocks.limit).toHaveBeenCalledWith(
      `password-reset:account:${sha("u1")}`,
      expect.objectContaining({ limit: 10, windowSec: 3600 }),
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("removes the token when the email cannot be delivered", async () => {
    mocks.send.mockRejectedValue(new Error("smtp down"));
    await expect(requestPasswordReset("org_1")).rejects.toThrow();
    expect(mocks.deleteTokens).toHaveBeenLastCalledWith({ where: { id: "t1" } });
  });
});

describe("resetPassword (#433)", () => {
  it("sets the new password, consumes the token once and revokes every session", async () => {
    await resetPassword(token, "brand-new-password");
    expect(mocks.findToken).toHaveBeenCalledWith({ where: { tokenHash: sha(token) } });
    expect(mocks.hash).toHaveBeenCalledWith("brand-new-password");
    expect(mocks.consumeToken).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "t1", usedAt: null }),
        data: { usedAt: expect.any(Date) },
      }),
    );
    expect(mocks.updateUser).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "u1" }, data: { passwordHash: "$argon2id$new" } }),
    );
    expect(mocks.revokeAll).toHaveBeenCalledWith("u1");
    // Once before the write (a Redis failure aborts the reset) and once after it.
    expect(mocks.revokeAll).toHaveBeenCalledTimes(2);
    expect(mocks.revokeAll.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.consumeToken.mock.invocationCallOrder[0]!,
    );
    expect(mocks.revokeAll.mock.invocationCallOrder[1]).toBeGreaterThan(
      mocks.updateUser.mock.invocationCallOrder[0]!,
    );
  });

  it("clears the account's other unused reset tokens", async () => {
    await resetPassword(token, "brand-new-password");
    expect(mocks.deleteTokens).toHaveBeenCalledWith({ where: { userId: "u1", usedAt: null } });
  });

  it.each([
    ["unknown", null],
    ["expired", { ...liveToken(), expiresAt: new Date(Date.now() - 1) }],
    ["already used", { ...liveToken(), usedAt: new Date() }],
  ])("rejects an %s token generically and changes nothing", async (_label, record) => {
    mocks.findToken.mockResolvedValue(record);
    await expect(resetPassword(token, "brand-new-password")).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
      status: 400,
    });
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.revokeAll).not.toHaveBeenCalled();
  });

  it("rejects a token consumed in parallel and keeps the old password", async () => {
    mocks.consumeToken.mockResolvedValue({ count: 0 });
    await expect(resetPassword(token, "brand-new-password")).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("still reports success when only the post-write revocation fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.revokeAll.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("redis"));
    await expect(resetPassword(token, "brand-new-password")).resolves.toBeUndefined();
    expect(mocks.updateUser).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("does not change the password when sessions cannot be revoked", async () => {
    mocks.revokeAll.mockRejectedValue(new Error("redis down"));
    await expect(resetPassword(token, "brand-new-password")).rejects.toThrow();
    expect(mocks.consumeToken).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});
