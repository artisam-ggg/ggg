# Deliverable 1 Evidence Index: Onboarding and Account Access

Assembled in #433 (Week 1 · Day 5). This page is the D1 entry for the Chapter
Lead's verification checklist (SOW §6.2). Every claim links to a test or doc in
this repo. Items marked **to capture** need a person on the public Testnet URL
and are not yet evidence.

Testnet only. Nothing here is production traction. Redact emails, usernames and
wallet addresses before sharing anything outside the team.

Legend: ☑ evidence in repo · ◐ code and tests in repo, manual capture still owed · ☐ not started

## SOW §4.3 pass criteria → evidence

| # | D1 pass criterion (SOW §4.3) | Status | Evidence |
| - | ---------------------------- | ------ | -------- |
| 1 | Join/Create guidance and disconnected, wrong-network, low-XLM and RPC-failure recovery work on mobile and by keyboard, without signing or funding | ◐ | [Readiness matrix](#1-readiness-matrix-430). **To capture:** mobile + desktop screenshots, keyboard walkthrough |
| 2 | A real inbox receives verification | ◐ | Provider acceptance vs. receipt recorded separately (`email-delivery.test.ts`, #429). **To capture:** redacted inbox sample + `EmailDelivery` row `ACCEPTED` → `receivedAt` |
| 3 | Unverified, expired, reused or changed email/wallet/tournament contexts cannot prepare/submit a GGG join or reach its signing prompt | ☑ | [Verification test matrix](#2-verification-test-matrix-431-432) |
| 4 | Verified players can join without an app account | ☑ | `JoinParticipantModal.test.tsx`, `JoinCard.test.tsx` (#431): no account step in the join flow |
| 5 | Organizer enrollment/reset pass tests | ☑ | [Enrollment](#4-organizer-enrollment-and-migration-432) (#432), [reset](#5-password-reset-and-session-revocation-433) (#433) |
| 6 | Throttling passes tests | ☑ | [Resend and throttling](#3-resend-behaviour-and-throttling-432); reset limits in [§5](#5-password-reset-and-session-revocation-433) |
| 7 | Generic responses pass tests | ☑ | One `429` text for every limit (#432); one Forgot Password response whether or not an account exists (#433) |
| 8 | Token expiry/reuse rejection passes tests | ☑ | Verification proofs (#431) and reset tokens (#433) |
| 9 | Old-session revocation passes tests | ☑ | `password-reset.test.ts`, `password-reset.integration.test.ts` (#433) |

## 1. Readiness matrix (#430)

Wallet address, network, Testnet XLM and RPC × ok / disconnected / wrong
network / low XLM / RPC failure. Strictly read-only: no `requestAccess`,
signing, funding or transaction preparation.

- `apps/web/src/lib/testnet-readiness.test.ts`, `apps/web/src/lib/wallet-readiness.test.ts`
- `apps/web/src/server/services/testnet-readiness.test.ts`, `apps/web/src/app/api/readiness/route.test.ts`
- `apps/web/src/components/tournament/TestnetReadinessPanel.test.tsx` (every cell, keyboard re-check, "never signs")
- `apps/web/src/components/tournament/JoinCard.mobile.test.tsx`
- **To capture:** screenshots of each state on mobile and desktop, plus a keyboard-only walkthrough.

## 2. Verification test matrix (#431, #432)

Join verification is bound to (email, tournament, wallet). Codes and tokens are
stored hashed only, and a proof is consumed in the same transaction as the join
record.

| Case | Result | Test |
| ---- | ------ | ---- |
| Valid proof | join prepares | `email-verification.test.ts`, `sdk-routes.test.ts` |
| Expired proof | refused before the SDK | `email-verification.test.ts`, `sdk-routes.test.ts` |
| Reused (consumed) proof | refused | `email-verification.test.ts`, `sdk-routes.test.ts` |
| Different email / wallet / tournament | refused | `email-verification.test.ts`, `sdk-routes.test.ts` |
| Concurrent consume | exactly one wins | `sdk-routes.test.ts` |
| Unverified or wrong-wallet submit | refused | `sdk-routes.test.ts` |
| Wallet changed after verifying | UI asks to re-verify | `JoinParticipantModal.test.tsx` |
| Wrong code, more than 5 attempts | refused | `email-verification.test.ts` |
| Rate-limited | generic `429` | `email-verification.test.ts`, `email-verification-http.test.ts` |

## 3. Resend behaviour and throttling (#432)

- Layered send limits, all failing closed: per IP, per Gmail inbox (dot and `+`
  aliases share a key), per wallet for joins, per account for organizer
  enrollment, and a 60s resend cooldown. Values are in [baseline.md §6](./baseline.md).
- Every throttled request gets the same `429` message.
- The resend button counts down after a send and after a throttled `429`.
- Tests: `email-verification.test.ts`, `email-verification-http.test.ts`,
  `rate-limit-policies.test.ts`, `EmailVerificationControls.test.tsx`.
- **To capture:** short screen recording of the countdown and a throttled resend.

## 4. Organizer enrollment and migration (#432)

- Decision and implementation: [organizer-email-migration.md](./organizer-email-migration.md).
- No backfill. Existing organizers add a verified Gmail from `/account`. The
  proof is bound to the session account and consumed when saved. An address on
  another account gets a generic `409`.
- Tests: `organizer-email.test.ts`, `organizer-email.integration.test.ts`
  (real Postgres), `app/api/auth/me/email/route.test.ts`,
  `OrganizerEmailSettings.test.tsx`, `OrganizerEmailPrompt.test.tsx`.
- **To capture:** prompt and `/account` screenshots, and the unenrolled-organizer
  count before and after the validation week (count only, no usernames).

## 5. Password reset and session revocation (#433)

Flow: `/login` → "Forgot password?" → `/forgot-password` (username or email) →
email link → `/reset-password` → new password → signed out everywhere → sign in.

| Requirement | How | Test |
| ----------- | --- | ---- |
| Generic response | `POST /api/auth/password-reset/request` always returns one message. Lookup, token write and email run after the response (`after()`), so timing doesn't reveal a match either. | `request/route.test.ts`: same body for known and unknown accounts, delivery failure never surfaces |
| Verified email only | A link is issued only where `emailVerifiedAt` is set. A stored but unverified address gets nothing. | `password-reset.test.ts`, `password-reset.integration.test.ts` |
| Throttled | `passwordResetRequestIp` 10/h → generic `429`. `passwordResetRequestAccount` 3/h per account, applied silently (same 200) so it can't be used to probe accounts. `passwordResetConfirmIp` 30/h. All fail closed. | `request/route.test.ts`, `confirm/route.test.ts`, `password-reset.test.ts`, integration "three requests an hour" |
| Hashed token | 32 random bytes; only the SHA-256 is stored (`PasswordResetToken.tokenHash`). The raw token is only in the emailed link's `#fragment`, so it never reaches server logs or `Referer`. The page strips it from the address bar. | `password-reset.test.ts`, `reset-password/page.test.tsx` |
| Expiry | 30 minutes | `password-reset.test.ts`, integration "expired token" |
| Single use | `usedAt` set atomically with the password write; a parallel second use loses. A new request replaces earlier links. | `password-reset.test.ts`, integration "works once", "replaces an earlier link" |
| Password policy | Same `passwordSchema` (10–200 chars) on page and API | `password-reset.test.ts` (validation), `confirm/route.test.ts`, `reset-password/page.test.tsx` |
| Old sessions revoked | `revokeAllForUser` runs before the write (a Redis failure aborts the reset and leaves the password unchanged) and again after it | `password-reset.test.ts`, integration: two live sessions invalid after reset |

Test files: `apps/web/src/lib/validation/password-reset.test.ts`,
`apps/web/src/server/services/password-reset.test.ts`,
`apps/web/src/server/services/password-reset.integration.test.ts`,
`apps/web/src/app/api/auth/password-reset/request/route.test.ts`,
`apps/web/src/app/api/auth/password-reset/confirm/route.test.ts`,
`apps/web/src/app/forgot-password/page.test.tsx`,
`apps/web/src/app/reset-password/page.test.tsx`, `apps/web/src/app/login/page.test.tsx`.

- **To capture:** redacted reset email from a controlled inbox, and a short
  recording: sign in on two browsers → reset in one → the other is signed out.

## 6. Email verification is not wallet authority

Email verification and password reset prove access to an inbox. They do not
prove wallet ownership or a unique person, and they never replace:

- **Wallet signing:** a join still needs the player's Varial signature, and
  submit rejects a transaction signed by a different wallet (`sdk-routes.test.ts`, #431).
- **Wallet approval:** the readiness check never requests access or signs (#430).
- **Refund authorization:** refund routes and their tests are unchanged since
  the baseline (#431–#433).

A password reset changes only `User.passwordHash` and the account's sessions.
It doesn't touch wallets, escrow terms, contract ABI or refund rights.
See also [email-verification.md](../email-verification.md).

## 7. Redacted received-email samples

- ☐ Verification code email (signup, join, enrollment)
- ☐ Password reset email

Store the samples outside the repo and link them here. Keep the subject and body;
redact the recipient, code and token.

## 8. PRs and CI

| Day | Issue | PR | Target |
| --- | ----- | -- | ------ |
| D1 | #429 | #449 | `develop` → `staging` via #454 |
| D2 | #430 | #451 | `develop` → `staging` via #454 |
| D3 | #431 | #453 | `develop` → `staging` via #454 |
| D4 | #432 | #455 | `staging` |
| D5 | #433 | this PR | `staging` |

CI runs unit, component and Postgres/Redis integration tests (`.github/workflows/ci.yml`).
