import { prisma } from "@/lib/db";
import type { EmailDeliveryKind } from "@/generated/prisma/client";

export interface ProviderSendResult {
  accepted: readonly unknown[];
  messageId?: string;
}

/**
 * Sends one email and records its delivery status. Provider acceptance is
 * stored separately from observed receipt, which only `recordEmailReceipt`
 * sets. Provider error text is never stored: it can contain addresses or
 * credentials.
 */
export async function deliverEmail(input: {
  kind: EmailDeliveryKind;
  recipient: string;
  send: () => Promise<ProviderSendResult>;
}) {
  const { id } = await prisma.emailDelivery.create({
    data: { kind: input.kind, recipient: input.recipient.toLowerCase(), status: "PENDING" },
    select: { id: true },
  });
  const fail = (errorCode: string) =>
    prisma.emailDelivery
      .update({ where: { id }, data: { status: "FAILED", errorCode } })
      .catch(() => {});

  let result: ProviderSendResult;
  try {
    result = await input.send();
  } catch (error) {
    await fail("SEND_ERROR");
    throw error;
  }
  if (!result.accepted.length) {
    await fail("NOT_ACCEPTED");
    throw new Error("Email was not accepted for delivery");
  }
  // The provider accepted the message; a status-write failure must not make it look unsent.
  await prisma.emailDelivery
    .update({
      where: { id },
      data: {
        status: "ACCEPTED",
        providerMessageId: result.messageId ?? null,
        acceptedAt: new Date(),
      },
    })
    .catch(() => {});
  return { deliveryId: id, providerMessageId: result.messageId ?? null };
}

/** Records that an accepted email was observed in the recipient's inbox. */
export async function recordEmailReceipt(deliveryId: string, receivedAt = new Date()) {
  const { count } = await prisma.emailDelivery.updateMany({
    where: { id: deliveryId, status: "ACCEPTED", receivedAt: null },
    data: { receivedAt },
  });
  return count === 1;
}
