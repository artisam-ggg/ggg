import { Prisma } from "web/src/generated/prisma/client";
import { z } from "zod";
import {
  stellarAddressSchema,
  refundClaimPayloadSchema,
} from "web/src/lib/validation/refund-claim";
import { enqueueLifecycleNotices } from "web/src/server/services/lifecycle-notices";
import { prisma } from "./db";

export type EventType =
  | "REGISTERED"
  | "FINALIZED"
  | "CANCELLED"
  | "REFUND_CLAIMED"
  | "PRIZE_FUNDED"
  | "SPONSOR_REFUNDED";

export interface DecodedEvent {
  /** Stable Soroban RPC event identity; combined with txHash for safe replay. */
  eventId: string;
  type: EventType;
  ledger: number;
  txHash: string;
  data: Record<string, unknown>;
}

export interface Change {
  type: EventType;
  txHash: string;
  data: Record<string, unknown>;
}

function isRefundClaim(data: Record<string, unknown>): data is { player: string; amount: string } {
  return refundClaimPayloadSchema.safeParse(data).success;
}

/**
 * Apply a decoded contract event to Postgres inside one transaction, deduped on
 * `(txHash, eventId)`. A replay of the same event is a no-op and returns `null`
 * (at-least-once delivery → exactly-once persistence).
 */
export async function applyEvent(
  tournament: {
    id: string;
    contractId: string;
  },
  evt: DecodedEvent,
): Promise<Change | null> {
  if (evt.type === "REFUND_CLAIMED" && !isRefundClaim(evt.data)) return null;

  if (evt.type === "PRIZE_FUNDED" || evt.type === "SPONSOR_REFUNDED") {
    const schema = z.object({
      organizer: stellarAddressSchema,
      amount: z.string().regex(/^[1-9]\d*$/),
      ...(evt.type === "PRIZE_FUNDED" ? { poolAfter: z.string().regex(/^\d+$/) } : {}),
    });
    if (!schema.safeParse(evt.data).success) return null;
  }
  return prisma.$transaction(async (tx) => {
    // Idempotency: Soroban's stable event id distinguishes same-type events in one tx.
    const existing = await tx.contractEvent.findUnique({
      where: { txHash_eventId: { txHash: evt.txHash, eventId: evt.eventId } },
    });
    if (existing) return null;

    const legacyEvent = await tx.contractEvent.findFirst({
      where: { tournamentId: tournament.id, txHash: evt.txHash, type: evt.type, eventId: null },
    });
    if (legacyEvent) return null;

    const contractEvent = await tx.contractEvent.create({
      select: { id: true },
      data: {
        tournamentId: tournament.id,
        type: evt.type,
        ledger: evt.ledger,
        txHash: evt.txHash,
        eventId: evt.eventId,
        payload: evt.data as Prisma.InputJsonValue,
      },
    });

    if (evt.type === "REGISTERED") {
      const player = String(evt.data.player);
      const submission = await tx.joinSubmission.findUnique({ where: { txHash: evt.txHash } });
      const submittedAt =
        submission?.tournamentId === tournament.id && submission.playerAddr === player
          ? submission.submittedAt
          : undefined;
      await tx.participant.upsert({
        where: { tournamentId_playerAddr: { tournamentId: tournament.id, playerAddr: player } },
        create: {
          tournamentId: tournament.id,
          playerAddr: player,
          name: submission?.name ?? null,
          contactNumber: submission?.contactNumber ?? null,
          email: submission?.email ?? null,
          emailVerifiedAt: submission?.emailVerifiedAt ?? null,
          joinTxHash: evt.txHash,
          ...(submittedAt && { joinedAt: submittedAt }),
        },
        update: {
          joinTxHash: evt.txHash,
          ...(submission?.name ? { name: submission.name } : {}),
          ...(submission?.contactNumber ? { contactNumber: submission.contactNumber } : {}),
          ...(submission?.email
            ? { email: submission.email, emailVerifiedAt: submission.emailVerifiedAt }
            : {}),
          ...(submittedAt && { joinedAt: submittedAt }),
        },
      });
      if (submittedAt) {
        await tx.joinSubmission.deleteMany({
          where: { txHash: evt.txHash, tournamentId: tournament.id, playerAddr: player },
        });
      }
    } else if (evt.type === "FINALIZED") {
      const winners = evt.data.winners as string[];
      const amounts = (evt.data.amounts as string[]).map((a) => BigInt(a));
      if (
        !Array.isArray(winners) ||
        winners.length < 1 ||
        winners.length > 10 ||
        winners.length !== amounts.length
      ) {
        throw new Error("Invalid finalized event payout vector");
      }
      for (let i = 0; i < winners.length; i++) {
        await tx.payout.create({
          data: {
            tournamentId: tournament.id,
            rank: i + 1,
            playerAddr: winners[i]!,
            amount: amounts[i]!,
            txHash: evt.txHash,
          },
        });
      }
      await tx.tournament.update({
        where: { id: tournament.id },
        data: { status: "FINISHED", finalizedAt: new Date() },
      });
    } else if (evt.type === "CANCELLED") {
      await tx.tournament.update({
        where: { id: tournament.id },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
    }

    // Notice jobs exist only for events confirmed on-chain and persisted above,
    // in this same transaction; a rolled-back event leaves no notice behind.
    await enqueueLifecycleNotices(tx, {
      tournamentId: tournament.id,
      contractEventId: contractEvent.id,
      type: evt.type,
      data: evt.data,
    });

    return { type: evt.type, txHash: evt.txHash, data: evt.data };
  });
}
