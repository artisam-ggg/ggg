import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { EMAIL_RESEND_COOLDOWN_SEC, RATE_LIMITS } from "@/lib/rate-limit-policies";
import {
  emailVerificationContext,
  gmailSchema,
  type EmailVerificationRequest,
} from "@/lib/validation/email-verification";
import type { Prisma } from "@/generated/prisma/client";
import { sendVerificationEmail } from "./verification-email";
import { checkGmailMailbox } from "./gmail-mailbox";
import { emailAlreadyRegistered, gmailAccountExists } from "./account-email";

export class EmailVerificationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
export const verificationTokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const codeHash = (id: string, code: string) =>
  createHmac("sha256", env.CSRF_SECRET).update(`${id}:${code}`).digest("hex");
function invalidCode(): never {
  throw new EmailVerificationError(
    "INVALID_VERIFICATION_CODE",
    "The code is incorrect, expired, or already used. Request a new code.",
  );
}

/** One message for every throttled request, so limits never reveal which key tripped. */
export const THROTTLED_MESSAGE = "Too many requests. Please wait before trying again.";
function throttled(): never {
  throw new EmailVerificationError("TOO_MANY_REQUESTS", THROTTLED_MESSAGE, 429);
}
function unavailable(): never {
  throw new EmailVerificationError(
    "VERIFICATION_UNAVAILABLE",
    "Email verification is temporarily unavailable. Please try again later.",
    503,
  );
}

export async function verificationRateLimit(ip: string, purpose: "send" | "confirm") {
  try {
    const limit = await rateLimit(
      `email-verification:${purpose}:ip:${verificationTokenHash(ip)}`,
      purpose === "send"
        ? RATE_LIMITS.emailVerificationSendIp
        : RATE_LIMITS.emailVerificationConfirmIp,
    );
    if (!limit.ok) throttled();
  } catch (error) {
    if (error instanceof EmailVerificationError) throw error;
    unavailable();
  }
}

/** A new account needs a Gmail that exists and that no other account uses. */
async function assertSignupGmail(email: string) {
  if (await gmailAccountExists(email)) throw emailAlreadyRegistered();
  if ((await checkGmailMailbox(email)) === "missing")
    throw new EmailVerificationError(
      "GMAIL_NOT_FOUND",
      "We couldn't find that Gmail address. Check the spelling or use a different Gmail address.",
      422,
    );
}

/**
 * Sends a verification code. Send throttling is layered: per IP (HTTP handler),
 * per inbox (Gmail aliases share a key), per wallet for player joins, per account
 * for organizer enrollment, plus a resend cooldown per inbox. Every rejection uses
 * the same generic response. `userId` is required for organizer enrollment.
 */
export async function requestEmailVerification(input: EmailVerificationRequest, userId?: string) {
  const context = emailVerificationContext(input, userId);
  // Gmail ignores dots and +tags. Share send limits across those aliases.
  const mailbox = input.email.split("@")[0]!.split("+")[0]!.replace(/\./g, "");
  const recipientKey = verificationTokenHash(`${mailbox}@gmail.com`);
  const cooldown = `email-verification:cooldown:${recipientKey}`;
  const id = randomUUID();
  const scoped: Array<[string, (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS]]> = [
    [`email-verification:recipient:${recipientKey}`, RATE_LIMITS.emailVerificationRecipient],
  ];
  if (input.purpose === "join")
    scoped.push([
      `email-verification:wallet:${verificationTokenHash(input.playerAddress)}`,
      RATE_LIMITS.emailVerificationWallet,
    ]);
  if (input.purpose === "organizer-enrollment")
    scoped.push([
      `email-verification:account:${verificationTokenHash(userId!)}`,
      RATE_LIMITS.organizerEmailEnrollment,
    ]);
  try {
    for (const [key, policy] of scoped) if (!(await rateLimit(key, policy)).ok) throttled();
    if (!(await redis.set(cooldown, id, "EX", EMAIL_RESEND_COOLDOWN_SEC, "NX"))) throttled();
  } catch (error) {
    if (error instanceof EmailVerificationError) throw error;
    unavailable();
  }
  // Signup only: refuse a used or mistyped Gmail before a code is created or
  // emailed. Runs after the limits above, so it cannot be used to probe
  // addresses freely. No email went out, so the resend cooldown is released.
  if (input.purpose === "signup") {
    try {
      await assertSignupGmail(input.email);
    } catch (error) {
      await redis.del(cooldown).catch(() => {});
      if (error instanceof EmailVerificationError) throw error;
      unavailable();
    }
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  try {
    await prisma.emailVerification.deleteMany({
      where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
    await prisma.emailVerification.create({
      data: {
        id,
        email: input.email,
        context,
        codeHash: codeHash(id, code),
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });
    await sendVerificationEmail(input.email, code, input.purpose);
  } catch {
    await prisma.emailVerification.deleteMany({ where: { id } }).catch(() => {});
    await redis.del(cooldown).catch(() => {});
    throw new EmailVerificationError(
      "EMAIL_DELIVERY_FAILED",
      "Could not send your verification email. Please try again later.",
      503,
    );
  }
  return { challengeId: id, expiresIn: TTL_MS / 1000, resendAfter: EMAIL_RESEND_COOLDOWN_SEC };
}

export async function confirmEmailVerification(challengeId: string, code: string) {
  const record = await prisma.emailVerification.findUnique({ where: { id: challengeId } });
  const now = new Date();
  if (
    !record ||
    record.expiresAt <= now ||
    record.verifiedAt ||
    record.consumedAt ||
    record.attempts >= MAX_ATTEMPTS
  )
    invalidCode();
  // Count attempts atomically, including correct guesses, to prevent parallel bypasses.
  const attempt = await prisma.emailVerification.updateMany({
    where: {
      id: challengeId,
      attempts: { lt: MAX_ATTEMPTS },
      verifiedAt: null,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    data: { attempts: { increment: 1 } },
  });
  const expected = Buffer.from(record.codeHash, "hex");
  const actual = Buffer.from(codeHash(challengeId, code), "hex");
  if (
    attempt.count !== 1 ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    invalidCode();
  // The code is correct, so the requester can read this inbox. Say if the Gmail
  // already belongs to an account, instead of issuing a proof that would later be
  // rejected with a vaguer error. Signup also checks this before sending a code;
  // this catches an account created since then.
  const ENROLLMENT = "organizer-enrollment:";
  if (record.context === "signup" && (await gmailAccountExists(record.email)))
    throw emailAlreadyRegistered();
  if (
    record.context.startsWith(ENROLLMENT) &&
    (await gmailAccountExists(record.email, {
      excludeUserId: record.context.slice(ENROLLMENT.length),
    }))
  )
    throw emailAlreadyRegistered(true);
  const token = randomBytes(32).toString("hex");
  const verified = await prisma.emailVerification.updateMany({
    where: { id: challengeId, verifiedAt: null, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { verifiedAt: now, tokenHash: verificationTokenHash(token) },
  });
  if (verified.count !== 1) invalidCode();
  return { email: record.email, token, expiresAt: record.expiresAt.toISOString() };
}

export async function requireEmailVerification(
  email: string,
  token: string,
  context: string | readonly string[],
  db: Pick<Prisma.TransactionClient, "emailVerification"> = prisma,
) {
  const parsed = gmailSchema.safeParse(email);
  if (!parsed.success || !/^[a-f0-9]{64}$/.test(token)) {
    throw new EmailVerificationError(
      "EMAIL_VERIFICATION_REQUIRED",
      "Verify your Gmail address before continuing.",
      403,
    );
  }
  const record = await db.emailVerification.findUnique({
    where: { tokenHash: verificationTokenHash(token) },
  });
  if (
    !record ||
    record.email !== parsed.data ||
    !(typeof context === "string"
      ? record.context === context
      : context.includes(record.context)) ||
    !record.verifiedAt ||
    record.consumedAt ||
    record.expiresAt <= new Date()
  ) {
    throw new EmailVerificationError(
      "EMAIL_VERIFICATION_REQUIRED",
      "Your email verification expired or does not match. Verify your Gmail address again.",
      403,
    );
  }
  return record;
}
