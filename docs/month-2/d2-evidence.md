# Deliverable 2 Evidence Index: Organizer Dashboard and Payout Review

Assembled in #438 (Week 2 · Day 5). This page is the D2 entry for the Chapter
Lead's verification checklist (SOW §6.2). Every claim links to a test, doc or
Testnet reference. Items marked **to capture** need a person on the public
Testnet URL and are not yet evidence.

Testnet only. Nothing here is production traction. Redact emails, usernames and
wallet addresses before sharing anything outside the team.

Legend: ☑ evidence in repo · ◐ code and tests in repo, manual capture still owed · ☐ not started

## SOW §4.3 pass criteria → evidence

| # | D2 pass criterion (Month 2 SOW §4.3) | Status | Evidence |
| - | ------------------------------------ | ------ | -------- |
| 1 | Search, combined filters, inclusive date/amount boundaries, sorting, pagination and reset return owner-only fixtures | ☑ | [§1](#1-dashboard-search-filters-sorting-pagination-434-435) |
| 2 | Anonymous / non-owner access fails | ☑ | [§2](#2-authorization-434-435) |
| 3 | Presets, Custom payout inputs, draft restore/clear, 1–10 ranks and 10,000 BPS validation pass | ☑ | [§3](#3-payout-presets-436) |
| 4 | The signing review matches the SDK vector | ☑ | [§4](#4-pre-signing-payout-review-437) |
| 5 | …and confirmed Testnet deployment/settlement evidence | ◐ | [§5](#5-testnet-references-438): Standard 60/30/10 reproduces a confirmed Testnet settlement exactly. A fresh Standard deployment from the review screen settled exactly as shown (#448, [evidence-index.md](./evidence-index.md#testnet-journeys-on-this-code)). **To capture:** the same on the Testnet URL |
| — | Lifecycle notices begin (SOW §5.1 Week 2) | ☑ | [§6](#6-lifecycle-notice-queue-438) |

## 1. Dashboard search, filters, sorting, pagination (#434, #435)

- Search by name, game or tournament ID; combined status, game, asset,
  deadline range (inclusive, displayed timezone → UTC) and confirmed-prize
  range filters (#434).
- 8 sorts with an ID tiebreaker, cursor pagination (10 / 20 / 50), Clear
  filters, Reset to defaults, and empty / invalid / out-of-date / load-failure
  states (#435).
- Tests: `organizer-dashboard.integration.test.ts` (real Postgres: one-row page
  walks for every sort, full-tie fixtures, filters kept across pages),
  `(dashboard)/tournaments/page.test.tsx`, service and schema unit tests.
- Details: [progress-log.md W2 · D1–D2](./progress-log.md#week-2--deliverable-2-organizer-dashboard-and-payout-review).

## 2. Authorization (#434, #435)

- Anonymous and revoked sessions: `401` from the dashboard APIs, redirect to
  `/login` from the pages, before any data loads.
- Another organizer: `403` on participant contacts, `404` for a tournament,
  only their own rows for every sort; a foreign tournament ID is refused as a
  cursor on every sort (real Postgres). An `organizerId` query parameter is ignored.
- Tests: `dashboard-authorization.test.ts`,
  `(dashboard)/tournaments/authorization.test.tsx`,
  `organizer-dashboard.integration.test.ts`.

## 3. Payout presets (#436)

- Preset row: **Winner takes all**, **Standard 60/30/10**, Top 3 / 4 / 8, and
  **Custom**. The selected one is marked (`aria-pressed`) and named under the
  row ("Selected payout: …").
- Standard is a fixed `[6000, 3000, 1000]` vector, the same in every
  calculation mode. It is held as Custom values, so validation and draft
  creation are unchanged.
- Tests (`CreateTournamentForm.test.tsx`, "Standard 60/30/10 preset"):
  Standard from equal / descending / custom mode; switching Winner takes all →
  Standard → Custom without stale ranks; Custom keeps 1–10 ranks and the exact
  10,000 BPS rule (99.99% blocks deploy); draft restore of Standard and Clear
  Draft back to the default; the create API receives `[6000, 3000, 1000]`.
- The 58 existing form tests pass **unchanged** (68/68 in the file, with #437).

## 4. Pre-signing payout review (#437)

- `PayoutReview` sits in **Review and deploy**, above the wallet signing button.
  It lists ranks in order with share %, BPS, and exact 7-decimal amounts for
  the pool at deployment (organizer prize) and when full (prize + fee × cap).
  It also prints the exact `distribution_bps` vector that is signed.
- Single source of truth: amounts come from the escrow SDK
  (`calculatePayoutAmounts` / `buildPayoutReview`), which uses the same
  integer steps as the contract's `payout_amounts` (floor per rank, dust to rank 1).
- Parity chain:
  - `contracts/escrow/test-fixtures/payout-parity.txt`: 66 cases
    (winner-takes-all, Standard 60/30/10, four Custom vectors × pools 0 … i128::MAX).
  - Contract test `payout_amounts_match_shared_sdk_parity_fixture` asserts the
    fixture against `payout_amounts`.
  - SDK `test/payout.test.ts` asserts the same fixture against `calculatePayoutAmounts`.
  - Web `PayoutReview.test.tsx` renders every fixture case that fits the
    form's token limit and checks each displayed amount.
  - `CreateTournamentForm.test.tsx` ("pre-signing payout review"): the review
    precedes the deploy button for all three modes, and the vector sent to the
    create API equals the vector shown.
- No new contract calls, ABI or signing changes. `PrizeBreakdown` estimates now
  use the same SDK function.

## 5. Testnet references (#438)

Recorded from the existing flow in [instawards-evidence.md](../instawards-evidence.md#final-live-testnet-verification)
(Testnet, passphrase `Test SDF Network ; September 2015`).

| Path | Contract | Transactions |
| ---- | -------- | ------------ |
| Ranked settlement, `[6000, 3000, 1000]` | [`CBY7HPZH…OK3B`](https://stellar.expert/explorer/testnet/contract/CBY7HPZHB3LNCZOB6LP6HAL5YF6DI3VZCACLI6H5K72ETI6ZFKDKOK3B) | deploy [`22762e0b…5f84`](https://stellar.expert/explorer/testnet/tx/22762e0b0bdc585d2b66ab1846a50e1875f49556be3666330eab3b06d6795f84) · joins [`2fb64da7…fa33`](https://stellar.expert/explorer/testnet/tx/2fb64da7396627d320391af23a37392a1bcad2fd72356c398f0d09846fc1fa33), [`bb7675d7…eca8`](https://stellar.expert/explorer/testnet/tx/bb7675d732cbe378ac9688352adb61f05564c6b7d9c2ac06b8c334c3dd24eca8), [`7f6f0448…8ae5`](https://stellar.expert/explorer/testnet/tx/7f6f04488a2e347911200e33b93acd9e756f603b8c371c554b58757000918ae5) · settlement [`90993d06…f2df`](https://stellar.expert/explorer/testnet/tx/90993d06843ab13368384105a51caba3fef4d48d3ebc1f134e5a19f4b72ef2df) |
| Delegated post-deadline refund | [`CDMX6F5O…3TMG`](https://stellar.expert/explorer/testnet/contract/CDMX6F5ORKJW4QC6XNIQUWKRNCVVXISDW3JPIMQHHCYCFCPV6ZX3XTMG) | deploy [`d5db990d…f1d6`](https://stellar.expert/explorer/testnet/tx/d5db990d9b63c2616491d93f2ee111c1265bf37b91fa98ccf421991d168cf1d6) · join [`12950cfa…208e`](https://stellar.expert/explorer/testnet/tx/12950cfa1d90a7e1be15f34867b2cc6d9a69c75ec6a313a81f277ad44fbd208e) · refund [`6dfba78c…fefc`](https://stellar.expert/explorer/testnet/tx/6dfba78cadd0d795da9732a6313a0f4563440d571a6930b89f4944c81ba8fefc) |
| Cancellation + refund claim | [`CCGVI63K…RMZM`](https://stellar.expert/explorer/testnet/contract/CCGVI63KHBRG4CVKM7VPAGBPCER3EJKCN5LDI4NH5ONSR3FQU3ZQRMZM) | deploy [`91f22c59…3aa1`](https://stellar.expert/explorer/testnet/tx/91f22c59e8afceb0ce38589672b5ae670172c587201333177f3c105bf7d03aa1) · join [`fb8d4930…830b`](https://stellar.expert/explorer/testnet/tx/fb8d4930063f7e1ec7c6554b01d9d17aae6129bbb7a8cfb0a2e8b15c3a05830b) · cancel [`678402a0…68fc`](https://stellar.expert/explorer/testnet/tx/678402a0947dff30a4740091d4bf75ff249075d2feca4690709ee411c8a568fc) · refund [`36cf32d2…0c57`](https://stellar.expert/explorer/testnet/tx/36cf32d24698a5c83b6312ae1d5920349fea3587b1d810b699fe626091110c57) |

**Review vs confirmed settlement.** The ranked settlement above paid
`[18000000, 9000000, 3000000]` stroops from a 30,000,000-stroop pool with the
Standard 60/30/10 vector. `buildPayoutReview(30000000n, [6000, 3000, 1000])`
returns exactly that (SDK test "reproduces the on-chain Standard 60/30/10
payout exactly"); the review shows 1.8000000 / 0.9000000 / 0.3000000 XLM.

**To capture:** deploy one tournament per mode (Winner takes all, Standard,
Custom) from the new review screen on the Testnet URL; screenshot the review
next to the Stellar Expert deployment; after settlement, add the `finalized`
event amounts here.

## 6. Lifecycle notice queue (#438)

- `LifecycleNotice` model + migration `20261209000000_lifecycle_notices`:
  one `PENDING` job per (confirmed `ContractEvent`, recipient), unique on
  `(contractEventId, recipient)`. `emailDeliveryId` links an `EmailDelivery`
  row later (Week 4); sending never gates ledger confirmation.
- Created only by the subscriber, inside the `applyEvent` transaction that
  records the confirmed on-chain event (`enqueueLifecycleNotices`). Optimistic
  UI states (join submissions, deploy/settle submits awaiting confirmation)
  never create notices.
- Audience: organizer (verified email only) for registered / finalized /
  cancelled / prize funded / sponsor refunded; the registering or refunded
  player; winners with an email on finalization; every participant with an
  email on cancellation. One notice per address per event. (Changed in Week
  4: see [d4-evidence.md §1](./d4-evidence.md#1-transactional-notices-444).)
- Tests:
  - `apps/subscriber/src/reconcile.test.ts` ("lifecycle notice queue"):
    confirmed events create PENDING notices; a replay adds none; a pending
    join submission and a rejected event create none; unverified organizer
    skipped; winners-only and all-participants audiences.
  - `lifecycle-notices.integration.test.ts` (real Postgres): rows and unique
    key, idempotent replay (P2002 on a duplicate), no notice without a
    confirmed event, rollback together with the event.
  - `lifecycle-notices.test.ts`: only `reconcile.ts` and the service write notices.

## 7. Test output (branch `436-438-payout-review-lifecycle-notices`)

| Suite | Result |
| ----- | ------ |
| Contract (`cargo test`, contracts/escrow) | 88 passed |
| Escrow SDK (`vitest`) | 131 passed |
| Web unit (`vitest`) | 1512 passed, 1 pre-existing failure (`prisma/seed.test.ts` needs a seeded live database) |
| Web integration (real Postgres 17) | 92 passed |
| Subscriber (`vitest`) | 36 passed |

## 8. PRs

| Issue | PR |
| ----- | -- |
| #434 | webnxt-2030/ggg #457 |
| #435 | webnxt-2030/ggg #460 · public artisam-ggg/ggg #11 |
| #436–#438 | see [progress-log.md W2 · D3–D5](./progress-log.md) |

## 9. Screenshots

See the user testing manual: [user-testing-guide-w1-w2.docx](./user-testing-guide-w1-w2.docx).
**To capture** on the Testnet URL: each preset, the payout review, and a
dashboard walk through sorts and pages.
