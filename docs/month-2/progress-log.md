# Month 2 Sprint Progress Log

Daily standup and progress-report record for the Month 2 Instawards sprint
(Testnet only; nothing here is production traction). One entry per working day,
newest last. Each entry lists what was done, what is next, and blockers, with
the issue, branch and commit references a reviewer can follow.

Calendar: [baseline.md §1a](./baseline.md#1a-sprint-calendar) · Evidence:
[evidence-checklist.md](./evidence-checklist.md)

## Status board

| Week · Day | Date (2026) | Issue | Title                                                         | Status    | Branch                              |
| ---------- | ----------- | ----- | ------------------------------------------------------------- | --------- | ----------------------------------- |
| W1 · D1    | Wed Dec 2   | #429  | Release baseline, email provider/sender, validation script    | ☑ Closed  | `429-m2-baseline-email-delivery`    |
| W1 · D2    | Thu Dec 3   | #430  | Read-only Testnet readiness check in Join/Create guidance     | ☑ Closed  | `430-testnet-readiness-check`       |
| W1 · D3    | Fri Dec 4   | #431  | Player email verification bound to email, tournament, wallet  | ☑ Closed  | `431-join-email-wallet-binding`     |
| W1 · D4    | Sat Dec 5   | #432  | Verification resend/abuse controls, organizer-email enrollment | ☑ Closed  | `432-verification-abuse-organizer-email` |
| W1 · D5    | Sun Dec 6   | #433  | Forgot Password + reset with session revocation; D1 evidence  | ☑ Closed  | `433-password-reset-d1-evidence`    |
| W2 · D1    | Mon Dec 7   | #434  | Owner-only dashboard search and combined filters              | ☑ Closed  | `434-organizer-dashboard-search-filters` |
| W2 · D2    | Tue Dec 8   | #435  | Dashboard sorting, pagination, reset, empty/error states, authz tests | ☑ Closed  | `435-dashboard-sort-pagination-auth` |
| W2 · D3    | Wed Dec 9   | #436  | Standard 60/30/10 payout preset alongside Winner takes all and Custom | ☑ Closed  | `436-438-payout-review-lifecycle-notices` |
| W2 · D4    | Wed Dec 9   | #437  | Ordered pre-signing payout review from the SDK payout vector  | ☑ Closed  | `436-438-payout-review-lifecycle-notices` |
| W2 · D5    | Wed Dec 9   | #438  | Lifecycle-notice queue, Testnet references, D2 evidence       | ☑ Closed  | `436-438-payout-review-lifecycle-notices` |
| W3 · D1    | Mon Dec 14  | #439  | Listed/Unlisted choice at creation and organizer public name  | ☑ Closed  | `439-listed-unlisted-public-name`   |
| W3 · D2    | Tue Dec 15  | #440  | Public directory API: allowlisted fields, eligibility rules   | ☑ Closed  | `440-441-public-directory`          |
| W3 · D3    | Tue Dec 15  | #441  | Public directory page: search, filters, sorting, reset, states | ☑ Closed  | `440-441-public-directory`          |
| W3 · D4    | Wed Dec 16  | #442  | Join-time eligibility recheck; browse-to-join states          | ☑ Closed  | `442-443-join-recheck-reports`      |
| W3 · D5    | Wed Dec 16  | #443  | First lifecycle notice sends, PDF/.xlsx samples, D3 evidence  | ☑ Closed  | `442-443-join-recheck-reports`      |
| W4 · D1    | Mon Dec 21  | #444  | Transactional notices for registration, lifecycle, refunds, results | ☑ Closed  | `444-445-email-notices-delivery`    |
| W4 · D2    | Mon Dec 21  | #445  | Notice send-status, dedup, bounded retry, failure review      | ☑ Closed  | `444-445-email-notices-delivery`    |
| W4 · D3    | Tue Dec 22  | #446  | Owner-only per-tournament PDF and Excel (.xlsx) exports       | ☑ Closed  | `446-447-tournament-reports`        |
| W4 · D4    | Tue Dec 22  | #447  | Report integrity: parity, precision, identifiers, formula-injection safety | ☑ Closed  | `446-447-tournament-reports`        |
| W4 · D5    | Wed Dec 23  | #448  | Validation, accessibility and regression pass, evidence close-out | ◐ Sessions pending | `448-validation-a11y-evidence` |

## Week 1 — Deliverable 1: Onboarding and account access

### W1 · D1 — #429 Release baseline, email delivery log, rate limits

**Done**

- `EmailDelivery` model + migration `20261202000000_email_delivery`: provider
  acceptance (`acceptedAt`) stored separately from observed receipt (`receivedAt`).
- Verification email routed through `deliverEmail()`.
- Email/recovery rate limits centralised in `rate-limit-policies.ts`.
- Baseline, Testnet config, provider decision, sprint calendar, organizer
  email migration path, validation task script and evidence checklist committed
  under `docs/month-2/`.
- Commit `83e551d` on `429-m2-baseline-email-delivery`; merged to `develop` via PR #449.

**Carry-over (needs people, not code)**

- Chapter Lead decision rows in [baseline.md §1](./baseline.md) still pending.
- Push the `m2-baseline` tag; send a test email to a controlled inbox and record
  the `ACCEPTED` → `receivedAt` delivery row.

### W1 · D2 — #430 Read-only Testnet readiness check

**Done**

- `TestnetReadinessPanel` in Join (`JoinCard`) and Create
  (`CreateTournamentForm`) guidance: wallet address, network, Testnet XLM
  balance and RPC availability, each ok / failure with recovery guidance.
- Strictly read-only: wallet reads use only `isConnected`, `isAllowed`,
  `getAddress`, `getNetwork` (`lib/wallet-readiness.ts`); never
  `requestAccess`, signing, funding or transaction preparation.
- `GET /api/readiness` probes RPC `getHealth` and the Horizon native balance
  with a 4s timeout; rate-limited per IP (`readinessIp`, 60/min).
- Recovery guidance for disconnected wallet, wrong network, low/unfunded
  Testnet XLM (Friendbot link; GGG never funds) and RPC failure/timeout.
- Mobile: single-column list, 44px Re-check target. Keyboard: Re-check is a
  native button with visible focus; summary is announced via `aria-live`;
  states are text, not colour only. Re-checks when the tab regains focus
  (returning from Varial).
- Copy review: role, lifecycle, fee and refund guidance (`Guidelines`,
  `WalletActionNotice`) unchanged from baseline; refund paths untouched.
- Tests: 54 new tests (`testnet-readiness`, `wallet-readiness`, readiness
  probes, `/api/readiness` route, panel component incl. keyboard re-check and
  "never signs" assertions). Tournament component suite: 261/261.
- PR #451 (into `develop`).

**Evidence still to capture**

- Readiness-matrix screenshots (mobile + desktop) and a keyboard walkthrough on
  the Testnet URL.

**Blockers:** none.

### W1 · D3 — #431 Player email verification bound to email, tournament and wallet

**Done**

- Join verification is bound to **(email, tournament, wallet)**: a join
  challenge now requires `playerAddress`; context is
  `join:{tournamentId}:{walletAddress}`. Codes and tokens stay hashed only.
- Single use with atomic consumption: `buildJoin` pre-checks the proof (so a bad
  proof never reaches the escrow SDK), then re-checks and consumes it
  (`consumedAt`) in the same transaction that records the verified
  `JoinSubmission`. Submit still rejects any join without that record or signed
  by a different wallet.
- Join modal re-ordered: Details → Connect wallet (address only, no signing) →
  Verify email for that wallet → Approve entry → Confirmation. States covered:
  request code, enter code, verified, expired, wallet-changed mismatch →
  re-verify, consumed-after-failed-sign → re-verify.
- Players stay account-free; verification grants no wallet authority. Refund
  flow untouched (refund route tests unchanged and passing).
- Copy updated: player guide, join hint, progress modal, `docs/email-verification.md`,
  `docs/freighter-mobile.md` QA steps.
- Tests: new gate tests (valid / expired / reused / mismatched email, wallet,
  tournament / concurrent consume / unverified or wrong-wallet submit), wallet
  binding in the modal and card, re-verify after wallet change and after a
  consumed proof. Full web suite: 1259 passed; 1 pre-existing failure
  (`prisma/seed.test.ts` needs a live database).

- PR #452 (stacked on #451; retarget to `develop` after #451 merges).

**Deploy note**

- Proofs issued before this release without a wallet (`join:{tournamentId}`) are
  no longer accepted. Anyone mid-join at deploy time must verify again.

**Evidence still to capture**

- A real inbox receiving the verification email (redacted sample) and a short
  verify → sign demo on the Testnet URL.

**Blockers:** none.

### W1 · D4 — #432 Verification resend/abuse controls and organizer-email enrollment

Worked Thu Dec 3, ahead of the scheduled Sat Dec 5.

**Done**

- Layered send throttling, all failing closed: per IP, per Gmail inbox
  (dot/+ aliases share a key), new **per wallet** for player joins
  (`emailVerificationWallet`, 5/h, across inboxes), **per account** for
  organizer enrollment (`organizerEmailEnrollment`), plus the 60s resend
  cooldown. Redis keys hold hashes only, never emails or wallets.
- Every throttled request returns one generic `429` message that doesn't say
  which limit was hit or whether an account, email or wallet exists. The
  existing 5-attempt cap per code is unchanged.
- The resend button counts down after each send, and now also after a throttled
  `429`.
- New organizers: signup already required a verified Gmail (no change).
- Existing organizers: a dismissible dashboard prompt and an `/account` page to
  add or change a verified Gmail. Codes are bound to
  `organizer-enrollment:{userId}` from the session. `PUT /api/auth/me/email`
  consumes the proof and sets `email` + `emailVerifiedAt` in one transaction.
  No backfill. Enrollment never blocks sign-in or wallet actions.
- Email change needs a fresh proof for the new address. An address on another
  account gets a generic `409 EMAIL_UNAVAILABLE`, and nothing changes.
- Docs: [organizer-email-migration.md](./organizer-email-migration.md)
  implementation section; [baseline.md §6](./baseline.md) limits table.
- Tests: throttle tests (wallet, account, generic message across all limits),
  enrollment binding, `/api/auth/me/email` route, service, Postgres integration
  test for legacy rows, settings/prompt/nav components, `/account` protection,
  countdown on 429. Full web suite: 1289 passed; 1 pre-existing failure
  (`prisma/seed.test.ts` needs a live database).
- Branched from `staging`; PR into `staging`.

**Evidence still to capture**

- Enrollment screenshots (prompt, `/account` before/after, change email) and the
  unenrolled-organizer count before and after, on the Testnet URL.

**Known limit**

- Email uniqueness is exact-address. Gmail aliases of one inbox could be put on
  two accounts. Raise it if needed before #433 sends resets.

**Blockers:** none.

### W1 · D5 — #433 Forgot Password, password reset with session revocation; D1 evidence

Worked Fri Dec 4, ahead of the scheduled Sun Dec 6.

**Done**

- `/forgot-password` (linked from `/login`) takes a username or email.
  `POST /api/auth/password-reset/request` always returns one message; the
  lookup, token write and email run after the response (`after()`), so neither
  body nor timing shows whether an account matched.
- Links go only to a verified organizer email (`emailVerifiedAt` set). New
  `PasswordResetToken` table (migration `20261204000000_password_reset_tokens`):
  SHA-256 hash only, 30-minute expiry, single use (`usedAt`), and a new request
  replaces earlier links. The raw token is only in the link's `#fragment`, and
  `/reset-password` strips it from the address bar.
- Reset enforces the existing `passwordSchema`, consumes the token and writes
  the new hash in one transaction, and revokes every session before the write
  (a Redis failure aborts with the password unchanged) and again after it.
- Limits from baseline §6: `passwordResetRequestIp` (generic `429`),
  `passwordResetRequestAccount` (silent, so it can't probe accounts),
  `passwordResetConfirmIp`. All fail closed.
- D1 evidence package: [d1-evidence.md](./d1-evidence.md) maps every SOW §4.3
  D1 criterion to tests/docs, with the reset matrix and the "verification is not
  wallet authority" statement. Checklist and migration doc updated.
- Tests: validation, service, both routes, both pages, login link, plus a
  Postgres/Redis integration test (two live sessions invalid after reset, token
  reuse/expiry, link replacement, unverified email, 3/h account limit), and the
  reset email template. Full web suite: 1337 passed; 1 pre-existing failure
  (`prisma/seed.test.ts` needs a live database). `JoinCard.mobile.test.tsx`
  timed out twice in one full run under load; it passes 7/7 alone, with and
  without this change. The integration test runs in CI; not run locally
  (Docker down).
- Branched from `staging`; PR #456 into `staging`.

**Evidence still to capture**

- Redacted reset email from a controlled inbox, and a two-browser recording
  (reset in one, the other signed out) on the Testnet URL.
- All D1 manual captures listed in [d1-evidence.md](./d1-evidence.md).

**Deploy note**

- Run `prisma migrate deploy` for `PasswordResetToken` before the new routes go live.

**Known limit**

- Email uniqueness is still exact-address (see D4). A reset by email looks up
  the exact address; a Gmail alias of a stored address gets the generic
  response and no email. Username lookup is unaffected.

**Blockers:** none.

## Week 2 — Deliverable 2: Organizer dashboard and payout review

### W2 · D1 — #434 Owner-only dashboard search and combined filters

Worked Mon Dec 7, as scheduled.

**Done**

- Search on `/tournaments` matches tournament name or game (contains,
  case-insensitive) or an exact tournament ID.
- Combined filters: status, game (a list of the organizer's own games, from
  `listOrganizerGames`), asset, settlement-deadline date range, confirmed-prize
  range, and the existing entry-fee range. Every filter is kept on "Load more".
- Deadline dates are inclusive calendar days in the displayed timezone. The form
  sends `tz` (browser zone, or the zone in the URL) and the server converts each
  day to UTC (`src/lib/time-zone.ts`): `gte` local midnight, `lt` next local
  midnight. Handles +8, −5, +5:30 and DST days.
- Confirmed prize = the latest confirmed pool shown on the card: confirmed
  entries + confirmed sponsorship − confirmed payouts/refunds/sponsor returns. It
  is computed from ledger events, so a prize range is applied after the
  owner-scoped query and that filtered list is paged in the service.
- Prize range without a currency → `400` "Choose a currency to filter by
  confirmed prize". Entry-fee range also needs a currency (SOW §4.2), except the
  free-entry range (max 0), which is the same in every asset.
- One shared Zod schema (`listQuerySchema`) validates the page and
  `GET /api/tournaments`; unknown timezones are rejected. Both services always
  add `organizerId = session user`.
- Scope change, stated: the old "Created date (UTC)" range (`dateFrom`/`dateTo`)
  is replaced by the settlement-deadline range the SOW specifies.

**Tests / evidence**

- Unit: timezone conversion (14), schema boundaries incl. prize-without-asset,
  service where-clause and exact prize bounds (min/max included, ±1 stroop
  excluded, sponsorship counted), filtered pagination, route 400s, page fields
  and pagination links. Full web suite: 1379 passed, 1 pre-existing failure
  (`prisma/seed.test.ts` needs a live database).
- Integration (real Postgres, `organizer-dashboard.integration.test.ts`): two
  organizers with the same names/games/pools; every combined filter returns
  only the caller's rows; another organizer's ID finds nothing; Manila vs UTC
  day boundaries; exact prize bounds. 5/5 passed locally. With the
  `organizerId` scope removed, 4/5 fail.

- Branched from `staging`; PR #457 into `staging`.

**Evidence still to capture**

- Owner fixture screenshots of the filtered dashboard on the Testnet URL.

**Blockers:** none.

**Local note:** another project's Postgres container (`conduit-db`) holds port
5432, so the GGG compose Postgres cannot bind it. The integration run used a
throwaway container on 55432.

### W2 · D2 — #435 Dashboard sorting, pagination, reset, empty/error states and authorization tests

Worked Tue Dec 8, as scheduled.

**Done**

- Sort orders on `/tournaments` and `GET /api/tournaments` (`sort`): newest /
  oldest created, settlement deadline soonest / latest, confirmed prize highest
  / lowest, status in lifecycle order (Draft → Active → Finished → Cancelled)
  and reverse. Default: newest first.
- Stable tiebreaker: ties fall back to newest first, then tournament ID, so each
  row has one fixed position and cursor pages never repeat or skip a row.
  Created and status sorts page in Postgres (`orderBy` ends in `id`). Deadline
  (nullable) and prize (derived from ledger events) sort and page in the
  service over the owner-scoped rows, like the #434 prize filter.
- A tournament without a settlement deadline (draft) sorts last in both
  deadline directions. Prize sorting groups by currency (USDC, then XLM) and
  never compares amounts across currencies (SOW §4.2).
- Page size (10 / 20 / 50) is a form control. Sort, page size, timezone and
  every filter are in the URL and kept on "Next page" and "First page".
  Applying new filters or a new sort starts again from page 1.
- Cursor check: the cursor must be a row of the caller's current filtered
  result. Otherwise the page reports "This page is out of date" with a link
  back to page 1, and the API answers `400`. Another organizer's tournament ID
  gets exactly the same answer as an unknown ID, so it reveals nothing.
- Reset controls: "Clear filters" drops filters but keeps sort, page size and
  timezone. "Reset to defaults" (`/tournaments`) restores everything.
- States, each with recovery links: no tournaments yet (create), no matches
  (clear filters, sort kept), invalid query (message + clear / reset; the bad
  value is dropped from the recovery link), out-of-date page (first page), and
  load failure (Try again with the same URL, Reset to defaults; the filter form
  stays usable). The API returns a JSON `500 INTERNAL_ERROR` on a load failure.
- Label change, stated: "Load more" is now "Next page", since the link
  replaces the list with the next page rather than appending to it.

**Tests / evidence**

- Unit: schema (8 sorts, defaults for empty form values, unknown sort and
  oversized cursor rejected), service (DB `orderBy` per sort, in-memory deadline
  / prize / status order, nulls last, currency grouping, page walks across ties,
  stale cursor without listing), API (cursor checked against the caller's rows,
  foreign cursor 400, unknown sort 400, JSON 500).
- Component (`page.test.tsx`, 22): sort and page-size controls, URL state on
  Next / First page, featured card only on page 1, Clear filters vs Reset to
  defaults, and the empty, invalid, out-of-date and load-failure states.
- Authorization through the real `requireUser` guard (only the session lookup
  stubbed): anonymous and revoked sessions get `401` from `GET /api/tournaments`
  and `/organizer-participants` and are redirected to `/login` from
  `/tournaments` and `/tournaments/new` before any data loads. Another organizer
  gets `403` on `/organizer-participants` (contacts never read), `404` for a
  missing tournament, only their own rows for every sort, and an `organizerId`
  in the query string is ignored. 15 tests.
- Integration (real Postgres, `organizer-dashboard.integration.test.ts`, 40):
  each sort's order on owner fixtures; every sort walked one row per page,
  equal to the full list, owner rows only; filters kept on every page; a
  three-way full tie ordered by ID on every sort; another organizer's ID refused
  as a cursor on every sort. Full integration suite 88/88.
- Mutation check: removing the owner scope fails 38/40, removing the cursor
  check fails 5, removing the DB or the in-memory ID tiebreaker fails 4 each.
- Full web suite: 1430 passed, 1 pre-existing failure (`prisma/seed.test.ts`
  needs a live database).
- Branched from `staging`; PR into `staging`. Public mirror: PR into
  `artisam-ggg/ggg` `develop`.

**Evidence still to capture**

- Dashboard screenshots or a recording on the Testnet URL: each sort, Next /
  First page, Clear filters, Reset to defaults, and the empty and error states.

**Blockers:** none.

### W2 · D3–D5 — #436, #437, #438 (all delivered Wed Dec 9, ahead of the Thu/Fri schedule)

Branch `436-438-payout-review-lifecycle-notices` from `staging`, one commit per
issue. PR into `staging`; public mirror PR into `artisam-ggg/ggg` `develop`.

**#436 — Standard 60/30/10 preset**

- Preset row: Winner takes all, **Standard 60/30/10**, Top 3 / 4 / 8,
  **Custom**. The selected preset is marked and named ("Selected payout: …").
- Standard is a fixed `[6000, 3000, 1000]` vector in every calculation mode,
  held as Custom values: validation, draft creation, API, SDK and ABI unchanged.
- The selected preset is derived from the BPS vector, so draft restore and
  Clear Draft needed no new stored field.
- Tests: 8 new; the 58 existing form tests pass unchanged (68/68 with #437).

**#437 — Ordered pre-signing payout review**

- SDK: `calculatePayoutAmounts` / `buildPayoutReview` with the same integer
  steps as the contract's `payout_amounts` (dust to rank 1, bigint only).
- Shared fixture `contracts/escrow/test-fixtures/payout-parity.txt` (66 cases)
  asserted by a new Rust test, the SDK tests and the web review tests.
- `PayoutReview` in **Review and deploy**, above the signing button: rank,
  share, BPS, exact 7-decimal amounts at deployment and when full, and the
  exact `distribution_bps` vector being signed.
- Matches confirmed Testnet settlement `90993d06…f2df`: `[6000, 3000, 1000]`
  on a 3 XLM pool paid `[18000000, 9000000, 3000000]` stroops.
- No contract code, ABI, signing or escrow-authority change.

**#438 — Lifecycle notices, Testnet references, D2 evidence**

- `LifecycleNotice` model + migration `20261209000000_lifecycle_notices`:
  PENDING jobs unique on (confirmed contract event, recipient); email delivery
  is linked later and never gates ledger confirmation.
- Created only in the subscriber's `applyEvent` transaction, after the
  confirmed `ContractEvent` is stored. Optimistic states never queue notices.
- Testnet references and the D2 evidence index:
  [d2-evidence.md](./d2-evidence.md).

**Tests / evidence**

- Contract 88/88 · SDK 131/131 · subscriber 36/36 · web integration (real
  Postgres 17) 92/92 · web unit 1512 passed, 1 pre-existing failure
  (`prisma/seed.test.ts` needs a seeded live database).

**Evidence still to capture**

- On the Testnet URL: screenshots of each preset and the payout review; one
  deployment per payout mode from the new review screen; dashboard walk-through.
- Run the [user testing guide](./user-testing-guide-w1-w2.docx) with testers and
  collect the feedback answers.

**Blockers:** none.

## Week 3 — Deliverable 3: Public tournament discovery

### W3 · D1 — #439 Listed/Unlisted choice at creation and organizer public name

Worked Mon Dec 14, as scheduled.

**Done**

- Schema: enum `TournamentVisibility { LISTED, UNLISTED }`, a
  `Tournament.visibility` column (default `UNLISTED`) and a nullable
  `Tournament.organizerPublicName`. Migration
  `20261214000000_tournament_visibility`: every existing tournament becomes
  `UNLISTED`, so nothing is discoverable unless its organizer opted in.
- Reversible: `down.sql` in the same folder drops both columns and the enum.
  Prisma never runs it automatically. To roll back, run it with
  `prisma db execute --file` and then
  `prisma migrate resolve --rolled-back 20261214000000_tournament_visibility`.
- Public organizer name: kept per tournament and fixed at creation, like the
  other tournament terms. It is separate from the account username and email,
  which stay private. Required for Listed tournaments and optional for Unlisted
  ones. 2–50 characters, trimmed. Emails, links, phone-like digit runs and
  profanity are rejected, so it cannot carry private contact details.
- `createTournamentSchema` takes `visibility` (default `UNLISTED`) and
  `organizerPublicName`. A blank name means no name. The API and the form use
  the same schema.
- Create form: a **Public discovery** radio group (Unlisted is preselected) with
  this copy: listing is a limited discovery feature, not a privacy setting.
  Unlisted tournaments still open for anyone with the direct link, and
  contract, entries and payouts are public on Stellar either way. The
  public-name field shows an inline, accessible error. The choice is saved in
  the browser draft, and older drafts restore as Unlisted. The pre-deployment
  preview shows Discovery and Hosted by.
- Public tournament page: shows "Hosted by …" when a public name is set. The
  organizer also sees a Listed / Unlisted chip there. Visibility never gates
  `/tournaments/[id]`: Unlisted tournaments open by direct link for anyone.
  `getTournamentDetail` returns the public name and never the username or email.
- No contract, ABI, signing, escrow or refund change. No tournament editing.
  Discovery browsing and filtering are #440–#443.

**Tests / evidence**

- 27 new tests. Schema: default Unlisted, Listed requires a name, trimming, and
  rejection of email, link, phone, length and profanity. Form: default,
  privacy copy, the native required check plus the inline schema error, the
  submitted payload, and draft restore/clear. Page: anonymous direct-link access
  to an Unlisted tournament, Hosted by, and the organizer-only chip.
- Integration (Postgres 17 and Redis on throwaway containers): the migration
  runs down then up inside a rolled-back transaction (columns and enum removed,
  rows kept, old row restored as `UNLISTED`/`NULL`). `POST /api/tournaments`
  persists both choices, rejects Listed without a name and stores nothing, and
  an Unlisted detail is served by ID without the organizer's username.
  `prisma migrate diff` shows no Tournament drift after `migrate deploy`.
- Web unit 1534/1534 (seeded DB) · web integration 98/98 · `tsc`, ESLint and
  Prettier clean.
- Branched from `staging`; PR #465 into `staging` (commit `dc6dc8f`). Public
  mirror: artisam #15 into `develop`, carrying only this commit (the #464
  rate-limit hotfix is not mirrored).

**Evidence still to capture**

- Screenshots of the creation form (Unlisted default, Listed with a public
  name, missing-name error) and of an Unlisted tournament opened by direct link
  in a private window, on the Testnet URL.

**Blockers:** none.

### W3 · D2–D3 — #440, #441 (both delivered Tue Dec 15; #441 a day ahead of its Wed slot)

Worked together on one branch from `staging`, one commit per issue. Design and
plan: [spec](../superpowers/specs/2026-12-15-public-tournament-directory-design.md),
[plan](../superpowers/plans/2026-12-15-public-tournament-directory.md).

**#440 — Public tournament directory API** (commit `a316641`)

- `GET /api/tournaments/public`: anonymous and read-only. Rate-limited per
  hashed IP (`publicDirectoryIp`, 120 a minute); a rate-limit store outage does
  not hide the directory. Other methods return 405.
- Eligibility is fixed in the database query and no query parameter can relax
  it: Listed, active, confirmed deployment (`contractId` and
  `deadlineConfirmedAt` set), settlement deadline still in the future, and a
  public host name. Full tournaments (confirmed participants at the cap) are
  dropped. Unknown parameters such as `status=CANCELLED` or
  `visibility=UNLISTED` are ignored.
- Fields: `id` (for the link), `name`, `gameTitle`, `organizerPublicName`,
  `asset`, `entryFee`, `prizePool` (latest confirmed pool, including confirmed
  sponsorship), `settlementDeadline` (ISO 8601, UTC), `participantCount`,
  `maxParticipants`. The query selects only these columns, and the serializer
  copies each field by name, so contact and account fields are never read.
- Query: search (name, game or organizer public name), game, organizer,
  currency, deadline dates as whole days in a timezone, prize and fee ranges
  (currency required, both ends included; free entry works in any currency),
  ten sorts with fixed tiebreakers, numbered pages of 10/20/50. The response
  also lists the games and organizers of all open listed tournaments, for the
  filter menus.
- The dashboard's confirmed-pool formula moved into `confirmedLedgerTotals()`,
  so both lists compute the pool the same way.
- Sample public response and tests: [d3-evidence.md §1](./d3-evidence.md#1-public-directory-api-440).

**#441 — Public directory page** (commit `2983d4e`)

- `/discover`: anonymous, server-rendered GET form, so it works without
  JavaScript and every result page has a shareable URL. Testnet-only note; no
  account or wallet needed to browse.
- Search, then filters for game, organizer, currency, free entry only, entry
  fee and prize pool ranges, and settlement-deadline dates in the viewer's
  timezone. Ten sorts, 10/20/50 per page, Previous/Next with "Page X of Y".
  Clear filters keeps sort, page size and timezone; Reset to defaults clears
  everything.
- States: filters that can't be applied (with the reason), load failure with
  Try again, no matches vs no open tournaments, and a page past the end.
- Cards: tournament name (the link), game, "Hosted by" public name, entry fee
  or Free entry, confirmed prize pool, players / cap, and the settlement
  deadline in the chosen timezone with the zone named. Labelled native
  controls, 44px targets, visible focus, single column on phones.
- The home page links to Browse Tournaments. A tournament page's Back button
  now goes to `/discover` for everyone except that tournament's organizer, who
  still returns to the dashboard; it used to send signed-out visitors to the
  login screen.

**Tests / evidence**

- 78 new tests and 1 changed (the Back-button target): schema (defaults,
  currency rules, free entry, bounds, ignored parameters), service (eligibility
  query, never-selected fields, full dropped, allowlisted keys, every filter
  and boundary, all sorts and tiebreakers, pages past the end, facets), route
  (anonymous, 400, 429 with hashed IP, store outage, 500, 405), card, page
  (every control labelled, states, paging links) and navigation.
- Postgres integration: one eligible tournament beside one each of Unlisted,
  draft, pending deploy, unconfirmed deadline, full, expired, finished and
  cancelled; only the eligible one returns, through the service and through
  `GET` with widening parameters. A response-shape test proves no participant
  email or contact number, organizer username or email, wallet address or
  contract ID is present. Checked by mutation: removing the Listed rule fails
  3 of these tests.
- Web unit 1601/1601 (seeded DB) · web integration 109/109 (Postgres 17 and
  Redis on throwaway containers) · `tsc`, ESLint and Prettier clean.
- Branched from `staging`; PR #466 into `staging` (commits `a316641`,
  `2983d4e`). Public mirror: artisam #16 into `develop`, carrying only these
  commits (the #464 rate-limit hotfix is still not mirrored). Issues #440 and
  #441 closed.

**Evidence still to capture**

- On the Testnet URL: `/discover` screenshots (results, filters applied, free
  entry, empty, invalid filter, page 2) at phone and desktop widths, and a
  keyboard walkthrough.

**Blockers:** none.

### W3 · D4–D5 — #442, #443 (both delivered Wed Dec 16, ahead of the Thu/Fri schedule)

Worked together on one branch from `staging`, one commit per issue.

**#442 — Join-time eligibility recheck** (commit `c8edb8f`)

- New `join-eligibility` rule: active, deployed, settlement deadline in the
  future, confirmed participants below the cap. It mirrors the escrow
  contract's own join checks, so a stale listing fails before the player signs
  rather than on-chain. Unlisted tournaments stay joinable by direct link.
- Rechecked at three points: a read-only `GET /api/tournaments/[id]/join/eligibility`
  when the player presses Join (`joinEligibility`, 60 a minute per
  tournament); `POST /join` before the email proof is used and again under the
  join lock; `POST /submit` before a signed join's first broadcast (a join
  already broadcast is still reconciled). Refusals are `409 JOIN_INELIGIBLE`.
- Join card: new "Registration closed" state that says nothing was signed or
  sent and refreshes the page; disconnected, wrong-network, pending and failed
  states never show "Registration confirmed" early.
- Evidence: [d3-evidence.md §3](./d3-evidence.md#3-join-time-eligibility-recheck-442).

**#443 — First notices, report samples, D3 evidence** (commit `4f8d1ae`)

- Lifecycle notices: wording for every confirmed event and role
  (`lifecycle-notice-content.ts`), and a sender (`pnpm --filter web
  notices:send`) limited to `NOTICE_ALLOWLIST` controlled inboxes. Empty
  allowlist sends nothing; each notice is claimed before sending (never twice);
  failures are marked `FAILED`; deliveries are recorded as `EmailDelivery`
  `NOTICE` rows. Other recipients stay `PENDING` for Week 4.
- Owner-only report: `GET /api/tournaments/[id]/report?format=pdf|xlsx`
  (`tournamentReport`, 10 a minute per organizer), with download links on the
  tournament page for its organizer. Confirmed records only. The admin
  activity export's PDF/Excel code moved to `report-kit.ts` and both reports
  use it.
- Samples from a synthetic Testnet-shaped tournament in
  [samples/](./samples/) (PDF, .xlsx, redacted notice preview);
  regenerate with `pnpm --filter web report:samples`.
- D3 evidence index completed: [d3-evidence.md](./d3-evidence.md) §3–§4 and
  the SOW §4.3 table.

**Tests / evidence**

- New: eligibility rule, route (prepare, lock, submit, GET), JoinCard (closed
  from recheck, deadline, prepare, submit; wrong network; recheck outage),
  notice wording and allowlist, report workbook and PDF, report links, page
  (organizer-only links). Postgres integration for eligibility (incl. a place
  taken after page load), notice sending, and the owner-only report route
  (owner 200 PDF/.xlsx, other organizer 403, signed out 401, 404, 400).
- Web unit 1644/1644 (seeded DB) · web integration 125/125 (Postgres 17 and
  Redis on throwaway containers) · `tsc`, ESLint and Prettier clean.
- Branched from `staging`; PR #467 into `staging` (commits `c8edb8f`,
  `4f8d1ae`, docs `470795a`). Public mirror: artisam #17 into `develop`,
  carrying only these commits (the #464 rate-limit hotfix is still not
  mirrored). Issues #442 and #443 closed.

**Evidence still to capture**

- On the Testnet URL: filtered discovery → verified Gmail → Varial approval →
  confirmed join; record the join tx reference and a demo recording. Then a
  "Registration closed" attempt on a full tournament.
- Run `notices:send` with the controlled inboxes; store a redacted screenshot
  of the received notice.
- From the stack above: the `/discover` screenshots owed since #441.

**Blockers:** none.

### W3 · follow-up (Wed Dec 16) — Join flow: one click fewer

Not a sprint issue; requested after #442 to make joining faster.

- Removed the "Email verified for this wallet → **Continue to tournament
  entry**" screen. It was added on Oct 27 to separate connecting the wallet
  from approving the entry; since #431 the Gmail verification step does that.
  Verifying the code now prepares the entry and opens Varial for approval
  straight away.
- The entry fee and network now show on the Verify Email step and while
  Varial is preparing and asking for approval, so the player still sees what
  they approve.
- Unchanged: Gmail proof bound to wallet and tournament, join-time eligibility
  recheck (#442), duplicate checks, pending/failed states, the phone
  review-link fallback, and resuming progress with **View join progress**.
- Tests: new "no extra click" test; desktop and phone join tests updated.
  Web unit 1645/1645, integration 125/125. `docs/freighter-mobile.md` updated.

**Blockers:** none.

### Follow-up (Wed Dec 16) — Clear form error messages

Not a sprint issue; reported during testing: creating an account with a Gmail
that is already registered showed "Could not create account. Please try a
different username.", which never mentioned the Gmail.

- Signup: a Gmail already on an account (including dot and `+tag` variants of
  the same inbox) now gets "This Gmail address is already used by another
  account. Sign in instead, or use a different Gmail address." It is shown when
  the verification code is confirmed, and again on Create account (races).
  It is only shown after the code proves the person owns the inbox, so it
  reveals nothing to anyone else.
- A taken username gets "That username is already taken. Choose a different
  username." under the username field, and the Gmail verification is kept.
- Organizer email enrollment uses the same check and wording (was a vague
  "can't be added").
- Form audit: the organizer **Cancel & Refund** button showed "[object Object]"
  when the server refused a cancel; it now shows the server's reason. Creating
  a tournament no longer reports every 403 as "Your session has ended"; a
  blocked request or a non-organizer account gets its own message. Login keeps
  its deliberate generic "Invalid username or password"; the other forms
  already showed the server's message.
- Tests: unit 1659/1659, integration 132/132; `tsc`, ESLint, Prettier clean.

**Blockers:** none.

### Follow-up (Wed Dec 16) — Compact Discover filters

Not a sprint issue; the `/discover` filter form was too tall, especially on
phones (13 controls stacked in one column). Layout only; every control, field
name, accessible label and link is unchanged, and it still works without
JavaScript.

- Always visible: search with Apply on one row, then sort and page size.
- **More filters** (a native disclosure) holds game, organizer, currency, free
  entry and the three ranges, each range shown as one Min / Max (or From / To)
  row. A badge counts the filters applied inside it, and it opens by itself
  when the filters can't be applied.
- Clear filters and Reset to defaults sit beside More filters on wider screens.
- Sort labels shortened to "Deadline: soonest / latest"; page size reads
  "20 per page"; the search placeholder is shorter.
- On a 375px phone the closed filter box is about 210px tall.
- Tests: 3 new page tests (17 total); web unit 1659/1659 (seeded DB).

**Blockers:** none.

### Follow-up (Wed Dec 16) — Compact organizer dashboard filters

Same layout as the compact `/discover` filters, applied to the organizer
dashboard (`/tournaments`). Layout only; every control, field name, accessible
label and link is unchanged, and it still works without JavaScript.

- Always visible: search with Apply, then sort and page size.
- **More filters** holds status, game, currency and the confirmed prize, entry
  fee and settlement deadline ranges (one Min / Max or From / To row each),
  with the help notes. A badge counts the filters applied inside it, and it
  opens by itself when the filters can't be applied.
- Sort labels shortened to "Deadline: soonest / latest"; page size reads
  "20 per page"; search placeholder "Name, game or ID".
- Closed filter box: about 134px tall at 1280px and 210px on a 375px phone.
- Tests: 3 new page tests; dashboard suites 73/73; `tsc`, ESLint, Prettier clean.

### Follow-up (Wed Dec 16) — Site header and footer

Not a sprint issue. Every page now has a simple header and footer (root
layout).

- Header: the GGG podium mark (`homepage/LOGO.md`, drawn as an SVG in the
  brand bronze) with the GGG wordmark, linking home, plus Discover, My
  tournaments and Organize. On phones only the mark shows; the link keeps the
  name "GGG home". Links wrap on very narrow screens instead of overflowing.
- Footer: the mark, "Good Game Guild runs on Stellar Testnet; amounts are
  Testnet tokens.", Discover and Privacy links, and the year.
- Pages that filled the screen (`min-h-screen`) now fill the space between
  header and footer, so the home and sign-in pages still fit one screen.
- The dashboard's own bar (Tournaments, Account, Logout) stays below the header.
- Tests: 3 new component tests; web unit 1665/1665 (seeded DB); `tsc`,
  ESLint, Prettier clean. Checked at 1280px, 375px and 320px.

**Blockers:** none.

### Follow-up (Wed Dec 16) — Footer copy

Removed "runs on Stellar Testnet; amounts are Testnet tokens." from the site
footer; it now shows the logo, "Good Game Guild", Discover and Privacy links,
and the year. Footer test updated.

## Week 4 — Deliverable 4: Email notices and reports

### W4 · D1–D2 — #444, #445 (both delivered Mon Dec 21; #445 a day ahead of its Tue slot)

**#444 — Transactional notices**

- Every notice now names the event and its organizer and gives a short status
  with a safe link. Results go to every verified participant, with payout wording
  for winners only.
- `Participant.emailVerifiedAt` records the join proof. Only verified, confirmed
  participants are queued, and they are checked again before sending.

**#445 — Delivery**

- The subscriber sends due notices in its own loop, separate from ledger polling.
- Five attempts with growing waits, then a terminal failure listed in the new
  admin page `/admin/notices` (mark reviewed, send again, mark received).
- Replays, repeat runs and parallel workers do not send a notice twice.
- A confirmed settlement stays unchanged when every email fails (tested through
  the real subscriber code).

**Signup Gmail check (requested, not a sprint issue)**

- Signup asks Gmail whether the address exists before sending a code. A made-up
  address gets "We couldn't find that Gmail address" and no code.
- If Gmail gives no clear answer, the code is sent as before.
- Needs outbound port 25 on the web host. See
  [email-verification.md](../email-verification.md#signup-mailbox-check).

**Tests:** web unit 1709/1709 (seeded DB), web integration 150/150, subscriber
40/40, SDK 131/131; `tsc`, ESLint and Prettier clean.

**PRs:** #474 into `staging`; public mirror artisam #25 into `develop`.

**Evidence still to capture:** [d4-evidence.md §4](./d4-evidence.md#6-to-capture)
(Railway subscriber email variables, then redacted inbox screenshots).

**Follow-up — allowlist removed (requested).** `NOTICE_ALLOWLIST` no longer
exists: notices go to every verified participant and verified organizer.
Sending stays off until the subscriber has its Gmail settings. Organizers
are no longer emailed for each player who joins, to protect the Gmail sending
limit. Notices queued before the release are skipped by a migration, not sent.

**Blockers:** none.

### W4 · D3–D4 — #446, #447 (both delivered Tue Dec 22, ahead of the Wed/Thu schedule)

Branch `446-447-tournament-reports` from `staging`. Builds on the first
owner-only report from #443.

**#446 — Owner-only per-tournament PDF and Excel exports**

- Dated Testnet snapshot. The file name carries the snapshot time
  (`ggg-tournament-<id>-testnet-2026-12-23T090000Z.pdf`).
- New sections: event and escrow details (contract, token, organizer and
  referee wallets, payout split, deadline, deploy transaction), results,
  confirmed funding, refunds, and every transaction reference once.
- Participants are read in pages of 500 until the last page, inside one
  repeatable-read transaction, so every section describes the same moment.
- Names and emails appear only for the tournament's owner, each email with
  its verified time. Anonymous requests get 401. Other organizers, players and
  admins get 403, before any data is read.
- Synthetic samples (populated, cancelled with refunds, empty) in
  [samples/](./samples/).

**#447 — Report integrity**

- Both formats are built from one list of facts: snapshot time, record counts
  and exact totals. That list opens the .xlsx Summary and the PDF header, and
  it is stored as the PDF keywords.
- Amounts stay exact: computed in stroops and also shown as a stroop count.
- Every spreadsheet cell is text, so hashes and IDs are never turned into
  numbers.
- Values starting with `= + - @`, tab, CR or LF get a leading apostrophe.
  Phone numbers are left alone. The admin activity export uses the same rule.
- "Pending (not confirmed)" marks unconfirmed deployments and deadlines.
  Pending joins are counted separately.
- An independent pypdf/openpyxl check opens every sample and compares the two
  formats: [d4-report-file-checks.txt](./samples/d4-report-file-checks.txt),
  all checks pass.

**Tests:** web unit 1752/1752 (seeded DB), web integration 156/156 (real
Postgres 17 + Redis 7, including 1,005 participants across pages); `tsc`,
ESLint and Prettier clean. Details: [d4-evidence §4–§5](./d4-evidence.md#4-owner-only-tournament-reports-446).

**PRs:** #478 into `staging`.

**Evidence still to capture:** [d4-evidence.md §6](./d4-evidence.md#6-to-capture)
(viewer and Excel screenshots of the samples; owner and refusal downloads on
the Testnet deployment).

**Blockers:** none.

### W4 · D5 — #448 Accessibility, regression and evidence close-out (Wed Dec 23, ahead of its Fri slot)

**Done**

- Accessibility suite (`pnpm --filter web a11y`): axe A/AA rules, keyboard,
  titles and reflow on 19 D1–D4 pages at desktop, phone and 320 px. Nine
  defects fixed: [accessibility-review.md](./accessibility-review.md).
- The two Testnet specs now cover Month 2: Listed 60/30/10 event → discovery →
  verified joins → settlement → owner-only reports, and cancel → refund claim.
  Both pass with confirmed transactions.
- `axios` and `es-toolkit` overridden to clear two new high audit findings.
- [evidence-index.md](./evidence-index.md): Month 2 index, SOW §6.2 inputs,
  regression results and Testnet references.

**Tests:** web unit 1757, web integration 156, subscriber 40, SDK 131, contract
88, accessibility 154, Testnet journeys 2; all pass.

**PRs:** #480 into `staging`.

**Not done — #448 stays open**

- The six validation sessions (3 first-time players, 3 organizers). The empty
  record is [validation-results.md](./validation-results.md).
- The agreed release revision, inbox samples and Testnet URL screenshots.
- A screen-reader pass.

**Blockers:** none for code. The sessions need participants.
