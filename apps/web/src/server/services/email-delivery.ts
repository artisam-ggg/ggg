import { prisma } from "@/lib/db";
import { deliverEmailWith, type EmailDeliveryInput } from "./email-delivery-core";

/** Sends one email and records its delivery status. See `deliverEmailWith`. */
export const deliverEmail = (input: EmailDeliveryInput) => deliverEmailWith(prisma, input);

/** Records that an accepted email was observed in the recipient's inbox. */
export async function recordEmailReceipt(deliveryId: string, receivedAt = new Date()) {
  const { count } = await prisma.emailDelivery.updateMany({
    where: { id: deliveryId, status: "ACCEPTED", receivedAt: null },
    data: { receivedAt },
  });
  return count === 1;
}
