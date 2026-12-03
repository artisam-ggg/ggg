import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { hashPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { revokeAllForUser } from "@/lib/session-store";
import { sendPasswordResetEmail } from "./password-reset-email";

/**
 * Month 2 #433: Forgot Password and password reset.
 *
 * - A reset link goes only to `User.email` where `emailVerifiedAt` is set.
 * - Callers always get the same response, so nothing here may tell them
 *   whether an account matched. `requestPasswordReset` returns nothing and
 *   swallows the per-account limit.
 * - Tokens are 32 random bytes. Only their SHA-256 is stored. They expire after
 *   30 minutes, work once, and a new request replaces any earlier one.
 * - A reset revokes every session for the account, before the password write
 *   (a Redis failure aborts the reset) and again after it.
 * Password reset never touches wallets, escrow or refund authority.
 */

export const PASSWORD_RESET_TTL_MS = 30 * 60_000;

export class PasswordResetError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function invalidToken(): never {
  throw new PasswordResetError(
    "INVALID_RESET_TOKEN",
    "This reset link is invalid, expired or already used. Request a new one.",
    400,
  );
}

function findAccount(identifier: string) {
  const select = { id: true, email: true, emailVerifiedAt: true } as const;
  const where = identifier.includes("@")
    ? { email: identifier.trim().toLowerCase() }
    : { username: identifier.trim() };
  return prisma.user.findUnique({ where, select });
}

/** Issues and emails a reset link when `identifier` names an account with a verified email. */
export async function requestPasswordReset(identifier: string): Promise<void> {
  const user = await findAccount(identifier);
  if (!user?.email || !user.emailVerifiedAt) return;

  const limit = await rateLimit(
    `password-reset:account:${sha256(user.id)}`,
    RATE_LIMITS.passwordResetRequestAccount,
  );
  if (!limit.ok) return;

  const token = randomBytes(32).toString("hex");
  const created = await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
    return tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      },
      select: { id: true },
    });
  });

  // Fragment, not query: the token never reaches server logs or Referer headers.
  const url = new URL("/reset-password", env.APP_URL);
  url.hash = `token=${token}`;
  try {
    await sendPasswordResetEmail(user.email, url.toString());
  } catch (error) {
    await prisma.passwordResetToken.deleteMany({ where: { id: created.id } }).catch(() => {});
    throw error;
  }
}

/** Sets a new password from a reset token, consumes the token and signs the account out everywhere. */
export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const tokenHash = sha256(token);
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!record || record.usedAt || record.expiresAt <= new Date()) invalidToken();

  const passwordHash = await hashPassword(newPassword);
  // Revoke first, like the admin reset: if Redis is down, the password must not change.
  await revokeAllForUser(record.userId);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) invalidToken();
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await tx.passwordResetToken.deleteMany({ where: { userId: record.userId, usedAt: null } });
  });

  // A session signed in with the old password between the two revocations is
  // closed here. The password has already changed, so a failure is logged, not
  // reported as a failed reset: the first revocation already ended every
  // session that existed when the link was used.
  try {
    await revokeAllForUser(record.userId);
  } catch {
    console.error("[password-reset] post-reset session revocation failed");
  }
}
