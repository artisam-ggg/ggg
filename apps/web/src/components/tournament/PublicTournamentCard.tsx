import Link from "next/link";
import { formatAmount } from "@/lib/format-stroops";
import type { PublicDirectoryItem } from "@/server/services/public-directory";

/** A settlement deadline in the viewer's chosen zone, with the zone named. */
export function formatDeadline(iso: string, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
  return `${formatted} (${timeZone})`;
}

/**
 * One public directory result (#441). Shows only the allowlisted directory
 * fields. The name is the link; it stretches over the card so the whole card
 * is clickable while screen readers hear only the tournament name.
 */
export function PublicTournamentCard({
  t,
  timeZone,
}: {
  t: PublicDirectoryItem;
  timeZone: string;
}) {
  const players =
    t.maxParticipants != null
      ? `${t.participantCount} / ${t.maxParticipants} players`
      : `${t.participantCount} players · no cap`;

  return (
    <article className="glass-panel relative flex h-full flex-col gap-4 rounded-xl p-6 transition-all duration-200 hover:border-primary/40 hover:bg-surface-container-high focus-within:outline focus-within:outline-2 focus-within:outline-electric-violet-strong">
      <div className="min-w-0">
        <p className="label-caps text-xs text-on-surface-variant line-clamp-1">{t.gameTitle}</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-on-surface line-clamp-2">
          <Link
            href={`/tournaments/${t.id}`}
            prefetch={false}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
          >
            {t.name}
          </Link>
        </h2>
        <p className="mt-1 text-sm text-on-surface-variant line-clamp-1">
          Hosted by <span className="text-on-surface">{t.organizerPublicName}</span>
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="label-caps text-[11px] text-on-surface-variant">Entry fee</dt>
          <dd className="data-mono mt-0.5 text-on-surface">
            {t.entryFee === "0" ? "Free entry" : `${formatAmount(t.entryFee)} ${t.asset}`}
          </dd>
        </div>
        <div>
          <dt className="label-caps text-[11px] text-on-surface-variant">Confirmed prize pool</dt>
          <dd className="data-mono mt-0.5 text-acid-yellow">
            {formatAmount(t.prizePool)} {t.asset}
          </dd>
        </div>
        <div>
          <dt className="label-caps text-[11px] text-on-surface-variant">Players</dt>
          <dd className="data-mono mt-0.5 text-on-surface">{players}</dd>
        </div>
        <div>
          <dt className="label-caps text-[11px] text-on-surface-variant">Settlement deadline</dt>
          <dd className="mt-0.5 text-on-surface">
            <time dateTime={t.settlementDeadline}>
              {formatDeadline(t.settlementDeadline, timeZone)}
            </time>
          </dd>
        </div>
      </dl>
    </article>
  );
}
