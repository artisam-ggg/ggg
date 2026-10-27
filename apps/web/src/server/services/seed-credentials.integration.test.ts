import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { syncConfiguredAccount, SeedCredentialsError } from "../../../prisma/seed-account";
import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
import { authorizeCredentials } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { createSession, isSessionValid, newSessionId, revokeAllForUser } from "@/lib/session-store";

const usernames: string[] = [];
function uniqueUsername(): string {
  const username = `seed_sync_${randomUUID()}`;
  usernames.push(username);
  return username;
}
const oldPassword = "Previous-test-password-123";
const newPassword = "Replacement-test-password-456";

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { username: { in: usernames } } });
  for (const user of users) await revokeAllForUser(user.id);
  await prisma.user.deleteMany({ where: { username: { in: usernames } } });
  await redis.quit();
  await prisma.$disconnect();
});

describe("configured login credentials", () => {
  it("creates a login-capable account using normalized configuration", async () => {
    const username = uniqueUsername();
    const result = await syncConfiguredAccount(
      prisma,
      { username: `  ${username}  `, password: newPassword },
      revokeAllForUser,
    );
    expect(result).toEqual({ created: true, updated: false });
    expect(await authorizeCredentials({ username, password: newPassword })).toMatchObject({
      username,
      role: "ADMIN",
    });
  });

  it("replaces an existing password and revokes its previous sessions", async () => {
    const username = uniqueUsername();
    const user = await prisma.user.create({
      data: { username, passwordHash: await hashPassword(oldPassword), role: "ADMIN" },
    });
    const sid = newSessionId();
    await createSession(user.id, sid, 60);
    expect(await isSessionValid(user.id, sid)).toBe(true);

    expect(
      await syncConfiguredAccount(prisma, { username, password: newPassword }, revokeAllForUser),
    ).toEqual({ created: false, updated: true });
    expect(await authorizeCredentials({ username, password: oldPassword })).toBeNull();
    expect(await authorizeCredentials({ username, password: newPassword })).toMatchObject({
      id: user.id,
      role: "ADMIN",
    });
    expect(await isSessionValid(user.id, sid)).toBe(false);
  });

  it("preserves the hash and active sessions when configuration has not changed", async () => {
    const username = uniqueUsername();
    const passwordHash = await hashPassword(newPassword);
    const user = await prisma.user.create({ data: { username, passwordHash, role: "ADMIN" } });
    const sid = newSessionId();
    await createSession(user.id, sid, 60);
    const revoke = vi.fn(revokeAllForUser);

    expect(
      await syncConfiguredAccount(prisma, { username, password: newPassword }, revoke),
    ).toEqual({
      created: false,
      updated: false,
    });
    expect(revoke).not.toHaveBeenCalled();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(
      passwordHash,
    );
    expect(await isSessionValid(user.id, sid)).toBe(true);
  });

  it("promotes an existing account and revokes sessions carrying its previous role", async () => {
    const username = uniqueUsername();
    const user = await prisma.user.create({
      data: { username, passwordHash: await hashPassword(newPassword), role: "ORGANIZER" },
    });
    const sid = newSessionId();
    await createSession(user.id, sid, 60);
    await syncConfiguredAccount(prisma, { username, password: newPassword }, revokeAllForUser);
    expect(await authorizeCredentials({ username, password: newPassword })).toMatchObject({
      role: "ADMIN",
    });
    expect(await isSessionValid(user.id, sid)).toBe(false);
  });

  it("rolls back a credential change if session revocation fails", async () => {
    const username = uniqueUsername();
    const user = await prisma.user.create({
      data: { username, passwordHash: await hashPassword(oldPassword), role: "ORGANIZER" },
    });
    await expect(
      syncConfiguredAccount(prisma, { username, password: newPassword }, async () => {
        throw new Error("Cache unavailable");
      }),
    ).rejects.toThrow("Cache unavailable");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.passwordHash).toBe(user.passwordHash);
    expect(after.role).toBe("ORGANIZER");
    expect(await authorizeCredentials({ username, password: oldPassword })).toMatchObject({
      id: user.id,
    });
  });

  it("rejects credentials that cannot pass login validation before creating an account", async () => {
    const username = uniqueUsername();
    await expect(
      syncConfiguredAccount(prisma, { username, password: "123456789" }, revokeAllForUser),
    ).rejects.toBeInstanceOf(SeedCredentialsError);
    expect(await prisma.user.findUnique({ where: { username } })).toBeNull();
  });
});
