// Month 2 #433: Forgot Password → reset → session revocation, against real
// Postgres and Redis. Only the SMTP send is replaced.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Array<{ to: string; url: string }>);
vi.mock("./password-reset-email", () => ({
  sendPasswordResetEmail: async (to: string, url: string) => {
    sent.push({ to, url });
  },
}));

import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, isSessionValid, newSessionId } from "@/lib/session-store";
import { requestPasswordReset, resetPassword } from "./password-reset";

const PREFIX = "it_reset_";
const unique = () => `${PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

async function organizer({ verified = true } = {}) {
  const username = unique();
  return prisma.user.create({
    data: {
      username,
      email: `ggg.reset.${username.toLowerCase()}@gmail.com`,
      emailVerifiedAt: verified ? new Date() : null,
      passwordHash: await hashPassword("old-password-123"),
      role: "ORGANIZER",
    },
  });
}
const tokenFrom = (url: string) => new URL(url).hash.replace("#token=", "");

describe("password reset (integration)", () => {
  beforeEach(() => {
    sent.length = 0;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.$disconnect();
    redis.disconnect();
  });

  it("resets the password, signs out every existing session and works once", async () => {
    const user = await organizer();
    const laptop = newSessionId();
    const phone = newSessionId();
    await createSession(user.id, laptop, 3600);
    await createSession(user.id, phone, 3600);

    await requestPasswordReset(user.username);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(user.email);
    const token = tokenFrom(sent[0]!.url);
    const stored = await prisma.passwordResetToken.findMany({ where: { userId: user.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]!.tokenHash).not.toBe(token);

    await resetPassword(token, "new-password-456");

    expect(await isSessionValid(user.id, laptop)).toBe(false);
    expect(await isSessionValid(user.id, phone)).toBe(false);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword(row.passwordHash, "new-password-456")).toBe(true);
    expect(await verifyPassword(row.passwordHash, "old-password-123")).toBe(false);

    await expect(resetPassword(token, "another-password-789")).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.passwordHash).toBe(row.passwordHash);
  });

  it("finds the account by its verified email", async () => {
    const user = await organizer();
    await requestPasswordReset(user.email!.toUpperCase());
    expect(sent.map((m) => m.to)).toEqual([user.email]);
  });

  it("rejects an expired token and leaves the password and sessions alone", async () => {
    const user = await organizer();
    const sid = newSessionId();
    await createSession(user.id, sid, 3600);
    await requestPasswordReset(user.username);
    const token = tokenFrom(sent[0]!.url);
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(resetPassword(token, "new-password-456")).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });
    expect(await isSessionValid(user.id, sid)).toBe(true);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword(row.passwordHash, "old-password-123")).toBe(true);
  });

  it("replaces an earlier link when a new one is requested", async () => {
    const user = await organizer();
    await requestPasswordReset(user.username);
    await requestPasswordReset(user.username);
    const [first, second] = sent.map((m) => tokenFrom(m.url));
    await expect(resetPassword(first!, "new-password-456")).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });
    await expect(resetPassword(second!, "new-password-456")).resolves.toBeUndefined();
  });

  it("sends nothing to an account without a verified email", async () => {
    const user = await organizer({ verified: false });
    await requestPasswordReset(user.username);
    expect(sent).toHaveLength(0);
    expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it("stops sending once the per-account hourly limit is reached", async () => {
    const user = await organizer();
    const { limit } = RATE_LIMITS.passwordResetRequestAccount;
    for (let i = 0; i < limit + 2; i++) await requestPasswordReset(user.username);
    expect(sent).toHaveLength(limit);
  });
});
