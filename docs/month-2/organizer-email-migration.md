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

## Implementation (#432)

- **Prompt:** `OrganizerEmailPrompt` in the dashboard nav, shown when
  `emailVerifiedAt IS NULL`. "Not now" hides it for the browser session only.
  A failed status lookup hides the prompt, never the dashboard.
- **Account page:** `/account` (protected). `OrganizerEmailSettings` shows the
  verified address or "no verified email", and adds or changes it.
- **Code send:** `POST /api/email-verification/request` with
  `purpose: "organizer-enrollment"`. The handler requires a session and binds
  the challenge to `organizer-enrollment:{userId}` from the session, never from
  the body. Limits: per IP, per inbox, 60s cooldown, and `organizerEmailEnrollment`
  per account.
- **Save:** `PUT /api/auth/me/email` with `{ email, emailVerificationToken }`.
  Same-origin, session, ORGANIZER role, `organizerEmailEnrollment` per account.
  `saveVerifiedOrganizerEmail` re-checks the proof, consumes it and writes
  `email` + `emailVerifiedAt` in one transaction. A proof for signup, a join or
  another account is refused.
- **Uniqueness:** an address already on another account, including a dot or
  `+tag` variant of the same Gmail inbox, returns `409 EMAIL_ALREADY_REGISTERED`
  ("This Gmail address is already used by another account. Use a different
  Gmail address."). It is named only after the code is verified, so only the
  inbox owner sees it. The check runs when the code is confirmed and again
  when saving; the transaction rolls back and nothing changes. Organizer
  signup uses the same check ("… Sign in instead, or use a different Gmail
  address.").
- **Change:** the same flow. The new address must be verified; the old one
  stays until the new one is saved.
- **Recovery guard:** `getOrganizerEmailStatus` reports a stored but unverified
  email as no email, so #433 must read recovery addresses only where
  `emailVerifiedAt IS NOT NULL`.

Known limit: uniqueness is on the exact lowercased address. Gmail dot/+ aliases
of one inbox (`a.b@gmail.com`, `ab+x@gmail.com`) count as different addresses
for `User_email_key`. Send limits already treat them as one inbox.

## Implementation (#433): password reset

- `/forgot-password` takes a username or email. `POST /api/auth/password-reset/request`
  always returns the same message; the lookup and email run after the response.
- A link is issued only where `emailVerifiedAt IS NOT NULL`. Organizers without
  one get the same response and no email. The page tells them to sign in and
  add a verified email first.
- Tokens: 32 random bytes, SHA-256 stored in `PasswordResetToken`, 30-minute
  expiry, single use, and a new request replaces any earlier link. The token is
  only in the link's `#fragment`.
- `POST /api/auth/password-reset/confirm` enforces `passwordSchema`, consumes the
  token and sets the new hash in one transaction, and revokes every session
  before and after the write.
- Limits: `passwordResetRequestIp` (generic `429`), `passwordResetRequestAccount`
  (silent, same response), `passwordResetConfirmIp`.

Enrollment tests: `organizer-email.test.ts`, `organizer-email.integration.test.ts`
(real Postgres: legacy row untouched, enroll + consume once, wrong-context
proof refused, duplicate refused, change re-verified), `app/api/auth/me/email/route.test.ts`,
`OrganizerEmailSettings.test.tsx`, `OrganizerEmailPrompt.test.tsx`.

## Evidence

- Count of unenrolled organizers before and after the validation week.
- Tests for: enrollment for an existing account, duplicate email rejected,
  generic responses, rate limiting, and reset refused for an unverified email.
