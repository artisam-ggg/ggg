import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { formatStroops } from "@/lib/format-stroops";
import { PENDING_LABEL } from "@/server/reports/report-labels";
import { confirmedLedgerTotals } from "./tournaments";

export { PENDING_LABEL };

/**
 * Owner-only tournament report: a dated Testnet snapshot of one organizer's
 * tournament, rendered as PDF and .xlsx.
 *
 * - #443 introduced it (participants, ledger events, payouts, notices).
 * - #446 adds event and escrow details, results, confirmed funding and prize
 *   pool, refunds and every transaction reference, reads all participants in
 *   pages, and takes the whole snapshot in one repeatable-read transaction.
 * - #447 keeps amounts exact (bigint stroops, never floats), labels values
 *   that are not confirmed yet, and gives both formats one shared set of
 *   facts so their timestamp, counts and totals cannot drift apart.
 *
 * Only confirmed records count. Joins still awaiting their ledger event are
 * reported as a count, never as participants or money.
 *
 * Names, emails and contact numbers are included because only the
 * tournament's organizer can collect this report (403 for anyone else,
 * including admins), matching the organizer participant roster.
 */

/** Participants are read in pages of this size, so no roster is ever cut short. */
export const PARTICIPANT_PAGE_SIZE = 500;

/** An exact token amount: the integer stroop count and its 7-decimal rendering. */
export interface ReportAmount {
  stroops: string;
  display: string;
}

export interface TournamentReport {
  /** Snapshot time, shared by every format generated from this object. */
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
    createdAt: string;
    finalizedAt: string | null;
    cancelledAt: string | null;
  };
  escrow: {
    deployment: string;
    contractId: string;
    tokenAddress: string;
    organizerAddress: string;
    refereeAddress: string;
    payoutSplit: string;
    settlementDeadline: string;
    deployTxHash: string;
    initializeTxHash: string | null;
  };
  /** Exact confirmed totals; the display strings in `tournament` derive from these. */
  totals: {
    entryFee: ReportAmount;
    entryFeesCollected: ReportAmount;
    sponsorshipFunded: ReportAmount;
    sponsorshipReturned: ReportAmount;
    paidOut: ReportAmount;
    refunded: ReportAmount;
    prizePool: ReportAmount;
  };
  pending: {
    /** Joins sent to the network whose ledger event has not been recorded. */
    joins: number;
    deployTxHash: string | null;
  };
  participants: {
    joinedAt: string;
    name: string | null;
    playerAddr: string;
    email: string | null;
    emailVerifiedAt: string | null;
    contactNumber: string | null;
    joinTxHash: string | null;
  }[];
  results: {
    rank: number;
    name: string | null;
    playerAddr: string;
    share: string;
    amount: string;
  }[];
  payouts: { rank: number; playerAddr: string; amount: string; txHash: string | null }[];
  funding: {
    recordedAt: string;
    type: string;
    sponsorAddr: string;
    amount: string;
    ledger: number | null;
    txHash: string | null;
  }[];
  refunds: {
    recordedAt: string;
    name: string | null;
    playerAddr: string;
    amount: string;
    ledger: number | null;
    txHash: string | null;
  }[];
  events: {
    createdAt: string;
    type: string;
    ledger: number | null;
    txHash: string | null;
    details: string;
  }[];
  transactions: {
    kind: string;
    txHash: string;
    ledger: number | null;
    recordedAt: string | null;
  }[];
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

function payloadField(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

const POSITIVE_INTEGER = /^[1-9]\d*$/;

/** BPS as an exact percentage: 6000 -> "60%", 3333 -> "33.33%". */
export function formatBps(bps: number): string {
  const whole = Math.trunc(bps / 100);
  const fraction = (bps % 100).toString().padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}%` : `${whole}%`;
}

const EVENT_LABEL: Record<string, string> = {
  REGISTERED: "Join",
  FINALIZED: "Finalize and payout",
  CANCELLED: "Cancel",
  REFUND_CLAIMED: "Refund claim",
  PRIZE_FUNDED: "Sponsorship funding",
  SPONSOR_REFUNDED: "Sponsorship return",
};

export interface CollectTournamentReportOptions {
  now?: Date;
  /** Participant page size; tests lower it to prove every page is read. */
  pageSize?: number;
}

export async function collectTournamentReport(
  tournamentId: string,
  userId: string,
  options: CollectTournamentReportOptions | Date = {},
): Promise<TournamentReport> {
  const { now = new Date(), pageSize = PARTICIPANT_PAGE_SIZE } =
    options instanceof Date ? { now: options } : options;
  // Ownership is decided before any participant data is read.
  const owner = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: { organizerId: true },
  });
  if (!owner) throw new TournamentReportError("Tournament not found", 404);
  if (owner.organizerId !== userId) {
    throw new TournamentReportError("Only the tournament organizer can download this report", 403);
  }

  // One repeatable-read transaction: every section, count and total below
  // describes the same moment, even while joins or settlements land.
  const snapshot = await prisma.$transaction(
    async (tx) => {
      const t = await tx.tournament.findUniqueOrThrow({
        where: { id: tournamentId },
        include: {
          payouts: { orderBy: [{ rank: "asc" }, { id: "asc" }] },
          events: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
          lifecycleNotices: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
          _count: { select: { joinSubmissions: true } },
        },
      });
      const participants = [];
      let cursor: string | undefined;
      for (;;) {
        const page = await tx.participant.findMany({
          where: { tournamentId },
          orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
          take: pageSize,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        });
        participants.push(...page);
        if (page.length < pageSize) break;
        cursor = page.at(-1)!.id;
      }
      return { t, participants };
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );

  const { t, participants } = snapshot;
  const totals = confirmedLedgerTotals({
    entryFee: t.entryFee,
    participantCount: participants.length,
    payouts: t.payouts,
    events: t.events,
  });
  const amount = (value: bigint | string) => `${formatStroops(value.toString())} ${t.asset}`;
  const exact = (value: bigint): ReportAmount => ({
    stroops: value.toString(),
    display: amount(value),
  });
  const nameOf = new Map(participants.map((p) => [p.playerAddr, p.name]));
  const deployment = t.contractId
    ? "Deployed (confirmed)"
    : t.pendingDeployTxHash
      ? `Deployment ${PENDING_LABEL.toLowerCase()}`
      : "Not deployed";

  const events = t.events.map((e) => ({
    createdAt: e.createdAt.toISOString(),
    type: e.type,
    ledger: e.ledger,
    txHash: e.txHash,
    details: describePayload(e.payload),
  }));
  const funding = t.events
    .filter((e) => e.type === "PRIZE_FUNDED" || e.type === "SPONSOR_REFUNDED")
    .flatMap((e) => {
      const value = payloadField(e.payload, "amount");
      if (!value || !POSITIVE_INTEGER.test(value)) return [];
      return [
        {
          recordedAt: e.createdAt.toISOString(),
          type: e.type === "PRIZE_FUNDED" ? "Sponsorship funded" : "Sponsorship returned",
          sponsorAddr: payloadField(e.payload, "organizer") ?? "--",
          amount: amount(value),
          ledger: e.ledger,
          txHash: e.txHash,
        },
      ];
    });
  const refunds = t.events
    .filter((e) => e.type === "REFUND_CLAIMED")
    .flatMap((e) => {
      const player = payloadField(e.payload, "player");
      const value = payloadField(e.payload, "amount");
      if (!player || !value || !POSITIVE_INTEGER.test(value)) return [];
      return [
        {
          recordedAt: e.createdAt.toISOString(),
          name: nameOf.get(player) ?? null,
          playerAddr: player,
          amount: amount(value),
          ledger: e.ledger,
          txHash: e.txHash,
        },
      ];
    });

  // Every transaction reference once, oldest first: deployment, then events.
  const transactions: TournamentReport["transactions"] = [];
  const seen = new Set<string>();
  const addTransaction = (
    kind: string,
    txHash: string | null,
    ledger: number | null,
    recordedAt: string | null,
  ) => {
    if (!txHash || seen.has(txHash)) return;
    seen.add(txHash);
    transactions.push({ kind, txHash, ledger, recordedAt });
  };
  addTransaction("Escrow deployment", t.deployTxHash, null, null);
  addTransaction("Escrow initialization", t.initializeTxHash, null, null);
  for (const e of t.events) {
    addTransaction(EVENT_LABEL[e.type] ?? e.type, e.txHash, e.ledger, e.createdAt.toISOString());
  }
  for (const p of participants)
    addTransaction("Join", p.joinTxHash, null, p.joinedAt.toISOString());
  for (const p of t.payouts) addTransaction("Finalize and payout", p.txHash, null, null);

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
      participantCount: participants.length,
      contractId: t.contractId,
      deployTxHash: t.deployTxHash,
      createdAt: t.createdAt.toISOString(),
      finalizedAt: t.finalizedAt?.toISOString() ?? null,
      cancelledAt: t.cancelledAt?.toISOString() ?? null,
    },
    escrow: {
      deployment,
      contractId: t.contractId ?? (t.pendingDeployTxHash ? PENDING_LABEL : "Not deployed"),
      tokenAddress: t.tokenAddr ?? "--",
      organizerAddress: t.organizerAddr,
      refereeAddress: t.refereeAddr,
      payoutSplit: t.distributionBps.length
        ? t.distributionBps.map((bps, index) => `#${index + 1} ${formatBps(bps)}`).join(" / ")
        : "--",
      settlementDeadline: !t.settlementDeadline
        ? "Not set"
        : t.deadlineConfirmedAt
          ? t.settlementDeadline.toISOString()
          : `${t.settlementDeadline.toISOString()} (${PENDING_LABEL.toLowerCase()})`,
      deployTxHash: t.deployTxHash ?? (t.pendingDeployTxHash ? PENDING_LABEL : "--"),
      initializeTxHash: t.initializeTxHash,
    },
    totals: {
      entryFee: exact(t.entryFee),
      entryFeesCollected: exact(totals.totalCollected),
      sponsorshipFunded: exact(totals.sponsorship.funded),
      sponsorshipReturned: exact(totals.sponsorship.returned),
      paidOut: exact(totals.totalPaidOut),
      refunded: exact(totals.totalRefunded),
      prizePool: exact(totals.pool),
    },
    pending: {
      joins: t._count.joinSubmissions,
      deployTxHash: t.contractId ? null : t.pendingDeployTxHash,
    },
    participants: participants.map((p) => ({
      joinedAt: p.joinedAt.toISOString(),
      name: p.name,
      playerAddr: p.playerAddr,
      email: p.email,
      emailVerifiedAt: p.emailVerifiedAt?.toISOString() ?? null,
      contactNumber: p.contactNumber,
      joinTxHash: p.joinTxHash,
    })),
    results: t.payouts.map((p) => ({
      rank: p.rank,
      name: nameOf.get(p.playerAddr) ?? null,
      playerAddr: p.playerAddr,
      share:
        t.distributionBps[p.rank - 1] === undefined
          ? "--"
          : formatBps(t.distributionBps[p.rank - 1]!),
      amount: amount(p.amount),
    })),
    payouts: t.payouts.map((p) => ({
      rank: p.rank,
      playerAddr: p.playerAddr,
      amount: amount(p.amount),
      txHash: p.txHash,
    })),
    funding,
    refunds,
    events,
    transactions,
    notices: t.lifecycleNotices.map((n) => ({
      createdAt: n.createdAt.toISOString(),
      eventType: n.eventType,
      recipientRole: n.recipientRole,
      recipient: n.recipient,
      status: n.status,
    })),
  };
}
