/** Owner-only report downloads (#443, #446). Render only for the tournament's organizer. */
export function TournamentReportLinks({ tournamentId }: { tournamentId: string }) {
  const href = (format: "pdf" | "xlsx") =>
    `/api/tournaments/${encodeURIComponent(tournamentId)}/report?format=${format}`;
  return (
    <section aria-labelledby="tournament-report-heading" className="kinetic-glass rounded-2xl p-6">
      <h2 id="tournament-report-heading" className="text-lg font-semibold text-on-surface">
        Tournament report
      </h2>
      <p className="mt-1 text-sm text-on-surface-variant">
        A dated Testnet snapshot: event and escrow details, every confirmed participant, results,
        funding and prize pool, payouts, refunds and transaction references. Both files show the
        same totals. Only you can download it.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <a
          href={href("pdf")}
          download
          className="label-caps rounded-lg border-2 border-outline px-4 py-2 text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Download PDF
        </a>
        <a
          href={href("xlsx")}
          download
          className="label-caps rounded-lg border-2 border-outline px-4 py-2 text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Download Excel (.xlsx)
        </a>
      </div>
    </section>
  );
}
