"use client";
import { useMemo } from "react";
import { useTournamentEventContext } from "./TournamentEventsProvider";
import { PrizeBreakdown } from "./PrizeBreakdown";
import { formatAmount } from "@/lib/format-stroops";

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
    <div className="kinetic-glass relative overflow-hidden h-full rounded-2xl p-6 sm:p-7 shadow-md">
      <div className="pointer-events-none absolute -top-16 -left-16 h-48 w-48 rounded-full bg-acid-yellow/10 blur-3xl" />
      <div className="relative z-10 flex flex-col justify-between h-full">
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold text-on-surface">Prize pool</h2>
            <span className="label-caps rounded-full bg-acid-yellow/15 px-3 py-1 text-xs font-semibold text-acid-yellow border border-acid-yellow/30 shadow-xs">
              Escrow Secured
            </span>
          </div>

          <p className="mt-4 flex items-baseline gap-3.5">
            <span
              key={bumps}
              data-testid="pool-amount"
              aria-live="polite"
              aria-atomic="true"
              className="data-mono text-5xl font-black leading-none text-acid-yellow motion-safe:animate-pool-pop sm:text-6xl lg:text-7xl tracking-tight"
            >
              {formatAmount(pool.toString())}
            </span>
            <span className="label-caps text-lg sm:text-xl font-extrabold text-acid-yellow/90">
              {asset}
            </span>
          </p>

          <div className="data-mono mt-4 flex flex-wrap gap-3 text-xs text-on-surface-variant">
            <span className="rounded-lg bg-surface-container-high px-3 py-1.5 font-medium border border-outline-variant/50">
              {count} players
            </span>
            <span className="rounded-lg bg-surface-container-high px-3 py-1.5 font-medium border border-outline-variant/50">
              {entryFee === "0" ? "Free entry" : `entry ${formatAmount(entryFee)} ${asset}`}
            </span>
          </div>

          {totalSponsored !== undefined && (
            <div className="mt-5 rounded-xl border border-outline-variant/40 bg-surface-container-lowest/50 p-4">
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <dt className="label-caps text-on-surface-variant truncate">
                    Confirmed organizer funding
                  </dt>
                  <dd className="data-mono mt-1 font-semibold text-on-surface">
                    {formatAmount(totalSponsored)} {asset}
                  </dd>
                </div>
                <div className="sm:border-l sm:border-outline-variant/30 sm:pl-3">
                  <dt className="label-caps text-on-surface-variant truncate">
                    Participant entry fees
                  </dt>
                  <dd className="data-mono mt-1 font-semibold text-on-surface">
                    {formatAmount(totalEntryFees ?? "0")} {asset}
                  </dd>
                </div>
                <div className="sm:border-l sm:border-outline-variant/30 sm:pl-3">
                  <dt className="label-caps text-on-surface-variant truncate">
                    Sponsored principal returned
                  </dt>
                  <dd className="data-mono mt-1 font-semibold text-on-surface">
                    {formatAmount(sponsorReturned ?? "0")} {asset}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        {distributionBps && (
          <div className="mt-6 border-t border-outline-variant/40 pt-5">
            <PrizeBreakdown
              distributionBps={distributionBps}
              pool={pool.toString()}
              asset={asset}
              {...(confirmedPayouts ? { confirmedPayouts } : {})}
            />
          </div>
        )}
      </div>
    </div>
  );
}
