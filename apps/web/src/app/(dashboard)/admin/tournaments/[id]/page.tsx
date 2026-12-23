import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-guards";
import { getTournamentAdminDetail } from "@/server/services/admin";
import { TournamentEditForm } from "@/components/admin/TournamentEditForm";
import { TournamentCancelButton } from "@/components/admin/TournamentCancelButton";
import { Pagination } from "@/components/admin/Pagination";
import { adminTournamentDetailQuerySchema } from "@/lib/validation/admin";

export const metadata: Metadata = { title: "Admin tournament details" };

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminTournamentDetailPage({
  params,
  searchParams = Promise.resolve({}),
}: PageProps) {
  await requireUser("ADMIN");
  const { id } = await params;
  const parsed = adminTournamentDetailQuerySchema.safeParse(await searchParams);
  if (!parsed.success) {
    return (
      <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12">
        <h1 className="text-3xl font-bold text-on-surface">Tournament details</h1>
        <p role="alert" className="mt-4 text-on-surface-variant">
          Invalid page. Choose a positive page number.
        </p>
        <Link
          href={`/admin/tournaments/${encodeURIComponent(id)}`}
          className="text-primary underline"
        >
          Reset pagination
        </Link>
      </main>
    );
  }
  const q = parsed.data;
  const pageParams = new URLSearchParams();
  if (q.participantsPage > 1) pageParams.set("participantsPage", String(q.participantsPage));
  if (q.payoutsPage > 1) pageParams.set("payoutsPage", String(q.payoutsPage));
  const tournament = await getTournamentAdminDetail(id, q);

  if (!tournament) notFound();

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      <div className="flex items-center justify-between">
        <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">
          {tournament.name}
        </h1>
        <Link
          href="/admin/tournaments"
          className="label-caps text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
        >
          ← Back to tournaments
        </Link>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <section className="glass-panel rounded-xl p-6">
          <h2 className="mb-4 text-lg font-semibold text-on-surface">Details</h2>
          <dl className="space-y-3">
            <div>
              <dt className="label-caps text-on-surface-variant">ID</dt>
              <dd className="data-mono text-on-surface">{tournament.id}</dd>
            </div>
            <div>
              <dt className="label-caps text-on-surface-variant">Game</dt>
              <dd className="text-on-surface">{tournament.gameTitle}</dd>
            </div>
            <div>
              <dt className="label-caps text-on-surface-variant">Status</dt>
              <dd className="text-on-surface">{tournament.status}</dd>
            </div>
            <div>
              <dt className="label-caps text-on-surface-variant">Organizer</dt>
              <dd className="text-on-surface">
                {tournament.organizerUsername} (
                <span className="data-mono">{tournament.organizerAddr}</span>)
              </dd>
            </div>
            <div>
              <dt className="label-caps text-on-surface-variant">Referee</dt>
              <dd className="data-mono text-on-surface">{tournament.refereeAddr}</dd>
            </div>
            <div>
              <dt className="label-caps text-on-surface-variant">Pool</dt>
              <dd className="data-mono text-on-surface">
                {tournament.pool} {tournament.asset}
              </dd>
            </div>
          </dl>
        </section>

        <section className="glass-panel rounded-xl p-6">
          <h2 className="mb-4 text-lg font-semibold text-on-surface">Actions</h2>
          <div className="space-y-4">
            <TournamentEditForm
              tournamentId={tournament.id}
              currentName={tournament.name}
              currentGameTitle={tournament.gameTitle}
            />
            <TournamentCancelButton
              tournamentId={tournament.id}
              currentStatus={tournament.status}
            />
          </div>
        </section>
      </div>
      <section aria-label="Deployment transactions" className="glass-panel mt-8 rounded-xl p-6">
        <h2 className="mb-4 text-lg font-semibold text-on-surface">Deployment transactions</h2>
        <dl className="space-y-3 text-on-surface">
          {(
            [
              ["Confirmed deployment", tournament.deployTxHash],
              ["Pending deployment (unconfirmed)", tournament.pendingDeployTxHash],
              ["Legacy initialization", tournament.initializeTxHash],
            ] as const
          ).map(([label, hash]) => (
            <div key={label}>
              <dt className="text-on-surface-variant">{label}</dt>
              <dd className="break-all font-mono">{hash || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section
        aria-label="Participant details"
        tabIndex={0}
        className="mt-8 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
      >
        <h2 className="mb-4 text-lg font-semibold text-on-surface">Participant details</h2>
        <table className="w-full min-w-[1200px] table-fixed text-left text-sm text-on-surface">
          <thead>
            <tr>
              {["Wallet address", "Name", "Email", "Contact", "Joined (UTC)", "tx_hash"].map(
                (heading) => (
                  <th key={heading} scope="col" className="px-3 py-2 text-on-surface-variant">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {tournament.participants.map((participant) => (
              <tr key={participant.playerAddr} className="border-t border-outline-variant">
                {[
                  participant.playerAddr,
                  participant.name,
                  participant.email,
                  participant.contactNumber,
                  participant.joinedAt,
                  participant.joinTxHash,
                ].map((value, index) => (
                  <td key={index} className="max-w-80 break-all px-3 py-3 align-top">
                    {value || "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!tournament.participants.length && (
          <p className="mt-4 text-on-surface-variant">No confirmed participants.</p>
        )}
      </section>
      <Pagination
        pathname={`/admin/tournaments/${encodeURIComponent(id)}`}
        params={pageParams}
        page={q.participantsPage}
        pageParam="participantsPage"
        count={tournament.participants.length}
        total={tournament.totalParticipants}
        pageSize={25}
        hasNext={tournament.hasMoreParticipants}
        label="Participants"
      />
      <section
        aria-label="Payout transactions"
        tabIndex={0}
        className="mt-8 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
      >
        <h2 className="mb-4 text-lg font-semibold text-on-surface">Payout transactions</h2>
        <table className="w-full min-w-[900px] table-fixed text-left text-sm text-on-surface">
          <thead>
            <tr>
              {["Rank", "Wallet address", "Amount (base units)", "tx_hash"].map((heading) => (
                <th key={heading} scope="col" className="px-3 py-2 text-on-surface-variant">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tournament.payouts.map((payout) => (
              <tr
                key={`${payout.rank}:${payout.playerAddr}`}
                className="border-t border-outline-variant"
              >
                {[payout.rank, payout.playerAddr, payout.amount, payout.txHash].map(
                  (value, index) => (
                    <td key={index} className="max-w-80 break-all px-3 py-3 align-top">
                      {value ?? "—"}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!tournament.payouts.length && (
          <p className="mt-4 text-on-surface-variant">No recorded payouts.</p>
        )}
      </section>
      <Pagination
        pathname={`/admin/tournaments/${encodeURIComponent(id)}`}
        params={pageParams}
        page={q.payoutsPage}
        pageParam="payoutsPage"
        count={tournament.payouts.length}
        total={tournament.totalPayouts}
        pageSize={25}
        hasNext={tournament.hasMorePayouts}
        label="Payouts"
      />
    </main>
  );
}
