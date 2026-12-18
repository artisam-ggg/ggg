import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { deliverEmail, type ProviderSendResult } from "./email-delivery";
import { renderLifecycleNotice } from "./lifecycle-notice-content";

export { parseNoticeAllowlist, renderLifecycleNotice } from "./lifecycle-notice-content";

/**
 * First lifecycle notice sends (Month 2 #443). The subscriber queues one
 * PENDING LifecycleNotice per recipient for each confirmed on-chain event
 * (#438). This module renders and sends them, but only to an explicit
 * allowlist of controlled inboxes: during Testnet validation nobody outside
 * that list is emailed. Notices for other recipients stay PENDING for the
 * Week 4 rollout (#444).
 *
 * Each notice is claimed (PENDING → SENT) before the provider call, so two
 * runs can never send the same notice twice; a failed send is marked FAILED.
 */

export type NoticeMailer = (message: {
  to: string;
  subject: string;
  text: string;
}) => Promise<ProviderSendResult>;

export interface SendSummary {
  sent: number;
  failed: number;
  /** PENDING notices left for recipients outside the allowlist. */
  skipped: number;
}

export async function sendPendingLifecycleNotices(options: {
  allowlist: Set<string>;
  mailer: NoticeMailer;
  limit?: number;
}): Promise<SendSummary> {
  const summary: SendSummary = { sent: 0, failed: 0, skipped: 0 };
  // Fails closed: with no controlled inboxes configured, nothing is sent.
  if (options.allowlist.size === 0) {
    summary.skipped = await prisma.lifecycleNotice.count({ where: { status: "PENDING" } });
    return summary;
  }
  const allowed = [...options.allowlist];
  summary.skipped = await prisma.lifecycleNotice.count({
    where: { status: "PENDING", recipient: { notIn: allowed } },
  });
  const pending = await prisma.lifecycleNotice.findMany({
    where: { status: "PENDING", recipient: { in: allowed } },
    orderBy: { createdAt: "asc" },
    take: options.limit ?? 20,
    include: {
      tournament: { select: { id: true, name: true } },
      contractEvent: { select: { txHash: true } },
    },
  });
  for (const notice of pending) {
    const claimed = await prisma.lifecycleNotice.updateMany({
      where: { id: notice.id, status: "PENDING" },
      data: { status: "SENT" },
    });
    if (claimed.count !== 1) continue;
    const content = renderLifecycleNotice({
      eventType: notice.eventType,
      recipientRole: notice.recipientRole,
      tournament: notice.tournament,
      txHash: notice.contractEvent.txHash,
      appUrl: env.APP_URL,
      network: env.STELLAR_NETWORK,
    });
    try {
      const { deliveryId } = await deliverEmail({
        kind: "NOTICE",
        recipient: notice.recipient,
        send: () => options.mailer({ to: notice.recipient, ...content }),
      });
      await prisma.lifecycleNotice.update({
        where: { id: notice.id },
        data: { emailDeliveryId: deliveryId },
      });
      summary.sent += 1;
    } catch {
      await prisma.lifecycleNotice.update({
        where: { id: notice.id },
        data: { status: "FAILED" },
      });
      summary.failed += 1;
    }
  }
  return summary;
}
