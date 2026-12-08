# Month 2 Evidence Checklist

Predeclared in #429. Each deliverable's evidence feeds the Chapter Lead's
verification checklist (SOW §6.2). Fill in links as issues close, and redact
personal data (emails, names, contact numbers) before public sharing.

Legend: ☐ not started · ◐ partial · ☑ present

## Sprint setup (#429)

- ☐ Chapter Lead decision record complete ([baseline.md §1](./baseline.md))
- ☐ `m2-baseline` tag pushed; Testnet config recorded, including the live WASM hash
- ☐ `pnpm --filter web email:check` passes against the production sender
- ☐ Test send reaches a controlled inbox; `EmailDelivery` row shows `ACCEPTED`, then `receivedAt`
- ☐ Unenrolled-organizer count recorded ([organizer-email-migration.md](./organizer-email-migration.md))
- ☐ Validation task script committed before the first session

## Deliverable 1: Onboarding and account access (#429–#433)

Full index against SOW §4.3: [d1-evidence.md](./d1-evidence.md) (#433).

- ☐ Public Testnet URL
- ◐ Readiness matrix (wallet address, network, Testnet XLM, RPC) × (ok, disconnected, wrong network, low XLM, RPC failure), on mobile + desktop, plus keyboard check — unit/component tests for every cell and keyboard re-check committed (#430); mobile + desktop screenshots still to capture on the Testnet URL
- ◐ Verification tests: valid / expired / reused / mismatched email·wallet·tournament / rate-limited — valid/expired/reused/mismatched gate tests committed (#431); rate-limit tests (per IP, inbox, wallet, account, cooldown; one generic 429) committed (#432)
- ◐ Resend behaviour (cooldown, limits) — server cooldown + layered limits and the client countdown (also on a throttled 429) tested (#432); screen recording still to capture
- ◐ Organizer enrollment / migration notes — [organizer-email-migration.md](./organizer-email-migration.md) implementation section + unit and Postgres integration tests (#432); enrollment screenshots and unenrolled count still to capture
- ☑ Password reset + session-revocation tests — generic response, verified-email only, throttling, hashed 30-min single-use token, password policy, all sessions revoked; unit, route, page and Postgres/Redis integration tests (#433). See [d1-evidence.md §5](./d1-evidence.md#5-password-reset-and-session-revocation-433)
- ☐ Redacted received-email samples (verification, reset) — reset email template shipped (#433); samples still to capture from a controlled inbox
- ◐ Statement + test showing email verification does not replace wallet signing, wallet approval or refund authorization — statement in [email-verification.md](../email-verification.md); join still requires the Varial signature and submit rejects a different signing wallet; refund route tests unchanged and passing (#431); password reset changes only the password hash and sessions (#433). See [d1-evidence.md §6](./d1-evidence.md#6-email-verification-is-not-wallet-authority)
- ◐ PR links and CI output — PRs listed in [d1-evidence.md §8](./d1-evidence.md#8-prs-and-ci); CI output to attach after the D5 PR

## Deliverable 2: Organizer dashboard and payout review (#434–#438)

- ☑ Owner / non-owner / anonymous authorization tests — owner vs non-owner fixtures for search/filters (#434); anonymous, revoked-session and non-owner tests for the dashboard pages and APIs through the real auth guard (#435, `dashboard-authorization.test.ts`, `(dashboard)/tournaments/authorization.test.tsx`); another organizer's tournament ID as a cursor is refused for every sort against real Postgres (#435)
- ☑ Search, filter, sort, pagination, reset, empty and error fixtures — search and combined filters (#434); 8 sort orders with an ID tiebreaker, one-row page walks with no repeats or gaps, full-tie fixtures, filters kept across pages, Clear filters / Reset to defaults, and empty / invalid / out-of-date / load-failure states (#435)
- ☑ Boundary tests: status, game, asset, deadline range (inclusive, displayed timezone → UTC), confirmed-prize range (#434)
- ☐ Payout examples (winner-takes-all, Standard 60/30/10, Custom) vs SDK vector
- ☐ Testnet contract / registration / settlement / refund / payout tx references
- ☐ Screenshots or recording; PR links and CI output

## Deliverable 3: Public tournament discovery (#439–#443)

- ☐ Public browse URL
- ☐ Search / filter / sort / pagination / reset / empty / error examples
- ☐ Organizer public-name examples
- ☐ Eligibility: only listed + confirmed + active + unexpired + not full appear (UI **and** API)
- ☐ Privacy check: no contact fields in public responses
- ☐ Unlisted excluded from discovery but works by direct link
- ☐ Negative checks: expired, full, ineligible join attempt
- ☐ Browse → verified email → wallet approval → confirmed Testnet join tx reference
- ☐ PR links and CI output

## Deliverable 4: Email notices and reports (#444–#448)

- ☐ Redacted notices: confirmed registration, lifecycle update, cancellation / refund availability, results / payout
- ☐ Send-status, dedup, bounded retry and failure-review records
- ☐ Case: email failure does not block a confirmed ledger action
- ☐ Populated + empty PDF and .xlsx samples (synthetic data)
- ☐ Owner / non-owner / anonymous export tests
- ☐ File-open checks; report dates, counts and totals match; amount precision; long identifiers intact; formula-injection handling
- ☐ PR links and CI output

## Structured validation (#448)

- ☐ ≥ 3 first-time players and ≥ 3 organizers ran the [predeclared script](./validation-task-script.md)
- ☐ Anonymized results, blockers, feedback, decisions, fixes, retests or justified deferrals
- ☐ Agreed Testnet release revision recorded for acceptance
