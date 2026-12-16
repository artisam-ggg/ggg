import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/**
 * Join-time eligibility (Month 2 #442). A player can open a tournament from the
 * public directory or a direct link and only join minutes later. Before a join
 * is prepared for signing, and again before a signed join is broadcast, the
 * tournament is re-read and must still be joinable. A stale listing therefore
 * fails before the wallet is asked to sign, never after.
 *
 * Visibility is not checked: an Unlisted tournament stays joinable through its
 * direct link (#439). Only the directory hides it.
 */
export type JoinIneligibleReason =
  | "NOT_DEPLOYED"
  | "CANCELLED"
  | "FINISHED"
  | "NOT_ACTIVE"
  | "DEADLINE_PASSED"
  | "FULL";

export interface JoinEligibilityInput {
  status: string;
  contractId: string | null;
  settlementDeadline: Date | null;
  maxParticipants: number | null;
}

export type JoinEligibility =
  | { eligible: true }
  | { eligible: false; reason: JoinIneligibleReason; message: string };

const MESSAGES: Record<JoinIneligibleReason, string> = {
  NOT_DEPLOYED: "This tournament is not open for joining yet.",
  CANCELLED: "This tournament was cancelled and no longer accepts entries.",
  FINISHED: "This tournament has finished and no longer accepts entries.",
  NOT_ACTIVE: "This tournament is not open for joining.",
  DEADLINE_PASSED: "Registration closed: this tournament's settlement deadline has passed.",
  FULL: "Registration closed: this tournament is full.",
};

function ineligible(reason: JoinIneligibleReason): JoinEligibility {
  return { eligible: false, reason, message: MESSAGES[reason] };
}

/** Pure rule, shared by the prepare and submit paths and the eligibility GET. */
export function evaluateJoinEligibility(
  t: JoinEligibilityInput,
  confirmedParticipants: number,
  now: Date = new Date(),
): JoinEligibility {
  if (t.status === "CANCELLED") return ineligible("CANCELLED");
  if (t.status === "FINISHED") return ineligible("FINISHED");
  if (t.status !== "ACTIVE") return ineligible(t.contractId ? "NOT_ACTIVE" : "NOT_DEPLOYED");
  if (!t.contractId) return ineligible("NOT_DEPLOYED");
  if (t.settlementDeadline && t.settlementDeadline.getTime() <= now.getTime()) {
    return ineligible("DEADLINE_PASSED");
  }
  if (t.maxParticipants != null && confirmedParticipants >= t.maxParticipants) {
    return ineligible("FULL");
  }
  return { eligible: true };
}

export class JoinEligibilityError extends Error {
  readonly status = 409;
  readonly code = "JOIN_INELIGIBLE";
  constructor(
    readonly reason: JoinIneligibleReason,
    message: string,
  ) {
    super(message);
    this.name = "JoinEligibilityError";
  }
}

type CountDb = Pick<Prisma.TransactionClient, "participant">;

/** Re-reads the confirmed participant count and throws when the join is stale. */
export async function assertJoinEligible(
  db: CountDb,
  tournamentId: string,
  t: JoinEligibilityInput,
  now: Date = new Date(),
): Promise<void> {
  const confirmed = await db.participant.count({ where: { tournamentId } });
  const result = evaluateJoinEligibility(t, confirmed, now);
  if (!result.eligible) throw new JoinEligibilityError(result.reason, result.message);
}

/** Read-only check for the join card, run right before a join is started. */
export async function getJoinEligibility(
  tournamentId: string,
  now: Date = new Date(),
): Promise<JoinEligibility | null> {
  const t = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: { status: true, contractId: true, settlementDeadline: true, maxParticipants: true },
  });
  if (!t) return null;
  const confirmed = await prisma.participant.count({ where: { tournamentId } });
  return evaluateJoinEligibility(t, confirmed, now);
}
