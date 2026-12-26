# Month 2 Instawards — Release Baseline and Sprint Configuration

Tracks issue #429 (Week 1 · Deliverable 1 · Day 1). Source scope: `docs/Month 2 Instawards SOW.docx`.

All Month 2 work is **Testnet only**. Nothing in this sprint may be represented
as production traction.

## 1. Scope confirmation (Chapter Lead decision record)

The SOW requires these confirmations before Day 1 work counts toward the sprint.
Record each answer, who gave it and when. Do not start Week 2 with an open row.

| Item                                                                                | Status    | Confirmed by / date | Notes                                                                                       |
| ----------------------------------------------------------------------------------- | --------- | ------------------- | ------------------------------------------------------------------------------------------- |
| Month 1 completion confirmed                                                        | ☐ Pending |                     | Link the Month 1 GitBook evidence index                                                     |
| Feedback-to-decision record                                                         | ☐ Pending |                     |                                                                                             |
| Chapter-engagement log                                                              | ☐ Pending |                     |                                                                                             |
| Four deliverables fit 30 days and $5,000 / 200h (D1 50h · D2 50h · D3 40h · D4 60h) | ☐ Pending |                     | Reassess at end of Week 1                                                                   |
| Program eligibility for the skill-based tournament and entry-fee model              | ☐ Pending |                     | No eligibility or funding is assumed                                                        |
| Agreed sprint start date                                                            | ☑ Set     | Builder, 2026-12-02 | W1 Dec 2–6 · W2 Dec 7–13 · W3 Dec 14–20 · W4 Dec 21–27, 2026. Record Chapter Lead approval. |
| Email provider, sender, test inboxes, organizer migration path (§3–§5 below)        | ☐ Pending |                     |                                                                                             |

Any change to scope, budget or timeline needs written agreement. Features are
never silently dropped.

## 1a. Sprint calendar

| Week | Dates (2026)            | Deliverable                               | Issues                              |
| ---- | ----------------------- | ----------------------------------------- | ----------------------------------- |
| 1    | Wed Dec 2 – Sun Dec 6   | D1: Onboarding and account access         | #429–#433 (one per day)             |
| 2    | Mon Dec 7 – Sun Dec 13  | D2: Organizer dashboard and payout review | #434–#438 (Mon–Fri; weekend buffer) |
| 3    | Mon Dec 14 – Sun Dec 20 | D3: Public tournament discovery           | #439–#443 (Mon–Fri; weekend buffer) |
| 4    | Mon Dec 21 – Sun Dec 27 | D4: Email notices and reports             | #444–#448 (Mon–Fri; weekend buffer) |

## 2. Release baseline

| Field                         | Value                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Baseline branch               | `develop`                                                                                              |
| Baseline revision             | `c177761117aeea9c656e7619d736974dfb7651c1` ("feat: add organizer tournament search and range filters") |
| Proposed tag                  | `m2-baseline` (annotated, on the revision above)                                                       |
| Escrow SDK in repo            | `@goodgameguild/escrow-sdk` `0.2.0` (`packages/escrow-sdk`)                                            |
| Escrow SDK on npm             | `0.1.0`; the SDK is reused, not re-released, in Month 2                                                |
| Prisma migrations at baseline | through `20261030000000_join_identity_reservations`                                                    |
| First Month 2 migration       | `20261202000000_email_delivery`                                                                        |

Create the tag from the baseline revision:

```sh
git tag -a m2-baseline c177761117aeea9c656e7619d736974dfb7651c1 -m "Month 2 Instawards release baseline"
git push origin m2-baseline
```

Acceptance in SOW §4.3 is judged on the **agreed Testnet release revision**.
Record that revision at the end of Week 4. Month 1 SDK evidence does not
substitute for Month 2 results.

## 3. Testnet configuration

| Variable                                                  | Testnet value                          | Source of truth          |
| --------------------------------------------------------- | -------------------------------------- | ------------------------ |
| `STELLAR_NETWORK`                                         | `testnet`                              | Railway web + subscriber |
| `NETWORK_PASSPHRASE`                                      | `Test SDF Network ; September 2015`    | Railway                  |
| `SOROBAN_RPC_URL`                                         | `https://soroban-testnet.stellar.org`  | Railway                  |
| `HORIZON_URL`                                             | `https://horizon-testnet.stellar.org`  | Railway                  |
| `ESCROW_WASM_HASH`                                        | `769455b00dc273b8a9fcdcd7fedaf136738448e08eca90bd32d3371580259ae9` | On-chain, from contracts the live site deployed on Dec 26, 2026 |
| `NATIVE_SAC_ADDRESS`                                      | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | Testnet native XLM contract, the asset used in the same Dec 26 tournaments |
| `USDC_SAC_ADDRESS` / `USDC_ISSUER`                        | Record the live Railway values         | Railway                  |
| Public app origin                                         | `https://beta.app.ggg.quest`           | Railway                  |

> `apps/web/.env.example` lists WASM hash `7694…59ae9`, but
> `docs/instawards-evidence.md` records `b704…a46dd9` as the reviewed hash set
> on Railway. All three contracts deployed from the live site on Dec 26, 2026 use
> `7694…59ae9` ([d2-evidence.md §5](./d2-evidence.md#5-testnet-references-438)).
> The Railway setting itself has not been read.

## 4. Email provider and sender

**Decision: keep Gmail SMTP (TLS, port 465) as the single Month 2 email provider.**
It is already in production for signup and player-join verification
(`apps/web/src/server/services/verification-email.ts`, `docs/email-verification.md`).
Switching providers would add risk and is not in scope.

| Item                           | Value                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Transport                      | `smtp.gmail.com:465`, TLS, Google app password                                                                                               |
| Sender variables (server-only) | `GMAIL_USER`, `GMAIL_APP_PASSWORD`                                                                                                           |
| Sender domain                  | `gmail.com`. Google signs mail as the sending account, so no custom-domain SPF/DKIM/DMARC setup is needed.                                   |
| Hosting requirement            | Railway **Pro or higher** (SMTP is blocked on Free/Trial/Hobby)                                                                              |
| Connectivity check             | `pnpm --filter web email:check` (authenticates, sends nothing)                                                                               |
| Gmail sending limits           | Within Gmail's per-day limits for Testnet volume. Recheck before Week 4 bulk notices.                                                        |
| Controlled test inboxes        | Use at least 3 Gmail inboxes the team owns (player A, player B, organizer). List them in the private evidence log, never in this public doc. |
| Lifecycle notice recipients    | Every verified, confirmed participant and verified organizer. The `NOTICE_ALLOWLIST` limit used for first Testnet sends (#443) was removed on Dec 21, 2026; the variable is ignored. |
| Notice sender (subscriber)     | The subscriber sends notices (#445), so its Railway service also needs `APP_URL`, `STELLAR_NETWORK`, `GMAIL_USER` and `GMAIL_APP_PASSWORD`. If any is missing, sending is off and ledger polling continues. Removing `GMAIL_USER` from the subscriber turns notices off. |

Secrets live only in `apps/web/.env` (git-ignored) and Railway variables.

## 5. Delivery-status recording

Each outbound email creates an `EmailDelivery` row through
`deliverEmail()` (`apps/web/src/server/services/email-delivery.ts`):

| Field        | Meaning                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `kind`       | `VERIFICATION`, `PASSWORD_RESET` or `NOTICE`                                                                       |
| `status`     | `PENDING` → `ACCEPTED` (provider accepted) or `FAILED`                                                             |
| `acceptedAt` | When the provider accepted the message (SMTP `accepted`)                                                           |
| `receivedAt` | When the message was **observed** in the inbox. Only `recordEmailReceipt()` sets this, and only for accepted rows. |
| `errorCode`  | Fixed internal code (`SEND_ERROR`, `NOT_ACCEPTED`, `RECIPIENT_REJECTED`, `AUTH_FAILED`, `CONNECTION_FAILED`). Provider error text is never stored. |

SOW §4.3 requires recording provider acceptance separately from actual
receipt, and the model does that. Rules:

- The pending row is written **before** the send. If it can't be written, nothing is sent.
- If the status write fails after the provider accepts, the send is not reported as failed.
- Notices add deduplication, bounded retry and failure review: [d4-evidence.md §2](./d4-evidence.md#2-delivery-deduplication-retry-and-review-445).
- `recipient` is personal data. Redact it in any public evidence.

## 6. Rate-limit settings

All email and recovery limits live in `apps/web/src/lib/rate-limit-policies.ts`
(fixed window, Redis-backed via `rateLimit()`).

| Policy                        | Limit / window | Used by                                                             |
| ----------------------------- | -------------- | ------------------------------------------------------------------- |
| `emailVerificationSendIp`     | 100 / 1h       | verification send, per IP (was 15)                                  |
| `emailVerificationConfirmIp`  | 300 / 1h       | verification confirm, per IP (was 60)                               |
| `emailVerificationRecipient`  | 20 / 1h        | verification send, per Gmail inbox incl. dot/+ aliases (was 5)      |
| `EMAIL_RESEND_COOLDOWN_SEC`   | 30s            | resend cooldown per inbox (was 60s)                                 |
| `emailVerificationWallet`     | 20 / 1h        | player join verification send, per wallet across inboxes (#432)     |
| `organizerEmailEnrollment`    | 20 / 1h        | organizer enrollment: code sends and saves, each per account (#432) |
| `passwordResetRequestIp`      | 50 / 1h        | Forgot Password requests, per IP (#433)                             |
| `passwordResetRequestAccount` | 10 / 1h        | Forgot Password requests, per account/email (#433)                  |
| `passwordResetConfirmIp`      | 150 / 1h       | reset-token submissions, per IP (#433)                              |
| `registerIp`                  | 50 / 1h        | organizer registration, per IP (was 5, inline)                      |
| `registerUsername`            | 10 / 1h        | organizer registration, per username (was 3, inline)                |
| `readinessIp`                 | 60 / 1min      | read-only Testnet readiness probe `/api/readiness`, per IP (#430)   |
| `joinEligibility`             | 60 / 1min      | read-only join eligibility recheck, per tournament (#442)           |
| `tournamentReport`            | 10 / 1min      | owner-only tournament report PDF/.xlsx download, per organizer (#443) |

The limits were raised during Month 2 user testing because testers share
office IPs and retry often, which caused `429 Too Many Requests` responses.
Setting `RATE_LIMIT_DISABLED=true` in the server environment turns off every
Redis-backed limit and the resend cooldown. Use it only for a short time, and
unset it afterwards.

A rate-limited response must be generic and must not reveal whether an account
or email exists. If Redis is down, these endpoints fail closed. The exception is
`readinessIp`: it is read-only and fails open, so an outage of the limiter store
does not hide RPC status.

## 7. Related documents

- [Organizer email migration and enrollment path](./organizer-email-migration.md)
- [Validation task script](./validation-task-script.md)
- [Evidence checklist](./evidence-checklist.md)
