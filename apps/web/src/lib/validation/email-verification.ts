import { z } from "zod";
import { isValidEscrowPublicKey } from "@goodgameguild/escrow-sdk";

export const gmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid Gmail address")
  .refine((email) => email.endsWith("@gmail.com"), "Use a Gmail address ending in @gmail.com");
export const emailVerificationTokenSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, "Verify your Gmail address first");
export const emailVerificationRequestSchema = z.discriminatedUnion("purpose", [
  z.object({ purpose: z.literal("signup"), email: gmailSchema }),
  // Month 2 #432: a signed-in organizer adds or changes their account email.
  // The account is taken from the session, never from the request body.
  z.object({ purpose: z.literal("organizer-enrollment"), email: gmailSchema }),
  z.object({
    purpose: z.literal("join"),
    email: gmailSchema,
    tournamentId: z.string().min(1).max(128),
    // Month 2 #431: a join verification is always bound to the selected wallet.
    playerAddress: z
      .string({ error: "Connect your wallet before verifying your email" })
      .refine(isValidEscrowPublicKey, "Invalid Stellar wallet address"),
  }),
]);
export const emailVerificationConfirmSchema = z.object({
  challengeId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the six-digit code from your email"),
});
export type EmailVerificationRequest = z.infer<typeof emailVerificationRequestSchema>;
export type EmailVerificationPurpose = EmailVerificationRequest["purpose"];
export type VerifiedEmail = { email: string; token: string; expiresAt: string };
/** The (purpose, tournament, wallet) a verification is bound to. Email is bound separately. */
export function joinVerificationContext(tournamentId: string, playerAddress: string): string {
  return `join:${tournamentId}:${playerAddress}`;
}
/** Binds an organizer-enrollment verification to the signed-in account. */
export function organizerEnrollmentContext(userId: string): string {
  return `organizer-enrollment:${userId}`;
}
export function emailVerificationContext(input: EmailVerificationRequest, userId?: string): string {
  if (input.purpose === "signup") return "signup";
  if (input.purpose === "join")
    return joinVerificationContext(input.tournamentId, input.playerAddress);
  if (!userId) throw new Error("organizer-enrollment verification requires a signed-in account");
  return organizerEnrollmentContext(userId);
}
/** Body for saving a verified organizer email. */
export const organizerEmailUpdateSchema = z.object({
  email: gmailSchema,
  emailVerificationToken: emailVerificationTokenSchema,
});
