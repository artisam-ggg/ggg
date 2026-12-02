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
| W1 · D3    | Fri Dec 4   | #431  | Player email verification bound to email, tournament, wallet  | ☐ Open    | —                                   |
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
- Commit `83e551d` on `429-m2-baseline-email-delivery`.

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

**Evidence still to capture**

- Readiness-matrix screenshots (mobile + desktop) and a keyboard walkthrough on
  the Testnet URL.

**Blockers:** none.
