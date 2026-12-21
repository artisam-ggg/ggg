import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { EmailVerificationError } from "./email-verification";

type AccountDb = Pick<Prisma.TransactionClient, "$queryRaw">;

/**
 * Whether a Gmail mailbox already belongs to an account. Gmail ignores dots,
 * +tags and case, so `Jane.Doe+cup@gmail.com` and `janedoe@gmail.com` are the
 * same inbox and count as the same address (the join flow compares the same way).
 */
export async function gmailAccountExists(
  email: string,
  options: { excludeUserId?: string; db?: AccountDb } = {},
): Promise<boolean> {
  const db = options.db ?? prisma;
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT u.id FROM "User" u
    WHERE u.email IS NOT NULL
      AND lower(split_part(trim(u.email), '@', 2)) = 'gmail.com'
      AND replace(split_part(split_part(lower(trim(u.email)), '@', 1), '+', 1), '.', '') =
          replace(split_part(split_part(lower(trim(${email})), '@', 1), '+', 1), '.', '')
      ${options.excludeUserId ? Prisma.sql`AND u.id <> ${options.excludeUserId}` : Prisma.empty}
    LIMIT 1
  `);
  return rows.length > 0;
}

/**
 * Signup shows this before sending a code, so it does reveal that a Gmail has an
 * account; the send limits bound how many addresses anyone can try. Organizer
 * enrollment shows it only after a correct code.
 */
export const emailAlreadyRegistered = (signedIn = false) =>
  new EmailVerificationError(
    "EMAIL_ALREADY_REGISTERED",
    signedIn
      ? "This Gmail address is already used by another account. Use a different Gmail address."
      : "This Gmail address is already used by another account. Sign in instead, or use a different Gmail address.",
    409,
  );
