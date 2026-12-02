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
| W1 · D4    | Sat Dec 5   | #432  | Verification resend/abuse controls, organizer-email enrollment | ☐ Open    | —                                   |
| W1 · D5    | Sun Dec 6   | #433  | Forgot Password + reset with session revocation; D1 evidence  | ☐ Open    | —                                   |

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
