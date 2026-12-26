# Month 2 Evidence Checklist

Predeclared in #429. Each deliverable's evidence feeds the Chapter Lead's
verification checklist (SOW §6.2). Fill in links as issues close, and redact
personal data (emails, names, contact numbers) before public sharing.

Overall status and SOW §6.2 inputs: [evidence-index.md](./evidence-index.md).

Legend: ☐ not started · ◐ partial · ☑ present

## Sprint setup (#429)

- ☐ Chapter Lead decision record complete ([baseline.md §1](./baseline.md))
- ◐ `m2-baseline` tag pushed (internal repo, Dec 26); Testnet config recorded, including the live WASM hash; USDC values still to record from Railway
- ☐ `pnpm --filter web email:check` passes against the production sender
- ☑ Test send reaches a controlled inbox; `EmailDelivery` row shows `ACCEPTED`, then `receivedAt` — shown for eight lifecycle notices in [d4-evidence.md §6](./d4-evidence.md#6-testnet-captures)
- ☐ Unenrolled-organizer count recorded ([organizer-email-migration.md](./organizer-email-migration.md))
- ☑ Validation task script committed before the first session — [script](./validation-task-script.md) committed Dec 2; first tester session Dec 11. The sessions followed the weekly guides instead ([deviations](./validation-results.md#deviations-from-the-script))

## Deliverable 1: Onboarding and account access (#429–#433)

Full index against SOW §4.3: [d1-evidence.md](./d1-evidence.md) (#433).

- ☑ Public Testnet URL — https://beta.app.ggg.quest
- ☑ Readiness matrix (wallet address, network, Testnet XLM, RPC) × (ok, disconnected, wrong network, low XLM, RPC failure), on mobile + desktop, plus keyboard check — unit/component tests for every cell and keyboard re-check committed (#430); desktop and phone-size screenshots and a keyboard-only join captured on the Testnet URL. See [d1-evidence.md §1](./d1-evidence.md#1-readiness-matrix-430)
- ☑ Verification tests: valid / expired / reused / mismatched email·wallet·tournament / rate-limited — valid/expired/reused/mismatched gate tests committed (#431); rate-limit tests (per IP, inbox, wallet, account, cooldown; one generic 429) committed (#432)
- ☑ Resend behaviour (cooldown, limits) — server cooldown + layered limits and the client countdown (also on a throttled 429) tested (#432); countdown and a throttled resend captured on the Testnet URL ([d1-evidence.md §3](./d1-evidence.md#3-resend-behaviour-and-throttling-432))
- ◐ Organizer enrollment / migration notes — [organizer-email-migration.md](./organizer-email-migration.md) implementation section + unit and Postgres integration tests (#432); the prompt, enrollment and `/account` captured; the unenrolled count still to capture
- ☑ Password reset + session-revocation tests — generic response, verified-email only, throttling, hashed 30-min single-use token, password policy, all sessions revoked; unit, route, page and Postgres/Redis integration tests (#433). See [d1-evidence.md §5](./d1-evidence.md#5-password-reset-and-session-revocation-433)
- ☑ Redacted received-email samples (verification, reset) — see [d1-evidence.md §7](./d1-evidence.md#7-redacted-received-email-samples)
- ☑ Statement + test showing email verification does not replace wallet signing, wallet approval or refund authorization — statement in [email-verification.md](../email-verification.md); join still requires the Varial signature and submit rejects a different signing wallet; refund route tests unchanged and passing (#431); password reset changes only the password hash and sessions (#433). See [d1-evidence.md §6](./d1-evidence.md#6-email-verification-is-not-wallet-authority)
- ◐ PR links and CI output — PRs listed in [d1-evidence.md §8](./d1-evidence.md#8-prs-and-ci); CI output to attach after the D5 PR

## Deliverable 2: Organizer dashboard and payout review (#434–#438)

- ☑ Owner / non-owner / anonymous authorization tests — owner vs non-owner fixtures for search/filters (#434); anonymous, revoked-session and non-owner tests for the dashboard pages and APIs through the real auth guard (#435, `dashboard-authorization.test.ts`, `(dashboard)/tournaments/authorization.test.tsx`); another organizer's tournament ID as a cursor is refused for every sort against real Postgres (#435)
- ☑ Search, filter, sort, pagination, reset, empty and error fixtures — search and combined filters (#434); 8 sort orders with an ID tiebreaker, one-row page walks with no repeats or gaps, full-tie fixtures, filters kept across pages, Clear filters / Reset to defaults, and empty / invalid / out-of-date / load-failure states (#435)
- ☑ Boundary tests: status, game, asset, deadline range (inclusive, displayed timezone → UTC), confirmed-prize range (#434)
Full index against SOW §4.3: [d2-evidence.md](./d2-evidence.md) (#438).

- ☑ Presets, Custom inputs, draft restore/clear, 1–10 ranks and 10,000 BPS validation — Standard 60/30/10 alongside Winner takes all and Custom; existing payout tests unchanged (#436). See [d2-evidence.md §3](./d2-evidence.md#3-payout-presets-436)
- ☑ Payout examples (winner-takes-all, Standard 60/30/10, Custom) vs SDK vector — shared contract/SDK/web parity fixture, 66 cases; review shown before signing (#437). See [d2-evidence.md §4](./d2-evidence.md#4-pre-signing-payout-review-437)
- ☑ Testnet contract / registration / settlement / refund / payout tx references — recorded from the existing flow; Standard 60/30/10 review reproduces the confirmed settlement `[18000000, 9000000, 3000000]` (#438). Fresh Standard, Winner takes all and Custom deployments on the Testnet URL settled exactly as their reviews showed (Dec 26). See [d2-evidence.md §5](./d2-evidence.md#5-testnet-references-438)
- ☑ Lifecycle notices for confirmed events only — `LifecycleNotice` queue keyed by (event, recipient); unit + Postgres integration tests (#438). See [d2-evidence.md §6](./d2-evidence.md#6-lifecycle-notice-queue-438)
- ◐ Screenshots or recording (☑); PR links and CI output — PRs in [d2-evidence.md §8](./d2-evidence.md#8-prs); local screenshots in the [user testing guide](./user-testing-guide-w1-w2.docx); dashboard and the Standard, Winner takes all and Custom payouts captured on the Testnet URL ([d2-evidence.md §9](./d2-evidence.md#9-screenshots)); CI output still to attach

## Deliverable 3: Public tournament discovery (#439–#443)

Index against SOW §4.3: [d3-evidence.md](./d3-evidence.md) (started in #440/#441, completed in #443).

- ☑ Public browse URL — https://beta.app.ggg.quest/discover (#441)
- ☑ Search / filter / sort / pagination / reset / empty / error examples — page, service and schema tests (#440, #441); captures in [d3-evidence.md §2](./d3-evidence.md#2-discovery-page-441)
- ☑ Organizer public-name examples — field, creation validation (no email/link/phone) and "Hosted by" on the public page (#439); discovery cards show it (#441), captured in [d3-evidence.md §2](./d3-evidence.md#2-discovery-page-441)
- ☑ Eligibility: only listed + confirmed + active + unexpired + not full appear (UI **and** API) — one service behind both; Postgres fixture per excluded state, incl. direct API requests with widening parameters (#440)
- ☑ Privacy check: no contact fields in public responses — explicit select and allowlist serializer; response-shape test on real data (#440); [sample](./d3-evidence.md#1-public-directory-api-440)
- ☑ Unlisted excluded from discovery but works by direct link — `UNLISTED` default (migration + creation), direct-link page and detail tests (#439); excluded from discovery, including API requests (#440); three Unlisted tournaments joined by direct link on the Testnet URL ([d2-evidence.md §5](./d2-evidence.md#5-testnet-references-438))
- ☑ Negative checks: expired, full, ineligible join attempt — expired and full excluded from discovery (#440); full, past-deadline, cancelled and finished joins refused before signing and before broadcast, Unlisted still joinable by link (#442, [d3-evidence §3](./d3-evidence.md#3-join-time-eligibility-recheck-442))
- ☑ Browse → verified email → wallet approval → confirmed Testnet join tx reference — flow states and server rechecks tested (#442); recorded by a tester on the Testnet URL, join [`0ef4bb79…3422`](https://stellar.expert/explorer/testnet/tx/0ef4bb79c9610f57f9e47bdb88905f010794efbc8e7c0da36d59fc86dcbe3422) ([d3-evidence §3](./d3-evidence.md#3-join-time-eligibility-recheck-442))
- ☑ First lifecycle notice to a controlled inbox and first owner-only PDF/.xlsx samples — sender limited to `NOTICE_ALLOWLIST`, owner-only report route, [synthetic samples](./samples/) (#443); redacted received notice in [d4-evidence.md §6](./d4-evidence.md#6-testnet-captures)
- ◐ PR links and CI output — #465 (#439), #466 (#440, #441); #467 (#442, #443) in [progress log](./progress-log.md#w3--d4d5--442-443-both-delivered-wed-dec-16-ahead-of-the-thufri-schedule)

## Deliverable 4: Email notices and reports (#444–#448)

Index against SOW §4.3: [d4-evidence.md](./d4-evidence.md) (started in #444/#445, reports in #446/#447).

- ☑ Redacted notices: confirmed registration, lifecycle update, cancellation / refund availability, results / payout — every type implemented and tested, [synthetic wording samples](./samples/d4-notice-samples.txt) (#444); received notices in [d4-evidence.md §6](./d4-evidence.md#6-testnet-captures)
- ◐ Send-status, dedup, bounded retry and failure-review records — Postgres integration tests and the `/admin/notices` review page (#445); accepted and received times captured on the Testnet deployment ([d4-evidence §6](./d4-evidence.md#6-testnet-captures)); a failed notice still to capture
- ☑ Case: email failure does not block a confirmed ledger action — a confirmed settlement stays unchanged after every email fails to the retry ceiling (#445, `lifecycle-notice-sender.integration.test.ts`)
- ☑ Populated + empty PDF and .xlsx samples (synthetic data) — populated, cancelled-with-refunds and empty pairs in [samples/](./samples/) (#446, [d4-evidence §4](./d4-evidence.md#4-owner-only-tournament-reports-446))
- ☑ Owner / non-owner / anonymous export tests — owner 200 for populated and empty events; anonymous 401; other organizer, player and admin 403 in both formats (#446, `tournament-report.integration.test.ts`, `report/route.test.ts`); owner download, signed-out refusal and another organizer's refusal captured on the Testnet deployment
- ☑ File-open checks; report dates, counts and totals match; amount precision; long identifiers intact; formula-injection handling — parity, precision, identifier and injection tests plus an independent pypdf/openpyxl check of all sample files ([output](./samples/d4-report-file-checks.txt)) (#447, [d4-evidence §5](./d4-evidence.md#5-report-integrity-447)); sample PDFs opened in Microsoft Edge and sample workbooks in WPS Spreadsheets
- ◐ PR links and CI output — #474, #476 (#444, #445), #478 (#446, #447); #448 PR in the [progress log](./progress-log.md); local regression in [evidence-index.md](./evidence-index.md#regression-run-dec-23-2026)

## Structured validation (#448)

- ◐ ≥ 3 first-time players and ≥ 3 organizers ran the [predeclared script](./validation-task-script.md) — six testers, all first-time players who also acted as organizers, recorded sessions using the weekly guides, not the script ([validation-results.md](./validation-results.md#tester-sessions))
- ◐ Anonymized results, blockers, feedback, decisions, fixes, retests or justified deferrals — feedback summarized as T1–T6; two fixes with retests and two no-change decisions recorded, other decisions still to record
- ☐ Agreed Testnet release revision recorded for acceptance
- ☑ Desktop, phone and 320 px accessibility checks across D1–D4, with fixes — [accessibility-review.md](./accessibility-review.md); a screen-reader pass is still to do
- ☑ Full regression on the #448 code, with confirmed Testnet journeys — [evidence-index.md](./evidence-index.md)
