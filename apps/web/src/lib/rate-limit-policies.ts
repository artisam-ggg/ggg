import type { RateLimitOptions } from "./rate-limit";

/**
 * Central fixed-window limits for email and account-recovery endpoints.
 * Values are documented in docs/month-2/baseline.md; change them here, not inline.
 */
export const RATE_LIMITS = {
  // Shipped email-verification limits (unchanged from the Month 1 release).
  emailVerificationSendIp: { limit: 15, windowSec: 3600 },
  emailVerificationConfirmIp: { limit: 60, windowSec: 3600 },
  emailVerificationRecipient: { limit: 5, windowSec: 3600 },
  // Month 2 Deliverable 1 Day 4 (#432): codes requested for one wallet, across emails.
  emailVerificationWallet: { limit: 5, windowSec: 3600 },
  // Month 2 Deliverable 1: organizer email enrollment and password recovery.
  organizerEmailEnrollment: { limit: 5, windowSec: 3600 },
  passwordResetRequestIp: { limit: 10, windowSec: 3600 },
  passwordResetRequestAccount: { limit: 3, windowSec: 3600 },
  passwordResetConfirmIp: { limit: 30, windowSec: 3600 },
  // Month 2 Deliverable 1 Day 2: read-only Testnet readiness probe (RPC + balance).
  readinessIp: { limit: 60, windowSec: 60 },
  // Month 2 #440: anonymous public tournament directory (read-only).
  publicDirectoryIp: { limit: 120, windowSec: 60 },
  // Month 2 #442: read-only join eligibility recheck, per tournament.
  joinEligibility: { limit: 60, windowSec: 60 },
  // Month 2 #443: owner-only tournament report downloads, per organizer.
  tournamentReport: { limit: 10, windowSec: 60 },
} as const satisfies Record<string, RateLimitOptions>;

/** Minimum seconds between two verification emails to the same inbox. */
export const EMAIL_RESEND_COOLDOWN_SEC = 60;
