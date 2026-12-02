# Organizer Email Migration and Enrollment Path

Decided in #429. Implemented in #432 (enrollment) and #433 (password reset).

## Current state at the baseline

- `User.email` (unique, nullable) and `User.emailVerifiedAt` exist (migration
  `20261027000000_email_verification`).
- Organizers who registered **after** that migration verified a Gmail address
  at signup. The verification proof is consumed in the same transaction that
  creates the account.
- Organizers who registered **before** it have `email = NULL` and
  `emailVerifiedAt = NULL`. They still sign in with username and password.

Count the affected rows before Week 1 Day 4. Record only the count in the
evidence log, never the usernames:

```sql
SELECT COUNT(*) FROM "User" WHERE role = 'ORGANIZER' AND "emailVerifiedAt" IS NULL;
```

## Decision

1. **No backfill and no data migration.** We never assume or infer an
   organizer's email. A verified address must come from the organizer.
2. **In-app enrollment for existing organizers (#432).** After signing in, an
   organizer without a verified email sees a dismissible prompt to add and
   verify a Gmail address. It uses the same code flow, limits and generic
   responses as signup, with a separate `organizer-enrollment` context and the
   `organizerEmailEnrollment` limit. Verifying sets `email` and
   `emailVerifiedAt` in one transaction and consumes the proof.
3. **Non-blocking.** Enrollment does not block sign-in, dashboard access or any
   wallet-signed action. Wallet-signing authority, escrow permissions and
   fund-control rules don't change.
4. **Recovery requires a verified email (#433).** Forgot Password sends a reset
   link only to `User.email` where `emailVerifiedAt IS NOT NULL`. The response
   is generic either way. Organizers without one can't self-recover until they
   enroll, and the prompt explains this.
5. **Email change means re-verification.** Changing a verified email needs a
   new code to the new address. Uniqueness across accounts is enforced by
   `User_email_key`.
6. **New organizers.** Signup already requires a verified Gmail, so they need
   no change.

## Evidence

- Count of unenrolled organizers before and after the validation week.
- Tests for: enrollment for an existing account, duplicate email rejected,
  generic responses, rate limiting, and reset refused for an unverified email.
