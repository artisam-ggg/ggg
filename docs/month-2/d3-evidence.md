# Deliverable 3 Evidence Index: Public Tournament Discovery

Started with #440 and #441 (Week 3 · Days 2–3), completed with #442 and #443
(Days 4–5). This page is
the D3 entry for the Chapter Lead's verification checklist (SOW §6.2). Every
claim links to a test, doc or Testnet reference. Items marked **to capture**
need a person on the public Testnet URL and are not yet evidence.

Testnet only. Nothing here is production traction. Redact emails, usernames and
wallet addresses before sharing anything outside the team.

Legend: ☑ evidence in repo · ◐ code and tests in repo, manual capture still owed · ☐ not started

## SOW §4.3 pass criteria → evidence

| # | D3 pass criterion (Month 2 SOW §4.3) | Status | Evidence |
| - | ------------------------------------ | ------ | -------- |
| 1 | Anonymous visitors see organizer names and can search/filter/sort/paginate by the specified fields | ☑ | [§2](#2-discovery-page-441), with `/discover` captures from the Testnet URL |
| 2 | Unlisted, draft, full, expired, finished, cancelled and unconfirmed deployments are excluded, including API requests | ☑ | [§1](#1-public-directory-api-440) |
| 3 | Unlisted direct links work and public responses omit contacts | ☑ | Direct links: #439 ([progress log](./progress-log.md#w3--d1--439-listedunlisted-choice-at-creation-and-organizer-public-name)). Contacts: [§1](#1-public-directory-api-440) |
| 4 | Filtered discovery → verified email → confirmed Testnet join, with correct disconnected, wrong-network, stale-eligibility, pending and failed states | ☑ | [§3](#3-join-time-eligibility-recheck-442). Automated discovery-to-join run with confirmed Testnet joins: #448, [evidence-index.md](./evidence-index.md#testnet-journeys-on-this-code). A tester did it on the Testnet URL, recorded ([§3](#3-join-time-eligibility-recheck-442)), join [`0ef4bb79…3422`](https://stellar.expert/explorer/testnet/tx/0ef4bb79c9610f57f9e47bdb88905f010794efbc8e7c0da36d59fc86dcbe3422) |
| 5 | Negative checks: Unlisted visibility, expired/full events, ineligible join attempts | ☑ | [§1](#1-public-directory-api-440), [§3](#3-join-time-eligibility-recheck-442) |
| 6 | First lifecycle notice and first PDF/.xlsx report samples (early previews for D4) | ☑ | [§4](#4-first-notices-and-report-samples-443), with a redacted screenshot of a received Testnet notice |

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
- **Captured on the Testnet URL.** Files are in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct), under `Testing Captures`:

| Capture | Files |
| ------- | ----- |
| Results, search, filters applied, free entry, empty and invalid filter, each at desktop and phone size (Dec 26) | `d3-discover-*`: [empty desktop](https://drive.google.com/file/d/1k2by06jG6mo_MNnX1fn1vG5PgK3rMG_s/view) · [empty phone](https://drive.google.com/file/d/1B4fOw7KMzzkUYLGfhq7msoTEsjInNZ2M/view) · [filtered desktop](https://drive.google.com/file/d/1a_2hah75soRjlHwSipoScLKp61MO927b/view) · [filtered phone](https://drive.google.com/file/d/14Mq6VR1ESjxq3izd8oTCsWapnQG7XW8E/view) · [free entry desktop](https://drive.google.com/file/d/1XgqOjLa1CUuNeYLI5QradbETnowHEw4v/view) · [free entry phone](https://drive.google.com/file/d/13HW6nF6m8uKseWlPTfnvX0646MHTr3U4/view) · [invalid filter desktop](https://drive.google.com/file/d/15sI7PIW5orq3Et73MCnoB1YmN4ean5v4/view) · [invalid filter phone](https://drive.google.com/file/d/1rgY9pMTKx6kzyvXe7YFRSi2Lk4JoCp8d/view) · [page 2](https://drive.google.com/file/d/13cybG5Ltiu1bKAn8t0JrhhaZtWZzoAAi/view) · [results desktop](https://drive.google.com/file/d/166oNAxOrLWaZxhcrQXjgJGhv4cOa8THC/view) · [results phone](https://drive.google.com/file/d/1RgrGXkvEnslNKPaNRIjXlkPufZHV6ra8/view) · [search desktop](https://drive.google.com/file/d/1nYwUUonewZppHabVzAsjF3heGYrlhuvg/view) · [search phone](https://drive.google.com/file/d/1p70mZkaNkYZcQgbQHt1dTesF0aDkAOJF/view) |
| Page 2, phone size (Dec 26) | [`d3-discover-page-2-phone.png`](https://drive.google.com/file/d/1nviJnLBkOQvZo2B002ePZ4R-1LXphLt2/view) |
| Page 2, desktop, from a tester (Dec 17) | [`from-testers/d3-discover-page-2.png`](https://drive.google.com/file/d/13cybG5Ltiu1bKAn8t0JrhhaZtWZzoAAi/view) |
| Keyboard only: search → result → readiness re-check → Join form (Dec 26) | `d1-keyboard-*`: [01](https://drive.google.com/file/d/1-qdtCB_ePFPCW6GofvkgX-1PVFvkaeGb/view) · [02](https://drive.google.com/file/d/1fyt6wqqOWMJ781Qn9NdtyFE3bLjeNx7K/view) · [03](https://drive.google.com/file/d/1rG9sRXTiF1Nj6NcTq8OsF7LH0bEhUfgD/view) · [04](https://drive.google.com/file/d/1k0yEhbkfJ1YgGv7M26O7Wi0Eb72hy4gQ/view) · [05](https://drive.google.com/file/d/1ETXXCXxXx80pYLAyEMK4i1FnEGE6sDBC/view) |

  Phone captures use a phone-sized browser window, not a physical phone.

## 3. Join-time eligibility recheck (#442)

The directory can be stale by the time a player joins. Eligibility is re-read
from the database, never from the page the player opened:

| When | Where | On failure |
| ---- | ----- | ---------- |
| The player presses Join | `GET /api/tournaments/[id]/join/eligibility` (read-only) and a local deadline check | "Registration closed" before any verification email or wallet prompt |
| The join is prepared | `POST /join`, before the email proof is used, and again under the join lock after the transaction is built | `409 JOIN_INELIGIBLE`; nothing recorded, nothing to sign |
| A signed join is first broadcast | `POST /submit` (intent `join`), under the join lock | `409 JOIN_INELIGIBLE`; not broadcast. A join already broadcast is still reconciled |

- Rule (`join-eligibility.ts`): active, deployed, settlement deadline still in
  the future, confirmed participants below the cap. This mirrors the escrow
  contract's own `join_tournament` checks (`require_before_deadline`,
  `MaxPlayersReached`, finished/cancelled), so the app refuses what the chain
  would refuse, before the player signs. Visibility is not part of the rule:
  an **Unlisted tournament stays joinable by its direct link** (#439).
- UI states on the join card, none of which shows "Registration confirmed"
  early: disconnected wallet, wrong network (Varial on another network),
  stale eligibility ("Registration closed: this tournament is full / its
  settlement deadline has passed / was cancelled … Nothing was signed and no
  entry fee was sent"), pending (awaiting confirmation, no second submit) and
  failed (with the failed transaction link). Joining still needs a connected
  Testnet wallet, a Gmail verification bound to the wallet and tournament
  (#431), and a wallet signature.
- Tests:
  - `join-eligibility.test.ts`: every reason, uncapped tournaments, cancelled
    before deadline.
  - `sdk-routes.test.ts`: full, past-deadline, cancelled and finished joins
    are refused before the email proof is read or a transaction is built; a
    tournament that fills while the join is being built is not recorded; an
    Unlisted tournament can be joined; a stale signed join is not broadcast;
    an already-broadcast join is still reconciled after the deadline; the
    eligibility GET (eligible, full, 404, 429).
  - `JoinCard.test.tsx`: closed state from the recheck, from the past
    deadline (no request), from prepare (no signature) and from submit (not
    confirmed); wrong network shown as an error, not confirmed; a recheck
    outage does not block (the server rechecks).
  - `join-eligibility.integration.test.ts` (Postgres 17): open, Unlisted (joinable,
    absent from the directory), full, expired, cancelled, unknown, and a place
    taken after the page was loaded.
- **Recorded on the Testnet URL by a tester (Dec 19, 2026):** [tester T4, video 2](https://www.loom.com/share/ca433eb7369f48e38735e17d57b9ff8e).
  Filters are applied and cleared from about 2:30 to 4:10. The join runs from about 5:20
  to 6:10: `/discover` → Test 9 Tourna → player details → Varial connected → emailed code →
  approval in Varial → "Registration confirmed".
  - Tournament: [Test 9 Tourna](https://beta.app.ggg.quest/tournaments/cmxrdi0fl000i15ms4xwyeg9t),
    contract [`CBL5PGIQ…2RUF`](https://stellar.expert/explorer/testnet/contract/CBL5PGIQLRLAO7P2KRTCGX5DFX2NRVPRIR2NLOS552TQJS2WWM6H2RUF).
  - Join: [`0ef4bb79…3422`](https://stellar.expert/explorer/testnet/tx/0ef4bb79c9610f57f9e47bdb88905f010794efbc8e7c0da36d59fc86dcbe3422),
    successful, 11:15:45 UTC. It is the only join on this contract, and its wallet matches the recording.
  - The filters were cleared before this tournament was opened from the full list.
- A full tournament showing "Full — registration closed", from a tester (Dec 17):
  [`from-testers/d3-full-registration-closed.png`](https://drive.google.com/file/d/1o6C5iMjpzSyQS7MTiE8yXIhF2IKLPK6_/view) in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct),
  under `Testing Captures`.

### Tester recordings, Week 3

Two testers followed the Week 3 guide.

| Tester | Date | Recording |
| ------ | ---- | --------- |
| T3 | Dec 17 | [9 videos, by guide part](https://www.loom.com/share/folder/5ae1bb38279d48eaaed98a6dba535758) |
| T4 | Dec 19 | [video 1, 9 min](https://www.loom.com/share/42b10ddd9df24b37b649dd11fa6fc846) · [video 2, 7 min](https://www.loom.com/share/ca433eb7369f48e38735e17d57b9ff8e) |

The recordings are unedited and show the testers' own screens. All six testers
agreed to share them. Feedback: [validation-results.md](./validation-results.md#tester-sessions).

## 4. First notices and report samples (#443)

Early previews for Deliverable 4. Testnet only.

**Lifecycle notices.** The subscriber already queues one notice per recipient
for each confirmed on-chain event (#438). `pnpm --filter web notices:send`
now sends them, but only to the inboxes listed in `NOTICE_ALLOWLIST`
(controlled team inboxes; empty sends nothing). Everyone else stays `PENDING`
for the Week 4 rollout. (Update, Dec 21: the allowlist was removed in Week 4, so
every verified recipient is now emailed.) Each notice is claimed before sending so it is never
sent twice; a rejected send is marked `FAILED`; an accepted one links its
`EmailDelivery` row (`kind: NOTICE`). The wording names the tournament and
links the receipt, and contains no other person's wallet, email or contact.

- Redacted preview: [samples/d3-notice-sample.txt](./samples/d3-notice-sample.txt)
- Tests: `lifecycle-notice-content.test.ts` (wording for every event and role,
  allowlist parsing) and `lifecycle-notice-sender.integration.test.ts`
  (allowlisted only, delivery recorded, no double send, failure marked, empty
  allowlist sends nothing).
- Received on the Testnet URL (Dec 24): a tester's "Registration confirmed" email,
  [`from-testers/d4-notice-registration-player.png`](https://drive.google.com/file/d/1IB2NsVU9hFNOlv95vT2EcG441_Fj-eS6/view) in the [evidence folder](https://drive.google.com/drive/folders/1sW7nv_fetTwDcUFnjI5eNy0vmEpgK2Ct),
  under `Testing Captures`. All received notices: [d4-evidence.md §6](./d4-evidence.md#6-testnet-captures).

**Owner-only report.** `GET /api/tournaments/[id]/report?format=pdf|xlsx`
(links on the tournament page, organizer only). It contains the tournament
summary and confirmed totals, confirmed participants (with contact details,
as on the organizer roster), confirmed ledger events, payouts and lifecycle
notices. Pending joins are excluded. It reuses the admin export's PDF and
Excel code (now `report-kit.ts`): embedded Noto fonts with a CJK fallback,
long hashes wrapped, a lossless `report.json` inside the PDF, and text-only
spreadsheet cells, so phone numbers and formula-looking names stay as typed.
(Update, Dec 22: #446 adds escrow details, results, funding, refunds and
transaction references, and #447 escapes formula-looking text with a leading
apostrophe. The D3 samples below are kept as delivered; see
[d4-evidence §4–§5](./d4-evidence.md#4-owner-only-tournament-reports-446).)

- Samples from a synthetic Testnet-shaped tournament (made-up names, emails,
  wallets and hashes): [PDF](./samples/d3-tournament-report-sample.pdf),
  [Excel](./samples/d3-tournament-report-sample.xlsx). Regenerate with
  `pnpm --filter web report:samples`.
- Tests: `tournament-report.test.ts` / `tournament-report-pdf.test.ts` (sheet
  names, headers, rows, Unicode, formula text kept as text, summary totals,
  valid PDF with attachment, empty report) and
  `tournament-report.integration.test.ts` (owner gets PDF and .xlsx with
  private no-store headers; another organizer 403; signed out 401; unknown
  404; bad format 400; pending joins excluded).
