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
| 5 | …and confirmed Testnet deployment/settlement evidence | ☑ | [§5](#5-testnet-references-438): Standard 60/30/10 reproduces a confirmed Testnet settlement exactly. A fresh Standard deployment from the review screen settled exactly as shown (#448, [evidence-index.md](./evidence-index.md#testnet-journeys-on-this-code)). Repeated on the Testnet URL on Dec 26 with the same result ([live run](#live-run-on-the-testnet-url-dec-26-2026)) |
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

### Live run on the Testnet URL (Dec 26, 2026)

Standard 60/30/10 on https://beta.app.ggg.quest: 1 XLM entry fee, 3 places, no organizer prize.

| Contract | Transactions |
| -------- | ------------ |
| [`CBWUI3VU…LDT2`](https://stellar.expert/explorer/testnet/contract/CBWUI3VU3YLCDU74MZT4STXOY2CFBGJ6AZ3ABF3FPKDC77K6TUOBLDT2) | deploy [`4a9bee6d…46fb`](https://stellar.expert/explorer/testnet/tx/4a9bee6dd8c1bb9bdc4b46871c58a37cc9c66787664707acb676a0a40abf46fb) · joins [`ca8b8e03…7393`](https://stellar.expert/explorer/testnet/tx/ca8b8e031b747cbed8a126ec1da31f9f4a366dd54be07d2fc3e3f052859d7393), [`97ab39ee…3f48`](https://stellar.expert/explorer/testnet/tx/97ab39ee5b6f62ac60a8ac6f3c8c88e0f11500e3c357cda3c80a4af40c413f48), [`54d346a3…0dec`](https://stellar.expert/explorer/testnet/tx/54d346a3b5338e6b30e4bf0b94a19bface828dd82e7cf033115fcc227fa90dec) · settlement [`88f95140…07f8`](https://stellar.expert/explorer/testnet/tx/88f9514063ca98667418a36f6e1e8fba3bbbe46d755049d5df27a46ffaf207f8) |

| | Rank 1 | Rank 2 | Rank 3 |
| - | ------ | ------ | ------ |
| Review before deployment, "When full (3)" | 1.8000000 XLM | 0.9000000 XLM | 0.3000000 XLM |
| Paid by the settlement | 1.8000000 XLM | 0.9000000 XLM | 0.3000000 XLM |

The contract was created with `[6000, 3000, 1000]`, the vector shown in the review.

A script operated the browser. A person signed in and supplied the Gmail codes.
The transactions are real, signed by throwaway Testnet wallets through a stand-in
for the Varial extension. This is a functional check, **not** user validation.

**By payout mode on the Testnet URL**

| Mode | Review screenshot | Settled |
| ---- | ----------------- | ------- |
| Standard 60/30/10 | ☑ | ☑ as above |
| Winner takes all | ☑ | ☑ as below, and in an earlier tester run: 2 XLM pool paid to rank 1: [`CDDHBW2P…5CPG`](https://stellar.expert/explorer/testnet/contract/CDDHBW2PPOAWQDGYOILQZWRVIBEGFTRHPDUMOHSI6G2BVX25CFWF5CPG), settlement [`e922daf4…d1bf`](https://stellar.expert/explorer/testnet/tx/e922daf46f82b9c8d0e20bb883c319ef140c35de19f8e770d5fb17564713d1bf) (Dec 24) |
| Custom | ☑ | ☑ as below |

Winner takes all and Custom, run the same way on Dec 26: 1 XLM entry fee, 2 places, no organizer prize.

| Mode | Contract | Transactions | Review, "When full (2)" | Paid by the settlement |
| ---- | -------- | ------------ | ----------------------- | ---------------------- |
| Winner takes all `[10000]` | [`CDBZCPHI…FGCV`](https://stellar.expert/explorer/testnet/contract/CDBZCPHIS53A2F6FZL5IPU3YAMVKC7VI3QTGQC7CAO3WOBZVKJQXFGCV) | deploy [`25fad980…a278`](https://stellar.expert/explorer/testnet/tx/25fad9809be07bf6cc1bce36eb831a7a84bb90740257d73df09f309536c0a278) · joins [`3f471d13…302b`](https://stellar.expert/explorer/testnet/tx/3f471d133379780f911a21dee7c743c1078a24938c988d0a798c8193d757302b), [`d11fae26…f5db`](https://stellar.expert/explorer/testnet/tx/d11fae263478c821ea4a9b60826022bc6c2b97ccf6e1be097e9d7e79b1a4f5db) · settlement [`96495495…995c`](https://stellar.expert/explorer/testnet/tx/96495495df4c7298a690eab48db2dd3c83fd25c0ae804f98bbb39b64ea8d995c) | 2.0000000 XLM | 2.0000000 XLM |
| Custom `[7000, 3000]` | [`CBNNRDY6…EZI7`](https://stellar.expert/explorer/testnet/contract/CBNNRDY6367X537WQ2OZJLH2VJL6A3F6TX5T2TZDCUGEGNYDVT6REZI7) | deploy [`99a23362…2717`](https://stellar.expert/explorer/testnet/tx/99a23362d9af9ee8cf2820f08733c7a1d5087fb48510fba4f6ae1ebb3b6d2717) · joins [`00840331…a561`](https://stellar.expert/explorer/testnet/tx/008403310a4994395156d9e176d6197b0682899ee4e72efa26621f4dcc7aa561), [`28859dcd…46eb`](https://stellar.expert/explorer/testnet/tx/28859dcdccf3ff9cbc3ce41806049de37cac6fd55662e8ee671fcd79bf5946eb) · settlement [`6511ba5c…3db3`](https://stellar.expert/explorer/testnet/tx/6511ba5c4c4bbe3d3de24004215101d00db549a97d47be4a3dc5f7fdfa4c3db3) | 1.4000000 / 0.6000000 XLM | 1.4000000 / 0.6000000 XLM |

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

Captured on the Testnet URL (Dec 26, 2026). Files are in the
[evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct),
under `Testing Captures/guided-run`.

| Capture | Files |
| ------- | ----- |
| Dashboard search, "Oldest first" sort, pages 1 and 2 | `d2-dashboard-list-*`: [page 1](https://drive.google.com/file/d/1bDoGOgXJAHBUx_TSmVrA4IaW9WPESpMU/view) · [page 2](https://drive.google.com/file/d/1Oj7hcBUuHuoDqE96sdqPKsS5_2MnID1u/view) · [search](https://drive.google.com/file/d/1hvv0jJk7st1Si1xJUswAkBcXoa3rPzGh/view) · [sorted](https://drive.google.com/file/d/1mujCtn8Bf3cNnAOJboRlPHqambKPdqhY/view) |
| Dashboard combined filters and empty result, from a tester (Dec 11, before the filter layout changed) | [`d2-dashboard-search-filters.png`](https://drive.google.com/file/d/1mARvmxZ0JBBQfzhi5xdvnXV4Px2RzPm6/view), [`d2-dashboard-empty.png`](https://drive.google.com/file/d/1M5V4KB97sxv7eE30aihoAf-W-xn8126K/view) in `Testing Captures/from-testers` |
| Dashboard combined filters: status Finished, asset XLM (current layout) | [`d2-dashboard-list-filters.png`](https://drive.google.com/file/d/1dG8bak_fY7ldNNT0NrHjK5UvRI4boYmn/view) in `Testing Captures/guided-run-2` |
| Standard 60/30/10: form, review, Stellar Expert contract, settlement review, final result | `d2-standard-*`: [contract stellar expert](https://drive.google.com/file/d/1YO5DPkFuzTcTBN2A0a1Nbt_ypUMNUZ0E/view) · [deployed](https://drive.google.com/file/d/19XJ1nWYlcQ8kfZGqSClhZag1VMvPlsRY/view) · [final result](https://drive.google.com/file/d/1tmhzHjBMWtGsMMxyRcVXG1wAASbcCgPl/view) · [form and review](https://drive.google.com/file/d/1oHpkBAwjz0yqLPhK3xwnbY3tJ2v9eS1p/view) · [join player 2](https://drive.google.com/file/d/1rwbYCmF6WdbNjGbTOiudsu9bDkUNVCfF/view) · [join player 3](https://drive.google.com/file/d/1l6Pn018yorr-b7I95yJUyuFaG51Gj16H/view) · [review before deploy](https://drive.google.com/file/d/1mNFxqbi8Lvp7cbALIeu2iBAP55c9T4XA/view) · [settlement review](https://drive.google.com/file/d/1jnreJwg_O5Va-sJ4UKmGAddlzFcDftvY/view) |
| Winner takes all: the same steps | `d2-wta-*`: [contract stellar expert](https://drive.google.com/file/d/1jyd6DetglBnyjqE0ARc-iW04sKDHfggl/view) · [final result](https://drive.google.com/file/d/1fFsQVDZh1W9HSkVv3_br2TZf4vBOQ-mq/view) · [form and review](https://drive.google.com/file/d/101lt_nglx3DvFn9qGzBOwYUV3FF0n8V5/view) · [review before deploy](https://drive.google.com/file/d/1sopESAcR06MySjsjIi07nyyAhHAoz0sh/view) · [settlement review](https://drive.google.com/file/d/1PT3qodad6_YgdMlm2WncaHtR3SNOiPpK/view) in `Testing Captures/guided-run-2` |
| Custom 70/30: the same steps | `d2-custom-*`: [contract stellar expert](https://drive.google.com/file/d/1BiHheg2Jg_qpw0c26e7wzznOUroren2G/view) · [final result](https://drive.google.com/file/d/189GqdD4pIlsMV-VUvHuZHz7KB-SGlS-H/view) · [form and review](https://drive.google.com/file/d/1Q3wNF6qUKG-x0LE4hH-cXj_OhxoEXLuz/view) · [review before deploy](https://drive.google.com/file/d/1BA6q5zEm5AV81RoXB0b1Pfni0KqI1azC/view) · [settlement review](https://drive.google.com/file/d/1EPK1yEOosYctXQKlUeV2h6qkMS3rwnPn/view) in `Testing Captures/guided-run-2` |

## 10. Tester recordings, Weeks 1–2

Two testers followed the [Weeks 1–2 guide](./user-testing-guide-w1-w2.docx), which
covers D1 and D2.

| Tester | Date | Recording |
| ------ | ---- | --------- |
| T1 | Dec 12 | [video, 51 min](https://www.loom.com/share/9bf455b3399f4697a3503e40857d5789) |
| T2 | Dec 11 | [video](https://drive.google.com/file/d/1CVb17eGzZvxaNEmf36Hgk-NPnk7uB3dW/view) |

The recordings are unedited and show the testers' own screens. All six testers
agreed to share them. Feedback: [validation-results.md](./validation-results.md#tester-sessions).
