# Deliverable 3 Evidence Index: Public Tournament Discovery

Started with #440 and #441 (Week 3 · Days 2–3); #443 completes it. This page is
the D3 entry for the Chapter Lead's verification checklist (SOW §6.2). Every
claim links to a test, doc or Testnet reference. Items marked **to capture**
need a person on the public Testnet URL and are not yet evidence.

Testnet only. Nothing here is production traction. Redact emails, usernames and
wallet addresses before sharing anything outside the team.

Legend: ☑ evidence in repo · ◐ code and tests in repo, manual capture still owed · ☐ not started

## SOW §4.3 pass criteria → evidence

| # | D3 pass criterion (Month 2 SOW §4.3) | Status | Evidence |
| - | ------------------------------------ | ------ | -------- |
| 1 | Anonymous visitors see organizer names and can search/filter/sort/paginate by the specified fields | ◐ | [§2](#2-discovery-page-441). **To capture:** `/discover` screenshots on the Testnet URL |
| 2 | Unlisted, draft, full, expired, finished, cancelled and unconfirmed deployments are excluded, including API requests | ☑ | [§1](#1-public-directory-api-440) |
| 3 | Unlisted direct links work and public responses omit contacts | ☑ | Direct links: #439 ([progress log](./progress-log.md#w3--d1--439-listedunlisted-choice-at-creation-and-organizer-public-name)). Contacts: [§1](#1-public-directory-api-440) |
| 4 | Filtered discovery → verified email → confirmed Testnet join, with correct disconnected, wrong-network, stale-eligibility, pending and failed states | ☐ | #442 |

## 1. Public directory API (#440)

`GET /api/tournaments/public` is anonymous and read-only.

- **Eligibility.** The database query fixes it: Listed, `ACTIVE`, confirmed
  deployment (`contractId` and `deadlineConfirmedAt` set), settlement deadline
  in the future, and a public host name. Full tournaments are dropped in the
  service. Query parameters cannot relax either rule; unknown ones are ignored.
  Code: `apps/web/src/server/services/public-directory.ts`.
- **Fields.** Only `id`, `name`, `gameTitle`, `organizerPublicName`, `asset`,
  `entryFee`, `prizePool`, `settlementDeadline` (ISO 8601, UTC),
  `participantCount` and `maxParticipants`. The Prisma `select` never reads
  contact or account fields; the serializer copies each field by name.
- **Tests.**
  - `public-directory.integration.test.ts` (Postgres 17): one eligible
    tournament beside one each of Unlisted, draft, pending deploy, unconfirmed
    deadline, full, expired, finished and cancelled. Only the eligible one
    returns, through the service and through `GET` with
    `status=CANCELLED&visibility=UNLISTED&includeFull=true&organizerId=x`. The
    raw response text contains no participant email or contact number,
    organizer username or email, wallet address or contract ID. Removing the
    Listed rule makes 3 of these tests fail.
  - `public-directory.test.ts`: the exact eligibility `where` (deadline
    strictly after now), no private field in the `select`, allowlisted keys
    even if a row carried extra fields, every filter with both boundaries,
    every sort and tiebreaker, pages and facets.
  - `route.test.ts`: no session needed, 400 / 429 (hashed-IP key) / 500 / 405,
    and the directory stays up if the rate-limit store is down.
  - Run on 2026-12-15: web unit 1601/1601, web integration 109/109.

**Sample public response** (synthetic Testnet fixture: two listed tournaments
and one Unlisted one, which is absent; one participant has an email and contact
number, which are absent):

```json
{
  "ok": true,
  "data": {
    "items": [
      {
        "id": "cmxo0bc6k00011owl2c7k965n",
        "name": "Friday Night Fights",
        "gameTitle": "Street Fighter 6",
        "organizerPublicName": "Sample Esports",
        "asset": "XLM",
        "entryFee": "50000000",
        "prizePool": "300000000",
        "settlementDeadline": "2026-12-19T12:00:00.000Z",
        "participantCount": 2,
        "maxParticipants": 16
      },
      {
        "id": "cmxo0bc7400051owlzs31qwk9",
        "name": "Free Saturday Open",
        "gameTitle": "Tekken 8",
        "organizerPublicName": "Sample Esports",
        "asset": "USDC",
        "entryFee": "0",
        "prizePool": "0",
        "settlementDeadline": "2026-12-20T09:00:00.000Z",
        "participantCount": 0,
        "maxParticipants": null
      }
    ],
    "page": 1,
    "pageSize": 20,
    "total": 2,
    "totalPages": 1,
    "facets": {
      "games": ["Street Fighter 6", "Tekken 8"],
      "organizers": ["Sample Esports"]
    }
  }
}
```

Amounts are stroops (7 decimals): a 5 XLM fee with 2 confirmed entries plus
20 XLM of confirmed sponsorship gives a 30 XLM pool.

## 2. Discovery page (#441)

- `/discover`: search by tournament name, game or organizer public name;
  filters for game, organizer, currency, free entry only, entry fee and prize
  pool ranges, and settlement-deadline dates as whole days in the viewer's
  timezone; ten sorts; 10/20/50 per page; Previous/Next; Clear filters and
  Reset to defaults; invalid-filter, load-failure, no-match, empty and
  past-the-end states.
- Tests: `app/discover/page.test.tsx` (anonymous render, every control
  labelled, values kept, clear/reset links, timezone display, all states,
  paging links), `PublicTournamentCard.test.tsx`, and the home-page and
  tournament-page navigation tests.
- **To capture:** screenshots at phone and desktop widths (results, filters
  applied, free entry, empty, invalid filter, page 2) and a keyboard
  walkthrough on the Testnet URL.
