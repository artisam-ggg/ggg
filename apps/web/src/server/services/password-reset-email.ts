import { env } from "@/lib/env";
import { deliverEmail } from "./email-delivery";
import { gmailTransport } from "./verification-email";

/** Month 2 #433: the Forgot Password email. The link carries the raw token in its fragment. */
export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  const transport = gmailTransport();
  await deliverEmail({
    kind: "PASSWORD_RESET",
    recipient: email,
    send: () =>
      transport.sendMail({
        from: { name: "Good Game Guild", address: env.GMAIL_USER! },
        to: email,
        subject: "Reset your Good Game Guild password",
        text: `Someone asked to reset the password for the Good Game Guild organizer account linked to this email.\n\nTo choose a new password, open this link within 30 minutes:\n${resetUrl}\n\nThe link works once. Resetting signs you out everywhere.\n\nIf you didn't ask for this, ignore this email. Your password stays the same.\n\nGood Game Guild runs on the Stellar Testnet. Resetting your password never changes your wallet or any tournament funds.`,
      }),
  });
}
