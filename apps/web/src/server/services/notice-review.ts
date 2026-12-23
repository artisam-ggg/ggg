import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { NoticeAction, NoticeView } from "@/lib/validation/notice-review";
import { recordEmailReceipt } from "./email-delivery";

/** Admin review of lifecycle notice delivery (Month 2 #445). */

const VIEWS: Record<NoticeView, Prisma.LifecycleNoticeWhereInput> = {
  failed: { status: "FAILED", reviewedAt: null },
  reviewed: { status: "FAILED", reviewedAt: { not: null } },
  sent: { status: "SENT" },
  pending: { status: "PENDING" },
  skipped: { status: "SKIPPED" },
};

export async function listNotices(query: { view: NoticeView; page: number; take: number }) {
  const where = VIEWS[query.view];
  const [total, rows] = await Promise.all([
    prisma.lifecycleNotice.count({ where }),
    prisma.lifecycleNotice.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.take,
      take: query.take,
      include: { tournament: { select: { name: true } } },
    }),
  ]);
  const deliveries = await prisma.emailDelivery.findMany({
    where: { id: { in: rows.flatMap((row) => row.emailDeliveryId ?? []) } },
    select: { id: true, acceptedAt: true, receivedAt: true },
  });
  const byId = new Map(deliveries.map((delivery) => [delivery.id, delivery]));
  return {
    total,
    items: rows.map((row) => {
      const delivery = row.emailDeliveryId ? byId.get(row.emailDeliveryId) : undefined;
      return {
        id: row.id,
        createdAt: row.createdAt,
        eventType: row.eventType,
        recipient: row.recipient,
        recipientRole: row.recipientRole,
        status: row.status,
        attempts: row.attempts,
        lastErrorCode: row.lastErrorCode,
        reviewedAt: row.reviewedAt,
        reviewedBy: row.reviewedBy,
        tournamentId: row.tournamentId,
        tournamentName: row.tournament.name,
        acceptedAt: delivery?.acceptedAt ?? null,
        receivedAt: delivery?.receivedAt ?? null,
      };
    }),
  };
}
export type NoticeListItem = Awaited<ReturnType<typeof listNotices>>["items"][number];

/** Applies a review action. Returns false when the notice's state does not allow it. */
export async function actOnNotice(
  id: string,
  action: NoticeAction,
  admin: string,
): Promise<boolean> {
  if (action === "received") {
    const notice = await prisma.lifecycleNotice.findUnique({
      where: { id },
      select: { status: true, emailDeliveryId: true },
    });
    if (notice?.status !== "SENT" || !notice.emailDeliveryId) return false;
    return recordEmailReceipt(notice.emailDeliveryId);
  }
  const { count } = await prisma.lifecycleNotice.updateMany({
    where: { id, status: "FAILED" },
    data:
      action === "review"
        ? { reviewedAt: new Date(), reviewedBy: admin }
        : {
            // One new bounded round of attempts, decided by a person.
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: new Date(),
            emailDeliveryId: null,
            lastErrorCode: null,
            reviewedAt: null,
            reviewedBy: null,
          },
  });
  return count === 1;
}
