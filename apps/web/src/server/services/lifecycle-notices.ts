import type { EventType, NoticeRecipientRole, Prisma } from "../../generated/prisma/client";

/**
 * Lifecycle notice queue (#438).
 *
 * `enqueueLifecycleNotices` is called by the subscriber inside the transaction
 * that records a confirmed on-chain ContractEvent. It is the only writer of
 * LifecycleNotice rows: web routes that handle optimistic UI states (join
 * submissions, deploy/settle submits awaiting confirmation) never call it.
 *
 * Rows are keyed by (contractEventId, recipient) and inserted with
 * `skipDuplicates`, so a subscriber replay cannot queue a second job. Sending
 * is a later step (`lifecycle-notice-sender.ts`) outside this transaction; a
 * send failure never affects ledger reconciliation.
 *
 * This module uses relative, type-only Prisma imports so the subscriber can
 * import it without the web app's path aliases.
 */

export type NoticeTx = Pick<
  Prisma.TransactionClient,
  "tournament" | "participant" | "lifecycleNotice"
>;

type PlayerAudience = "event-player" | "all-participants" | "none";

/**
 * Who hears about each confirmed event. Organizers are not emailed for each join:
 * one email per player would use up the shared Gmail sending limit, and the roster
 * already shows every entry.
 */
export const NOTICE_AUDIENCE: Record<EventType, { organizer: boolean; players: PlayerAudience }> = {
  REGISTERED: { organizer: false, players: "event-player" },
  FINALIZED: { organizer: true, players: "all-participants" },
  CANCELLED: { organizer: true, players: "all-participants" },
  REFUND_CLAIMED: { organizer: false, players: "event-player" },
  PRIZE_FUNDED: { organizer: true, players: "none" },
  SPONSOR_REFUNDED: { organizer: true, players: "none" },
};

export interface ConfirmedLifecycleEvent {
  tournamentId: string;
  /** The persisted ContractEvent row id (on-chain confirmed). */
  contractEventId: string;
  type: EventType;
  data: Record<string, unknown>;
}

export interface NoticeRecipient {
  recipient: string;
  recipientRole: NoticeRecipientRole;
}

const normalize = (email: string | null | undefined) => {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
};

function eventPlayerAddresses(type: EventType, data: Record<string, unknown>): string[] | null {
  const audience = NOTICE_AUDIENCE[type].players;
  if (audience === "event-player") {
    return typeof data.player === "string" ? [data.player] : [];
  }
  return audience === "all-participants" ? null : [];
}

/** Resolve unique recipients for one confirmed event. The organizer is listed first. */
export async function resolveNoticeRecipients(
  tx: NoticeTx,
  event: ConfirmedLifecycleEvent,
): Promise<NoticeRecipient[]> {
  const audience = NOTICE_AUDIENCE[event.type];
  const recipients: NoticeRecipient[] = [];
  const seen = new Set<string>();
  const add = (email: string | null | undefined, recipientRole: NoticeRecipientRole) => {
    const recipient = normalize(email);
    if (!recipient || seen.has(recipient)) return;
    seen.add(recipient);
    recipients.push({ recipient, recipientRole });
  };

  if (audience.organizer) {
    const tournament = await tx.tournament.findUnique({
      where: { id: event.tournamentId },
      select: { organizer: { select: { email: true, emailVerifiedAt: true } } },
    });
    // Only a verified organizer address receives notices (Week 1 enrollment).
    if (tournament?.organizer.emailVerifiedAt) add(tournament.organizer.email, "ORGANIZER");
  }

  const addresses = eventPlayerAddresses(event.type, event.data);
  if (addresses === null || addresses.length > 0) {
    const participants = await tx.participant.findMany({
      where: {
        tournamentId: event.tournamentId,
        email: { not: null },
        // Only an address proven by the join verification code (#444).
        emailVerifiedAt: { not: null },
        ...(addresses === null ? {} : { playerAddr: { in: addresses } }),
      },
      select: { playerAddr: true, email: true },
      orderBy: { joinedAt: "asc" },
    });
    const order = addresses ?? participants.map((participant) => participant.playerAddr);
    for (const address of order) {
      add(participants.find((participant) => participant.playerAddr === address)?.email, "PLAYER");
    }
  }
  return recipients;
}

/** Queue one PENDING notice per recipient for a confirmed event. Returns rows created. */
export async function enqueueLifecycleNotices(
  tx: NoticeTx,
  event: ConfirmedLifecycleEvent,
): Promise<number> {
  const recipients = await resolveNoticeRecipients(tx, event);
  if (recipients.length === 0) return 0;
  const { count } = await tx.lifecycleNotice.createMany({
    data: recipients.map(({ recipient, recipientRole }) => ({
      contractEventId: event.contractEventId,
      tournamentId: event.tournamentId,
      eventType: event.type,
      recipient,
      recipientRole,
      status: "PENDING" as const,
    })),
    skipDuplicates: true,
  });
  return count;
}
