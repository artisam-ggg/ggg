# Deliverable 4 Evidence Index: Email Notices and Reports

Started with #444 and #445 (Week 4 · Days 1–2). #446–#448 complete it. This page
is the D4 entry for the Chapter Lead's verification checklist (SOW §6.2). Items
marked **to capture** need a person with a controlled inbox and are not yet
evidence.

Testnet only. Nothing here is production traction. Redact emails and wallet
addresses before sharing anything outside the team.

## 1. Transactional notices (#444)

One plain-text email per recipient, never a CC or BCC list. Each names the
event and its organizer, gives a short status, and links to the public
tournament page and the transaction receipt. No tokens or private data.

| Confirmed event                      | Players told                                           | Organizer told |
| ------------------------------------ | ------------------------------------------------------ | -------------- |
| `REGISTERED`                         | The player who joined                                  | No             |
| `CANCELLED`                          | Every verified participant: a refund can be claimed    | Yes            |
| `REFUND_CLAIMED`                     | The player who claimed                                 | No             |
| `FINALIZED`                          | Every verified participant; winners get payout wording | Yes            |
| `PRIZE_FUNDED` / `SPONSOR_REFUNDED`  | None                                                   | Yes            |

- **Verified and confirmed only.** The new `Participant.emailVerifiedAt` is
  copied from the join proof when a join is confirmed. It is checked when the
  notice is queued and again just before sending. A recipient who no longer
  qualifies is marked `SKIPPED` (`RECIPIENT_NOT_VERIFIED`).
- **Existing participants.** Rows created before this release have no recorded
  proof, so those players receive no notices.
- **No organizer email per join.** One email for every player would use up the
  shared Gmail sending limit. Organizers see entries on the participant roster.
- **Notices from before launch.** Notices still waiting when the release is
  deployed are marked `SKIPPED` (`QUEUED_BEFORE_LAUNCH`) by a migration.
- **Refund availability.** Notices follow confirmed on-chain events. A refund
  that opens only because the settlement deadline passed has no on-chain event,
  so no email is sent for it. A timed email would be a scheduled reminder, which
  the SOW excludes.
- **Older tournaments** without a public organizer name show "Organizer: not
  provided". The private account username is never used instead.
- Wording for every type: [samples/d4-notice-samples.txt](./samples/d4-notice-samples.txt)
  (synthetic; regenerate with `pnpm --filter web report:samples`).

## 2. Delivery, deduplication, retry and review (#445)

The subscriber sends due notices every 15 seconds in a loop separate from ledger
polling. `pnpm --filter web notices:send` does one manual run.

| Status    | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `PENDING` | Waiting for its first attempt or its next retry (`attempts`, `nextAttemptAt`)              |
| `SENT`    | Gmail accepted it (`EmailDelivery.acceptedAt`). This is not proof that it arrived          |
| `FAILED`  | Terminal. Listed in `/admin/notices` with a fixed error code                               |
| `SKIPPED` | The recipient is no longer verified, or the notice was queued before sending was switched on                             |

- **Receipt** is separate: `EmailDelivery.receivedAt` is set only when an admin
  presses **Mark received** after seeing the email in the inbox.
- **Deduplication.** `(event, recipient)` is unique, and each notice is claimed
  before it is sent, so replays and parallel workers do not send it twice. If a
  worker stops mid-send with no recorded result, the notice becomes `FAILED`
  (`OUTCOME_UNKNOWN`) and is not resent automatically.
- **Known limit.** If the connection to Gmail drops after Gmail has taken the
  message but before it answers, the retry can produce a second copy. Every
  attempt uses the same `Message-ID` so mail clients can collapse the repeat.
- **Bounded retry.** Five attempts, waiting 1, 5, 30 and 120 minutes. An address
  the provider permanently rejects is not retried.
- **Failure review.** `/admin/notices` (admins only) lists failures. An admin can
  mark one reviewed, which records who and when, or send it again for one new
  round of attempts.
- **Ledger isolation.** Sending happens after the ledger transaction commits and
  writes only notice and delivery rows. Bad or missing email settings turn
  sending off with a log line; ledger polling continues.

## 3. Tests

| Claim                                                         | Test                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------- |
| Wording, organizer name, safe link, no private data           | `lifecycle-notice-content.test.ts`                               |
| Unverified participants are never queued                      | `lifecycle-notices.integration.test.ts`, `reconcile.test.ts`     |
| Each notice type goes only to its own recipients              | `lifecycle-notice-sender.integration.test.ts`                    |
| Dedup on replay, repeat runs, parallel workers and crashes    | `lifecycle-notice-sender.integration.test.ts`                    |
| Backoff, retry ceiling, permanent rejection                   | `lifecycle-notice-sender.integration.test.ts`                    |
| Acceptance recorded separately from receipt                   | `lifecycle-notice-sender.integration.test.ts`, `email-delivery.test.ts` |
| A settlement stays intact when every email fails              | `lifecycle-notice-sender.integration.test.ts` (runs the real subscriber `applyEvent`) |
| Failure review, admin-only access                             | `notice-review.integration.test.ts`, admin route and page tests  |
| Email settings or errors never stop the worker                | `apps/subscriber/src/notices.test.ts`                            |

## 4. To capture

- Set the variables in [baseline.md §4](./baseline.md#4-email-provider-and-sender)
  on the Railway **subscriber** service. Every verified participant and organizer
  is emailed for events confirmed from then on.
- Redacted inbox screenshots, one per notice type.
- Press **Mark received** for those emails, then capture the "Accepted by Gmail"
  list showing both times.
- A forced failure (for example, a wrong app password on a test deployment): the
  `/admin/notices` failure next to the settled tournament and its transaction.
