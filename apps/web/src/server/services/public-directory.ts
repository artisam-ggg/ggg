import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { zonedDateRangeToUtc } from "@/lib/time-zone";
import { filterPriceToStroops } from "@/lib/validation/tournament";
import type { PublicDirectoryQuery, PublicSort } from "@/lib/validation/public-directory";
import { confirmedLedgerTotals } from "./tournaments";

/**
 * Public tournament directory (Month 2 #440). Anonymous, so two rules hold on
 * every path, whatever the query string says:
 *
 * 1. Eligibility is fixed in the database `where`: listed, active, confirmed
 *    deployment, unexpired, with a public host name. "Not full" is checked here
 *    from confirmed participants. No query parameter can relax either.
 * 2. Only the allowlisted fields below leave this module. The Prisma `select`
 *    never reads contact or account fields, and the serializer copies fields by
 *    name, so nothing new can leak if the select grows.
 */
export const PUBLIC_DIRECTORY_FIELDS = [
  "id",
  "name",
  "gameTitle",
  "organizerPublicName",
  "asset",
  "entryFee",
  "prizePool",
  "settlementDeadline",
  "participantCount",
  "maxParticipants",
] as const;

export interface PublicDirectoryItem {
  id: string;
  name: string;
  gameTitle: string;
  /** The organizer's public host name; never the account username or email. */
  organizerPublicName: string;
  asset: "XLM" | "USDC";
  /** Entry fee in stroops (7 decimals). "0" is free entry. */
  entryFee: string;
  /** Latest confirmed pool in stroops, including confirmed sponsorship. */
  prizePool: string;
  /** ISO 8601 instant in UTC. */
  settlementDeadline: string;
  /** Confirmed participants. */
  participantCount: number;
  /** Null when the contract has no cap. */
  maxParticipants: number | null;
}

export interface PublicDirectoryPage {
  items: PublicDirectoryItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Choices for the game and organizer filters, from every open listed tournament. */
  facets: { games: string[]; organizers: string[] };
}

export function publicDirectoryWhere(now: Date): Prisma.TournamentWhereInput {
  return {
    visibility: "LISTED",
    status: "ACTIVE",
    contractId: { not: null },
    deadlineConfirmedAt: { not: null },
    settlementDeadline: { gt: now },
    organizerPublicName: { not: null },
  };
}

const DIRECTORY_SELECT = {
  id: true,
  name: true,
  gameTitle: true,
  organizerPublicName: true,
  asset: true,
  entryFee: true,
  settlementDeadline: true,
  maxParticipants: true,
  createdAt: true,
  _count: { select: { participants: true } },
  payouts: { select: { amount: true } },
  events: {
    where: { type: { in: ["REFUND_CLAIMED", "PRIZE_FUNDED", "SPONSOR_REFUNDED"] } },
    select: { type: true, payload: true },
  },
} satisfies Prisma.TournamentSelect;

type DirectoryRow = Prisma.TournamentGetPayload<{ select: typeof DIRECTORY_SELECT }>;

interface Candidate {
  item: PublicDirectoryItem;
  entryFee: bigint;
  pool: bigint;
  deadline: number;
  created: number;
}

function toCandidate(row: DirectoryRow): Candidate {
  const participantCount = row._count.participants;
  const { pool } = confirmedLedgerTotals({
    entryFee: row.entryFee,
    participantCount,
    payouts: row.payouts,
    events: row.events,
  });
  // Explicit allowlist: every field is named, nothing is spread from the row.
  const item: PublicDirectoryItem = {
    id: row.id,
    name: row.name,
    gameTitle: row.gameTitle,
    organizerPublicName: row.organizerPublicName ?? "",
    asset: row.asset,
    entryFee: row.entryFee.toString(),
    prizePool: pool.toString(),
    settlementDeadline: row.settlementDeadline!.toISOString(),
    participantCount,
    maxParticipants: row.maxParticipants,
  };
  return {
    item,
    entryFee: row.entryFee,
    pool,
    deadline: row.settlementDeadline!.getTime(),
    created: row.createdAt.getTime(),
  };
}

const isFull = (c: Candidate) =>
  c.item.maxParticipants != null && c.item.participantCount >= c.item.maxParticipants;

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const compareText = (a: string, b: string) =>
  a.localeCompare(b, "en", { sensitivity: "base", numeric: true });
const compareBigInt = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);

function inRange(value: bigint, min: string | undefined, max: string | undefined): boolean {
  return (
    (min === undefined || value >= filterPriceToStroops(min)) &&
    (max === undefined || value <= filterPriceToStroops(max))
  );
}

function matches(q: PublicDirectoryQuery) {
  const needle = q.search?.toLowerCase();
  const deadlines =
    q.deadlineFrom || q.deadlineTo ? zonedDateRangeToUtc(q.deadlineFrom, q.deadlineTo, q.tz) : null;
  return (c: Candidate): boolean => {
    const { item } = c;
    if (
      needle &&
      ![item.name, item.gameTitle, item.organizerPublicName].some((text) =>
        text.toLowerCase().includes(needle),
      )
    ) {
      return false;
    }
    if (q.game && !sameText(item.gameTitle, q.game)) return false;
    if (q.organizer && !sameText(item.organizerPublicName, q.organizer)) return false;
    if (q.asset && item.asset !== q.asset) return false;
    if (deadlines) {
      if (deadlines.gte && c.deadline < deadlines.gte.getTime()) return false;
      if (deadlines.lt && c.deadline >= deadlines.lt.getTime()) return false;
    }
    if (q.free && c.entryFee !== 0n) return false;
    if (!inRange(c.entryFee, q.feeMin, q.feeMax)) return false;
    if (!inRange(c.pool, q.prizeMin, q.prizeMax)) return false;
    return true;
  };
}

/**
 * Full ordering for one sort. Amounts only compare within one asset, so prize
 * and fee sorts group by asset first. Ties fall back to the soonest deadline,
 * then newest, then ID, so every row has one fixed position across pages.
 */
function compareBy(sort: PublicSort) {
  const [field, dir] = sort.split("_") as [string, "asc" | "desc"];
  const sign = dir === "asc" ? 1 : -1;
  return (a: Candidate, b: Candidate): number => {
    let primary = 0;
    switch (field) {
      case "deadline":
        primary = sign * (a.deadline - b.deadline);
        break;
      case "created":
        primary = sign * (a.created - b.created);
        break;
      case "prize":
        primary = a.item.asset.localeCompare(b.item.asset) || sign * compareBigInt(a.pool, b.pool);
        break;
      case "fee":
        primary =
          a.item.asset.localeCompare(b.item.asset) || sign * compareBigInt(a.entryFee, b.entryFee);
        break;
      case "name":
        primary = sign * compareText(a.item.name, b.item.name);
        break;
      case "game":
        primary = sign * compareText(a.item.gameTitle, b.item.gameTitle);
        break;
      case "organizer":
        primary = sign * compareText(a.item.organizerPublicName, b.item.organizerPublicName);
        break;
    }
    return (
      primary ||
      a.deadline - b.deadline ||
      b.created - a.created ||
      (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0)
    );
  };
}

/** Distinct values, case-insensitively, keeping the first spelling seen; sorted. */
function distinctSorted(values: string[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const key = value.toLowerCase();
    if (!seen.has(key)) seen.set(key, value);
  }
  return [...seen.values()].sort(compareText);
}

export async function listPublicTournaments(
  q: PublicDirectoryQuery,
  now: Date = new Date(),
): Promise<PublicDirectoryPage> {
  const rows = await prisma.tournament.findMany({
    where: publicDirectoryWhere(now),
    select: DIRECTORY_SELECT,
  });
  const open = rows.map(toCandidate).filter((candidate) => !isFull(candidate));
  const matched = open.filter(matches(q)).sort(compareBy(q.sort));
  const start = (q.page - 1) * q.pageSize;
  return {
    items: matched.slice(start, start + q.pageSize).map((candidate) => candidate.item),
    page: q.page,
    pageSize: q.pageSize,
    total: matched.length,
    totalPages: Math.ceil(matched.length / q.pageSize),
    facets: {
      games: distinctSorted(open.map((candidate) => candidate.item.gameTitle)),
      organizers: distinctSorted(open.map((candidate) => candidate.item.organizerPublicName)),
    },
  };
}
