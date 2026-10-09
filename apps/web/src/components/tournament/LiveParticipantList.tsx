"use client";

import { useMemo } from "react";
import { useTournamentEventContext } from "./TournamentEventsProvider";
import { ParticipantList, type Participant } from "./ParticipantList";

export function LiveParticipantList({
  participants,
  maxParticipants,
}: {
  participants: Participant[];
  maxParticipants?: number | null;
}) {
  const { events } = useTournamentEventContext();

  const roster = useMemo(() => {
    const next = [...participants];
    const seen = new Set(next.map((participant) => participant.playerAddr));

    for (const event of events) {
      if (event.type !== "REGISTERED") continue;
      const playerAddr = event.data.player;
      if (seen.has(playerAddr)) {
        continue;
      }

      seen.add(playerAddr);
      next.push({ playerAddr, joinedAt: null });
    }

    return next;
  }, [events, participants]);

  return (
    <div>
      {maxParticipants != null && (
        <p role="status" className="mb-3 data-mono text-sm text-on-surface">
          {roster.length}/{maxParticipants} confirmed participants ·{" "}
          {Math.max(0, maxParticipants - roster.length)} places remaining
          {roster.length >= maxParticipants ? " · Full — registration closed" : ""}
        </p>
      )}
      <ParticipantList participants={roster} />
    </div>
  );
}
