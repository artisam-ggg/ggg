"use client";

import { useEffect, useState } from "react";

const REVEAL_DURATION_MS = 1_800;
const FRAME_MS = 60;
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

interface RandomWinnerRevealProps {
  winners: { addr: string; name: string | null }[];
  onComplete: () => void;
}

/** One shared clock reveals every payout rank together, regardless of winner count. */
export function RandomWinnerReveal({ winners, onComplete }: RandomWinnerRevealProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const interval = window.setInterval(() => setElapsed(Date.now() - startedAt), FRAME_MS);
    const timeout = window.setTimeout(onComplete, REVEAL_DURATION_MS);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [onComplete]);

  const progress = Math.min(elapsed / REVEAL_DURATION_MS, 1);
  // Start with a short scramble, then resolve each name from left to right.
  const resolved = Math.max(0, (progress - 0.3) / 0.7);
  const frame = Math.floor(elapsed / FRAME_MS);

  return (
    <>
      {winners.map((winner, index) => {
        const text = Array.from(
          winner.name || `${winner.addr.slice(0, 6)}…${winner.addr.slice(-6)}`,
        );
        const revealedCount = Math.floor(text.length * resolved);
        return (
          <div
            key={index}
            role="group"
            aria-label={`Rank ${index + 1}: revealing winner`}
            className="flex min-h-28 min-w-0 flex-col justify-center gap-3 border-2 border-primary bg-surface-container p-4"
          >
            <span className="label-caps text-xs text-primary">Rank {index + 1}</span>
            <span
              aria-hidden="true"
              className="data-mono break-all text-lg font-semibold text-on-surface"
            >
              {text.map((character, position) => (
                <span
                  key={position}
                  className={position < revealedCount ? "text-on-surface" : "text-primary/60"}
                >
                  {position < revealedCount || /\s/u.test(character)
                    ? character
                    : GLYPHS[(frame * 7 + index * 11 + position * 13) % GLYPHS.length]}
                </span>
              ))}
            </span>
            <div aria-hidden="true" className="h-0.5 overflow-hidden bg-outline/30">
              <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        );
      })}
    </>
  );
}
