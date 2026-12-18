# Public tournament directory — design (Month 2 W3 D2–D3, #440 and #441)

Approved in conversation on 2026-12-15.

## Intent

Let a visitor find a tournament to join without being sent a direct link
(Deliverable 3, public discovery). #440 is the anonymous directory API; #441 is
the discovery page on top of it. Testnet only: nothing here is production
traction.

## Goals

- Anonymous `GET /api/tournaments/public` that returns only eligible tournaments
  and only allowlisted fields, with pagination.
- Anonymous `/discover` page: search, filters, sorting, pagination, reset,
  empty and error states, mobile and keyboard friendly.

## Non-goals and anti-goals

- No schema change, contract ABI change, wallet-signing, escrow or refund change.
- No live Testnet read while browsing; use confirmed persisted data only.
- Anti-goal: any path (page or direct API call, any query string) that returns an
  unlisted, draft, unconfirmed, full, expired, finished or cancelled tournament,
  or any organizer/participant contact field.
- Not in this scope: cover images, referee, payout split (#359 suggests them;
  #440's "fields only" rule excludes them).

## Approaches considered

| Approach | Trade-off |
| --- | --- |
| **A. Database selects eligible rows; the app filters, prices, sorts and pages (chosen)** | Reuses the dashboard's confirmed-pool calculation with no schema change; slows only with thousands of listed tournaments. |
| B. Everything in one SQL query | Scales better, but duplicates the pool calculation in SQL. |
| C. Store the pool on each tournament | Fastest reads, but needs a migration, backfill and event-recording changes. |

Picked A.

## Design

**Eligibility (database `where`, never relaxed by query params):**
`visibility = LISTED`, `status = ACTIVE`, `contractId` and `deadlineConfirmedAt`
set (confirmed deployment), `settlementDeadline > now`, `organizerPublicName` set.
**Not full** (app): no cap, or confirmed participants < cap. Unknown query params
are ignored.

**Allowlisted item** (explicit serializer over an explicit Prisma `select`; no
contact fields are ever read): `id` (for the link), `name`, `gameTitle`,
`organizerPublicName`, `asset`, `entryFee`, `prizePool` (latest confirmed pool:
confirmed entry fees + confirmed sponsorship − confirmed distributions, same
formula as the dashboard), `settlementDeadline` (ISO 8601, UTC), `participantCount`,
`maxParticipants`.

**Query (shared by API and page):** `search` (name, game or organizer public
name), `game`, `organizer`, `asset`, `deadlineFrom`/`deadlineTo` (inclusive days
in `tz`, converted to UTC), `prizeMin`/`prizeMax` and `feeMin`/`feeMax` (need an
asset), `free=1` or a zero-only fee range for free entry in any asset, `sort`
(default soonest deadline; also latest deadline, newest, prize, fee, name, game,
organizer; ties by deadline, newest, then ID), `page` (1-based), `pageSize`
(10/20/50, default 20).

**API response:** `{ items, page, pageSize, total, totalPages, facets: { games,
organizers } }`; facets come from the eligible set so the page can offer game and
organizer choices. Rate-limited per hashed IP; a rate-limit store outage does not
hide the directory. Other methods return 405.

**Page:** `/discover`, linked from the home page. Server-rendered GET form (works
without JavaScript), result count, cards linking to `/tournaments/[id]`,
Previous/Next with "Page X of Y". Clear filters keeps sort, page size and
timezone; Reset to defaults clears everything. A tournament page's Back button
goes to `/discover` for everyone except the organizer, who still returns to the
dashboard.

## Left to the builder

Exact copy, card layout within the existing design system, rate-limit numbers.

## Delivery

One branch `440-441-public-directory` from `staging`, one commit per issue, PR
into `staging` (webnxt-2030/ggg) and the public mirror PR into `develop`
(artisam-ggg/ggg), then close both issues and update the progress log.
