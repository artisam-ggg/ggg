import Link from "next/link";
import type { TournamentDisplayStatus } from "@/server/services/tournaments";
import { formatAmount } from "@/lib/format-stroops";
import { StatusChip } from "./StatusChip";

export type ListItem = {
  id: string;
  name: string;
  gameTitle: string;
  status: "DRAFT" | "ACTIVE" | "FINISHED" | "CANCELLED";
  displayStatus: TournamentDisplayStatus;
  asset: "XLM" | "USDC";
  entryFee: string;
  pool: string;
  totalCollected: string;
  totalSponsored?: string;
  sponsorReturned?: string;
  totalPaidOut: string;
  totalRefunded: string;
  participantCount: number;
  maxParticipants?: number | null;
  refundClaimedCount: number;
  coverImageUrl?: string | null;
};

export { formatAmount };

export function TournamentListRow({ t, featured = false }: { t: ListItem; featured?: boolean }) {
  const hasRefundActivity =
    t.entryFee !== "0" &&
    (t.displayStatus === "REFUNDS_OPEN" ||
      t.displayStatus === "REFUNDED" ||
      t.displayStatus === "CANCELLED" ||
      t.totalRefunded !== "0");

  const featuredBackground = t.coverImageUrl
    ? `url("${t.coverImageUrl}")`
    : "radial-gradient(circle at 85% 15%, rgba(247, 189, 72, 0.3), transparent 35%), linear-gradient(135deg, #2a2a2a, #131313 65%)";

  return (
    <Link
      href={`/tournaments/${t.id}`}
      className="glass-panel relative isolate flex h-full overflow-hidden rounded-xl p-6 transition-all duration-200 hover:bg-surface-container-high hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-electric-violet-strong"
    >
      {featured && (
        <div data-testid="featured-card-visual" aria-hidden="true" className="absolute inset-0 z-0">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-75"
            style={{ backgroundImage: featuredBackground }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(19, 19, 19, 0.96), rgba(19, 19, 19, 0.7) 55%, rgba(19, 19, 19, 0.35))",
            }}
          />
        </div>
      )}

      <div className="relative z-10 flex h-full w-full flex-col justify-between">
        <div>
          {/* Header Row: Title, Game, and Status */}
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
            <div className="min-w-0 flex-1">
              <span className="text-xl font-bold tracking-tight text-on-surface line-clamp-1">
                {t.name}
              </span>
              <p className="mt-0.5 text-sm text-on-surface-variant line-clamp-1">{t.gameTitle}</p>
            </div>
            <div data-summary-slot="status" className="shrink-0 sm:pl-3">
              <StatusChip status={t.displayStatus} />
            </div>
          </div>

          {/* Amount Badge: Entry Fee */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                t.entryFee === "0"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                  : "bg-surface-container-high text-on-surface border border-outline-variant/60"
              }`}
            >
              {t.entryFee === "0" ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Free entry
                </>
              ) : (
                <>
                  <span className="text-on-surface-variant font-normal">Entry fee</span>
                  <span className="data-mono font-bold text-acid-yellow">
                    {formatAmount(t.entryFee)} {t.asset}
                  </span>
                </>
              )}
            </span>
          </div>

          {/* Organizer Sponsorship Details (if configured) */}
          {t.totalSponsored !== undefined && (
            <p className="mt-2 text-xs text-on-surface-variant">
              Confirmed organizer funding:{" "}
              <span className="data-mono font-medium text-on-surface">
                {formatAmount(t.totalSponsored)} {t.asset}
              </span>
              ; returned:{" "}
              <span className="data-mono font-medium text-on-surface">
                {formatAmount(t.sponsorReturned ?? "0")} {t.asset}
              </span>
            </p>
          )}
        </div>

        {/* Tournament Summary: Bento Group */}
        <div
          role="group"
          aria-label="Tournament summary"
          className="mt-6 flex flex-1 flex-col justify-end"
        >
          {/* HERO PRIZE POOL BANNER (Slot: pool) */}
          <dl
            data-summary-slot="pool"
            className="group/pool relative overflow-hidden rounded-xl border border-acid-yellow/40 bg-acid-yellow/[0.10] p-4.5 shadow-sm transition hover:border-acid-yellow/60 hover:bg-acid-yellow/[0.14]"
          >
            <div className="pointer-events-none absolute -right-6 -bottom-6 h-28 w-28 rounded-full bg-acid-yellow/20 blur-2xl" />
            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <dt className="label-caps flex items-center gap-1.5 text-xs font-bold tracking-wider text-acid-yellow">
                  <span>Prize Pool</span>
                  <span className="text-acid-yellow/40" aria-hidden="true">
                    •
                  </span>
                  <span className="text-[11px] font-medium text-acid-yellow/80">
                    Pool remaining
                  </span>
                </dt>
                <dd className="data-mono mt-1.5 text-3xl font-black tracking-tight text-acid-yellow sm:text-4xl">
                  {formatAmount(t.pool)} {t.asset}
                </dd>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-acid-yellow/40 bg-acid-yellow/20 text-acid-yellow shadow-inner">
                <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5.01 5.01 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5.01 5.01 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z" />
                </svg>
              </div>
            </div>
          </dl>

          {/* SECONDARY METRICS (Slots: collected, paid-out, participants) */}
          <div className="mt-3.5 grid grid-cols-3 gap-2.5 rounded-xl border border-outline-variant/40 bg-surface-container-lowest/60 p-3.5">
            <dl data-summary-slot="collected" className="min-w-0 text-left">
              <dt className="label-caps text-[11px] text-on-surface-variant truncate">
                Total collected
              </dt>
              <dd className="data-mono mt-1 text-xs font-semibold text-on-surface sm:text-sm">
                {formatAmount(t.totalCollected)} {t.asset}
              </dd>
            </dl>

            <dl
              data-summary-slot="paid-out"
              className="min-w-0 border-l border-outline-variant/30 pl-3 text-left"
            >
              <dt className="label-caps text-[11px] text-on-surface-variant truncate">
                Total paid out
              </dt>
              <dd className="data-mono mt-1 text-xs font-semibold text-on-surface sm:text-sm">
                {formatAmount(t.totalPaidOut)} {t.asset}
              </dd>
            </dl>

            <dl
              data-summary-slot="participants"
              className="min-w-0 border-l border-outline-variant/30 pl-3 text-left"
            >
              <dt className="label-caps text-[11px] text-on-surface-variant truncate">Players</dt>
              <dd
                className="data-mono mt-1 text-xs font-semibold text-on-surface sm:text-sm"
                aria-label={`${t.participantCount} participants`}
              >
                {t.maxParticipants != null
                  ? `${t.participantCount}/${t.maxParticipants}`
                  : t.participantCount}
              </dd>
              {t.maxParticipants != null && (
                <dd className="mt-0.5 text-[10px] text-on-surface-variant truncate">
                  {Math.max(0, t.maxParticipants - t.participantCount)} left
                </dd>
              )}
            </dl>
          </div>

          {/* REFUNDS SUMMARY (Slots: refunds, refunded) */}
          <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-outline-variant/40 pt-3">
            <dl data-summary-slot="refunds">
              <dt className="label-caps text-[11px] text-on-surface-variant">Refunds</dt>
              <dd
                className="data-mono mt-0.5 text-xs font-semibold text-on-surface"
                aria-label={
                  hasRefundActivity
                    ? `${t.refundClaimedCount} of ${t.participantCount} refunds claimed`
                    : "Refunds not applicable"
                }
              >
                {hasRefundActivity ? `${t.refundClaimedCount}/${t.participantCount} claimed` : "—"}
              </dd>
            </dl>
            <dl data-summary-slot="refunded" className="text-right">
              <dt className="label-caps text-[11px] text-on-surface-variant">Total refunded</dt>
              <dd
                className="data-mono mt-0.5 text-xs font-semibold text-acid-yellow"
                aria-label={hasRefundActivity ? undefined : "Total refunded not applicable"}
              >
                {hasRefundActivity ? `${formatAmount(t.totalRefunded)} ${t.asset}` : "—"}
              </dd>
            </dl>
          </div>
        </div>
      </div>
    </Link>
  );
}
