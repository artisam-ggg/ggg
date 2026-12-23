import { filterPriceToStroops } from "@/lib/validation/tournament";
import { zonedDateRangeToUtc } from "@/lib/time-zone";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireEmailVerification, EmailVerificationError } from "./email-verification";
import { joinVerificationContext } from "@/lib/validation/email-verification";
import { assertJoinIdentityAvailable, withJoinIdentityLock } from "./join-identity";
import { assertJoinEligible } from "./join-eligibility";
import { env } from "@/lib/env";
import { EscrowSdkError, type ConfirmedEscrowTransaction } from "@goodgameguild/escrow-sdk";
import {
  escrowSdk,
  escrowToken,
  escrowVersion,
  requireCurrentEscrow,
  requireRefundEscrow,
  savePrepared,
  findPrepared,
  forgetPrepared,
  deploymentSalt,
  CURRENT_ESCROW_WASM_HASH,
} from "@/lib/stellar/escrow-sdk";
import { explorerContractUrl, explorerTxUrl, StellarError } from "@/lib/stellar";
import { participantEmailSchema } from "@/lib/validation/tournament";

import type {
  CreateTournamentInput,
  DashboardSort,
  FinalizeInput,
  ListQueryInput,
  SubmitInput,
} from "@/lib/validation/tournament";

export type TournamentDisplayStatus =
  | "DRAFT"
  | "ACTIVE"
  | "FULL"
  | "EXPIRED"
  | "REFUNDS_OPEN"
  | "REFUNDED"
  | "CANCELLED"
  | "FINISHED";

type PersistedStatus = "DRAFT" | "ACTIVE" | "CANCELLED" | "FINISHED";

export function getTournamentDisplayStatus(
  tournament: {
    status: PersistedStatus;
    settlementDeadline: Date | null;
    deadlineConfirmedAt: Date | null;
    participantAddresses: string[];
    refundClaimedPlayers: string[];
    maxParticipants?: number | null;
    entryFee?: bigint;
    confirmedParticipantCount?: number;
  },
  now = Date.now(),
): TournamentDisplayStatus {
  const claimedPlayers = new Set(tournament.refundClaimedPlayers);
  const allRefunded =
    tournament.participantAddresses.length > 0 &&
    tournament.participantAddresses.every((player) => claimedPlayers.has(player));
  if (tournament.status === "CANCELLED") {
    if (tournament.entryFee === 0n) return "CANCELLED";
    if (tournament.participantAddresses.length === 0) return "CANCELLED";
    return allRefunded ? "REFUNDED" : "REFUNDS_OPEN";
  }
  if (tournament.status !== "ACTIVE") return tournament.status;
  if (
    !tournament.deadlineConfirmedAt ||
    !tournament.settlementDeadline ||
    tournament.settlementDeadline.getTime() > now
  ) {
    return tournament.maxParticipants != null &&
      (tournament.confirmedParticipantCount ?? new Set(tournament.participantAddresses).size) >=
        tournament.maxParticipants
      ? "FULL"
      : "ACTIVE";
  }
  if (tournament.entryFee === 0n) return "EXPIRED";
  return allRefunded ? "REFUNDED" : "REFUNDS_OPEN";
}

export function sponsorshipTotals(events: { type?: string; payload: unknown }[]) {
  let funded = 0n;
  let returned = 0n;
  for (const event of events) {
    if (event.type !== "PRIZE_FUNDED" && event.type !== "SPONSOR_REFUNDED") continue;
    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) continue;
    const amount = (payload as Record<string, unknown>).amount;
    if (typeof amount !== "string" || !/^[1-9]\d*$/.test(amount)) continue;
    if (event.type === "PRIZE_FUNDED") funded += BigInt(amount);
    else returned += BigInt(amount);
  }
  return { funded, returned };
}

function parseRefundClaims(events: { payload: unknown }[]) {
  return events.flatMap((event) => {
    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
    const { player, amount } = payload as Record<string, unknown>;
    return typeof player === "string" && typeof amount === "string" && /^[1-9]\d*$/.test(amount)
      ? [{ player, amount }]
      : [];
  });
}

function sumRefundClaims(claims: { player: string; amount: string }[]) {
  return [...new Map(claims.map((claim) => [claim.player, BigInt(claim.amount)])).values()].reduce(
    (total, amount) => total + amount,
    0n,
  );
}

export async function createTournament(
  input: CreateTournamentInput,
  userId: string,
): Promise<{ tournamentId: string; unsignedXdr: string; network: string }> {
  if (env.ESCROW_WASM_HASH?.toLowerCase() !== CURRENT_ESCROW_WASM_HASH) {
    throw new EscrowSdkError(
      "INVALID_INPUT",
      "The configured escrow WASM is not the supported SDK ABI",
    );
  }
  const tokenAddr = escrowToken(input.asset);

  const tournament = await prisma.tournament.create({
    data: {
      name: input.name,
      gameTitle: input.gameTitle,
      asset: input.asset,
      entryFee: input.entryFee,
      maxParticipants: input.maxParticipants,
      sponsoredPrize: input.sponsoredPrize,
      distributionBps: input.distributionBps,
      organizerId: userId,
      organizerAddr: input.organizerAddress,
      refereeAddr: input.refereeAddress,
      settlementDeadline: new Date(input.settlementDeadline * 1000),
      tokenAddr,
      coverImageKey: input.coverImageKey ?? null,
      visibility: input.visibility,
      organizerPublicName: input.organizerPublicName ?? null,
      status: "DRAFT",
    },
  });

  const built = await escrowSdk().buildDeploy(input.organizerAddress, {
    referee: input.refereeAddress,
    token: tokenAddr,
    entryFee: input.entryFee,
    distributionBps: input.distributionBps,
    settlementDeadline: BigInt(input.settlementDeadline),
    maxParticipants: input.maxParticipants,
    sponsoredPrize: input.sponsoredPrize,
    salt: deploymentSalt(tournament.id),
  });
  const { unsignedXdr } = await savePrepared(tournament.id, built);
  return { tournamentId: tournament.id, unsignedXdr, network: env.STELLAR_NETWORK };
}

export interface SubmitTxResult {
  txHash: string;
  contractId?: string | null;
  status: string;
  explorerUrl: string;
}

function requireFutureSettlementDeadline(deadline: Date | null): Date {
  if (!deadline) {
    throw Object.assign(new Error("Tournament is missing a settlement deadline"), { status: 409 });
  }
  if (deadline.getTime() <= Date.now()) {
    throw Object.assign(new Error("Settlement deadline has expired"), { status: 409 });
  }
  return deadline;
}

/**
 * Submits a client-signed XDR on-chain and reconciles confirmed state into the
 * database. Mutates the tournament record ONLY after the Stellar network
 * confirms success (`status === "SUCCESS"`). Never persists success state on an
 * optimistic or failed result.
 *
 * Ownership: deploy/cancel are organiser-only; finalize is organiser/referee;
 * join is public and its confirmed participant is reconciled with the event subscriber.
 */
export async function submitTournamentTx(
  id: string,
  input: SubmitInput,
  userId: string | null,
): Promise<SubmitTxResult> {
  const tournament = await prisma.tournament.findUnique({ where: { id } });
  if (!tournament) {
    throw Object.assign(new Error("Tournament not found"), { status: 404 });
  }

  // Deploy and cancel are organiser-scoped (IDOR guard).
  if (
    ["deploy", "cancel", "fund_prize", "claim_sponsorship_refund"].includes(input.intent) &&
    tournament.organizerId !== userId
  ) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }

  const sdk =
    input.intent === "deploy"
      ? escrowSdk()
      : tournament.contractId
        ? input.intent === "claim_refund"
          ? await requireRefundEscrow(tournament.contractId)
          : await requireCurrentEscrow(tournament.contractId)
        : escrowSdk();
  const built = await findPrepared(id, input.signedXdr, input.intent);
  if (
    ["fund_prize", "claim_sponsorship_refund"].includes(input.intent) &&
    built.source !== tournament.organizerAddr
  ) {
    throw Object.assign(new Error("Only the organizer wallet can manage sponsorship"), {
      status: 403,
    });
  }
  sdk.validateSignedXdr(input.signedXdr, built, env.NETWORK_PASSPHRASE);
  let recoveredDeployment: ConfirmedEscrowTransaction | null = null;
  if (input.intent === "deploy") {
    if (tournament.status !== "DRAFT" || tournament.contractId || tournament.deployTxHash) {
      throw Object.assign(new Error("Tournament has already been deployed"), { status: 409 });
    }
    const settlementDeadline = tournament.settlementDeadline;
    if (!settlementDeadline) {
      throw Object.assign(new Error("Tournament is missing a settlement deadline"), {
        status: 409,
      });
    }
    if (!tournament.tokenAddr) {
      throw Object.assign(new Error("Tournament is missing its escrow token"), { status: 409 });
    }
    if (built.source !== tournament.organizerAddr) {
      throw Object.assign(new Error("Deployment signer differs from organizer"), { status: 403 });
    }
    const currentHash = built.hash;
    const pendingHash = tournament.pendingDeployTxHash;
    if (pendingHash) {
      const prior = await sdk.lookup(pendingHash, "deploy");
      if (prior.status === "SUCCESS") {
        recoveredDeployment = prior;
      } else if (prior.status === "FAILED" && pendingHash === currentHash) {
        await prisma.tournament.update({ where: { id }, data: { pendingDeployTxHash: null } });
        await forgetPrepared(pendingHash);
        throw new StellarError("TX_FAILED", "Transaction failed on-chain", {
          txHash: pendingHash,
          retryable: false,
        });
      } else if (prior.status === "PENDING" && pendingHash !== currentHash) {
        throw new StellarError("TX_TIMEOUT", "Previous deployment is still unconfirmed", {
          txHash: pendingHash,
          retryable: true,
        });
      }
    }
    if (!recoveredDeployment) {
      requireFutureSettlementDeadline(settlementDeadline);
      if (pendingHash !== currentHash) {
        await prisma.tournament.update({
          where: { id },
          data: { pendingDeployTxHash: currentHash },
        });
      }
    }
  }

  let joinPlayer: string | null = null;
  let joinTxHash: string | null = null;
  let joinSubmittedAt: Date | null = null;
  let joinName: string | null = null;
  let joinContactNumber: string | null = null;
  let joinEmail: string | null = null;
  let joinEmailVerifiedAt: Date | null = null;
  let joinWasStarted = false;
  let recoveredJoin: ConfirmedEscrowTransaction | null = null;
  if (input.intent === "join") {
    if (tournament.status !== "ACTIVE" || !tournament.contractId) {
      await assertJoinEligible(prisma, id, tournament);
    }
    joinPlayer = built.source;
    joinTxHash = built.hash;
    await withJoinIdentityLock(id, async (tx) => {
      const submission = await tx.joinSubmission.findUnique({ where: { txHash: built.hash } });
      if (
        !submission?.emailVerifiedAt ||
        !submission.email ||
        submission.tournamentId !== id ||
        submission.playerAddr !== built.source
      ) {
        throw new EmailVerificationError(
          "EMAIL_VERIFICATION_REQUIRED",
          "Verify your Gmail address and prepare a new join transaction.",
          403,
        );
      }
      await assertJoinIdentityAvailable(
        tx,
        id,
        submission.playerAddr,
        submission.email,
        built.hash,
      );
      // Month 2 #442: a signed join that went stale (full, past deadline,
      // cancelled) is refused before its first broadcast. A retry of a join
      // that was already broadcast skips this, so it can still be reconciled.
      if (submission.submissionStartedAt == null) {
        const latest = (await tx.tournament.findUnique({ where: { id } })) ?? tournament;
        await assertJoinEligible(tx, id, latest);
      }
      await tx.joinSubmission.update({
        where: { txHash: built.hash },
        data: { submissionStartedAt: submission.submissionStartedAt ?? new Date() },
      });
      joinEmail = submission.email;
      joinEmailVerifiedAt = submission.emailVerifiedAt;
      joinSubmittedAt = submission.submittedAt;
      joinName = submission.name ?? null;
      joinContactNumber = submission.contactNumber ?? null;
      joinWasStarted = submission.submissionStartedAt != null;
    });
    if (joinWasStarted) {
      // A retry must reconcile the original broadcast before any new send. A
      // rejected resend must never release an identity whose first send may land.
      const prior = await sdk.lookup(built.hash, "join");
      if (prior.status === "PENDING") {
        throw new StellarError("TX_TIMEOUT", "Previous registration is still unconfirmed", {
          txHash: built.hash,
          retryable: true,
        });
      }
      recoveredJoin = prior;
    }
  }

  let result: ConfirmedEscrowTransaction;
  try {
    result =
      recoveredDeployment ??
      recoveredJoin ??
      (await sdk.submit(input.signedXdr, built, env.NETWORK_PASSPHRASE));
  } catch (error) {
    if (
      input.intent === "join" &&
      joinTxHash &&
      error instanceof EscrowSdkError &&
      error.code === "SUBMIT_REJECTED"
    ) {
      await prisma.joinSubmission.deleteMany({ where: { txHash: joinTxHash } });
    }
    if (
      input.intent === "deploy" &&
      error instanceof EscrowSdkError &&
      error.code === "SUBMIT_REJECTED"
    ) {
      const currentHash = built.hash;
      const landed = await sdk.lookup(currentHash, "deploy");
      if (landed.status === "SUCCESS") {
        result = landed;
      } else if (landed.status === "FAILED" || tournament.pendingDeployTxHash !== currentHash) {
        // The fetched row is pre-submit: only an existing same-hash retry stays pending.
        await prisma.tournament.update({ where: { id }, data: { pendingDeployTxHash: null } });
        await forgetPrepared(currentHash);
        throw error;
      } else {
        throw new StellarError("TX_TIMEOUT", "Deployment result is still unconfirmed", {
          txHash: currentHash,
          retryable: true,
        });
      }
    } else {
      throw error;
    }
  }

  if (result.status === "FAILED") {
    if (joinTxHash) {
      await prisma.joinSubmission.deleteMany({ where: { txHash: joinTxHash } });
    }
    if (input.intent === "deploy") {
      await prisma.tournament.update({ where: { id }, data: { pendingDeployTxHash: null } });
    }
    await forgetPrepared(built.hash);
    let failureMessage = "Transaction failed on-chain";
    if (input.intent === "join") {
      try {
        const state = await sdk.readTournament(built.source);
        if (state.player_count >= state.max_participants)
          failureMessage = "Full — registration closed";
      } catch {
        /* Preserve the confirmed failure even when a follow-up read is unavailable. */
      }
    }
    // Do NOT mutate tournament to any success state.
    throw new StellarError("TX_FAILED", failureMessage, {
      txHash: result.hash,
      retryable: false,
    });
  }

  // Persist confirmed on-chain state.
  if (input.intent === "deploy") {
    if (!result.contractId) {
      throw Object.assign(new Error("Deployment succeeded without a contract ID"), { status: 502 });
    }
    const updated = await prisma.tournament.update({
      where: { id },
      data: {
        contractId: result.contractId,
        deployTxHash: result.hash,
        pendingDeployTxHash: null,
        status: "ACTIVE",
        deadlineConfirmedAt: new Date(),
      },
    });
    await forgetPrepared(built.hash);
    if (result.hash !== built.hash) await forgetPrepared(result.hash);
    return {
      txHash: result.hash,
      contractId: updated.contractId,
      status: updated.status,
      explorerUrl: explorerTxUrl(result.hash),
    };
  }

  if (input.intent === "cancel") {
    const updated = await prisma.tournament.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await forgetPrepared(built.hash);
    return {
      txHash: result.hash,
      status: updated.status,
      explorerUrl: explorerTxUrl(result.hash),
    };
  }

  if (input.intent === "finalize") {
    const updated = await prisma.tournament.update({
      where: { id },
      data: { status: "FINISHED", finalizedAt: new Date() },
    });
    await forgetPrepared(built.hash);
    return {
      txHash: result.hash,
      status: updated.status,
      explorerUrl: explorerTxUrl(result.hash),
    };
  }

  if (input.intent === "join" && joinPlayer && joinTxHash && joinSubmittedAt) {
    try {
      await prisma.participant.upsert({
        where: { tournamentId_playerAddr: { tournamentId: id, playerAddr: joinPlayer } },
        create: {
          tournamentId: id,
          playerAddr: joinPlayer,
          name: joinName,
          contactNumber: joinContactNumber,
          email: joinEmail,
          emailVerifiedAt: joinEmailVerifiedAt,
          joinTxHash: result.hash,
          joinedAt: joinSubmittedAt,
        },
        update: {
          joinTxHash: result.hash,
          joinedAt: joinSubmittedAt,
          ...(joinName ? { name: joinName } : {}),
          ...(joinContactNumber ? { contactNumber: joinContactNumber } : {}),
          ...(joinEmail ? { email: joinEmail, emailVerifiedAt: joinEmailVerifiedAt } : {}),
        },
      });
      await prisma.joinSubmission.deleteMany({ where: { txHash: joinTxHash } });
    } catch (error) {
      console.error("Confirmed join participant reconciliation deferred", {
        tournamentId: id,
        playerAddr: joinPlayer,
        txHash: result.hash,
        submittedAt: joinSubmittedAt,
        error,
      });
    }
  }

  await forgetPrepared(built.hash);
  return {
    txHash: result.hash,
    status: tournament.status,
    explorerUrl: explorerTxUrl(result.hash),
  };
}

function amountRange(min: string | undefined, max: string | undefined) {
  return {
    ...(min !== undefined ? { gte: filterPriceToStroops(min) } : {}),
    ...(max !== undefined ? { lte: filterPriceToStroops(max) } : {}),
  };
}

// Postgres orders the enum by declaration; in-memory sorts use the same order.
const STATUS_RANK: Record<string, number> = { DRAFT: 0, ACTIVE: 1, FINISHED: 2, CANCELLED: 3 };

type SortableRow = { row: OrganizerListRow; item: ReturnType<typeof toOrganizerListItem> };

const compareIds = (a: SortableRow, b: SortableRow) =>
  a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0;
const compareBigInt = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Full ordering for one sort (#435). Ties fall back to newest first, then ID,
 * so every row has one fixed position and cursor pages never skip or repeat.
 */
function compareRows(sort: DashboardSort) {
  const [field, dir] = sort.split("_") as [string, "asc" | "desc"];
  const sign = dir === "asc" ? 1 : -1;
  const newestFirst = (a: SortableRow, b: SortableRow) =>
    b.row.createdAt.getTime() - a.row.createdAt.getTime();

  return (a: SortableRow, b: SortableRow): number => {
    let primary = 0;
    if (field === "created") {
      primary = sign * (a.row.createdAt.getTime() - b.row.createdAt.getTime());
      return primary || sign * compareIds(a, b);
    }
    if (field === "deadline") {
      // A draft without a deadline goes last in both directions.
      const ad = a.row.settlementDeadline?.getTime();
      const bd = b.row.settlementDeadline?.getTime();
      if (ad === undefined || bd === undefined) {
        primary = ad === bd ? 0 : ad === undefined ? 1 : -1;
      } else {
        primary = sign * (ad - bd);
      }
    } else if (field === "prize") {
      // Amounts only compare within one asset, so prizes are grouped by asset.
      primary =
        a.row.asset.localeCompare(b.row.asset) ||
        sign * compareBigInt(BigInt(a.item.pool), BigInt(b.item.pool));
    } else if (field === "status") {
      primary = sign * ((STATUS_RANK[a.row.status] ?? 0) - (STATUS_RANK[b.row.status] ?? 0));
    }
    return primary || newestFirst(a, b) || compareIds(a, b);
  };
}

/** Database order for the sorts Postgres can page with a cursor (non-null columns). */
function databaseOrder(sort: DashboardSort): Prisma.TournamentOrderByWithRelationInput[] | null {
  switch (sort) {
    case "created_desc":
      return [{ createdAt: "desc" }, { id: "desc" }];
    case "created_asc":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "status_asc":
      return [{ status: "asc" }, { createdAt: "desc" }, { id: "asc" }];
    case "status_desc":
      return [{ status: "desc" }, { createdAt: "desc" }, { id: "asc" }];
    default:
      // Deadline is nullable and prize is derived from ledger events: paged in memory.
      return null;
  }
}

const LIST_INCLUDE = {
  _count: { select: { participants: true } },
  participants: { select: { playerAddr: true } },
  payouts: { select: { amount: true } },
  events: {
    where: { type: { in: ["REFUND_CLAIMED", "PRIZE_FUNDED", "SPONSOR_REFUNDED"] } },
    select: { type: true, payload: true },
  },
} satisfies Prisma.TournamentInclude;

export interface OrganizerListPage {
  items: ReturnType<typeof toOrganizerListItem>[];
  nextCursor: string | null;
  /** The cursor is not a row of this organizer's current result (stale, edited or foreign). */
  staleCursor?: true;
}

const STALE_PAGE: OrganizerListPage = { items: [], nextCursor: null, staleCursor: true };

/**
 * Organizer dashboard list (#434, #435). Every query is scoped to
 * `organizerId = userId` (the session user); filters only narrow that set.
 * A cursor must be a row of that narrowed set, so another organizer's
 * tournament ID can never position a page.
 */
export async function listTournaments(
  userId: string,
  q: ListQueryInput,
): Promise<OrganizerListPage> {
  const sort = q.sort ?? "created_desc";
  const where: Prisma.TournamentWhereInput = {
    organizerId: userId,
    ...(q.status ? { status: q.status } : {}),
    ...(q.asset ? { asset: q.asset } : {}),
    ...(q.game ? { gameTitle: { equals: q.game, mode: "insensitive" as const } } : {}),
    ...(q.search
      ? {
          OR: [
            { id: q.search },
            { name: { contains: q.search, mode: "insensitive" as const } },
            { gameTitle: { contains: q.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(q.deadlineFrom || q.deadlineTo
      ? { settlementDeadline: zonedDateRangeToUtc(q.deadlineFrom, q.deadlineTo, q.tz ?? "UTC") }
      : {}),
    ...(q.minPrice !== undefined || q.maxPrice !== undefined
      ? { entryFee: amountRange(q.minPrice, q.maxPrice) }
      : {}),
  };
  // The confirmed pool is derived from ledger events, so a prize range is
  // applied after the owner-scoped query and the filtered list is paged here.
  const prizeRange =
    q.prizeMin !== undefined || q.prizeMax !== undefined
      ? amountRange(q.prizeMin, q.prizeMax)
      : null;
  const orderBy = prizeRange ? null : databaseOrder(sort);

  if (orderBy) {
    if (q.cursor) {
      const anchor = await prisma.tournament.findFirst({
        where: { AND: [where, { id: q.cursor }] },
        select: { id: true },
      });
      if (!anchor) return STALE_PAGE;
    }
    const rows = await prisma.tournament.findMany({
      where,
      include: LIST_INCLUDE,
      orderBy,
      take: q.take + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, q.take).map(toOrganizerListItem);
    const nextCursor = rows.length > q.take ? (items.at(-1)?.id ?? null) : null;
    return { items, nextCursor };
  }

  const rows = await prisma.tournament.findMany({ where, include: LIST_INCLUDE });
  const matches = rows
    .map((row) => ({ row, item: toOrganizerListItem(row) }))
    .filter(({ item }) => {
      if (!prizeRange) return true;
      const value = BigInt(item.pool);
      return (
        (prizeRange.gte === undefined || value >= prizeRange.gte) &&
        (prizeRange.lte === undefined || value <= prizeRange.lte)
      );
    })
    .sort(compareRows(sort));
  const start = q.cursor ? matches.findIndex(({ row }) => row.id === q.cursor) + 1 : 0;
  if (q.cursor && start === 0) return STALE_PAGE;
  const items = matches.slice(start, start + q.take).map(({ item }) => item);
  const hasMore = matches.length > start + q.take;
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}

/** Distinct game titles across the organizer's own tournaments, for the Game filter. */
export async function listOrganizerGames(userId: string): Promise<string[]> {
  const rows = await prisma.tournament.findMany({
    where: { organizerId: userId },
    distinct: ["gameTitle"],
    select: { gameTitle: true },
    orderBy: { gameTitle: "asc" },
  });
  return rows.map((row) => row.gameTitle);
}

type OrganizerListRow = Prisma.TournamentGetPayload<{ include: typeof LIST_INCLUDE }>;

/**
 * Latest confirmed pool from persisted, subscriber-confirmed data (#435, #440):
 * confirmed participants' entry fees plus confirmed sponsorship, less confirmed
 * payouts, refunds and returned sponsorship. Never negative.
 */
export function confirmedLedgerTotals(t: {
  entryFee: bigint;
  participantCount: number;
  payouts: { amount: bigint }[];
  events: { type?: string; payload: unknown }[];
}) {
  const refundClaims = parseRefundClaims(
    t.events.filter((e) => !e.type || e.type === "REFUND_CLAIMED"),
  );
  const sponsorship = sponsorshipTotals(t.events);
  const totalCollected = t.entryFee * BigInt(t.participantCount);
  const totalPaidOut = t.payouts.reduce((total, payout) => total + payout.amount, 0n);
  const totalRefunded = sumRefundClaims(refundClaims);
  const distributed = totalPaidOut + totalRefunded + sponsorship.returned;
  const collected = totalCollected + sponsorship.funded;
  const pool = collected > distributed ? collected - distributed : 0n;
  return { refundClaims, sponsorship, totalCollected, totalPaidOut, totalRefunded, pool };
}

function toOrganizerListItem(t: OrganizerListRow) {
  const participantAddresses = (t.participants ?? []).map((participant) => participant.playerAddr);
  const { refundClaims, sponsorship, totalCollected, totalPaidOut, totalRefunded, pool } =
    confirmedLedgerTotals({
      entryFee: t.entryFee,
      participantCount: t._count.participants,
      payouts: t.payouts ?? [],
      events: t.events ?? [],
    });
  const refundClaimedPlayers = [...new Set(refundClaims.map((claim) => claim.player))];
  const participants = new Set(participantAddresses);

  return {
    id: t.id,
    name: t.name,
    gameTitle: t.gameTitle,
    status: t.status,
    displayStatus: getTournamentDisplayStatus({
      status: t.status,
      settlementDeadline: t.settlementDeadline,
      deadlineConfirmedAt: t.deadlineConfirmedAt,
      participantAddresses,
      refundClaimedPlayers,
      maxParticipants: t.maxParticipants,
      entryFee: t.entryFee,
    }),
    asset: t.asset,
    entryFee: t.entryFee.toString(),
    pool: pool.toString(),
    totalCollected: totalCollected.toString(),
    totalSponsored: sponsorship.funded.toString(),
    sponsorReturned: sponsorship.returned.toString(),
    totalPaidOut: totalPaidOut.toString(),
    totalRefunded: totalRefunded.toString(),
    participantCount: t._count.participants,
    maxParticipants: t.maxParticipants,
    refundClaimedCount: refundClaimedPlayers.filter((player) => participants.has(player)).length,
    coverImageUrl: t.coverImageKey ? `/api/tournaments/${encodeURIComponent(t.id)}/cover` : null,
  };
}

export async function listPlayerParticipations(playerAddress: string) {
  const rows = await prisma.participant.findMany({
    where: { playerAddr: playerAddress },
    include: {
      tournament: {
        include: {
          participants: { select: { playerAddr: true } },
          payouts: { orderBy: { rank: "asc" } },
          events: {
            where: { type: "REFUND_CLAIMED" },
            select: { payload: true, txHash: true },
          },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });

  return rows.map((participation) => {
    const tournament = participation.tournament;
    const refundClaims = tournament.events.flatMap((event) =>
      parseRefundClaims([event]).map((claim) => ({ ...claim, txHash: event.txHash })),
    );
    const refund = refundClaims.find((claim) => claim.player === playerAddress);
    const payout =
      tournament.payouts.find((candidate) => candidate.playerAddr === playerAddress) ?? null;
    const displayStatus = getTournamentDisplayStatus({
      status: tournament.status,
      entryFee: tournament.entryFee,
      settlementDeadline: tournament.settlementDeadline,
      deadlineConfirmedAt: tournament.deadlineConfirmedAt,
      participantAddresses: tournament.participants.map((participant) => participant.playerAddr),
      refundClaimedPlayers: [...new Set(refundClaims.map((claim) => claim.player))],
    });
    const refundAvailable = tournament.entryFee > 0n && displayStatus === "REFUNDS_OPEN" && !refund;
    const state = refund
      ? "REFUNDED"
      : payout
        ? "PAYOUT_CONFIRMED"
        : refundAvailable
          ? "REFUND_AVAILABLE"
          : tournament.status === "FINISHED"
            ? tournament.payouts.length === 0
              ? "PAYOUT_READY"
              : "SETTLED"
            : "REGISTERED";

    return {
      tournamentId: tournament.id,
      name: tournament.name,
      gameTitle: tournament.gameTitle,
      asset: tournament.asset,
      entryFee: tournament.entryFee.toString(),
      displayStatus,
      state,
      refundReason: refundAvailable
        ? tournament.status === "CANCELLED"
          ? "CANCELLED"
          : "DEADLINE"
        : null,
      joinedAt: participation.joinedAt.toISOString(),
      settlementDeadline: tournament.settlementDeadline?.toISOString() ?? null,
      joinExplorerUrl: participation.joinTxHash ? explorerTxUrl(participation.joinTxHash) : null,
      payout: payout
        ? {
            rank: payout.rank,
            amount: payout.amount.toString(),
            explorerUrl: payout.txHash ? explorerTxUrl(payout.txHash) : null,
          }
        : null,
      refund: refund
        ? {
            amount: refund.amount,
            explorerUrl: refund.txHash ? explorerTxUrl(refund.txHash) : null,
          }
        : null,
    };
  });
}

export async function listPendingJoinSubmissions(playerAddress: string) {
  return prisma.joinSubmission.findMany({
    where: { playerAddr: playerAddress, submissionStartedAt: { not: null } },
    select: { tournamentId: true, txHash: true },
    orderBy: { submittedAt: "desc" },
  });
}

export async function buildJoin(
  id: string,
  playerAddress: string,
  name?: string | null,
  contactNumber?: string | null,
  email?: string | null,
  emailVerificationToken?: string,
): Promise<{ unsignedXdr: string; network: string }> {
  const t = await prisma.tournament.findUnique({ where: { id } });
  if (!t) {
    throw Object.assign(new Error("Tournament not found"), { status: 404 });
  }
  // Month 2 #442: re-read eligibility now, not from the page the player opened.
  await assertJoinEligible(prisma, id, t);
  const contractId = t.contractId!;
  const participant = await prisma.participant.findUnique({
    where: { tournamentId_playerAddr: { tournamentId: id, playerAddr: playerAddress } },
  });
  if (participant) {
    throw Object.assign(new Error("You are already a participant in this tournament."), {
      status: 409,
      code: "ALREADY_JOINED",
    });
  }
  const normalizedEmail = participantEmailSchema.parse(email);
  // Month 2 #431: the proof must match this exact (email, tournament, wallet).
  // Any change to one of them requires a fresh verification.
  const context = joinVerificationContext(id, playerAddress);
  const token = emailVerificationToken ?? "";
  // Cheap pre-check so an unverified, expired, reused or mismatched request
  // never reaches the escrow SDK.
  await requireEmailVerification(normalizedEmail, token, context);
  await assertJoinIdentityAvailable(prisma, id, playerAddress, normalizedEmail);
  const sdk = await requireCurrentEscrow(contractId);
  const prepared = await sdk.buildJoin(playerAddress);
  const saved = await savePrepared(id, prepared);

  // Consume the proof atomically with recording the join submission. Submit
  // only accepts a transaction whose JoinSubmission carries emailVerifiedAt,
  // so a prepared XDR without a consumed proof cannot be submitted.
  await withJoinIdentityLock(id, async (tx) => {
    const proof = await requireEmailVerification(normalizedEmail, token, context, tx);
    const consumed = await tx.emailVerification.updateMany({
      where: { id: proof.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new EmailVerificationError(
        "EMAIL_VERIFICATION_REQUIRED",
        "Your email verification expired or does not match. Verify your Gmail address again.",
        403,
      );
    await assertJoinIdentityAvailable(tx, id, playerAddress, normalizedEmail);
    // Recheck under the join lock: the tournament may have filled, closed or
    // been cancelled while the transaction was being built.
    const latest = (await tx.tournament.findUnique({ where: { id } })) ?? t;
    await assertJoinEligible(tx, id, latest);
    await tx.joinSubmission.upsert({
      where: { txHash: prepared.hash },
      create: {
        txHash: prepared.hash,
        tournamentId: id,
        playerAddr: playerAddress,
        name: name?.trim() ?? null,
        contactNumber: contactNumber?.trim() ?? null,
        email: normalizedEmail,
        emailVerifiedAt: proof.verifiedAt,
        submittedAt: new Date(),
      },
      update: {
        ...(name ? { name: name.trim() } : {}),
        ...(contactNumber ? { contactNumber: contactNumber.trim() } : {}),
        email: normalizedEmail,
        emailVerifiedAt: proof.verifiedAt,
      },
    });
  });

  return saved;
}

export async function buildRefundClaim(
  id: string,
  playerAddress: string,
  submitterAddress: string,
): Promise<{ unsignedXdr: string; network: string }> {
  const t = await prisma.tournament.findUnique({ where: { id } });
  if (!t) throw Object.assign(new Error("Tournament not found"), { status: 404 });
  if (t.entryFee === 0n)
    throw Object.assign(new Error("Free entrants have no entry fee to refund"), { status: 409 });
  const deadlineReached =
    t.deadlineConfirmedAt != null &&
    t.settlementDeadline != null &&
    t.settlementDeadline.getTime() <= Date.now();
  if ((t.status !== "CANCELLED" && !(t.status === "ACTIVE" && deadlineReached)) || !t.contractId) {
    throw Object.assign(new Error("Tournament is not available for refund claims"), {
      status: 409,
    });
  }
  const sdk = await requireRefundEscrow(t.contractId);
  return savePrepared(id, await sdk.buildClaimRefund(submitterAddress, playerAddress));
}

export async function buildFinalize(
  id: string,
  input: FinalizeInput,
  walletAddress: string,
): Promise<{ unsignedXdr: string; network: string }> {
  const t = await prisma.tournament.findUnique({
    where: { id },
    include: { participants: true },
  });
  if (!t) {
    throw Object.assign(new Error("Tournament not found"), { status: 404 });
  }
  if (t.refereeAddr !== walletAddress) {
    throw Object.assign(new Error("Only the referee can finalize"), { status: 403 });
  }
  if (t.status !== "ACTIVE" || !t.contractId) {
    throw Object.assign(new Error("Tournament is not finalizable"), { status: 409 });
  }
  if (input.winners.length !== t.distributionBps.length) {
    throw Object.assign(new Error("Winner count must match the tournament payout split"), {
      status: 409,
    });
  }
  const registered = new Set(t.participants.map((p) => p.playerAddr));
  for (const addr of input.winners) {
    if (!registered.has(addr)) {
      throw Object.assign(new Error(`Winner ${addr} is not a registered participant`), {
        status: 422,
      });
    }
  }
  const sdk = await requireCurrentEscrow(t.contractId);
  return savePrepared(id, await sdk.buildFinalize(t.refereeAddr, input.winners));
}

export async function buildCancel(
  id: string,
  userId: string,
): Promise<{ unsignedXdr: string; network: string }> {
  const t = await prisma.tournament.findUnique({ where: { id } });
  if (!t) {
    throw Object.assign(new Error("Tournament not found"), { status: 404 });
  }
  if (t.organizerId !== userId) {
    throw Object.assign(new Error("Only the organiser can cancel this tournament"), {
      status: 403,
    });
  }
  if (t.status !== "ACTIVE" || !t.contractId) {
    throw Object.assign(new Error("Only an active, deployed tournament can be cancelled"), {
      status: 409,
    });
  }
  const sdk = await requireCurrentEscrow(t.contractId);
  return savePrepared(id, await sdk.buildCancel(t.organizerAddr));
}

export async function buildSponsorship(
  id: string,
  userId: string,
  action: { action: "FUND"; amount: bigint } | { action: "REFUND" },
) {
  const t = await prisma.tournament.findUnique({ where: { id } });
  if (!t) throw Object.assign(new Error("Tournament not found"), { status: 404 });
  if (t.organizerId !== userId)
    throw Object.assign(new Error("Only the organizer can manage sponsorship"), { status: 403 });
  if (!t.contractId)
    throw Object.assign(new Error("Tournament has not been deployed"), { status: 409 });
  const sdk = await requireCurrentEscrow(t.contractId);
  const built =
    action.action === "FUND"
      ? await sdk.buildFundPrize(t.organizerAddr, action.amount)
      : await sdk.buildSponsorshipRefund(t.organizerAddr);
  return savePrepared(id, built);
}

/** The public name alone, for the page title. Reads no on-chain state. */
export async function getTournamentName(id: string): Promise<string | null> {
  const row = await prisma.tournament.findUnique({ where: { id }, select: { name: true } });
  return row?.name ?? null;
}

export async function getTournamentDetail(id: string) {
  const t = await prisma.tournament.findUnique({
    where: { id },
    include: {
      participants: { orderBy: { joinedAt: "asc" } },
      payouts: { orderBy: { rank: "asc" } },
      events: {
        where: { type: { in: ["REFUND_CLAIMED", "PRIZE_FUNDED", "SPONSOR_REFUNDED"] } },
        select: { type: true, payload: true },
      },
    },
  });

  if (!t) return null;

  const refundClaims = parseRefundClaims(
    t.events.filter((e) => !e.type || e.type === "REFUND_CLAIMED"),
  );
  const sponsorship = sponsorshipTotals(t.events);
  const refundClaimedPlayers = [...new Set(refundClaims.map((claim) => claim.player))];
  const refunded = sumRefundClaims(refundClaims);
  const paidOut = t.payouts.reduce((total, payout) => total + payout.amount, 0n);
  const grossPool = t.entryFee * BigInt(t.participants.length) + sponsorship.funded;
  const distributed = paidOut + refunded + sponsorship.returned;
  let pool = (grossPool > distributed ? grossPool - distributed : 0n).toString();
  const now = Date.now();
  let contractVersion: "CURRENT" | "UNSUPPORTED" | "UNAVAILABLE" | "PENDING" = "PENDING";
  let onChainDeadline: number | null = null;
  let totalSponsored = sponsorship.funded.toString();
  let sponsorReturned = sponsorship.returned.toString();
  let lifecycleClosed = t.status !== "ACTIVE";
  let sponsorshipReturnAvailable = false;
  let confirmedCap: number | null = null;
  let confirmedParticipantCount = t.participants.length;
  let refundsSupported = false;
  let refundStateFinished = t.status === "FINISHED";
  if (t.contractId) {
    try {
      contractVersion = await escrowVersion(t.contractId);
      const refundSdk = await requireRefundEscrow(t.contractId).catch((error: unknown) => {
        if ((error as { status?: number }).status === 409) return null;
        throw error;
      });
      if (refundSdk) {
        const [claims, balance, deadline, finished] = await Promise.all([
          refundSdk.readRefundClaimedPlayers(),
          refundSdk.readPool(t.organizerAddr),
          refundSdk.readSettlementDeadline(t.organizerAddr),
          refundSdk.readFinished(t.organizerAddr),
        ]);
        if (deadline === undefined || deadline <= 0n || deadline > 8_640_000_000_000n)
          throw new Error("Escrow deadline is outside the supported Date range");
        for (const player of claims)
          if (!refundClaimedPlayers.includes(player)) refundClaimedPlayers.push(player);
        pool = balance.toString();
        onChainDeadline = Number(deadline);
        refundStateFinished = finished;
        lifecycleClosed =
          finished || t.status === "CANCELLED" || deadline <= BigInt(Math.floor(now / 1000));
        refundsSupported = true;
      }
      if (contractVersion === "CURRENT") {
        const state = await escrowSdk(t.contractId).readTournament(t.organizerAddr);
        const sdk = escrowSdk(t.contractId);
        pool = (await sdk.readPool(t.organizerAddr)).toString();
        totalSponsored = (state.sponsored_amount ?? sponsorship.funded).toString();
        sponsorReturned = state.sponsorship_returned
          ? totalSponsored
          : sponsorship.returned.toString();
        lifecycleClosed =
          state.finished ||
          state.cancelled ||
          state.settlement_deadline <= BigInt(Math.floor(now / 1000));
        sponsorshipReturnAvailable =
          !state.finished &&
          lifecycleClosed &&
          state.sponsored_amount > 0n &&
          !state.sponsorship_returned;
        confirmedCap = state.max_participants ?? null;
        confirmedParticipantCount = state.player_count ?? t.participants.length;
        const deadline = state.settlement_deadline;
        if (deadline <= 0n || deadline > 8_640_000_000_000n) {
          throw new Error("Escrow deadline is outside the supported Date range");
        }
        onChainDeadline = Number(deadline);
      }
    } catch {
      contractVersion = "UNAVAILABLE";
      refundsSupported = false;
      onChainDeadline = null;
    }
  }

  return {
    id: t.id,
    name: t.name,
    gameTitle: t.gameTitle,
    coverImageUrl: t.coverImageKey ? `/api/tournaments/${encodeURIComponent(t.id)}/cover` : null,
    status: t.status,
    displayStatus: getTournamentDisplayStatus(
      {
        status: t.status,
        settlementDeadline: t.settlementDeadline,
        deadlineConfirmedAt: t.deadlineConfirmedAt,
        participantAddresses: t.participants.map((participant) => participant.playerAddr),
        refundClaimedPlayers,
        maxParticipants: contractVersion === "CURRENT" ? confirmedCap : null,
        confirmedParticipantCount,
        entryFee: t.entryFee,
      },
      now,
    ),
    asset: t.asset,
    entryFee: t.entryFee.toString(),
    distributionBps: t.distributionBps,
    maxParticipants: contractVersion === "CURRENT" ? confirmedCap : null,
    confirmedParticipantCount,
    contractId: t.contractId,
    settlementDeadline: onChainDeadline,
    contractVersion,
    contractUrl: t.contractId ? explorerContractUrl(t.contractId) : null,
    tokenAddr: t.tokenAddr,
    organizerId: t.organizerId,
    organizerAddr: t.organizerAddr,
    // Public host name only; the organizer's username and email are never returned.
    organizerPublicName: t.organizerPublicName,
    visibility: t.visibility,
    refereeAddr: t.refereeAddr,
    pool,
    totalSponsored,
    sponsorReturned,
    totalEntryFees: (t.entryFee * BigInt(confirmedParticipantCount)).toString(),
    lifecycleClosed,
    sponsorshipReturnAvailable,
    refundClaimedPlayers,
    refundsSupported,
    participants: t.participants.map((p) => ({
      playerAddr: p.playerAddr,
      name: p.name,
      joinedAt: p.joinedAt.toISOString(),
      joinTxHash: p.joinTxHash,
    })),
    winners: (() => {
      const participantNameMap = new Map(t.participants.map((p) => [p.playerAddr, p.name]));
      return t.payouts.map((p) => ({
        rank: p.rank,
        playerAddr: p.playerAddr,
        name: participantNameMap.get(p.playerAddr) ?? null,
        amount: p.amount.toString(),
        txHash: p.txHash,
        explorerUrl: p.txHash ? explorerTxUrl(p.txHash) : null,
      }));
    })(),
    refundsClaimable:
      t.entryFee > 0n &&
      !refundStateFinished &&
      (t.status === "CANCELLED" ||
        (t.status === "ACTIVE" &&
          t.deadlineConfirmedAt != null &&
          t.settlementDeadline != null &&
          t.settlementDeadline.getTime() <= now)),
  };
}

export async function getOrganizerParticipants(id: string, userId: string) {
  const t = await prisma.tournament.findUnique({
    where: { id },
    select: { organizerId: true },
  });
  if (!t) return null;
  if (t.organizerId !== userId) {
    throw Object.assign(
      new Error("Only the tournament organizer can view participant contact numbers"),
      { status: 403 },
    );
  }
  const participants = await prisma.participant.findMany({
    where: { tournamentId: id },
    orderBy: { joinedAt: "asc" },
  });
  return participants.map((p) => ({
    playerAddr: p.playerAddr,
    name: p.name,
    contactNumber: p.contactNumber,
    email: p.email,
    joinedAt: p.joinedAt.toISOString(),
    joinTxHash: p.joinTxHash,
  }));
}
