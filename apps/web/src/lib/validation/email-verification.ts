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
  z.object({
    purpose: z.literal("join"),
    email: gmailSchema,
    tournamentId: z.string().min(1).max(128),
    playerAddress: z
      .string()
      .refine(isValidEscrowPublicKey, "Invalid Stellar wallet address")
      .optional(),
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
export type VerifiedEmail = { email: string; token: string; expiresAt: string };
export function emailVerificationContext(input: EmailVerificationRequest): string {
  return input.purpose === "signup"
    ? "signup"
    : input.playerAddress
      ? `join:${input.tournamentId}:${input.playerAddress}`
      : `join:${input.tournamentId}`;
}
