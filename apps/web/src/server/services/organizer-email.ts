import { prisma } from "@/lib/db";
import { organizerEnrollmentContext } from "@/lib/validation/email-verification";
import { EmailVerificationError, requireEmailVerification } from "./email-verification";

/**
 * Month 2 #432: verified organizer-email enrollment and change.
 *
 * Existing organizers (registered before email verification shipped) have
 * `email = NULL`. They add a Gmail address from their account page. Changing an
 * address uses the same path, so a new address is always re-verified. `email`
 * and `emailVerifiedAt` are only ever written together, from a consumed proof,
 * so an unverified address can never be stored for recovery.
 * See docs/month-2/organizer-email-migration.md.
 */

export type OrganizerEmailStatus = { email: string | null; emailVerifiedAt: string | null };

export async function getOrganizerEmailStatus(userId: string): Promise<OrganizerEmailStatus> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  return {
    email: user?.emailVerifiedAt ? (user.email ?? null) : null,
    emailVerifiedAt: user?.emailVerifiedAt?.toISOString() ?? null,
  };
}

const EMAIL_UNAVAILABLE = () =>
  new EmailVerificationError(
    "EMAIL_UNAVAILABLE",
    "This Gmail address can't be added to your account. Try a different address.",
    409,
  );

export async function saveVerifiedOrganizerEmail(
  userId: string,
  email: string,
  token: string,
): Promise<OrganizerEmailStatus> {
  const context = organizerEnrollmentContext(userId);
  // Cheap pre-check outside the transaction; repeated inside it under the same rules.
  await requireEmailVerification(email, token, context);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const proof = await requireEmailVerification(email, token, context, tx);
      const consumed = await tx.emailVerification.updateMany({
        where: { id: proof.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1)
        throw new EmailVerificationError(
          "EMAIL_VERIFICATION_REQUIRED",
          "Verify your Gmail address again.",
          403,
        );
      return tx.user.update({
        where: { id: userId },
        data: { email: proof.email, emailVerifiedAt: proof.verifiedAt },
        select: { email: true, emailVerifiedAt: true },
      });
    });
    return { email: user.email, emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null };
  } catch (error) {
    // Unique violation: the address belongs to another account. The caller has
    // just proven they own the inbox, but the response stays generic anyway.
    if ((error as { code?: string }).code === "P2002") throw EMAIL_UNAVAILABLE();
    throw error;
  }
}
