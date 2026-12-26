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
| 1 | Join/Create guidance and disconnected, wrong-network, low-XLM and RPC-failure recovery work on mobile and by keyboard, without signing or funding | ☑ | [Readiness matrix](#1-readiness-matrix-430). Screenshots and a keyboard-only join captured on the Testnet URL (Dec 26), with the limits listed there |
| 2 | A real inbox receives verification | ◐ | Provider acceptance vs. receipt recorded separately (`email-delivery.test.ts`, #429). On Dec 26, three joins on the Testnet URL were completed with codes sent to real Gmail inboxes ([§7](#7-redacted-received-email-samples)). Redacted inbox samples captured. **To capture:** the `EmailDelivery` row `ACCEPTED` → `receivedAt` |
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
- **Captured on the Testnet URL (Dec 26, 2026).** Files are in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures`. Files `d1-keyboard-06` to `08` and the video are in its `guided-run` subfolder.

| Capture | Files |
| ------- | ----- |
| Disconnected, ready, wrong network, low XLM and connection failure, each at desktop and phone size | `d1-readiness-*`: [connection failure simulated wallet desktop](https://drive.google.com/file/d/1XblGPI8kU1Pjs-Yuqn1EaxRAVreK__LP/view) · [connection failure simulated wallet phone](https://drive.google.com/file/d/1jvUMsUNK6Kd-Xeo5sbukSSNplnWZODx9/view) · [low xlm simulated wallet desktop](https://drive.google.com/file/d/1nJYmmNP194AwCUARGo0loJLLrc8a0Qq-/view) · [low xlm simulated wallet phone](https://drive.google.com/file/d/11CG3tdUVM-zt2UHuyeaikOGgjEnhooJx/view) · [not connected desktop](https://drive.google.com/file/d/1IDlUEqc4Lhc0hRz5MHlksF3JAslw4BP0/view) · [not connected phone](https://drive.google.com/file/d/1WJuUO9uGuAfd96LQcXWpmBVA-8Ttgdis/view) · [ready real wallet](https://drive.google.com/file/d/1dWOc8BxddtAeFBQIw2gso_yfnToo3ttx/view) · [ready simulated wallet desktop](https://drive.google.com/file/d/1rXTy4GCdeXOkqC0xQuXsPVNGgB_E8TAz/view) · [ready simulated wallet phone](https://drive.google.com/file/d/1ZTwbMvRuputrnIoLq5lHsG23MKB0rUNL/view) · [wrong network simulated wallet desktop](https://drive.google.com/file/d/1La7RO--IRMxVK2zkzsfUwbnW7XaN-nYc/view) · [wrong network simulated wallet phone](https://drive.google.com/file/d/1qINJYj_6FrafzlkLV3zI32NGTKnoao2v/view) |
| Ready, with a tester's real Varial wallet (desktop) | [`from-testers/d1-readiness-ready-real-wallet.png`](https://drive.google.com/file/d/1dWOc8BxddtAeFBQIw2gso_yfnToo3ttx/view) |
| Keyboard only: Discover search → result → readiness re-check → Join form | `d1-keyboard-*`: [01](https://drive.google.com/file/d/1-qdtCB_ePFPCW6GofvkgX-1PVFvkaeGb/view) · [02](https://drive.google.com/file/d/1fyt6wqqOWMJ781Qn9NdtyFE3bLjeNx7K/view) · [03](https://drive.google.com/file/d/1rG9sRXTiF1Nj6NcTq8OsF7LH0bEhUfgD/view) · [04](https://drive.google.com/file/d/1k0yEhbkfJ1YgGv7M26O7Wi0Eb72hy4gQ/view) · [05](https://drive.google.com/file/d/1ETXXCXxXx80pYLAyEMK4i1FnEGE6sDBC/view) |
| Keyboard only: full join, from the tournament page to "Registration confirmed" (join [`ca8b8e03…7393`](https://stellar.expert/explorer/testnet/tx/ca8b8e031b747cbed8a126ec1da31f9f4a366dd54be07d2fc3e3f052859d7393)) | [`d1-keyboard-only-join.webm`](https://drive.google.com/file/d/1qdEfEbm5rwmgujlf24KrDM1-yeH3F06I/view), `d1-keyboard-*`: [06](https://drive.google.com/file/d/1U71z7Tj4Yq_DmIgc42ADWAF7k1uS1TsV/view) · [07](https://drive.google.com/file/d/1l45E6rk2IGGsa-sq_NME9Im7lrKMQ-oX/view) · [08](https://drive.google.com/file/d/1LBA4OpJjy227W3VG2gk4_gRIXtmd4csu/view) |

How the captures were made:

- A script operated the browser. The keyboard steps used key presses only, no mouse.
- In the `d1-readiness-*` files, all states except "disconnected" used a stand-in for the Varial extension with
  throwaway Testnet wallets. For the connection failure, the readiness request was blocked on purpose.
- Phone captures use a phone-sized browser window, not a physical phone.
- Not shown: approving the entry by keyboard in Varial's own window. That window belongs to the wallet.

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
  enrollment, and a 30s resend cooldown. Values are in [baseline.md §6](./baseline.md).
- Every throttled request gets the same `429` message.
- The resend button counts down after a send and after a throttled `429`.
- Tests: `email-verification.test.ts`, `email-verification-http.test.ts`,
  `rate-limit-policies.test.ts`, `EmailVerificationControls.test.tsx`.
- Countdown after a send: recorded on the Testnet URL (Dec 26), from about 0:20 in
  [`d1-keyboard-only-join.webm`](https://drive.google.com/file/d/1qdEfEbm5rwmgujlf24KrDM1-yeH3F06I/view) ([§1](#1-readiness-matrix-430)).
- Throttled resend: captured on the Testnet URL (Dec 26). A code was sent, the page
  was reloaded, and an immediate second request was refused with "Too many requests.
  Please wait before trying again." and a new countdown. Files [`d1-throttled-resend.webm`](https://drive.google.com/file/d/1Qx7ZUS5fOO9BTgALn6pJdV4i3MRV5Egk/view),
  [`d1-throttled-resend.png`](https://drive.google.com/file/d/1s4rwlW9rTJAytIKaELfs9TDjuFy_HhEu/view) and [`d1-resend-countdown.png`](https://drive.google.com/file/d/1NzQGuHzEkehTGK7zZ3IN2qN19OkqlJVU/view) in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct),
  under `Testing Captures/guided-run-2`.

## 4. Organizer enrollment and migration (#432)

- Decision and implementation: [organizer-email-migration.md](./organizer-email-migration.md).
- No backfill. Existing organizers add a verified Gmail from `/account`. The
  proof is bound to the session account and consumed when saved. An address on
  another account gets a generic `409`.
- Tests: `organizer-email.test.ts`, `organizer-email.integration.test.ts`
  (real Postgres), `app/api/auth/me/email/route.test.ts`,
  `OrganizerEmailSettings.test.tsx`, `OrganizerEmailPrompt.test.tsx`.
- `/account` with a verified email, redacted: [`from-testers/d1-account-verified-email.png`](https://drive.google.com/file/d/1b2VHhItkL-2wJzP4a8RVn2dIDwQ8wrny/view)
  in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures`.
- The prompt shown to an organizer without a verified email: [`d1-reset-1-other-browser-signed-in.png`](https://drive.google.com/file/d/1Qc3wGIezs8C-bmuhVRyv096cPea6lFWK/view)
  in `Testing Captures/guided-run-2` (Dec 26).
- The enrollment itself: [`d1-reset-signs-out-other-browser.webm`](https://drive.google.com/file/d/1Xo6SZyqg9VmPhAbTx7sIVOjm3VbKNzcj/view), from about 4:14 to 6:00.
  Two addresses already used by other accounts were refused, then a third was verified and saved.
- **To capture:** the unenrolled-organizer
  count before and after the validation week (count only, no usernames).

## 5. Password reset and session revocation (#433)

Flow: `/login` → "Forgot password?" → `/forgot-password` (username or email) →
email link → `/reset-password` → new password → signed out everywhere → sign in.

| Requirement | How | Test |
| ----------- | --- | ---- |
| Generic response | `POST /api/auth/password-reset/request` always returns one message. Lookup, token write and email run after the response (`after()`), so timing doesn't reveal a match either. | `request/route.test.ts`: same body for known and unknown accounts, delivery failure never surfaces |
| Verified email only | A link is issued only where `emailVerifiedAt` is set. A stored but unverified address gets nothing. | `password-reset.test.ts`, `password-reset.integration.test.ts` |
| Throttled | `passwordResetRequestIp` 50/h → generic `429`. `passwordResetRequestAccount` 10/h per account, applied silently (same 200) so it can't be used to probe accounts. `passwordResetConfirmIp` 150/h. All fail closed. | `request/route.test.ts`, `confirm/route.test.ts`, `password-reset.test.ts`, integration "three requests an hour" |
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

- Redacted reset email: captured, see [§7](#7-redacted-received-email-samples).
- Reset signs out the other browser: captured on the Testnet URL (Dec 26). Files are in the
  [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures/guided-run-2`:

| Step | File |
| ---- | ---- |
| First browser signed in | [`d1-reset-1-other-browser-signed-in.png`](https://drive.google.com/file/d/1Qc3wGIezs8C-bmuhVRyv096cPea6lFWK/view) |
| Second browser: reset requested, generic response | [`d1-reset-2-request-sent.png`](https://drive.google.com/file/d/18DENAw9b8-juzd8P9fHIwgqLRIWMbAJS/view) |
| Second browser: password changed | [`d1-reset-3-password-changed.png`](https://drive.google.com/file/d/1mCJTdhYkFmGVyTooujkQl2wUdIzMSTZq/view) |
| First browser reloaded: sent to sign-in | [`d1-reset-4-other-browser-signed-out.png`](https://drive.google.com/file/d/11B7Lv9UoSuCzuNqMAGSWhWV7ziO07r9f/view) |
| Recording of the first browser; the sign-out is at about 7:49 | [`d1-reset-signs-out-other-browser.webm`](https://drive.google.com/file/d/1Xo6SZyqg9VmPhAbTx7sIVOjm3VbKNzcj/view) |

  A script operated the browsers. A person signed in, opened the reset email and typed the
  new password. The username is covered, which also covers some matching words on the page.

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

- ☑ Verification code email (join): [`from-testers/d1-email-verification-code.png`](https://drive.google.com/file/d/15D9WoJUwB7EKJQ4cEoST-WqjuFQpH_QL/view)
- ☑ Password reset email: [`from-testers/d1-email-password-reset.png`](https://drive.google.com/file/d/1kFTMLzvy88uqifWLK6BEQnEdOn4V8khE/view)

Both were received by testers, who agreed to share them. The code, link and
recipient are hidden. Files are in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures`.

Codes reached real Gmail inboxes on Dec 26, 2026: a person read each code and it
was accepted for all three joins ([`ca8b8e03…7393`](https://stellar.expert/explorer/testnet/tx/ca8b8e031b747cbed8a126ec1da31f9f4a366dd54be07d2fc3e3f052859d7393), [`97ab39ee…3f48`](https://stellar.expert/explorer/testnet/tx/97ab39ee5b6f62ac60a8ac6f3c8c88e0f11500e3c357cda3c80a4af40c413f48), [`54d346a3…0dec`](https://stellar.expert/explorer/testnet/tx/54d346a3b5338e6b30e4bf0b94a19bface828dd82e7cf033115fcc227fa90dec)).
**To capture:** the `EmailDelivery` rows showing accepted and received times.

**Tester recordings, Weeks 1–2.** Two testers followed the
[Weeks 1–2 guide](./user-testing-guide-w1-w2.docx), which covers D1 and D2.

| Tester | Date | Recording |
| ------ | ---- | --------- |
| T1 | Dec 12 | [video, 51 min](https://www.loom.com/share/9bf455b3399f4697a3503e40857d5789) |
| T2 | Dec 11 | [video](https://drive.google.com/file/d/1CVb17eGzZvxaNEmf36Hgk-NPnk7uB3dW/view) |

The recordings are unedited and show the testers' own screens. All six testers
agreed to share them. Feedback: [validation-results.md](./validation-results.md#tester-sessions).

Store the samples outside the repo and link them here. Keep the subject and body;
redact the recipient, code and token.

## 8. PRs and CI

| Day | Issue | PR | Target |
| --- | ----- | -- | ------ |
| D1 | #429 | #449 | `develop` → `staging` via #454 |
| D2 | #430 | #451 | `develop` → `staging` via #454 |
| D3 | #431 | #453 | `develop` → `staging` via #454 |
| D4 | #432 | #455 | `staging` |
| D5 | #433 | #456 | `staging` |

CI runs unit, component and Postgres/Redis integration tests (`.github/workflows/ci.yml`).
