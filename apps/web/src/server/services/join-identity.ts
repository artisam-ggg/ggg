import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

type IdentityDb = Pick<Prisma.TransactionClient, "$queryRaw">;

// Compare Gmail mailboxes, including legacy rows saved with dots, tags, or mixed case.
// Only submissions that have reached /submit reserve an identity. Abandoned unsigned
// preparations must not prevent someone from joining with their verified mailbox.
export async function assertJoinIdentityAvailable(
  db: IdentityDb,
  tournamentId: string,
  playerAddress: string,
  email: string,
  txHash: string | null = null,
): Promise<void> {
  const conflicts = await db.$queryRaw<{ kind: string }[]>(Prisma.sql`
    SELECT CASE WHEN p."playerAddr" = ${playerAddress} THEN 'wallet' ELSE 'email' END AS kind
    FROM "Participant" p
    WHERE p."tournamentId" = ${tournamentId}
      AND (p."playerAddr" = ${playerAddress}
        OR (lower(split_part(trim(p.email), '@', 2)) = 'gmail.com'
          AND replace(split_part(split_part(lower(trim(p.email)), '@', 1), '+', 1), '.', '') =
              replace(split_part(split_part(lower(trim(${email})), '@', 1), '+', 1), '.', '')))
      AND NOT (p."playerAddr" = ${playerAddress} AND p."joinTxHash" IS NOT DISTINCT FROM ${txHash} AND ${txHash}::text IS NOT NULL)
    UNION ALL
    SELECT CASE WHEN s."playerAddr" = ${playerAddress} THEN 'pending_wallet' ELSE 'email' END AS kind
    FROM "JoinSubmission" s
    WHERE s."tournamentId" = ${tournamentId} AND s."submissionStartedAt" IS NOT NULL
      AND s."txHash" IS DISTINCT FROM ${txHash}
      AND (s."playerAddr" = ${playerAddress}
        OR (lower(split_part(trim(s.email), '@', 2)) = 'gmail.com'
          AND replace(split_part(split_part(lower(trim(s.email)), '@', 1), '+', 1), '.', '') =
              replace(split_part(split_part(lower(trim(${email})), '@', 1), '+', 1), '.', '')))
  `);
  if (conflicts.some(({ kind }) => kind === "wallet")) {
    throw Object.assign(new Error("You are already a participant in this tournament."), {
      status: 409,
      code: "ALREADY_JOINED",
    });
  }
  if (conflicts.some(({ kind }) => kind === "pending_wallet")) {
    throw Object.assign(new Error("This wallet already has a join awaiting confirmation."), {
      status: 409,
      code: "JOIN_PENDING",
    });
  }
  if (conflicts.length) {
    throw Object.assign(
      new Error(
        "This Gmail address has already been used to join this tournament or has a join awaiting confirmation.",
      ),
      { status: 409, code: "EMAIL_ALREADY_JOINED" },
    );
  }
}

// Serialize identity checks and reservations across app instances. Commit the
// reservation before calling Stellar, so timeouts continue to block duplicates.
export function withJoinIdentityLock<T>(
  tournamentId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${`join:${tournamentId}`}, 0))`;
    return run(tx);
  });
}
