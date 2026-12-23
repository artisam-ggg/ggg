"use client";
import type { LiveEvent } from "@/hooks/use-tournament-events";
import { useTournamentEventContext } from "./TournamentEventsProvider";
import { formatStroops } from "@/lib/format-stroops";

const trunc = (a: string): string => (a.length > 10 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** Human-readable gloss for a confirmed on-chain event (BRAND §8). */
function gloss(ev: LiveEvent): string {
  if (ev.type === "REGISTERED") {
    return `${trunc(String(ev.data.player))} joined`;
  }
  if (ev.type === "PRIZE_FUNDED") return `Organizer funded ${formatStroops(ev.data.amount)}`;
  if (ev.type === "SPONSOR_REFUNDED")
    return `Organizer reclaimed ${formatStroops(ev.data.amount)} sponsored principal`;
  if (ev.type === "FINALIZED" && ev.data.winners)
    return `Results confirmed: ${ev.data.winners.map((winner, i) => `${i + 1}: ${trunc(winner)}`).join(", ")}`;
  if (ev.type === "FINALIZED") {
    return `Payouts sent: 1st → ${trunc(String(ev.data.first))}, 2nd → ${trunc(
      String(ev.data.second),
    )}, 3rd → ${trunc(String(ev.data.third))}`;
  }
  if (ev.type === "CANCELLED") {
    return `Tournament cancelled — ${String(ev.data.claimableCount)} registrations closed`;
  }
  return `${trunc(String(ev.data.player))} claimed ${formatStroops(String(ev.data.amount))}`;
}

/**
 * Live registration/finalisation ticker. Subscribes to the tournament SSE
 * stream and renders each confirmed event with a human-readable gloss. The
 * ticker scroll is motion-safe only (BRAND §6) so it stops under
 * prefers-reduced-motion.
 */
export function LiveFeed() {
  const { events } = useTournamentEventContext();

  return (
    <section className="kinetic-glass h-full rounded-2xl p-6">
      <div className="flex items-center gap-3">
        {/* acid-yellow LIVE badge */}
        <span
          className="label-caps inline-flex items-center gap-1.5 rounded-sm bg-acid-yellow px-2 py-0.5 text-surface"
          aria-label="Live"
        >
          {/* Only the dot pulses: fading the text drops it below 4.5:1 contrast. */}
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-surface motion-safe:animate-pulse"
          />
          LIVE
        </span>
        <h2 className="text-sm font-semibold text-on-surface">Live activity</h2>
      </div>
      {/* aria-live="polite" + role="log" so assistive tech announces new entries */}
      <div
        role="log"
        aria-live="polite"
        aria-atomic="false"
        className="mt-4 max-h-80 overflow-hidden"
      >
        <ul className="motion-safe:animate-[ticker-scroll_30s_linear_infinite] motion-reduce:animate-none">
          {events.length === 0 ? (
            <li className="data-mono text-on-surface-variant">Waiting for on-chain activity…</li>
          ) : (
            events.map((ev, i) => (
              <li key={`${ev.txHash ?? "ev"}-${i}`} className="data-mono py-1 text-on-surface">
                {gloss(ev)}
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
