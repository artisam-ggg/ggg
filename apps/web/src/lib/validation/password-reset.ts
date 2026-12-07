import { z } from "zod";
import { passwordSchema } from "@/lib/password-schema";

/**
 * Month 2 #433: Forgot Password and reset. Client-safe (no server deps), so the
 * forgot/reset pages validate with the same rules as the API.
 */
export const passwordResetRequestSchema = z.object({
  // Username or the account's verified Gmail address. Kept loose on purpose:
  // the response is the same whether or not it matches anything.
  identifier: z.string().trim().min(1, "Enter your username or email").max(254, "That is too long"),
});

export const passwordResetTokenSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, "This reset link is invalid. Request a new one.");

export const passwordResetConfirmSchema = z.object({
  token: passwordResetTokenSchema,
  password: passwordSchema,
});

export type PasswordResetConfirm = z.infer<typeof passwordResetConfirmSchema>;

/** The one response a Forgot Password request ever gets, account or not. */
export const PASSWORD_RESET_REQUESTED_MESSAGE =
  "If that account has a verified email, we've sent it a reset link. Check your inbox and spam folder. The link expires in 30 minutes.";
