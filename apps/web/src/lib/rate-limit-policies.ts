import type { RateLimitOptions } from "./rate-limit";

/**
 * Central fixed-window limits for email and account-recovery endpoints.
 * Values are documented in docs/month-2/baseline.md; change them here, not inline.
 *
 * Raised during Month 2 user testing: testers share office/NAT IPs and retry
 * often, so the original per-IP and per-inbox limits returned 429 too early.
 * Set `RATE_LIMIT_DISABLED=true` to bypass all limits temporarily.
 */
export const RATE_LIMITS = {
  // Email verification (was 15 / 60 / 5 per hour).
  emailVerificationSendIp: { limit: 100, windowSec: 3600 },
  emailVerificationConfirmIp: { limit: 300, windowSec: 3600 },
  emailVerificationRecipient: { limit: 20, windowSec: 3600 },
  // Month 2 Deliverable 1 Day 4 (#432): codes requested for one wallet, across emails (was 5).
  emailVerificationWallet: { limit: 20, windowSec: 3600 },
  // Month 2 Deliverable 1: organizer email enrollment and password recovery (was 5 / 10 / 3 / 30).
  organizerEmailEnrollment: { limit: 20, windowSec: 3600 },
  passwordResetRequestIp: { limit: 50, windowSec: 3600 },
  passwordResetRequestAccount: { limit: 10, windowSec: 3600 },
  passwordResetConfirmIp: { limit: 150, windowSec: 3600 },
  // Organizer registration (was inline 5 per IP / 3 per username).
  registerIp: { limit: 50, windowSec: 3600 },
  registerUsername: { limit: 10, windowSec: 3600 },
  // Month 2 Deliverable 1 Day 2: read-only Testnet readiness probe (RPC + balance).
  readinessIp: { limit: 60, windowSec: 60 },
  // Month 2 #440: anonymous public tournament directory (read-only).
  publicDirectoryIp: { limit: 120, windowSec: 60 },
  // Month 2 #442: read-only join eligibility recheck, per tournament.
  joinEligibility: { limit: 60, windowSec: 60 },
  // Month 2 #443: owner-only tournament report downloads, per organizer.
  tournamentReport: { limit: 10, windowSec: 60 },
} as const satisfies Record<string, RateLimitOptions>;

/** Minimum seconds between two verification emails to the same inbox (was 60). */
export const EMAIL_RESEND_COOLDOWN_SEC = 30;
