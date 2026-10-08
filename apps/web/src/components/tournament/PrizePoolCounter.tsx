"use client";
import { useMemo } from "react";
import { useTournamentEventContext } from "./TournamentEventsProvider";
import { PrizeBreakdown } from "./PrizeBreakdown";
import { formatStroops } from "@/lib/format-stroops";

const EMPTY_PLAYERS: string[] = [];

/**
 * Live prize-pool counter. Seeds from the server snapshot (initialPool /
 * participantCount) then derives the live total off the SSE stream: every
 * confirmed REGISTERED event advances the pool to its contract-emitted
 * `poolAfter`. Each advance bumps a key that
 * replays the `pool-pop` scale animation — `motion-safe:` disables it under
 * prefers-reduced-motion (BRAND §6).
 */
export function PrizePoolCounter({
  initialPool,
  asset,
  participantCount,
  entryFee,
  initialParticipants = EMPTY_PLAYERS, // new prop
  initialRefundPlayers = EMPTY_PLAYERS,
  distributionBps,
  confirmedPayouts,
  authoritativeSnapshot = false,
  totalSponsored,
  totalEntryFees,
  sponsorReturned,
}: {
  initialPool: string;
  authoritativeSnapshot?: boolean;
  totalSponsored?: string;
  totalEntryFees?: string;
  sponsorReturned?: string;
  asset: "XLM" | "USDC";
  participantCount: number;
  entryFee: string;
  initialParticipants?: string[]; // addresses already counted
  initialRefundPlayers?: string[];
  distributionBps?: readonly number[];
  confirmedPayouts?: readonly { rank: number; amount: string }[];
}) {
  const { events } = useTournamentEventContext();

  // Build a Set of initial participant addresses for quick lookup
  const initialSet = useMemo(() => new Set(initialParticipants), [initialParticipants]);
  const initialRefundSet = useMemo(() => new Set(initialRefundPlayers), [initialRefundPlayers]);

  // Pool + count are derived state — computed during render, not stored.
  const { pool, count, bumps } = useMemo(() => {
    let p = BigInt(initialPool);
    let c = participantCount;
    let b = 0;

    // Track addresses already counted from the stream
    const countedInStream = new Set<string>();
    const refundedPlayers = new Set(initialRefundSet);

    for (const ev of events) {
      if (ev.type === "REFUND_CLAIMED") {
        const playerAddr = ev.data.player;
        const amount = ev.data.amount;
        if (
          typeof playerAddr !== "string" ||
          refundedPlayers.has(playerAddr) ||
          typeof amount !== "string" ||
          !/^\d+$/.test(amount)
        ) {
          continue;
        }

        refundedPlayers.add(playerAddr);
        if (!authoritativeSnapshot) p -= BigInt(amount);
        continue;
      }

      if (ev.type !== "REGISTERED") continue;

      // Cast player to string (it's a Stellar address)
      const playerAddr = ev.data.player as string | undefined;
      if (!playerAddr) continue;

      // Skip if already counted initially or in the stream
      if (initialSet.has(playerAddr) || countedInStream.has(playerAddr)) {
        continue;
      }

      const after = ev.data.poolAfter;
      if (typeof after !== "string") continue;

      countedInStream.add(playerAddr);
      c += 1;
      const next = BigInt(after);
      if (next > p) b += 1;
      if (!authoritativeSnapshot) p = next;
    }

    return { pool: p, count: c, bumps: b };
  }, [events, initialPool, participantCount, initialSet, initialRefundSet, authoritativeSnapshot]);

  return (
    <div className="kinetic-glass h-full rounded-2xl p-6">
      <h2 className="text-lg font-semibold text-on-surface">Prize pool</h2>
      <p className="mt-2 flex items-end gap-3">
        <span
          key={bumps}
          data-testid="pool-amount"
          aria-live="polite"
          aria-atomic="true"
          className="data-mono text-4xl font-extrabold leading-none text-acid-yellow motion-safe:animate-pool-pop sm:text-5xl lg:text-6xl"
        >
          {formatStroops(pool.toString())}
        </span>
        <span className="label-caps mb-3 text-on-surface-variant">{asset}</span>
      </p>
      <div className="data-mono mt-4 flex gap-6 text-on-surface-variant">
        <span>{count} players</span>
        <span>{entryFee === "0" ? "Free entry" : `entry ${formatStroops(entryFee)} ${asset}`}</span>
      </div>
      {totalSponsored !== undefined && (
        <dl className="mt-4 text-sm text-on-surface-variant">
          <dt>Confirmed organizer funding</dt>
          <dd>
            {formatStroops(totalSponsored)} {asset}
          </dd>
          <dt>Participant entry fees</dt>
          <dd>
            {formatStroops(totalEntryFees ?? "0")} {asset}
          </dd>
          <dt>Sponsored principal returned</dt>
          <dd>
            {formatStroops(sponsorReturned ?? "0")} {asset}
          </dd>
        </dl>
      )}
      {distributionBps && (
        <div className="mt-6">
          <PrizeBreakdown
            distributionBps={distributionBps}
            pool={pool.toString()}
            asset={asset}
            {...(confirmedPayouts ? { confirmedPayouts } : {})}
          />
        </div>
      )}
    </div>
  );
}
