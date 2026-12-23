import type { EmailDeliveryKind, PrismaClient } from "../../generated/prisma/client";

/**
 * Email delivery without the web app's env or path aliases, so the subscriber
 * can share it (#445). Web code uses the wrappers in `email-delivery.ts`.
 */

export interface ProviderSendResult {
  accepted: readonly unknown[];
  messageId?: string;
}

export interface EmailDeliveryInput {
  kind: EmailDeliveryKind;
  recipient: string;
  /** Called with the delivery id after it is recorded and before anything is sent. */
  onRecorded?: (deliveryId: string) => Promise<unknown>;
  send: () => Promise<ProviderSendResult>;
}

export type EmailErrorCode =
  | "NOT_ACCEPTED"
  | "RECIPIENT_REJECTED"
  | "AUTH_FAILED"
  | "CONNECTION_FAILED"
  | "SEND_ERROR";

class NotAcceptedError extends Error {
  readonly code = "NOT_ACCEPTED";
}

/** Reduces a provider error to a fixed code. Its text can contain addresses or credentials. */
export function emailErrorCode(error: unknown): EmailErrorCode {
  const { code, command, responseCode } = (error ?? {}) as {
    code?: unknown;
    command?: unknown;
    responseCode?: unknown;
  };
  if (code === "NOT_ACCEPTED") return "NOT_ACCEPTED";
  if (code === "EAUTH") return "AUTH_FAILED";
  if (code === "EENVELOPE" && command === "RCPT TO" && Number(responseCode) >= 500)
    return "RECIPIENT_REJECTED";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS"].includes(String(code)))
    return "CONNECTION_FAILED";
  return "SEND_ERROR";
}

/**
 * Sends one email and records its delivery status. Provider acceptance is
 * stored separately from observed receipt, which only `recordEmailReceipt`
 * sets. Provider error text is never stored.
 */
export async function deliverEmailWith(
  db: Pick<PrismaClient, "emailDelivery">,
  input: EmailDeliveryInput,
) {
  const { id } = await db.emailDelivery.create({
    data: { kind: input.kind, recipient: input.recipient.toLowerCase(), status: "PENDING" },
    select: { id: true },
  });
  await input.onRecorded?.(id);

  let result: ProviderSendResult;
  try {
    result = await input.send();
    if (!result.accepted.length) throw new NotAcceptedError("Email was not accepted for delivery");
  } catch (error) {
    await db.emailDelivery
      .update({ where: { id }, data: { status: "FAILED", errorCode: emailErrorCode(error) } })
      .catch(() => {});
    throw error;
  }
  // The provider accepted the message; a status-write failure must not make it look unsent.
  await db.emailDelivery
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
