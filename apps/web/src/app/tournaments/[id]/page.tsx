import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import { getCurrentUser } from "@/lib/auth-guards";
import {
  getOrganizerParticipants,
  getTournamentDetail,
  getTournamentName,
} from "@/server/services/tournaments";
import { StatusChip } from "@/components/tournament/StatusChip";
import { TournamentCover } from "@/components/tournament/TournamentCover";
import { SettlementDeadline } from "@/components/tournament/SettlementDeadline";
import { ContractAddress } from "@/components/tournament/ContractAddress";
import { CopyTournamentLink } from "@/components/tournament/CopyTournamentLink";
import { PrizePoolCounter } from "@/components/tournament/PrizePoolCounter";
import { JoinCard } from "@/components/tournament/JoinCard";
import { LiveParticipantList } from "@/components/tournament/LiveParticipantList";
import { OrganizerParticipantRoster } from "@/components/tournament/OrganizerParticipantRoster";
import { TournamentReportLinks } from "@/components/tournament/TournamentReportLinks";
import { LiveFeed } from "@/components/tournament/LiveFeed";
import { TournamentEventsProvider } from "@/components/tournament/TournamentEventsProvider";
import { RefereePanel } from "@/components/tournament/RefereePanel";
import { WinnersPanel } from "@/components/tournament/WinnersPanel";
import { SettlementSyncStatus } from "@/components/tournament/SettlementSyncStatus";
import { RefundList } from "@/components/tournament/RefundList";
import { SponsorshipCard } from "@/components/tournament/SponsorshipCard";
import { CancelButton } from "@/components/tournament/CancelButton";
import { ClaimRefundButton } from "@/components/tournament/ClaimRefundButton";
import {
  getTournamentLifecyclePresentation,
  TournamentLifecycle,
} from "@/components/tournament/TournamentLifecycle";
import { BackButton } from "@/components/ui/BackButton";

export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  // A failed title lookup must not take the page down with it.
  const name = await getTournamentName((await params).id).catch(() => null);
  return { title: name ?? "Tournament" };
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [t, currentUser] = await Promise.all([getTournamentDetail(id), getCurrentUser()]);

  if (!t) notFound();

  const passphrase = env.NETWORK_PASSPHRASE;
  const joinUrl = new URL(`/tournaments/${t.id}`, env.APP_URL).toString();

  const isOrganiser = currentUser?.id === t.organizerId;
  const organizerParticipants =
    isOrganiser && currentUser ? await getOrganizerParticipants(t.id, currentUser.id) : null;
  const canCancel =
    isOrganiser && t.status === "ACTIVE" && !t.lifecycleClosed && !t.refundsClaimable;
  const claimedPlayers = new Set(t.refundClaimedPlayers);
  const allRefundsClaimed =
    t.participants.length > 0 &&
    t.participants.every((participant) => claimedPlayers.has(participant.playerAddr));
  const hasUnclaimedRefunds = t.participants.some(
    (participant) => !claimedPlayers.has(participant.playerAddr),
  );

  // Extract participant wallet addresses for the counter
  const participantAddresses = t.participants.map((p) => p.playerAddr);
  const lifecycleProps = {
    status: t.status,
    displayStatus: t.displayStatus,
    contractVersion: t.contractVersion,
    hasConfirmedPayouts: t.winners.length > 0,
  };
  const lifecycle = getTournamentLifecyclePresentation(lifecycleProps);

  return (
    <main
      aria-label={`${t.name} tournament detail`}
      className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)"
    >
      <div className="mb-6">
        {/* Only the organizer has a dashboard; everyone else browses discovery (#441). */}
        <BackButton href={isOrganiser ? "/tournaments" : "/discover"} />
      </div>

      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="label-caps text-on-surface-variant">{t.gameTitle}</p>
          <h1 className="text-[40px] md:text-[48px] font-extrabold -tracking-[0.04em] text-on-surface">
            {t.name}
          </h1>
          {t.organizerPublicName && (
            <p className="mt-2 text-sm text-on-surface-variant" data-testid="organizer-public-name">
              Hosted by <span className="text-on-surface">{t.organizerPublicName}</span>
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="data-mono text-xs rounded-lg bg-surface-container-high px-2.5 py-1 text-on-surface-variant border border-outline-variant/40">
              ID {t.id}
            </span>
            {isOrganiser && (
              <span
                data-testid="visibility-chip"
                title={
                  t.visibility === "LISTED"
                    ? "Shown in public discovery. Anyone with the link can also open it."
                    : "Not shown in public discovery. Anyone with the link can still open it."
                }
                className="label-caps rounded-lg bg-surface-container-high px-2.5 py-1 text-xs text-on-surface-variant border border-outline-variant/40"
              >
                {t.visibility === "LISTED" ? "Listed" : "Unlisted · direct link"}
              </span>
            )}
            {t.contractId && <CopyTournamentLink url={joinUrl} />}
            {t.contractId && <ContractAddress value={t.contractId} />}
            {t.contractUrl && t.contractId && (
              <a
                href={t.contractUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="explorer-link"
                className="label-caps rounded-lg bg-surface-container-high px-2.5 py-1 text-xs text-electric-violet underline hover:text-acid-yellow transition border border-outline-variant/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
                aria-label="View contract on Stellar explorer"
              >
                Explorer ↗
              </a>
            )}
          </div>
        </div>
        <StatusChip status={t.displayStatus} label={lifecycle.title} />
      </header>

      {t.coverImageUrl && <TournamentCover src={t.coverImageUrl} name={t.name} />}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TournamentLifecycle {...lifecycleProps} />
        </div>
        <section
          aria-label="Settlement timing"
          className="kinetic-glass h-full rounded-2xl p-6 shadow-sm"
        >
          <p className="label-caps text-on-surface-variant">Settlement deadline</p>
          <div className="data-mono mt-4 text-sm text-on-surface">
            {t.settlementDeadline ? (
              <SettlementDeadline seconds={t.settlementDeadline} stacked />
            ) : t.contractVersion === "UNSUPPORTED" ? (
              "Legacy escrow ABI: on-chain deadline unavailable here. This tournament is read-only."
            ) : t.contractVersion === "UNAVAILABLE" ? (
              "Escrow state is temporarily unavailable. Wallet actions are paused."
            ) : (
              "Pending contract deployment."
            )}
          </div>
        </section>
      </div>

      {t.refundsClaimable && (
        <section
          aria-labelledby="cancelled-heading"
          className="mt-8 rounded-2xl border-2 border-error bg-error-container p-6 shadow-sm"
        >
          <p id="cancelled-heading" className="label-caps text-error" role="alert">
            {allRefundsClaimed
              ? t.status === "CANCELLED"
                ? "This tournament was cancelled. All registered players have claimed their refunds."
                : "All registered players have claimed their refunds."
              : t.status === "CANCELLED"
                ? "This tournament has been cancelled. Registered players may now claim their refund."
                : "The settlement deadline has passed. Registered players may now claim their refund."}
          </p>
          <RefundList
            participants={t.participants}
            entryFee={t.entryFee}
            asset={t.asset}
            claimedPlayers={t.refundClaimedPlayers}
          />
          {t.contractId &&
            (t.contractVersion === "CURRENT" || t.refundsSupported) &&
            hasUnclaimedRefunds && (
              <ClaimRefundButton
                tournamentId={t.id}
                passphrase={passphrase}
                entryFee={t.entryFee}
                asset={t.asset}
                confirmedParticipantAddresses={participantAddresses}
                confirmedClaimedPlayers={t.refundClaimedPlayers}
              />
            )}
        </section>
      )}

      {isOrganiser && t.contractVersion === "CURRENT" && (
        <div className="mt-6">
          <SponsorshipCard
            tournamentId={t.id}
            organizerAddr={t.organizerAddr}
            passphrase={passphrase}
            asset={t.asset}
            funded={t.totalSponsored}
            returned={t.sponsorReturned}
            canFund={t.status === "ACTIVE" && !t.lifecycleClosed}
            canReturn={t.sponsorshipReturnAvailable}
          />
        </div>
      )}
      <TournamentEventsProvider tournamentId={t.id}>
        <div
          data-testid="tournament-bento-grid"
          className="mt-6 grid grid-flow-row-dense gap-6 lg:grid-cols-12 [&>*]:min-w-0"
        >
          <div className="lg:col-span-8">
            <PrizePoolCounter
              initialPool={t.pool}
              authoritativeSnapshot={t.contractVersion === "CURRENT" || t.refundsSupported}
              totalSponsored={t.totalSponsored}
              totalEntryFees={t.totalEntryFees}
              sponsorReturned={t.sponsorReturned}
              asset={t.asset}
              participantCount={t.participants.length}
              entryFee={t.entryFee}
              initialParticipants={participantAddresses}
              initialRefundPlayers={t.refundClaimedPlayers}
              {...(!t.refundsClaimable ? { distributionBps: t.distributionBps } : {})}
              {...(t.status === "FINISHED" ? { confirmedPayouts: t.winners } : {})}
            />
          </div>

          <div className="lg:col-span-4">
            <LiveFeed />
          </div>

          {t.status === "ACTIVE" &&
            !t.lifecycleClosed &&
            !t.refundsClaimable &&
            t.contractVersion === "CURRENT" && (
              <div
                data-testid="tournament-operations-grid"
                className="grid gap-4 lg:col-span-12 lg:grid-cols-12"
              >
                {t.contractId && t.settlementDeadline != null && (
                  <div className="lg:col-span-8">
                    <JoinCard
                      tournamentId={t.id}
                      contractId={t.contractId}
                      entryFee={t.entryFee}
                      asset={t.asset}
                      joinUrl={joinUrl}
                      passphrase={passphrase}
                      network={env.STELLAR_NETWORK}
                      confirmedParticipants={t.participants.map((participant) => ({
                        playerAddress: participant.playerAddr,
                        txHash: participant.joinTxHash,
                      }))}
                      settlementDeadline={t.settlementDeadline}
                      maxParticipants={t.maxParticipants}
                      confirmedParticipantCount={t.confirmedParticipantCount}
                    />
                  </div>
                )}

                <aside
                  aria-label="Tournament tools"
                  data-testid="tournament-tools-rail"
                  className="flex self-start flex-col gap-4 lg:col-span-4"
                >
                  <RefereePanel
                    tournamentId={t.id}
                    refereeAddr={t.refereeAddr}
                    passphrase={passphrase}
                  />

                  {canCancel && (
                    <section
                      aria-label="Organiser actions"
                      className="kinetic-glass rounded-2xl p-6"
                    >
                      <p className="label-caps text-error">Danger zone</p>
                      <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
                        Cancel this tournament. Paid entrants can reclaim their entry fees; only the
                        organizer can reclaim sponsored principal.
                      </p>
                      <div className="mt-4">
                        <CancelButton tournamentId={t.id} passphrase={passphrase} />
                      </div>
                    </section>
                  )}
                </aside>
              </div>
            )}

          {t.status === "FINISHED" && t.winners.length > 0 && (
            <div className="lg:col-span-12">
              <WinnersPanel winners={t.winners} asset={t.asset} />
            </div>
          )}
          {t.status === "FINISHED" && t.winners.length === 0 && (
            <div className="lg:col-span-8">
              <SettlementSyncStatus contractUrl={t.contractUrl} />
            </div>
          )}

          {isOrganiser && organizerParticipants && (
            <div className="lg:col-span-12">
              <OrganizerParticipantRoster participants={organizerParticipants} />
            </div>
          )}

          {isOrganiser && (
            <div className="lg:col-span-12">
              <TournamentReportLinks tournamentId={t.id} />
            </div>
          )}

          <div className="lg:col-span-12">
            <section aria-label="Participants" className="kinetic-glass h-full rounded-2xl p-6">
              <LiveParticipantList
                maxParticipants={t.maxParticipants}
                participants={t.participants}
              />
            </section>
          </div>
        </div>
      </TournamentEventsProvider>
    </main>
  );
}
