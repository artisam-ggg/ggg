# Deliverable 4 Evidence Index: Email Notices and Reports

Started with #444 and #445 (Week 4 · Days 1–2), reports added with #446 and
#447 (Days 3–4), criteria table and regression added with #448 (Day 5). This page
is the D4 entry for the Chapter Lead's verification checklist (SOW §6.2). Items
marked **to capture** need a person with a controlled inbox and are not yet
evidence.

Testnet only. Nothing here is production traction. Redact emails and wallet
addresses before sharing anything outside the team.

## SOW §4.3 pass criteria → evidence

☑ evidence in repo · ◐ code and tests in repo, manual capture still owed

| # | D4 pass criterion | Status | Evidence |
| - | ----------------- | ------ | -------- |
| 1 | Controlled inboxes receive confirmed registration and lifecycle notices | ☑ | Every notice type in [§6](#6-testnet-captures) was received in testers' Gmail inboxes on the Testnet URL, with separate accepted and received times |
| 2 | Correct recipients, privacy, deduplication, bounded retries, failure review | ☑ | [§1–§3](#1-transactional-notices-444) |
| 3 | Provider acceptance recorded separately from receipt | ☑ | [§2](#2-delivery-deduplication-retry-and-review-445) |
| 4 | Owners download PDF and .xlsx for populated and empty events; others are refused | ☑ | [§4](#4-owner-only-tournament-reports-446) |
| 5 | Same snapshot, records, exact amounts, counts and totals in both formats | ☑ | [§5](#5-report-integrity-447) |
| 6 | Files open with readable pages, usable columns, safe text, pending labels, whole identifiers | ☑ | [§5](#5-report-integrity-447), checked by script; sample PDFs opened in Microsoft Edge and sample workbooks in WPS Spreadsheets ([§6](#6-testnet-captures)) |

Regression results: [evidence-index.md](./evidence-index.md#regression-run-dec-23-2026).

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

## 4. Owner-only tournament reports (#446)

`GET /api/tournaments/[id]/report?format=pdf|xlsx`, linked from the tournament
page for its organizer only. It extends the first report from #443 into a
dated Testnet record an organizer can use for reconciliation.

| Section                  | Contents                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Summary / PDF header     | Testnet snapshot time, record counts and exact confirmed totals, then event and escrow details  |
| Event and escrow details | Name, game, status, visibility, cap, created / finalized / cancelled times; escrow contract, token contract, organizer and referee wallets, payout split, settlement deadline, deploy transaction |
| Participants             | Every confirmed participant: join time, name, wallet, email, email-verified time, contact, join transaction |
| Results                  | Final ranks with player name, wallet, share of the pool and prize                               |
| Payouts                  | Each confirmed payout: rank, wallet, amount, transaction                                        |
| Funding                  | Confirmed sponsorship funding and returns: sponsor wallet, amount, ledger, transaction          |
| Refunds                  | Confirmed refund claims: player name, wallet, amount, ledger, transaction                       |
| Ledger events            | Every confirmed contract event                                                                  |
| Transactions             | Every transaction reference once: deployment, joins, funding, cancel, refunds, finalize         |
| Notices                  | Lifecycle notices and their send status                                                         |

- **Owner only.** The organizer of the tournament gets the file. Anonymous
  requests get 401. Other organizers, players and admins get 403, before any
  participant data is read. Refusals carry no report data, and every response
  is `private, no-store` and `noindex`.
- **Names and emails.** These appear only in this owner-only file, as on the
  organizer roster. Each email shows when it was verified. Participants who
  joined before verification proofs were recorded (#444) show "Not recorded".
- **Every participant.** Participants are read in pages of 500 until the last
  page, so a large event is never cut short. All reads happen in one
  repeatable-read transaction, so every section describes the same moment.
- **Confirmed only.** Joins still waiting for their ledger event are shown as
  a count ("Pending joins (not counted)"). They are not listed as participants
  and are not in any total.
- **File name** carries the snapshot time:
  `ggg-tournament-<id>-testnet-2026-12-23T090000Z.pdf` / `.xlsx`.
- **Reuse.** It is built on `report-kit.ts`, the code shared with the admin
  activity export: embedded Noto fonts with a CJK fallback, a lossless
  `report.json` inside the PDF, and text-only spreadsheet cells.

**Samples** (synthetic; made-up names, emails, wallets and hashes; regenerate
with `pnpm --filter web report:samples`):

| Event                                        | PDF                                                          | Excel                                                          |
| -------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------- |
| Populated: finished, funded, paid out        | [PDF](./samples/d4-tournament-report-populated.pdf) (8 pages) | [.xlsx](./samples/d4-tournament-report-populated.xlsx)         |
| Cancelled: refunds and returned sponsorship  | [PDF](./samples/d4-tournament-report-cancelled.pdf)          | [.xlsx](./samples/d4-tournament-report-cancelled.xlsx)         |
| Empty: deployed, no entries, one join pending | [PDF](./samples/d4-tournament-report-empty.pdf) (2 pages)    | [.xlsx](./samples/d4-tournament-report-empty.xlsx)             |

**Tests**

| Claim                                                                  | Test                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------ |
| Owner gets PDF and .xlsx, for a populated and an empty event (real Postgres) | `tournament-report.integration.test.ts`          |
| Anonymous 401; other organizer, admin 403, in both formats; no data in refusals | `tournament-report.integration.test.ts`, `report/route.test.ts` |
| A player, unknown tournament, bad format, rate limit, internal error  | `report/route.test.ts`                                 |
| 1,005 participants (more than two pages) all present, in order, once  | `tournament-report.integration.test.ts`                |
| Escrow details, funding, refunds, results, payouts, transactions      | `tournament-report.test.ts`, `tournament-report.integration.test.ts` |

## 5. Report integrity (#447)

- **Parity.** The PDF and the .xlsx are rendered from one report object and
  one list of facts (`reportFacts`): snapshot time, record counts and exact
  confirmed totals. The facts open the .xlsx Summary sheet and the PDF header.
  They are also stored as the PDF's keywords, and the PDF's creation date is
  the snapshot time.
- **Exact amounts.** Amounts are computed as whole stroops (bigint) and
  printed with 7 decimals. Each total also shows its stroop count, for
  example `40.0000001 XLM (400000001 stroops)`. The samples include a 1-stroop
  top-up and the 1-stroop dust the 60/30/10 split pays to rank 1. Tests also
  cover the int64 maximum.
- **Identifiers kept whole.** Every spreadsheet cell is text, so a hash with
  leading zeros or only digits is never turned into a number. The PDF wraps a
  long identifier by character without dropping any.
- **Formula injection.** A spreadsheet value that starts with `=`, `+`, `-`,
  `@`, tab, CR or LF (or their full-width forms) gets a leading apostrophe.
  It stays visible text and is never evaluated, even after it is copied out.
  Plain numbers and phone numbers such as `+44 (20) 0000-0002` are left
  as typed. The PDF and its `report.json` keep the original text. The admin
  activity export now uses the same rule.
- **Pending labels.** "Pending (not confirmed)" marks a deployment or a
  settlement deadline the ledger has not confirmed. Pending joins are counted
  separately.
- **Empty report.** It says that no confirmed records exist yet and that every
  total is 0. Each section shows its own empty message.
- **File-open checks.**
  [samples/d4-report-file-checks.txt](./samples/d4-report-file-checks.txt) is
  the output of `apps/web/scripts/check-report-files.py`. The script is
  independent of the renderer: pypdf extracts the PDF's visible text and
  openpyxl opens the workbook. All 3 sample pairs pass: A4 pages, text on every
  page, footers, nine sheets, set column widths, frozen headers, no formulas,
  no numbers, escaped triggers, the same facts in both files, sheet rows equal
  to the stated counts, and every long identifier whole in both files.

| Claim                                                                   | Test                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------- |
| Same snapshot, counts and totals in both formats (3 samples, and a real-DB snapshot) | `tournament-report-integrity.test.ts`, `tournament-report.integration.test.ts` |
| Totals add up: collected + funded = paid + refunded + returned + pool  | `tournament-report-integrity.test.ts`             |
| 1 stroop and int64 maximum stay exact; amount cells are text           | `tournament-report-integrity.test.ts`             |
| Hashes, contract IDs and wallets are text cells, never numbers         | `tournament-report-integrity.test.ts`             |
| Every trigger is escaped; plain numbers and phones are not             | `tournament-report-integrity.test.ts`, `activity-xlsx.test.ts` |
| PDF pages are A4; every data sheet has a header, widths, frozen row    | `tournament-report-integrity.test.ts`, `check-report-files.py` |

## 6. Testnet captures

Files are in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures`.
Testers agreed to share theirs. Recipient addresses are not shown.

**Received notices (Dec 24, 2026).** Two tournaments on the Testnet URL sent these
to testers' Gmail inboxes:

| Notice | Recipient | File in `from-testers` |
| ------ | --------- | ---------------------- |
| Registration confirmed | Player | [`d4-notice-registration-player.png`](https://drive.google.com/file/d/1IB2NsVU9hFNOlv95vT2EcG441_Fj-eS6/view) |
| Results confirmed | Winner | [`d4-notice-results-winner.png`](https://drive.google.com/file/d/1MWXrcRWJwVm6ePiVGH4255oiMmCZDWif/view) |
| Results confirmed | Organizer | [`d4-notice-results-organizer.png`](https://drive.google.com/file/d/1jgI16PoKp-MN8JvlDXc9-TGDp0ffX1ec/view) |
| Tournament cancelled | Player | [`d4-notice-cancelled-player.png`](https://drive.google.com/file/d/1R1ayzViZvtrwg04FOyRrzQzPmX02pXuw/view) |
| Tournament cancelled | Organizer | [`d4-notice-cancelled-organizer.png`](https://drive.google.com/file/d/1nYIYPqYskxTIbWZiNSNDiCuyJ0NIDd0L/view) |
| Refund confirmed | Player | [`d4-notice-refund-player.png`](https://drive.google.com/file/d/1F-O9uvWilfUP15MPdoIkNbLlBqV4ONi2/view) |
| Sponsorship confirmed | Organizer | [`d4-notice-sponsorship-confirmed.png`](https://drive.google.com/file/d/1kPD03u72fDw0qcMqIWn2GteZsEfe6-1C/view) |
| Sponsorship returned | Organizer | [`d4-notice-sponsorship-returned.png`](https://drive.google.com/file/d/1DAnqCmleH2W7xHc82ElaKI-P4ULDrEpv/view) |

**Accepted and received times.** `/admin/notices` on the Testnet URL shows both for these
eight notices: [`admin-run/d4-admin-notices-accepted-received-1.png`](https://drive.google.com/file/d/1PkYAcbxSBldyeQ1ddFGsk6GTrrSXjGJn/view) and [`admin-run/d4-admin-notices-accepted-received-2.png`](https://drive.google.com/file/d/11yS1eoNMMXuLw6FXtHO2faznnY39wJZk/view) (Dec 26).

- "Received" was recorded on Dec 26, by matching each notice to its inbox screenshot. It is the
  time of that record, not the time the email arrived.
- Notices without an inbox screenshot were left unmarked.
- At capture, all 61 notices sent had been accepted on the first attempt. None were failed or
  waiting. 126 older notices, queued before sending was turned on, were skipped.
- Recipient addresses are covered. The page was widened to show every column.

**Reports**

| Capture | Files |
| ------- | ----- |
| First page of the three sample PDFs (populated, cancelled, empty), opened in Microsoft Edge | `sample-reports/d4-sample-*-pdf-page-1.png`: [cancelled pdf page 1](https://drive.google.com/file/d/1xXAJkdtELu0uw6oYUlzm8YJZ1OhaNoko/view) · [empty pdf page 1](https://drive.google.com/file/d/1Y4htdkyzspBZk07up51JLAX9T3ZGC92w/view) · [populated pdf page 1](https://drive.google.com/file/d/1O9WO3oSDHuJQe0OY2ScY2yh5Xafe8e56/view) |
| Summary and Participants sheets of the three sample workbooks, opened in WPS Spreadsheets (not Excel). Formula-like names show as text | `sample-reports/d4-sample-*-xlsx-*-wps.png`: [cancelled xlsx participants wps](https://drive.google.com/file/d/15x9rjekm26oAATG9r6rh4Cc9_T78mk9k/view) · [cancelled xlsx summary wps](https://drive.google.com/file/d/1SoDnoQTGDysSy0a80KLWzRVYfS3F7gAm/view) · [empty xlsx participants wps](https://drive.google.com/file/d/1rPeirV6BOpceiRGAOj3FlSZx0N3sJC3n/view) · [empty xlsx summary wps](https://drive.google.com/file/d/14dmLOnF1NoovFTzQv0EunUH59DHT2NT1/view) · [populated xlsx participants wps](https://drive.google.com/file/d/1Mu3_B1v6zlKNAF641suNqcVv-JJL7Tqq/view) · [populated xlsx summary wps](https://drive.google.com/file/d/1wkf_79EfP3lxoFItEPjOznZTipE1ji3q/view) |
| Reports that a tester downloaded as the owner, opened: PDF summary, Excel summary, Excel summary of an empty event | `from-testers/d4-report-*`: [excel empty](https://drive.google.com/file/d/1mLUethBzix7yXv3E0gwjEBXfyZ3DXSbR/view) · [excel summary](https://drive.google.com/file/d/1W8puuquMtD3dAKFZRxoP9UayRKtpgvGw/view) · [pdf summary](https://drive.google.com/file/d/1jF3vcSt-WqqF31hMCuZpxCSETiTBNPi1/view) |
| Signed-out request refused | [`d4-report-signed-out-refusal-desktop.png`](https://drive.google.com/file/d/1RDzi6619NmAvTv-gzMaV-toZgMOhLaKa/view) |
| Another organizer refused, HTTP 403 for PDF and Excel (Dec 26). The line marked "Capture note" was added to the page by the capture script | `guided-run-2/d4-report-refused-other-organizer-*`: [pdf](https://drive.google.com/file/d/1yT9579RGpcRm1wXNfy36K7LuTB5C-UHQ/view) · [xlsx](https://drive.google.com/file/d/1usbsHZOpQTeuDThn-YYyCD2X5txOkGdX/view) |

**Tester recordings, Week 4.** Two testers followed the Week 4 guide, on notices and reports.

| Tester | Date | Recording |
| ------ | ---- | --------- |
| T5 | Dec 24 | [video](https://drive.google.com/file/d/1ZdR2ANCSq8HUha49f3q52qZ4ty2GCleA/view) |
| T6 | Dec 24 | [14 videos](https://www.loom.com/share/folder/641732d311804216a77780aec7b41765) |

The recordings are unedited and show the testers' own screens, including email addresses. All six testers
agreed to share them. Feedback: [validation-results.md](./validation-results.md#tester-sessions).

**To capture**

- A forced failure (for example, a wrong app password on a test deployment): the
  `/admin/notices` failure next to the settled tournament and its transaction.
