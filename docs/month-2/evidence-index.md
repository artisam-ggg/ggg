# Month 2 Evidence Index

Entry point for the Chapter Lead's review (SOW §6). **Testnet only. Nothing here
shows production use or user growth.** Captures status on Sat Dec 26, 2026;
other sections keep their own dates.

Screenshots and recordings: [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct).

## Summary for the SOW §6.2 checklist

The builder's suggested status. The Chapter Lead decides.

| Deliverable | Suggested | In place | Still missing |
| ----------- | --------- | -------- | ------------- |
| [D1: Onboarding and account access](./d1-evidence.md) | Partial | Readiness, verification, enrollment, reset and session tests; keyboard and phone-size checks; readiness, keyboard, throttled resend, enrollment, reset sign-out and redacted email captures on the Testnet URL | Email accepted/received record; unenrolled-organizer count |
| [D2: Organizer dashboard and payout review](./d2-evidence.md) | Partial | Owner-only, filter, sort and payout tests; Standard, Winner takes all and Custom settlements on the Testnet URL matching their reviews; dashboard captures | The agreed release revision (below) |
| [D3: Public tournament discovery](./d3-evidence.md) | Partial | Eligibility and privacy tests; discovery to confirmed Testnet join; [recording of a tester](./d3-evidence.md#3-join-time-eligibility-recheck-442) going from discovery to a confirmed join; `/discover` captures and a received notice on the Testnet URL | The agreed release revision (below) |
| [D4: Email notices and reports](./d4-evidence.md) | Partial | Recipient, dedup, retry, failure and report tests; sample files; redacted notices received in real inboxes, with accepted and received times; sample PDFs and workbooks opened; report refused to another organizer | A failed notice from a separate test deployment |
| [Structured validation](./validation-results.md) | Partial | Six [tester sessions](./validation-results.md#tester-sessions) on the live site, with recordings and feedback; predeclared script | Which testers were first-time players or organizers; task results from the script; a decision on each reported problem |

## Tester recordings

Unedited, shared with the testers' permission.

| Weeks | Deliverables | Recordings |
| ----- | ------------ | ---------- |
| 1–2 | D1, D2 | T1: [video, 51 min](https://www.loom.com/share/9bf455b3399f4697a3503e40857d5789) · T2: [video](https://drive.google.com/file/d/1CVb17eGzZvxaNEmf36Hgk-NPnk7uB3dW/view) |
| 3 | D3 | T3: [9 videos, by guide part](https://www.loom.com/share/folder/5ae1bb38279d48eaaed98a6dba535758) · T4: [video 1, 9 min](https://www.loom.com/share/42b10ddd9df24b37b649dd11fa6fc846) · [video 2, 7 min](https://www.loom.com/share/ca433eb7369f48e38735e17d57b9ff8e) |
| 4 | D4 | T5: [video](https://drive.google.com/file/d/1ZdR2ANCSq8HUha49f3q52qZ4ty2GCleA/view) · T6: [14 videos](https://www.loom.com/share/folder/641732d311804216a77780aec7b41765) |

## Release revision

SOW §4.3 is judged on an **agreed** Testnet release revision.

| Field | Value |
| ----- | ----- |
| Candidate | The `staging` commit that merges #448 (record the hash here) |
| Deployed to the Testnet URL | ☐ Not recorded |
| Agreed by the Chapter Lead (name, date) | ☐ Pending |

## Regression run (Dec 23, 2026)

Run locally on the #448 code, on Windows with Postgres 17 and Redis 7.

| Suite | Result |
| ----- | ------ |
| Web unit and component | 1757 passed |
| Web integration (real Postgres and Redis) | 156 passed |
| Subscriber | 40 passed |
| Escrow SDK | 131 passed |
| Contract (`cargo test`) | 88 passed |
| Accessibility ([review](./accessibility-review.md)) | 154 passed, 21 skipped by design |
| Testnet journeys (below) | 2 passed |
| Typecheck, ESLint, Prettier, production build | Clean |
| `pnpm audit --audit-level high` | No high or critical; 20 moderate, 2 low |

**Known exception: the escrow SDK package.** Our `axios` override does not apply
when the SDK is installed on its own. The latest `@stellar/stellar-sdk` (17.5.0)
still requires exactly `axios` 1.20.0, which has a high advisory
(GHSA-6746-99mh-37fc). CI temporarily allows that one advisory in
`scripts/audit-sdk-package.mjs`; any other high or critical finding still fails.
People who install the SDK still get the affected version. Remove the exception
once Stellar updates. The web app uses the fixed version.

## Testnet journeys on this code

Automated, with test wallets funded by Friendbot. The app ran locally against
the real Testnet. The transactions are real. Two things were replaced: the
wallet popup by a test signer, and the outgoing verification email by a known
code. This is regression evidence, **not** user validation and not proof that an
inbox received a message.

| Path | Contract | Transactions |
| ---- | -------- | ------------ |
| Listed 60/30/10 event: found in discovery, 3 verified joins, settled | [`CBGH6XZP…4ILR`](https://stellar.expert/explorer/testnet/contract/CBGH6XZP4WFKWYVYN4OQC3HVHFRLJHEC3O234R7H7YUNPEFCUEKB4ILR) | deploy [`4303520f…e4a5`](https://stellar.expert/explorer/testnet/tx/4303520f5139cb9c668ef42d23575ffd9872b87fbc561e51f2f9d93d84b5e4a5) · joins [`887cc2de…33cb`](https://stellar.expert/explorer/testnet/tx/887cc2de98663b2998dc6aacfc4233396570b999baf15fb8635ea6f4ec2633cb), [`2dbfcc73…447d`](https://stellar.expert/explorer/testnet/tx/2dbfcc73c59002e8bf9df2aa99cb4a9fd5a0230a2f12ee0fb816782f6089447d), [`53bde378…53c3`](https://stellar.expert/explorer/testnet/tx/53bde378286ef9621b87a96957af988c144390fc5f6a8cf6570dc92941b753c3) · settlement [`e5ebad9f…131c`](https://stellar.expert/explorer/testnet/tx/e5ebad9f347a625f6af817ecfff48b77a757432d431ab1c46430d633f727131c) |
| Cancellation and refund claim | [`CCTFX3Z7…V2Z7`](https://stellar.expert/explorer/testnet/contract/CCTFX3Z7VFU7B76ISI5OKR275TILHCFCOWJ5ACJ3KRU34VX5U5FTV2Z7) | deploy [`11ae0eda…6d5e`](https://stellar.expert/explorer/testnet/tx/11ae0eda1ccfda54579b8683d90aa9ef8fb86ed1f9557e705caef846e46d6d5e) · joins [`8d627a47…9c50`](https://stellar.expert/explorer/testnet/tx/8d627a47b6e99058e347b8290552e93edb64a4003744248345d38545a3159c50), [`64f1873c…3b28`](https://stellar.expert/explorer/testnet/tx/64f1873ca4cf5ce6203a9f5126ecbb878fc2f45fde374486f869b94592dd3b28) · cancel [`13542714…288a`](https://stellar.expert/explorer/testnet/tx/135427149fcc4f78cb9cc73e5fe1e7be36014afc0767528a02f706751080288a) · refund [`e82e0a5e…217f`](https://stellar.expert/explorer/testnet/tx/e82e0a5ea8c0a6e62a144b3054a391f95e3a69647cb96f94af054e98d4fb217f) |

The settlement paid 1.8, 0.9 and 0.3 XLM from the 3 XLM pool, the same as the
pre-signing review. The run also confirmed that the owner gets both report
formats (signed out: 401, another organizer: 403) and that the event leaves
discovery once finished. Specs: `apps/web/e2e/demo-path.spec.ts` and
`cancel-refund.spec.ts`.

## Before submission

1. Deploy the candidate to the Testnet URL and record its revision above.
2. Record each tester's role and the open results in [validation-results.md](./validation-results.md).
3. Fix or defer each blocker, with a reason, and retest.
4. Capture the items under "Still missing". Redact names, emails, contact
   numbers and wallet addresses before sharing.
5. Complete the open rows in [baseline.md §1](./baseline.md) with the Chapter Lead.
