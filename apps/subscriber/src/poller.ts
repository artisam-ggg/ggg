import { getEvents, decodeScVal, getEscrowAbi, type EscrowAbi } from "./stellar";
import { getCursor, setCursor } from "./cursor";
import { applyEvent, type DecodedEvent, type EventType, type Change } from "./reconcile";
import { publishChange } from "./publish";
import { z } from "zod";
import {
  refundClaimPayloadSchema,
  stellarAddressSchema,
} from "web/src/lib/validation/refund-claim";

const TOPIC_TO_TYPE: Record<string, EventType> = {
  registered: "REGISTERED",
  finalized: "FINALIZED",
  cancelled: "CANCELLED",
  refund_claimed: "REFUND_CLAIMED",
  prize_funded: "PRIZE_FUNDED",
  sponsor_refunded: "SPONSOR_REFUNDED",
};

const amountSchema = z.bigint().nonnegative();
const finalizedValueSchema = z
  .tuple([z.array(stellarAddressSchema).min(1).max(10), z.array(amountSchema).min(1).max(10)])
  .refine(
    ([winners, amounts]) =>
      winners.length === amounts.length && new Set(winners).size === winners.length,
  );
const legacyFinalizedValueSchema = z.tuple([
  z.array(stellarAddressSchema).length(3),
  z.array(amountSchema).length(3),
]);

// How many ledgers behind the reported tip to keep the cursor, so freshly-closed
// ledgers whose events aren't queryable yet get re-scanned on later polls rather
// than stepped over. The public Testnet RPC can lag event indexing by minutes, so
// keep a wide rolling re-scan window (~100 ledgers ≈ 8min on Testnet). Re-scans are
// cheap (getEvents is filtered to this contract) and idempotent (applyEvent
// dedupes on txHash), so a generous lag trades a little redundant work for not
// losing a late-indexed event.
const SAFETY_LAG = 100;

function decodeEvent(
  raw: {
    eventId: string;
    ledger: number;
    txHash: string;
    topic: string[];
    value: string;
  },
  abi: EscrowAbi,
): DecodedEvent | null {
  try {
    const symbol = String(decodeScVal(raw.topic[0]!));
    const type = TOPIC_TO_TYPE[symbol];
    if (!type) return null;
    const value = decodeScVal(raw.value) as unknown;
    let data: Record<string, unknown>;
    if (type === "REGISTERED") {
      // Contract emits `(symbol "registered", player)` as the topic and the
      // post-join pool total as the value — the player address is in topic[1],
      // NOT the value (which is a bare i128).
      const player = stellarAddressSchema.parse(String(decodeScVal(raw.topic[1]!)));
      const poolAfter = amountSchema.parse(value);
      data = { player, poolAfter: poolAfter.toString() };
    } else if (type === "FINALIZED") {
      // The contract publishes `(winners, amounts)` as the value under the
      // single `finalized` topic.
      const [winners, amounts] = (
        abi === "LEGACY" ? legacyFinalizedValueSchema : finalizedValueSchema
      ).parse(value);
      data = { winners, amounts: amounts.map((a) => a.toString()) };
    } else if (type === "CANCELLED") {
      data = { claimableCount: z.coerce.number().int().nonnegative().parse(value) };
    } else if (type === "PRIZE_FUNDED" || type === "SPONSOR_REFUNDED") {
      const organizer = stellarAddressSchema.parse(String(decodeScVal(raw.topic[1]!)));
      const amounts = z
        .object({ amount: z.bigint().positive(), pool_after: amountSchema.optional() })
        .parse(value);
      if (type === "PRIZE_FUNDED" && amounts.pool_after === undefined)
        throw new Error("Missing funded pool");
      data = {
        organizer,
        amount: amounts.amount.toString(),
        ...(amounts.pool_after === undefined ? {} : { poolAfter: amounts.pool_after.toString() }),
      };
    } else {
      data = refundClaimPayloadSchema.parse({
        player: String(decodeScVal(raw.topic[1]!)),
        amount: String(z.object({ amount: z.bigint().positive() }).parse(value).amount),
      });
    }
    return { type, ledger: raw.ledger, txHash: raw.txHash, eventId: raw.eventId, data };
  } catch (err) {
    console.error("[subscriber] could not decode event; cursor will not advance", {
      txHash: raw.txHash,
      eventId: raw.eventId,
      ledger: raw.ledger,
      err,
    });
    throw err;
  }
}

/**
 * Poll one tournament: read its cursor, ingest new Soroban events and SEP-7
 * deposits idempotently, publish each confirmed change, then advance the
 * cursor. At-least-once: the cursor only moves after a successful ingest+publish
 * pass, so a crash mid-poll replays the ledger range without double-writing
 * (dedupe on txHash in `applyEvent`).
 */
export async function pollTournament(tournament: {
  id: string;
  contractId: string;
}): Promise<Change[]> {
  const abi = await getEscrowAbi(tournament.contractId);
  const cursor = await getCursor(tournament.contractId);
  const changes: Change[] = [];

  const res = await getEvents(tournament.contractId, cursor.ledger + 1);
  for (const raw of res.events) {
    const decoded = decodeEvent(raw, abi);
    if (!decoded) continue;
    const change = await applyEvent(tournament, decoded);
    if (change) {
      await publishChange(tournament.id, change);
      changes.push(change);
    }
  }

  // Advance the cursor to just behind the tip rather than past it. Soroban RPC's
  // reported `latestLedger` runs a little ahead of when a closed ledger's events
  // are queryable, so jumping the cursor straight to `latestLedger + 1` can step
  // over an event that only becomes visible a poll or two later — losing it for
  // good. Keeping a small SAFETY_LAG re-scans the most recent ledgers each tick;
  // applyEvent dedupes on txHash, so re-seeing an already-ingested event is a
  // no-op. (Never regress below the current cursor.)
  const nextLedger = Math.max(cursor.ledger, res.latestLedger + 1 - SAFETY_LAG);
  await setCursor(tournament.contractId, nextLedger);
  return changes;
}
