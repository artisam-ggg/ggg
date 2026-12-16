import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { formatStroops } from "@/lib/format-stroops";
import { confirmedLedgerTotals } from "./tournaments";

/**
 * Owner-only tournament report (Month 2 #443): the first PDF/.xlsx report for
 * an organizer's own tournament. It reads only confirmed records (participants
 * the subscriber recorded, confirmed contract events, payouts) plus the queued
 * lifecycle notices, so pending or optimistic UI states never appear as fact.
 *
 * Contact details are included because only the tournament's organizer can
 * collect this report, matching the organizer participant roster.
 */
export interface TournamentReport {
  generatedAt: string;
  network: string;
  tournament: {
    id: string;
    name: string;
    gameTitle: string;
    organizerPublicName: string | null;
    visibility: string;
    status: string;
    asset: string;
    entryFee: string;
    prizePool: string;
    totalCollected: string;
    totalPaidOut: string;
    totalRefunded: string;
    sponsorshipFunded: string;
    settlementDeadline: string | null;
    maxParticipants: number | null;
    participantCount: number;
    contractId: string | null;
    deployTxHash: string | null;
  };
  participants: {
    joinedAt: string;
    name: string | null;
    playerAddr: string;
    email: string | null;
    contactNumber: string | null;
    joinTxHash: string | null;
  }[];
  events: {
    createdAt: string;
    type: string;
    ledger: number | null;
    txHash: string | null;
    details: string;
  }[];
  payouts: { rank: number; playerAddr: string; amount: string; txHash: string | null }[];
  notices: {
    createdAt: string;
    eventType: string;
    recipientRole: string;
    recipient: string;
    status: string;
  }[];
}

export class TournamentReportError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 404,
  ) {
    super(message);
    this.name = "TournamentReportError";
  }
}

/** Short, stable rendering of an event payload; bigint-safe. */
function describePayload(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  return Object.entries(payload as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
    .join(" | ")
    .slice(0, 500);
}

export async function collectTournamentReport(
  tournamentId: string,
  userId: string,
  now: Date = new Date(),
): Promise<TournamentReport> {
  const t = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      participants: { orderBy: { joinedAt: "asc" } },
      payouts: { orderBy: { rank: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      lifecycleNotices: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!t) throw new TournamentReportError("Tournament not found", 404);
  if (t.organizerId !== userId) {
    throw new TournamentReportError("Only the tournament organizer can download this report", 403);
  }
  const totals = confirmedLedgerTotals({
    entryFee: t.entryFee,
    participantCount: t.participants.length,
    payouts: t.payouts,
    events: t.events,
  });
  const amount = (value: bigint) => `${formatStroops(value.toString())} ${t.asset}`;
  return {
    generatedAt: now.toISOString(),
    network: env.STELLAR_NETWORK,
    tournament: {
      id: t.id,
      name: t.name,
      gameTitle: t.gameTitle,
      organizerPublicName: t.organizerPublicName,
      visibility: t.visibility,
      status: t.status,
      asset: t.asset,
      entryFee: t.entryFee === 0n ? "Free entry" : amount(t.entryFee),
      prizePool: amount(totals.pool),
      totalCollected: amount(totals.totalCollected),
      totalPaidOut: amount(totals.totalPaidOut),
      totalRefunded: amount(totals.totalRefunded),
      sponsorshipFunded: amount(totals.sponsorship.funded),
      settlementDeadline: t.settlementDeadline?.toISOString() ?? null,
      maxParticipants: t.maxParticipants,
      participantCount: t.participants.length,
      contractId: t.contractId,
      deployTxHash: t.deployTxHash,
    },
    participants: t.participants.map((p) => ({
      joinedAt: p.joinedAt.toISOString(),
      name: p.name,
      playerAddr: p.playerAddr,
      email: p.email,
      contactNumber: p.contactNumber,
      joinTxHash: p.joinTxHash,
    })),
    events: t.events.map((e) => ({
      createdAt: e.createdAt.toISOString(),
      type: e.type,
      ledger: e.ledger,
      txHash: e.txHash,
      details: describePayload(e.payload),
    })),
    payouts: t.payouts.map((p) => ({
      rank: p.rank,
      playerAddr: p.playerAddr,
      amount: amount(p.amount),
      txHash: p.txHash,
    })),
    notices: t.lifecycleNotices.map((n) => ({
      createdAt: n.createdAt.toISOString(),
      eventType: n.eventType,
      recipientRole: n.recipientRole,
      recipient: n.recipient,
      status: n.status,
    })),
  };
}
