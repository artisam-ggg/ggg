"use client";

import { UserCircle } from "lucide-react";

interface CandidateCardProps {
  addr: string;
  name?: string | null | undefined;
  used: boolean;
  disabled?: boolean;
  ranks?: number[];
  onAssign: (rank: number) => void;
}

const rankLabel = (rank: number) => ["1st", "2nd", "3rd"][rank - 1] ?? `rank ${rank}`;

export function CandidateCard({
  addr,
  name,
  used,
  disabled = false,
  ranks = [1, 2, 3],
  onAssign,
}: CandidateCardProps) {
  const shortAddress = `${addr.slice(0, 6)}…${addr.slice(-6)}`;
  return (
    <div
      draggable={!used && !disabled}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", addr);
        event.dataTransfer.effectAllowed = "move";
      }}
      data-addr={addr}
      aria-label={`Participant ${shortAddress}`}
      className={`brutalist-border flex flex-col gap-2 rounded-none bg-surface-container p-3 ${used ? "opacity-30 grayscale" : disabled ? "opacity-50" : "cursor-grab"}`}
    >
      <div className="flex items-center gap-3">
        <UserCircle className="h-5 w-5 shrink-0 text-on-surface-variant" aria-hidden="true" />
        <div className="flex flex-col">
          {name && <span className="text-xs font-semibold text-on-surface">{name}</span>}
          <span
            className={`data-mono ${name ? "text-xs text-on-surface-variant" : "text-sm text-on-surface"}`}
          >
            {shortAddress}
          </span>
        </div>
      </div>
      {!used && (
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label={`Assign ${shortAddress} to rank`}
        >
          {ranks.map((rank) => (
            <button
              key={rank}
              type="button"
              disabled={disabled}
              onClick={() => onAssign(rank)}
              className="label-caps rounded-none border border-outline px-2 py-1 text-xs text-on-surface-variant hover:border-acid-yellow hover:text-acid-yellow disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
              aria-label={`Assign ${rankLabel(rank)} to ${shortAddress}`}
            >
              Assign {rankLabel(rank)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
