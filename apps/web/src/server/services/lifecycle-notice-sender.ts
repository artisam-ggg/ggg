import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { deliverEmailWith, emailErrorCode, type ProviderSendResult } from "./email-delivery-core";
import { renderLifecycleNotice, type NoticeAllowlist } from "./lifecycle-notice-content";

/**
 * Lifecycle notice delivery (Month 2 #443, #444, #445). The subscriber queues
 * one PENDING LifecycleNotice per recipient in the transaction that records a
 * confirmed on-chain event (#438). This module sends them afterwards, in its
 * own loop, and only ever writes LifecycleNotice and EmailDelivery rows, so an
 * email failure cannot block or roll back a ledger action.
 *
 * - Recipients are checked again at send time: only a verified, confirmed
 *   participant or the verified organizer is emailed. Anyone else is SKIPPED.
 * - Only allowlisted inboxes are emailed. Notices for others stay PENDING.
 * - Each notice is claimed before the provider call, so parallel workers never
 *   send it twice. If a worker dies mid-send, the linked EmailDelivery decides:
 *   accepted means SENT, no recorded outcome means FAILED for a person to check.
 * - A failed send is retried with backoff up to MAX_NOTICE_ATTEMPTS, then left
 *   FAILED for review in /admin/notices.
 *
 * Uses relative imports so the subscriber can import it without path aliases.
 */

/** Waits after the 1st, 2nd, … failed attempt. The last attempt has no wait. */
const BACKOFF_MS = [1, 5, 30, 120].map((minutes) => minutes * 60_000);
export const MAX_NOTICE_ATTEMPTS = BACKOFF_MS.length + 1;
/** How long one attempt owns a notice. Longer than the SMTP timeouts. */
const CLAIM_MS = 5 * 60_000;

export type NoticeMailer = (message: {
  to: string;
  subject: string;
  text: string;
  messageId: string;
}) => Promise<ProviderSendResult>;

export interface SendSummary {
  sent: number;
  /** Failed this time; will be tried again. */
  retrying: number;
  /** Terminal failures, waiting for review. */
  failed: number;
  /** Recipient is no longer a verified participant or organizer. */
  skipped: number;
}

export interface SendOptions {
  db: PrismaClient;
  appUrl: string;
  network: string;
  allowlist: NoticeAllowlist;
  mailer: NoticeMailer;
  limit?: number;
  now?: () => Date;
}

const include = {
  contractEvent: { select: { txHash: true, payload: true } },
  tournament: {
    select: {
      id: true,
      name: true,
      organizerPublicName: true,
      organizer: { select: { email: true, emailVerifiedAt: true } },
    },
  },
} satisfies Prisma.LifecycleNoticeInclude;
type DueNotice = Prisma.LifecycleNoticeGetPayload<{ include: typeof include }>;

/** The recipient's standing in this tournament, or null if they must not be emailed. */
async function verifiedRecipient(db: PrismaClient, notice: DueNotice) {
  if (notice.recipientRole === "ORGANIZER") {
    const { email, emailVerifiedAt } = notice.tournament.organizer;
    return emailVerifiedAt && email?.trim().toLowerCase() === notice.recipient
      ? { isWinner: false }
      : null;
  }
  const entries = await db.participant.findMany({
    where: {
      tournamentId: notice.tournamentId,
      email: { equals: notice.recipient, mode: "insensitive" },
      emailVerifiedAt: { not: null },
    },
    select: { playerAddr: true },
  });
  if (entries.length === 0) return null;
  const { winners } = (notice.contractEvent.payload ?? {}) as { winners?: unknown };
  return {
    isWinner:
      Array.isArray(winners) && entries.some(({ playerAddr }) => winners.includes(playerAddr)),
  };
}

export async function sendDueLifecycleNotices(options: SendOptions): Promise<SendSummary> {
  const { db, allowlist } = options;
  const now = options.now ?? (() => new Date());
  const summary: SendSummary = { sent: 0, retrying: 0, failed: 0, skipped: 0 };
  // Fails closed: with no controlled inboxes configured, nothing is sent.
  if (allowlist !== "all" && allowlist.size === 0) return summary;

  const due = await db.lifecycleNotice.findMany({
    where: {
      status: "PENDING",
      nextAttemptAt: { lte: now() },
      ...(allowlist === "all" ? {} : { recipient: { in: [...allowlist] } }),
    },
    orderBy: { nextAttemptAt: "asc" },
    take: options.limit ?? 20,
    include,
  });

  for (const notice of due) {
    const attempt = notice.attempts + 1;
    const claimed = await db.lifecycleNotice.updateMany({
      where: { id: notice.id, status: "PENDING", attempts: notice.attempts },
      data: { attempts: attempt, nextAttemptAt: new Date(now().getTime() + CLAIM_MS) },
    });
    if (claimed.count !== 1) continue;
    const settle = (data: Prisma.LifecycleNoticeUpdateInput) =>
      db.lifecycleNotice.update({ where: { id: notice.id }, data });
    // Closes the notice without counting this claim as a send attempt.
    const close = async (
      status: "SENT" | "FAILED" | "SKIPPED",
      outcome: "sent" | "failed" | "skipped",
      lastErrorCode: string | null,
    ) => {
      await settle({ status, attempts: notice.attempts, lastErrorCode });
      summary[outcome] += 1;
    };

    // An earlier attempt that never reported back must not be sent again blindly.
    const previous = notice.emailDeliveryId
      ? await db.emailDelivery.findUnique({ where: { id: notice.emailDeliveryId } })
      : null;
    if (previous?.status === "ACCEPTED") {
      await close("SENT", "sent", null);
      continue;
    }
    if (previous?.status === "PENDING") {
      await close("FAILED", "failed", "OUTCOME_UNKNOWN");
      continue;
    }
    // A worker that kept dying before it could send still counts toward the ceiling.
    if (attempt > MAX_NOTICE_ATTEMPTS) {
      await close("FAILED", "failed", notice.lastErrorCode ?? "INTERRUPTED");
      continue;
    }
    const recipient = await verifiedRecipient(db, notice);
    if (!recipient) {
      await close("SKIPPED", "skipped", "RECIPIENT_NOT_VERIFIED");
      continue;
    }

    const content = renderLifecycleNotice({
      eventType: notice.eventType,
      recipientRole: notice.recipientRole,
      isWinner: recipient.isWinner,
      tournament: notice.tournament,
      txHash: notice.contractEvent.txHash,
      appUrl: options.appUrl,
      network: options.network,
    });
    try {
      await deliverEmailWith(db, {
        kind: "NOTICE",
        recipient: notice.recipient,
        onRecorded: (id) => settle({ emailDeliveryId: id }),
        send: () =>
          options.mailer({
            to: notice.recipient,
            ...content,
            // The same id on every attempt lets a mail client collapse a repeat.
            messageId: `<notice-${notice.id}@${new URL(options.appUrl).hostname}>`,
          }),
      });
    } catch (error) {
      const lastErrorCode = emailErrorCode(error);
      const wait = lastErrorCode === "RECIPIENT_REJECTED" ? undefined : BACKOFF_MS[attempt - 1];
      if (wait === undefined) {
        await settle({ status: "FAILED", lastErrorCode });
        summary.failed += 1;
      } else {
        await settle({ lastErrorCode, nextAttemptAt: new Date(now().getTime() + wait) });
        summary.retrying += 1;
      }
      continue;
    }
    await settle({ status: "SENT", lastErrorCode: null });
    summary.sent += 1;
  }
  return summary;
}
