# Public Tournament Directory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An anonymous directory API (#440) and a `/discover` page (#441) that list only eligible, listed tournaments with allowlisted fields.

**Architecture:** The database selects eligible rows (listed, active, confirmed, unexpired). A service filters out full tournaments, computes the confirmed pool with the dashboard's formula, applies filters, sorts and pages in memory. The API route and the server-rendered page share one zod query schema and one service call.

**Tech Stack:** Next.js App Router (server components, route handlers), Prisma 7 / Postgres, zod 4, Vitest + Testing Library, Redis rate limiting.

**Spec:** `docs/superpowers/specs/2026-12-15-public-tournament-directory-design.md`

## Global Constraints

- Testnet only; nothing may be represented as production traction.
- No schema change, contract ABI change, wallet-signing, escrow or refund change.
- No live Testnet read while browsing.
- Item fields only: `id`, `name`, `gameTitle`, `organizerPublicName`, `asset`, `entryFee`, `prizePool`, `settlementDeadline`, `participantCount`, `maxParticipants`.
- Amounts are stroop strings (7 decimals); filter inputs are decimal strings in asset units.
- Prize and fee ranges need an asset, except free entry (`free=1` or a zero-only fee range).
- Commits: one per issue, on `440-441-public-directory`.

## Review Focus

- A deadline equal to "now" is expired: eligibility uses `settlementDeadline > now` (service test pins it).
- A page number past the end (a tournament filled between loads) renders a "past the end" state with a link to page 1, not an empty list (page test).
- Search text with `%`, `_`, regex characters or mixed case matches literally and case-insensitively (service test).
- Prize and fee sorts never compare amounts across assets: rows group by asset first (service test).
- Game and organizer filters match case-insensitively, so a facet value always finds its rows (service test).

---

### Task 1: Shared confirmed-ledger totals

**Files:**
- Modify: `apps/web/src/server/services/tournaments.ts`
- Test: `apps/web/src/server/services/tournaments.test.ts`

**Interfaces:**
- Produces: `confirmedLedgerTotals(t: { entryFee: bigint; participantCount: number; payouts: { amount: bigint }[]; events: { type?: string; payload: unknown }[] }): { refundClaims: { player: string; amount: string }[]; sponsorship: { funded: bigint; returned: bigint }; totalCollected: bigint; totalPaidOut: bigint; totalRefunded: bigint; pool: bigint }`

- [ ] Write failing test `confirmedLedgerTotals: pool is entry fees plus confirmed sponsorship less distributions, floored at 0` (3 participants × 1 XLM + 7 XLM funded → pool 100000000n; payouts exceeding collected → 0n).
- [ ] Run `pnpm vitest run src/server/services/tournaments.test.ts` → FAIL (not exported).
- [ ] Extract the formula from `toOrganizerListItem` into `confirmedLedgerTotals`; `toOrganizerListItem` calls it.
- [ ] Run the file again → all existing dashboard tests and the new one PASS.

### Task 2: Directory query schema

**Files:**
- Create: `apps/web/src/lib/validation/public-directory.ts`
- Modify: `apps/web/src/lib/validation/tournament.ts` (export `filterAmount`, `checkAmountOrder`, `isZeroAmount`, `emptyToUndefined`)
- Test: `apps/web/src/lib/validation/public-directory.test.ts`

**Interfaces:**
- Produces: `publicDirectoryQuerySchema`, `type PublicDirectoryQuery`, `PUBLIC_SORTS` (`deadline_asc` default, `deadline_desc`, `created_desc`, `prize_desc`, `prize_asc`, `fee_asc`, `fee_desc`, `name_asc`, `game_asc`, `organizer_asc`), `type PublicSort`, `PUBLIC_PAGE_SIZES = [10, 20, 50]`, `DEFAULT_PUBLIC_PAGE_SIZE = 20`, `MAX_PUBLIC_PAGE = 10_000`.

- [ ] Write failing tests: defaults (`page 1`, `pageSize 20`, `sort deadline_asc`, `tz UTC`); prize range without asset → issue on `asset`; fee range without asset → issue unless free-entry (`feeMax=0`, or `free=1`); `free=1` with a fee range → error; min > max → error; `page=0`, `pageSize=51`, unknown sort, bad tz, `deadlineFrom > deadlineTo` → error; unknown keys (`status`, `visibility`, `organizerId`) stripped from the parsed value.
- [ ] Run → FAIL. Implement. Run → PASS.

### Task 3: Directory service

**Files:**
- Create: `apps/web/src/server/services/public-directory.ts`
- Test: `apps/web/src/server/services/public-directory.test.ts` (mocked `@/lib/db`)

**Interfaces:**
- Consumes: Task 1 `confirmedLedgerTotals`, Task 2 schema types, `zonedDateRangeToUtc`, `filterPriceToStroops`.
- Produces: `PUBLIC_DIRECTORY_FIELDS` (readonly tuple of the ten item keys), `type PublicDirectoryItem`, `type PublicDirectoryPage = { items; page; pageSize; total; totalPages; facets: { games: string[]; organizers: string[] } }`, `publicDirectoryWhere(now: Date): Prisma.TournamentWhereInput`, `listPublicTournaments(q: PublicDirectoryQuery, now?: Date): Promise<PublicDirectoryPage>`.

- [ ] Write failing tests: the `findMany` call uses `publicDirectoryWhere(now)` (LISTED, ACTIVE, contractId and deadlineConfirmedAt not null, deadline `gt` now, organizerPublicName not null) and a `select` with no `email`, `contactNumber`, `organizer`, `organizerId`, `organizerAddr`, `refereeAddr`, `participants`; full rows dropped, null cap kept; each item's keys equal `PUBLIC_DIRECTORY_FIELDS`; search across name/game/organizer, literal and case-insensitive; game/organizer case-insensitive; asset; deadline days in `Asia/Manila` inclusive at both ends; fee and prize ranges inclusive at both bounds; free entry; prize/fee sorts grouped by asset; ties ordered by deadline, newest, ID; pages of `pageSize` with `total`/`totalPages`; facets from the eligible, not-full set, de-duplicated and sorted.
- [ ] Run → FAIL. Implement. Run → PASS.

### Task 4: API route, rate limit, database tests (closes #440)

**Files:**
- Create: `apps/web/src/app/api/tournaments/public/route.ts`, `route.test.ts`
- Modify: `apps/web/src/lib/rate-limit-policies.ts` (`publicDirectoryIp: { limit: 120, windowSec: 60 }`)
- Create: `apps/web/src/server/services/public-directory.integration.test.ts`

- [ ] Route unit tests: no session needed (auth guard never imported); 400 `INVALID_REQUEST` with the first zod message; 429 when limited, key `public-directory:ip:<sha256>`; rate-limit store error falls through; 500 `INTERNAL_ERROR` with a generic message; POST/PUT/PATCH/DELETE → 405.
- [ ] Integration tests (real Postgres): one eligible fixture plus one each of unlisted, draft, unconfirmed (ACTIVE without `deadlineConfirmedAt`, and DRAFT with `pendingDeployTxHash`), full, expired, finished, cancelled — only the eligible one returns, including through `GET` with `status=CANCELLED&visibility=UNLISTED`; response JSON contains none of the participant's email, contact number, organizer username/email, or the organizer/referee addresses.
- [ ] Run unit + integration → PASS; `tsc --noEmit`, `eslint` on changed files.
- [ ] Commit `feat(discovery): public tournament directory API with allowlisted fields and eligibility rules (#440)` with the spec and plan.

### Task 5: Public tournament card

**Files:**
- Create: `apps/web/src/components/tournament/PublicTournamentCard.tsx`, `.test.tsx`

**Interfaces:**
- Produces: `PublicTournamentCard({ t, timeZone }: { t: PublicDirectoryItem; timeZone: string })`, `formatDeadline(iso: string, timeZone: string): string`.

- [ ] Tests: links to `/tournaments/<id>` with an accessible name containing the tournament name; shows "Hosted by <organizerPublicName>"; "Free entry" for `"0"`, else `10 XLM`; "Confirmed prize pool"; deadline in the given zone with the zone named; `3 / 16 players` or `3 players · no cap`.
- [ ] Run → FAIL. Implement. Run → PASS.

### Task 6: `/discover` page

**Files:**
- Create: `apps/web/src/app/discover/page.tsx`, `page.test.tsx`

- [ ] Tests: anonymous render (no auth import); h1 "Discover tournaments" and a Testnet note; filter form fields with labels (search, game and organizer selects from facets, currency, free entry checkbox, fee and prize ranges, deadline dates, sort, per page); "N tournaments" count; Clear filters keeps `sort`, `pageSize`, `tz`; Reset → `/discover`; invalid query → alert with the zod message; service throws → alert with Try again; no rows with filters vs without → different messages; page past end → "Back to the first page"; Previous/Next links keep filters and show "Page X of Y".
- [ ] Run → FAIL. Implement. Run → PASS.

### Task 7: Navigation (closes #441)

**Files:**
- Modify: `apps/web/src/app/page.tsx` (+ test), `apps/web/src/app/tournaments/[id]/page.tsx` (+ test)

- [ ] Tests: landing page has "Browse tournaments" → `/discover`; detail Back → `/discover` for a visitor and `/tournaments` for the organizer.
- [ ] Run → FAIL. Implement. Run full web suite, typecheck, lint → PASS.
- [ ] Commit `feat(discovery): public directory page with search, filters, sorting and reset (#441)`.

### Task 8: Evidence and delivery

- [ ] `docs/month-2/d3-evidence.md` (sample public response, test output), progress-log entries and status rows for W3 D2/D3, evidence-checklist ticks; commit.
- [ ] Push; PR into `staging` (webnxt-2030/ggg); mirror PR into `develop` (artisam-ggg/ggg) with only these commits; close #440 and #441 with summaries.
