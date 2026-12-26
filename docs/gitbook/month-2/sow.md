# Month 2 Statement of Work

The approved [Month 2 Instawards SOW (PDF)](https://github.com/artisam-ggg/ggg/blob/develop/docs/Month-2-Instawards-SOW.pdf) sets the scope for this sprint. This page quotes its main sections for easy reading; the PDF is the authoritative version. Section 2.1 of the PDF was written at submission, so it describes the sprint as proposed.

| | |
| --- | --- |
| Project | GGG (Good Game Guild) |
| Builder | Ramon N. Francisco / Artisam Labs |
| Ambassador chapter | Philippines |
| Ambassador Chapter Lead | Nelson Lumbres |
| Date submitted | 25 October 2026 |
| Requested budget | $5,000 (200 estimated hours at $25/hour) |
| Network | Stellar Testnet only |

## Problem

First-time users need clearer Testnet guidance and verified email contact before wallet confirmation. Organizers need to search their events, recover passwords, and export records. Players need a searchable public list with organizer names and notices about tournaments they have joined.

## Objective

By Day 30, organizers can find and report on their own Testnet tournaments, while players can discover listed events, verify email before wallet signing, join with a connected wallet, and receive relevant updates. Four acceptance criteria and linked tests, transactions, reports, and user feedback will demonstrate completion.

## Deliverables

### Deliverable 1 — Onboarding and account access

Extend the existing Join/Create guidance with a mobile-friendly, read-only readiness check showing the connected wallet address, selected network, Testnet XLM balance, and RPC availability. Add player email verification through an expiring, single-use link or code before GGG prepares a join transaction or requests wallet confirmation/signing. Bind verification to the player email, tournament, and selected wallet. Any change to those values requires re-verification. Include resend controls, expiry and reuse protection, and rate limits. Players remain account-free, and email verification does not grant wallet authority or alter wallet-authorized refund behavior. Add verified organizer-email enrollment for new and existing organizer accounts. Add Forgot Password and password-reset flows using single-use tokens, generic responses, the existing password policy, and session revocation after reset.

**Why this matters:** Players can complete setup with a verified contact address and clearer Testnet readiness information before joining. Organizers can enroll and recover application-account access without changing wallet-signing authority, escrow permissions, or fund-control rules.

**Evidence:** [D1 page](d1.md)

### Deliverable 2 — Organizer dashboard and payout review

Add an owner-only organizer dashboard for searching the organizer’s own tournaments by tournament name, game, or tournament ID. Add combined filters for status, game, asset, settlement-deadline date range, and confirmed-prize range. Include sorting, pagination, reset controls, and empty and error states. Add a Standard 60/30/10 payout option while retaining winner-takes-all and Custom payout options. Generate an ordered pre-signing payout review from the existing SDK payout vector. Retain existing payout validation and draft-creation behavior. Tournament editing, changes to deployed escrow terms, and changes to the contract ABI are excluded.

**Why this matters:** Organizers can locate their own Testnet tournaments and review payout settings before signing or deployment. Search results remain restricted to events owned by the authenticated organizer.

**Evidence:** [D2 page](d2.md)

### Deliverable 3 — Public tournament discovery

Add a Listed/Unlisted choice during tournament creation. Add a public, paginated Testnet directory for listed tournaments showing only: tournament name, game, organizer public name, entry fee and asset, latest confirmed prize pool and asset, settlement deadline and timezone, and participant count/capacity. Add search by tournament name, game, or organizer public name. Add filters for game, organizer, asset, settlement-deadline date range, prize range, and fee range, including free-entry events. Include sorting, reset controls, and empty and error states. Show only listed tournaments that are confirmed, active, unexpired, and not full; recheck eligibility immediately before joining. Preserve direct-link access for unlisted tournaments. Do not expose private contact fields. Joining still requires a connected Stellar Testnet wallet, verified email, and wallet approval.

**Why this matters:** Players can discover eligible opt-in Testnet tournaments without receiving a shared link, identify the public organizer name, and understand the requirements for joining. Listing is a limited discovery feature and does not create a privacy guarantee or demonstrate production traction.

**Evidence:** [D3 page](d3.md)

### Deliverable 4 — Email notices and reports

Send individual transactional emails to verified, confirmed participants for tournament lifecycle updates, confirmed registration, cancellation or refund availability, and confirmed results or payout status. Each notice will include the event name, organizer name, a concise status summary, and a safe event link. Record send status, deduplicate sends by event and recipient, and provide bounded retry and failure-review handling. Email delivery failure must not block a confirmed on-chain or ledger action. Add owner-only, per-tournament PDF and Excel (.xlsx) exports containing a dated Testnet snapshot; event and escrow details; all participants across paginated results; results; confirmed funding and prize-pool information; payouts; refunds; and transaction references. Reports may include recorded names and verified email addresses only for the authenticated tournament owner. PDF and Excel reports must use matching counts and totals, preserve amount precision and identifiers, prevent spreadsheet-formula injection, and support empty-report states.

**Why this matters:** Players receive relevant tournament notices at their own verified email addresses. Organizers receive consistent, owner-restricted Testnet records for review, reconciliation, and evidence collection.

**Evidence:** [D4 page](d4.md)

## Acceptance criteria

| Deliverable | Pass criteria |
| --- | --- |
| Deliverable 1 — Onboarding and account access | Join/Create guidance and disconnected, wrong-network, low-XLM and RPC-failure recovery work on mobile and by keyboard without signing/funding. A real inbox receives verification; unverified, expired, reused or changed email/wallet/tournament contexts cannot prepare/submit a GGG join or reach its signing prompt. Verified players can join without an app account. Organizer enrollment/reset, throttling, generic responses, token expiry/reuse rejection and old-session revocation pass tests. |
| Deliverable 2 — Organizer dashboard and payout review | Search, combined filters, inclusive date/amount boundaries, sorting, pagination and reset return owner-only fixtures; anonymous/non-owner access fails. Presets, Custom payout inputs, draft restore/clear, 1–10 ranks and 10,000 BPS validation pass. The signing review matches the SDK vector and confirmed Testnet deployment/settlement evidence. |
| Deliverable 3 — Public tournament discovery | Anonymous visitors see organizer names and can search/filter/sort/paginate by the specified fields. Unlisted, draft, full, expired, finished, cancelled and unconfirmed deployments are excluded, including API requests. Unlisted direct links work and public responses omit contacts. Complete filtered discovery, verified email and a confirmed Testnet join; show correct disconnected, wrong-network, stale eligibility, pending and failed states without premature registration confirmation. |
| Deliverable 4 — Email notices and reports | Controlled inboxes receive confirmed registration and supported confirmed lifecycle notices. Tests cover correct recipients, privacy, deduplication, bounded retries and failure review; record provider acceptance separately from actual receipt. Owners download PDF/.xlsx for populated and empty events; anonymous/non-owner requests fail. Both formats show the same snapshot, all records, exact amounts, counts and confirmed totals. Files open with readable PDF pages, usable Excel columns, safe literal text, pending labels and intact long identifiers. |
| Structured validation | At least three first-time players and three organizers complete a predeclared task script. Record anonymized results, blockers, feedback, decisions, fixes and retests or justified deferrals. Evidence demonstrates Testnet usability, not production user growth. |

## Budget by deliverable

| Deliverable | Hours | Amount |
| --- | --- | --- |
| Deliverable 1 | 50 | $1,250 |
| Deliverable 2 | 50 | $1,250 |
| Deliverable 3 | 40 | $1,000 |
| Deliverable 4 | 60 | $1,500 |
| **Total** | **200** | **$5,000** |

## Out of scope

| Item | Not included | Reason or note |
| --- | --- | --- |
| StellarWalletsKit multi-wallet support | A wallet abstraction layer that supports multiple Stellar wallets beyond Freighter (xBull, LOBSTR, etc.) through the StellarWalletsKit SDK. | Requires new signer abstraction, UI changes, and per-wallet testing; out of scope for this 30-day sprint |
| Mainnet deployment | Deploying the escrow contract and web app to Stellar Mainnet. | This sprint targets Testnet only; Mainnet deployment is planned as a future step once the hardened contract and SDK are validated. |
| Wagering, promotion, and acquisition | No betting, odds, games of chance, paid placement, paid acquisition, participant incentives, airdrops, token/NFT promotion, or Mainnet liquidity. | Keeps the scope aligned with the skill-based, non-wagering eligibility assumption and fixed engineering budget. |
| Broad directory or privacy guarantees | No matchmaking, moderation platform, invite-only enforcement, or claim that an unlisted tournament is private on Stellar. | The directory is a narrow, opt-in Testnet experiment with allowlisted public fields. |
| Additional scope boundaries | No tournament editing or mutable deployed escrow terms, new contract ABI, separate registration cutoff, cross-asset price conversion, marketing mail, scheduled reminders, SMS/push or custom report designer. Email verification applies to GGG app joins, not direct contract calls. | Use inclusive calendar dates in the displayed timezone and convert to UTC. Prize/fee ranges require an asset; prize means the latest confirmed pool, including confirmed sponsorship, not a guaranteed final amount. |

The weekly plan, risks and planned evidence are in sections 4.4 to 6 of the [PDF](https://github.com/artisam-ggg/ggg/blob/develop/docs/Month-2-Instawards-SOW.pdf).
