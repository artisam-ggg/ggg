# Features Log

Running log of shipped features (append one entry per change), per the auto-dev workflow.

## Issue #351 - Post-Instawards release report

Added a dated GitBook release record for the UX, onboarding, and developer-discovery promotion. It maps the SDK CTA, simplified creation copy, Guidelines, role manuals, role-journey smoke coverage, related layout refinements, CI, public endpoints, and the separate historical #347 Testnet evidence. The completed Week 4 validation package remains unchanged as the canonical SOW record.

## Issue #363 - Player participation confidence and follow-through

Confirmed joins now produce a persistent registration summary with the public tournament link,
Stellar transaction receipt, settlement deadline, and explicit notice that the entry fee is held
by the tournament's Soroban escrow rather than GGG. A public My Tournaments view lets a connected
wallet find its confirmed registrations, payouts, and refund eligibility without an app login,
signature, stored wallet claim, or personal profile. Pending and failed transactions remain
distinct from confirmed participation, with safe explorer receipts and recovery guidance.

## Issue #360 - Wallet status, network recovery, and transaction guidance

Create, join, referee, settlement, and refund journeys now share a compact wallet status that
identifies the required Stellar network and supports re-checking after an account or network
change. Each signing boundary explains what the transaction does and confirms that GGG cannot
access private keys or sign for users. Wrong-network, rejected connection, rejected signature,
wrong-wallet, pending, and confirmed states retain the existing server and contract authorization
boundaries while offering clearer recovery guidance.

## Issue #357 - Public tournament lifecycle clarity

Public tournament pages now summarize confirmed lifecycle state in plain language and explain
when joining, settlement, or refunds are available, complete, syncing, read-only, or temporarily
paused. Dashboard status chips use the same lifecycle wording, while Join, Referee, and Refund
controls explain their wallet and confirmation boundaries without changing authorization or
contract behavior.

## Issue #350 - Role-journey smoke coverage

Focused local smoke tests now protect the public SDK CTA and organizer, player,
referee, refund, and keyboard guidance paths. A companion verification record
defines a repeatable desktop/mobile manual QA matrix without sending a wallet
transaction, changing an authentication boundary, or repeating Testnet evidence.

## Issue #349 - Role-based operating guides

GitBook now has separate Testnet-only organizer, player, and referee guides, with prerequisites, numbered steps, expected results, wallet/login boundaries, and troubleshooting for pending transactions, wrong wallets, deadlines, and delayed status updates. The future concise in-app Guidelines modal in #348 can link to these canonical manuals rather than repeat them.

## Issue #346 - Simplify Create Tournament copy

The Create Tournament form now removes its redundant introductory sentence and condenses the deadline and payout-calculation helper copy. The form still identifies local-time input, on-chain UTC storage, the allowed one-hour-to-90-day window, automatic payout recalculation, and the Custom fallback; labels, validation, wallet signing, and deployment behavior are unchanged.

## Issue #345 - Homepage SDK call-to-action

The public marketing homepage presents a compact, developer-focused hero CTA alongside the primary app action, with supporting detail in the Features grid. Both links safely lead to the canonical `@goodgameguild/escrow-sdk` npm package page, explain that it is a reusable Stellar escrow SDK, and remain usable across responsive layouts without affecting wallets, sessions, contracts, or payouts.

## Homepage hero cover image

The supplied GGG cover image now replaces the public marketing homepage hero placeholder and provides the app landing-page hero background. Both keep contrast-preserving overlays so the tournament-creation copy and primary action remain readable.

## Issue #337 — Refresh refund status automatically

After a cancellation or deadline refund is submitted, the claim UI now keeps the action disabled while it refreshes the canonical server snapshot with bounded exponential backoff. Confirmed subscriber data ends the refresh cycle and updates the refund view without a manual browser reload. A transaction with a retryable confirmation error and known hash remains in the non-resubmittable pending state, while a definite submission failure is labeled separately and can be retried. After the automatic window expires, the page reports that processing is still underway and offers an explicit status-only refresh; timers are cleaned up on navigation and no refresh path prepares, signs, or submits another transaction.

## Issue #336 — Show prize shares and amounts by rank

Tournament creation, the public tournament page, and the referee settlement console now show every configured payout rank with its exact basis-point-derived percentage. When a confirmed prize pool is available, the public and referee views show token amounts using Stellar's seven-decimal precision; active-tournament estimates update from the same confirmed live pool events as the prize counter and mirror the contract's rank-one rounding-dust rule. Finished tournaments label and display persisted confirmed payout amounts instead of recalculating final results in the client. Each breakdown also makes the required 10,000 BPS / 100% total explicit and supports the full 1–10 rank range without changing contract or settlement policy.

The referee settlement console is available from the public tournament link without requiring a GGG account. Building a finalization still requires the configured connected referee wallet, and submitting it validates the signed XDR against the server-recorded prepared finalization before the contract independently checks the referee signature. Account authentication remains required for deploy, cancel, refund, and other protected mutations; public finalization retains per-tournament rate limiting and signed-transaction-derived idempotency.

## Issue #323 — Descending ranked prize shares

Tournament creation now offers Equal remainder, Descending ranked, and Custom payout modes. Descending mode divides the amount left after first place with descending integer weights, keeps every lower rank at or below the rank above it, recalculates when the first-place share or winner count changes, and assigns indivisible basis points to higher ranks. Drafts retain their exact mode and distribution, while editing a lower rank switches safely to Custom. The additive public SDK helper advances the workspace package source to `0.2.0`; registry publication remains a separate approved release action.

## Issue #309 — Epic 3 GitBook closeout

Added a public SDK integration guide for `@goodgameguild/escrow-sdk@0.1.0` covering Node.js/Testnet setup, constructor deployment, the build → simulate/assemble → external sign → submit → confirm boundary, joins, 1–10 winner settlement, reads, cancellation and delegated deadline refunds, safe pending-transaction recovery, and Testnet resets. Refreshed the GitBook landing page, D2/D3 deliverables, Weeks 3–4, evidence index, reviewer path, flow/timeline, metrics, and changelog with the final npm, public source, matching deployment, health, demo, CI, contract, transaction, payout, and refund evidence. Retained the existing `gitbook-docs.yaml` space mapping. Live GitBook sync, desktop/mobile rendering, and published-link verification remain post-merge acceptance checks before #309 closes.

## Issue #226 — Release readiness (SDK published and staging deployed)

Prepared and published [`@goodgameguild/escrow-sdk@0.1.0`](https://www.npmjs.com/package/@goodgameguild/escrow-sdk/v/0.1.0) from exact reviewed revision `26f41f0` and immutable tag `goodgameguild-escrow-sdk-v0.1.0`. The registry artifact matches the reviewed tarball integrity, installs in a clean external consumer, passes the standalone SDK smoke test, and audits with zero production vulnerabilities. Local SDK, contract, subscriber, web, integration, typecheck, lint, build, audit, and health checks pass. The two #224 migrations were applied after a named Railway backup, and both Railway services run the reviewed application tree with the matching escrow WASM hash. The public health endpoint returned HTTP 200 after deployment.

The final funded Testnet run exercised the redeployed SDK-backed app with fresh in-memory-only identities: three ranked joins settled to exact 60/30/10 payouts, a distinct active instance paid a delegated post-deadline refund, and a third instance completed cancellation followed by its refund claim. Independent RPC reads confirmed every transaction and contract event, while app and SDK reads confirmed terminal state and zero remaining pools. Public transaction, contract, application, role, input, payout/refund, event, balance, and [edited demo-video evidence](https://drive.google.com/file/d/1NvTigSXywA8Uk5PpIhEwdjDpWx_DfKmd/view?usp=sharing) is in [the release and evidence record](instawards-evidence.md).

The subscriber initially crashed because its Railway build command installed the workspace package without building its `dist` output. The live command was corrected and the replacement deployment is healthy; the repository Railway configuration now builds `@goodgameguild/escrow-sdk` before starting the subscriber so future deployments retain that fix.

Corrected the SDK scope from the unavailable `@ggg` organization to the project-owned `@goodgameguild` organization across package metadata, workspace consumers, CI, examples, and documentation. The original Git tag remains immutable as a superseded candidate; the published release uses the new scope-specific tag created after merge and exact-revision CI.

## Issue #319 — Make payout-rank actions visibly interactive

Tournament creation now uses the shared button design system for adding and removing payout ranks. The controls have distinct plus/minus icons and treatments, responsive full-width mobile targets, and the design system's hover, focus-visible, pressed, and disabled states while preserving the existing 1–10 rank limits and keyboard-accessible names.

## Issue #320 — Automatic ranked prize shares

Changing first place or the number of payout ranks now divides the remaining integer basis points equally across later ranks, assigning indivisible BPS in rank order so every generated split totals exactly 10,000. One-winner tournaments stay at 100%; adding a second rank explicitly starts at 50/50, after which first place can be adjusted. Saved drafts retain valid calculated shares and in-progress manual edits, while invalid first-place values are rejected inline before submission. The reusable calculation and distribution validation live in `@goodgameguild/escrow-sdk`; the contract ABI and payout policy are unchanged.

## Issue #225 — Standalone Node escrow consumer

Added a package-only Node example that demonstrates Testnet constructor deployment, registration, 1–10 winner settlement with confirmed payout reads, and separate deadline-delegated and cancellation refund instances. Its external signer contract keeps account secrets outside the repository. The documented pack/install path and isolated mocked-RPC smoke exercise the SDK as a third-party consumer. An approved live Testnet run confirmed the one-winner settlement, delegated deadline refund, and cancellation/refund paths on separate instances; public hashes and on-chain read results are recorded in [the verification record](verification/issue-225-node-example-testnet.md).

## Issue #224 — SDK-backed reference app and ranked payouts

Tournament creation, joining, settlement, cancellation, refunds, reads, and signed submission now use `@goodgameguild/escrow-sdk`. The app retains its session, role and owner checks, prepared-transaction persistence, event reconciliation, and UI. New tournaments store ordered 1–10 positive payout shares, and a forward migration converts existing three-rank rows without changing payout records. The subscriber persists all ranks from confirmed finalized events. The creation form and settlement console support the same range; confirmed payouts display their rank. The app checks each deployed contract's WASM hash before using the current ABI, and older or unavailable instances are read-only in the UI. See `docs/verification/issue-224-reference-consumer.md` for migration, compatibility, and rollout notes.

The #315 review follow-up bounds prepared-transaction storage with one-hour opportunistic pruning and removes confirmed rows while retaining uncertain deployment rows for retry. Deployment recovery now preserves a pending hash when a rejected submission's lookup remains uncertain. Route regression coverage includes deployment recovery and common request-guard failures.

The follow-up integration suite also exercises the actual tournament HTTP handlers, SDK transaction builders and validators, PostgreSQL persistence, and Redis sessions/idempotency against disposable local services. Only the wallet-cookie boundary and Stellar RPC responses are simulated. It covers constructor-only deployment (with no legacy `initialize` operation), confirmed versus uncertain submission, join reconciliation, single- and multi-winner finalization, cancellation, refund claims, owner/IDOR checks, contract mismatch, and read-only legacy-WASM handling. CI runs it through the existing web integration gate; live Testnet transaction evidence remains separately operator-gated.

## SOW deadline-refund entrypoint

The escrow contract now exposes `claim_refund_after_deadline(player)` for active, unfinished tournaments at or after the inclusive deadline, matching the SOW's named entrypoint while preserving the existing `claim_refund(player)` ABI used by the app. Both paths pay only the registered player and share the same one-claim storage key and `refund_claimed` event. The generated SDK binding includes both methods; existing deployed instances retain their original WASM ABI. Contract tests cover the deadline boundary, permissionless caller, cancellation/finalization rejection, payout, event, and cross-entrypoint double-claim prevention. A fresh Testnet instance records a successful invocation of the named method in [transaction `813ec5f…325a6`](https://stellar.expert/explorer/testnet/tx/813ec5f5703a6e0504cae3d19fa602ba24e89420fab6c4f675eb49bb127325a6); the complete evidence is in the [verification record](verification/sow-deadline-refund-entrypoint.md).

## Issue #223 — Reusable escrow transaction APIs

The `@goodgameguild/escrow-sdk` package now exposes explicit RPC/network configuration, keyless build and simulation for constructor deployment, join, 1–10 winner settlement, cancellation, and refund claims, plus typed contract reads and explicit SAC resolution. Signed-XDR submission compares the signed body with the simulated build and checks the wallet-reported network before RPC; confirmed, failed, pending, and uncertain transactions can be reconciled by hash. Public errors use stable safe codes and omit RPC bodies and signed XDR. Mocked-RPC tests and a standalone packed-package consumer cover the exported surface. App authorization and persistence remain in the web app for #224.

## Issue #245 — Clear duplicate tournament participation

The join endpoint now checks the persisted participant record before building an unsigned join transaction. A wallet already recorded for the tournament receives a clear `409 CONFLICT` response (`You are already a participant in this tournament.`), avoiding an unnecessary signature and generic submission error. The Soroban contract remains the source of truth for races or subscriber lag.
## Issue #243 — Structured Soroban deployment failures

Tournament deployment submission now distinguishes malformed input/network errors, rejected signatures, protocol-malformed signed envelopes, simulation failures, RPC submission failures, on-chain failures, and confirmation timeouts with safe structured API errors. RPC rejection data is Zod-validated before classification and every rejection logs its safe protocol result code. A `txMalformed` response is returned as a non-retryable 400 that tells the organiser to refresh and sign a newly generated transaction; `txBadAuth` is reported as a rejected signature (which can include a wrong signing network), not as a confirmed network mismatch. The browser preserves the safe message and transaction hash, links to the relevant Stellar.Expert transaction when available, and continues to handle malformed proxy responses without exposing internals or JSON parser errors.

## Issue #239 — Inline referee wallet validation

Tournament creation now renders an invalid referee wallet error directly below its input. The input receives visible error styling, `aria-invalid`, and an `aria-describedby` link to the accessible alert; correcting the field clears that feedback.

## Issue #217 — Deadline reference-app wiring

Tournament creation now accepts UTC Unix-second deadlines, applies the one-hour minimum and #215's 90-day Testnet-safe horizon in the shared client/server schema, persists the exact instant, and sends the exact seconds to contract initialization. The API/UI expose confirmed deadlines and explicit legacy-contract state without inventing deadlines for pre-deadline deployments. Subscriber replay identity now uses the stable Soroban RPC event id with the transaction hash; confirmed `refund_claimed` events remain the source of per-player refund state.

## Phase 0 — Foundation

Stood up the GGG pnpm 10 monorepo skeleton with zero business logic, so every later phase has a proven foundation:

- pnpm 10 workspace (`apps/web`, `apps/subscriber`, `contracts/escrow`); Node 22+ pinned via `engines`/`.nvmrc`; corepack.
- Shared strict TypeScript base config (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`) + Prettier.
- Next.js 16 web app (App Router, Turbopack, React 19.2, strict TS, ESLint+Prettier, Tailwind v4 wired).
- Subscriber + escrow contract workspace placeholders (no logic).
- `docker-compose.yml` dev stack: Postgres 17, Redis 7, MinIO + bucket bootstrap.
- Zod-validated, fail-closed env loader (`apps/web/src/lib/env.ts`) mirroring SPEC §14 plus `USDC_ISSUER` / `USDC_SAC_ADDRESS`; committed `.env.example`.
- `{ ok, data?, error? }` API envelope helpers (`ok`/`err`) + shared validation dir.
- Full Prisma 7 schema (SPEC §10), initial migration, singleton `prisma` client, idempotent admin seed.
- Tailwind v4 `@theme` with the complete BRAND §2 token table, signature classes, keyframes, Sora + Space Mono + Material Symbols; dark-only.
- shadcn/ui initialized and themed to GGG tokens (Button primitive).
- Base CI (install + prisma generate + typecheck + lint + format check); README quickstart.

## Phase 1 — Soroban Escrow Contract

Implemented the trustless tournament prize-escrow contract (`contracts/escrow`) and published it to Stellar Testnet:

- Crate scaffold, storage model (`DataKey`), and contract error enum (`Error`).
- `initialize` (organizer-only) with validation of distribution bps, entry fee, and organizer≠referee.
- `join_tournament` (player-auth) pulls entry fee, dedupes players, emits `registered` event.
- `finalize_results` (referee-only) pays 60/30/10 with deterministic dust to 1st place; emits `finalized` event.
- `cancel_tournament` (organizer-only) records cancellation; registered players claim refunds individually.
- Read-only `get_pool`, `get_reward`, `is_finished`.
- Exhaustive `#[cfg(test)]` suite (49 tests) covering happy paths and all reverts.
- Built, optimized, and uploaded WASM to Testnet; recorded `ESCROW_WASM_HASH` in `apps/web/.env.example`.
- Generated TypeScript bindings under `apps/web/src/contract-client` for Phase 2/4 consumption.

## Phase 2 — Stellar Integration Layer

Built the server-side Stellar integration module (`apps/web/src/lib/stellar/`) that validates inputs, resolves assets, builds unsigned Soroban XDR, submits signed XDR, and polls for results — without ever holding a private key:

- Typed `StellarError` and Zod validators for Stellar public keys (`G…`), contract IDs (`C…`), positive `i128` amounts, base64 XDR, and 10 000-bps distributions.
- Memoized RPC (`rpc.Server`) + Horizon (`Horizon.Server`) client factory from Zod-validated env.
- `resolveSacAddress("XLM" | "USDC")` returning the native SAC from env and deriving the USDC SAC from a network-keyed issuer.
- Network-aware Stellar.Expert URL builders for transactions and contracts.
- Shared Vitest fakes for RPC/Horizon plus canned simulation/transaction responses.
- `simulateAndAssemble` pipeline that always simulates before returning XDR, and `submitSignedXdr` that submits a Freighter-signed XDR and polls `getTransaction` with bounded retries/timeouts.
- Unsigned-XDR builders for `join_tournament`, `claim_refund`, `finalize_results`, `cancel_tournament`, and `deploy` (the generated Phase 1 binding deploys the contract; initialize is a known follow-up once the contract/binding supports constructor-style deploy or a manual multi-op transaction).
- Public barrel (`index.ts`) exporting the exact Phase-4 contract surface.
- Gated Testnet integration test (`RUN_STELLAR_IT=1`) proving a deploy XDR simulates successfully against Testnet.
- Added `@stellar/stellar-sdk` 15 to `apps/web` and adjusted the generated contract-client package for strict TypeScript/ESLint compatibility.


## Phase 5 — Event Subscriber & Live Feed

Stood up the standalone `apps/subscriber` worker that ingests on-chain activity into Postgres and publishes it to Redis, and wired the Phase 4 detail page to a live SSE feed so joins/finalisations/cancellations propagate without a refresh:

- `SubscriberCursor` model + migration (per-contract ledger cursor) and a `ContractEvent @@unique([txHash, type])` migration backing idempotent dedupe.
- `apps/subscriber` package: Zod-validated `getEvents` wrapper, fail-closed env loader, Prisma singleton reusing the web-generated client through the `web` workspace dependency.
- Per-contract ledger cursor with restart recovery (`getCursor`/`setCursor`), advanced only after a successful ingest+publish pass (at-least-once).
- Idempotent reconciliation of `registered`/`finalized`/`cancelled`/`refund_claimed` events into `ContractEvent`/`Participant`/`Payout`/`Tournament` inside one transaction, deduped on `txHash` (replays are no-ops); money handled as `BigInt`.
- Redis publish to `tournament:<id>` + `pollTournament` orchestration; service loop polls every `ACTIVE` tournament with a `contractId`, isolates per-tournament failures, and shuts down gracefully on SIGTERM/SIGINT.
- `GET /api/tournaments/[id]/events` SSE route: replays recent confirmed `ContractEvent` rows from Postgres (source of truth) then streams the Redis channel, with heartbeats and a `?fallback=poll` mode.
- `useTournamentEvents` EventSource hook with auto-reconnect; `<PrizePoolCounter>` ticks up off the stream (key-driven `pool-pop` keyframe, reduced-motion aware) and `<LiveFeed>` renders a human-readable gloss ticker (reduced-motion aware).

End-to-end live-propagation verification (P5.12) is documented as manual steps in the plan/PR — it requires the docker-compose Postgres+Redis stack plus Testnet RPC/Horizon and on-chain transactions, which the CI/sandbox environment does not provide.

- **Live-propagation verification harness (P5.12 / #81):** added `scripts/verify-live-propagation.sh` (boots an isolated `ggg-verify` docker-compose Postgres 17 + Redis 7 stack on dedicated ports so it never collides with a dev stack, applies migrations, optionally boots `next dev`, tears down on exit) + `apps/subscriber/scripts/verify-propagation.ts`, which drives the real Phase 5 wiring and asserts propagation across four legs: **A** idempotent persistence (`reconcile.applyEvent` — replay is a no-op), **B** Redis pub/sub (`publish.publishChange` → `tournament:<id>`), **C** the real `GET /api/tournaments/[id]/events` SSE endpoint (Postgres replay on connect + a live `data:` frame; reconnects on a fresh connection like the `useTournamentEvents` hook to absorb ioredis's first-connection ready-check race), and **D** an opt-in Testnet poll (Friendbot funding + `poller.pollTournament` against a real contract). Verified locally: **legs A–C PASS (11/11)** against Docker + the live SSE route; leg D is operator-gated on a deployed contract id. Full manual create→join→finalize/cancel runbook in `docs/verification/live-propagation.md`.


## Phase 6 — Hardening & Ship

Wrapping the Phase 0–5 app in test, CI, security, and deployment layers (no new product features).

- **Playwright harness + Freighter wallet fixture (P6.1):** added `apps/web/playwright.config.ts` (Testnet baseURL, 120s timeout matching the §15 criterion, single Chromium project, web-server boot, global-setup hook), `e2e/global-setup.ts` (funds organizer/referee/3-player keypairs via Friendbot once, persists to `.e2e/keys.json`), `e2e/fixtures/wallet.ts` (injects a `window.freighterApi`-shaped shim via `addInitScript`, signing delegated to a Node `exposeFunction` over a real Testnet `Keypair` — the documented headless-extension seam; the signer is bound once per context so multi-role tests don't double-register), and `e2e/fixtures/auth.ts` (register+login through the real API). Added the `@playwright/test` dev dep + `e2e` script; excluded `e2e/` from the web typecheck/lint (Playwright has its own transform) and gitignored Playwright artifacts + the funded keypairs.
- **Security headers (P6.4):** hardened the shared `buildSecurityHeaders()` source of truth (consumed by both `next.config.ts` `headers()` and the auth middleware) — CSP now allows the Stellar.Expert explorer origin (a distinct domain from the `*.stellar.org` RPC/Horizon wildcard) and the S3/MinIO image origin (`S3_PUBLIC_ORIGIN`), and adds `object-src 'none'` and `upgrade-insecure-requests`. Strengthened the unit test to assert the exact HSTS/Referrer/X-Frame/X-Content-Type/Permissions-Policy values and every locked-down CSP directive.
- **pnpm audit clean (P6.5):** all 11 `high` advisories were transitive `axios` (`<1.16.0`, pulled via `@stellar/stellar-sdk`). Added a root `pnpm.overrides` entry (`axios@<1.16.0` → `^1.16.0`, resolves to 1.18.1), bringing `pnpm audit --audit-level high` to a clean exit (0 high; 3 moderate remain, below the gate).
- **CI gates (P6.6):** expanded `.github/workflows/ci.yml` from the Phase 0 typecheck/lint/prettier job into two gating jobs. `app` runs against Postgres 17 + Redis 7 service containers with the full fail-closed env set, applies migrations (`prisma migrate deploy`), seeds the DB, then runs typecheck, lint, prettier, unit tests (`pnpm -r test`), integration tests (`pnpm --filter web test:integration`), and `pnpm audit --audit-level high`. `contract` installs the Stellar CLI via `cargo-binstall` (prebuilt), builds the Soroban WASM (`stellar contract build`), and runs `cargo test`. Branch protection (requiring both checks) is documented as a one-time maintainer step; Playwright E2E runs out-of-band against Testnet, not on the PR gate. Also reformatted three pre-existing files the stricter prettier gate flagged (`middleware.ts` + two tests; formatting only).
- **Railway deploy config (P6.7):** added Railway service configs for the three monorepo services. `apps/web/railway.json` (NIXPACKS) builds with `db:generate && next build`, starts `next start`, and runs `prisma migrate deploy && prisma db seed` as the `preDeployCommand` release hook with a `/api/auth/me` healthcheck. `apps/subscriber/railway.json` builds only `db:generate` (the worker runs via `tsx`, no compile step) and runs `pnpm --filter subscriber start` with `restartPolicyType: ALWAYS`. `infra/file-storage/{Dockerfile,railway.json}` ship a MinIO image (DOCKERFILE builder) for the S3-compatible store backed by a Railway Volume at `/data`. Provisioning + per-env variables are documented in RUNBOOK (#90); the configs are committed but the actual Railway provisioning/`railway up` requires a Railway account and is not run from the sandbox.
- **RUNBOOK.md (P6.9):** added the deploy + acceptance runbook — prerequisites, data-plugin provisioning (Postgres 17 + Redis), the three-service deploy table (web release hook = `prisma migrate deploy && db seed`; subscriber `tsx`; file-storage MinIO + Volume), the Testnet-vs-Public per-env variable matrix, admin-password rotation, the CI gate description + the one-time branch-protection command, the Freighter-stub E2E fixture rationale, the six §15 acceptance criteria table (command + expected + outcome slot), and the forward-only rollback procedure. Contains only env-var references, no secret values.
- **E2E acceptance specs + verification (P6.2/P6.3, #83/#84):** fixed the auth fixture to the real NextAuth credentials flow (`/api/auth/csrf` → `/api/auth/callback/credentials` → `ggg.session`; there is no `/api/auth/login`) — verified end-to-end against a local dev server. Wired the `data-testid` hooks the specs query into the real components (`join-qr`, `participant-row`, `payout-row`, `explorer-link`, `status-chip`, `cancel-button`, `confirm-cancel`) and added a `RefundList` that derives one `refund-row` per refunded player at the entry-fee amount (the `cancelled` event only carries a count); all verified to render via `wired-selectors.test.tsx`. Added `e2e/demo-path.spec.ts` (create → join ×3 → finalize → 3 payouts) and `e2e/cancel-refund.spec.ts` (create → join ×2 → cancel → 2 refunds) plus PASS/FAIL runner wrappers (`scripts/verify-demo-path.ts`, `scripts/verify-cancel-refund.ts`) and a manual guide (`docs/verification/e2e-acceptance.md`). The on-chain run itself is operator-gated on a live Testnet deploy (#88).
- **Acceptance + DoD docs (P6.8/P6.10, #89/#91):** `docs/acceptance-spec-15.md` (the six §15 criteria with commands/expected/where-to-check/status) and `docs/definition-of-done.md` (full ship-gate audit). Updated RUNBOOK §8 outcomes. Local gates verified green (typecheck, lint, `pnpm -r test`, `pnpm audit --audit-level high`, `cargo test`, no-secrets grep, docker compose); the sweep surfaced that production `next build` fails (uncaught because CI does not build) → filed #126. Verdict: **BLOCKED** on the build fix + live deploy.
- **Production build fix (#126):** `pnpm --filter web build` was failing (Turbopack) — uncaught because CI ran tests but never a production build, which would have failed the Railway deploy. Fixed three root causes: (1) `apps/web/src/contract-client/package.json` had only an `exports` field with no `main`, so the `@/contract-client` path alias didn't resolve under Turbopack — added `"main": "./src/index.ts"`; (2) `argon2` (native, pulls `fs`) leaked into the browser bundle because the client `register/page.tsx` → `auth-schemas.ts` → `password.ts` import chain dragged in the hasher — split the client-safe `passwordSchema` into `lib/password-schema.ts` (no argon2) and pointed `auth-schemas.ts` at it (`password.ts` re-exports it for back-compat); (3) `globals.css` placed the Google-Fonts `@import url(...)` after `@import "tailwindcss"`, which the Tailwind plugin inlines into ~1300 rules, so the font imports landed after rules and CSS rejected them — moved them to the top. Added a **`Production build`** step to the CI `app` job so this stays caught. Build now passes and emits all routes; typecheck/lint/tests/format unchanged.

## Issue #179 — Add MIT LICENSE file to repo root

Added a root `LICENSE` file containing the full MIT license text, with the copyright line `Copyright © 2026 Artisam Labs` matching the README attribution. No functional changes.

## Audit fix — resolve high-severity transitive advisories

Added `pnpm.overrides` in root `package.json` to force patched versions of transitive dependencies flagged by `pnpm audit --audit-level high`: `brace-expansion`, `js-yaml`, `fast-uri`, and `sharp`. Audit now exits clean at the high level (4 moderate remain below the gate), matching the precedent set in Phase 6.5 for `axios`.

## CI — run workflow on develop pushes

Added `develop` to the CI `push` trigger in `.github/workflows/ci.yml` so merge commits into `develop` display CI status checkmarks on the GitHub repo page. No functional or deployment changes.

## Issue #181 — Public deployment health endpoint

Added a dedicated `/api/health` route that returns a 200 JSON payload with service status and timestamp, and updated `apps/web/railway.json` to use `/health` as the Railway healthcheck path. Includes a unit test. Note: resolving the reported HTTP 403 / stale-deployment behavior for `https://ggg.quest` requires a Railway redeploy by someone with project access.

## Issue #208 — Pin remaining Prisma transitive audit fixes

Added narrowly scoped, temporary pnpm overrides for the final Prisma-transitive audit findings. They are retained only until Prisma releases compatible dependency versions; the dependency-only change is covered by the full quality gate suite.

## Issue #191 — Fix unused middleware parameter

Removed the unused request parameter from the authenticated middleware callback. Authentication remains enforced by the `withAuth` authorization callback and security headers are applied unchanged.

## Issue #229 — Contract-backed tournament join QR

Changed active-tournament QR codes from raw SEP-7 payment URIs to the public tournament URL. Scanning now opens the existing wallet-backed `join_tournament` flow, ensuring the contract records every player and that displayed pool, eligibility, and payouts remain aligned.

## Fix — avoid stale login redirects on tournament creation links

Disabled client prefetching for `/tournaments/new` CTAs. This prevents a prefetch made before authentication has settled from caching the protected route's login redirect and replaying it when the organiser clicks to create a tournament.

## Issue #198 — Clean up SSE subscribers on disconnect and setup failure

The tournament SSE endpoint now uses one idempotent cleanup path for request aborts, stream cancellation, failed setup, and failed writes. Redis subscribers and heartbeat intervals are released in every path; focused tests cover cancellation and replay/subscription failures.

## Issue #233 — Restore settlement deadline integration and TTL safety

Threaded the organiser-selected UTC settlement deadline through tournament creation, persistence, the Stellar transaction builder, and regenerated contract bindings. The conservative 90-day maximum settlement horizon is Testnet-safe and deliberately enforced uniformly on every supported network, so client and contract validation cannot diverge. Contract mutations are responsible for keeping instance and code TTL at 120 days, covering that horizon plus a 30-day margin; if either entry is nevertheless archived, the transaction submitter must restore it before invoking the contract. A CI regenerate-and-diff check guards against future contract/binding ABI drift; legacy tournament rows retain a nullable deadline for forward-migration compatibility and cannot generate a new initialize transaction without one.

Deploy confirmation now keeps a tournament in `DRAFT` until its separate `initialize` transaction confirms. A missing or expired settlement deadline fails closed before activation; a regression test covers expiry during deploy confirmation, ensuring no initialization XDR is returned for an unusable escrow.

## Issue #216 — Permissionless claimant refunds

`claim_refund(player)` is permissionless: after the inclusive settlement deadline, or immediately after cancellation, any caller can submit a claim but the entry fee is always transferred only to that registered player. Each player can claim once; unknown players and finalized escrows are rejected. Cancellation now only records its terminal state, so no transaction loops over participants; individual refund claims are O(1) and preserve transfer atomicity. The contract enforces a Testnet-simulated `MAX_PLAYERS` ceiling of 100 registrations, with tests at the limit and one-over-limit, while refund tests cover deadline/state boundaries, arbitrary callers, exact events, failed transfers, and conservation.
## Issue #240 — Identify participant timestamp timezones

Participant registration times now render in UTC and expose the exact UTC instant through an accessible label.

## Issue #241 — Prevent stale authenticated tournament forms after logout

Authenticated tournament creation is dynamically rendered and sent with no-store cache control. Logout replaces the current history entry, API creation checks the current server session, and the form safely reports authentication or non-JSON failures.

## Issue #242 — Support wallet switching and disconnection

Wallet controls now let a user re-check Freighter after changing accounts and explicitly disconnect from the current GGG flow. Both actions update the shared parent wallet state, so join, create, refund, and referee settlement actions cannot continue using a stale address.

## Issue #246 — Secure tournament cover uploads

Cover image uploads now pass through the authenticated server route, which accepts only PNG, JPEG, and WEBP files up to 5 MB after MIME and file-signature validation. Rejected uploads are not written to object storage, and the creation form displays the safe API error message rather than an error object.

## Issue #244 - Persist tournament creation drafts

The create-tournament form now restores a validated `ggg:tournament-create-draft` browser draft after reload and offers Clear Draft. It stores only serializable public form fields; the connected organizer wallet and cover-image upload state are intentionally fetched live and never persisted.

## Issue #259 — Assemble initialization transactions after contract deployment

New tournament contracts now re-simulate and assemble their generated `initialize` invocation after deployment, ensuring the wallet signs Soroban resource data and fees for the newly-created instance. The opt-in Testnet integration test covers the full signed deploy-to-initialize sequence; existing DRAFT contracts with a deployed `contractId` can safely retry initialization through the existing deployment-recovery path.

## Issue #263 — Show tournament cover images

Public tournament pages display an uploaded cover when one exists. A read route looks up the cover key by tournament ID, validates its `covers/<UUID>` image path, and serves only that stored object with the matching image content type. Tournaments without covers keep the existing layout, and a missing or unavailable image is hidden without interrupting the page.

## Issue #218 — Atomic constructor deployment

Escrow creation now runs the organizer-authorized `__constructor` with the Epic 1 settlement deadline and refund configuration in the same deployment transaction. The generated TypeScript binding passes all six constructor terms into `createContractV2`; the web builder simulates and assembles that single operation before Freighter signs it. A deterministic salt derived from the tournament ID prevents a later retry from creating a second escrow. The submit route rejects legacy `initialize`, validates the signed constructor terms, salt, and Wasm hash against the draft, and deduplicates deploys per tournament and organizer so cached results cannot bypass ownership checks. A deployment attempt records only its transaction hash while awaiting confirmation; retries check that transaction first and cannot send a different deployment while its result is unknown. A rejected retry checks the chain again before discarding a pending hash, recovering a late success and retaining an unresolved hash; a rejected first broadcast clears its hash and returns the original error. The contract ID, confirmed deployment hash, deadline confirmation, and `ACTIVE` state are stored only after on-chain success. The sample environment file records the uploaded and verified Testnet constructor Wasm hash. The create form uses one signature and has no initialization recovery step. Contract, XDR, API, and UI tests cover validation, authorization, rollback, duplicate submissions, timeout reconciliation, and immediate first join. Testnet deploy and first-join evidence remains operator-gated; see `docs/verification/issue-218-testnet-evidence.md`.

## Issue #264 — Keep tournament links available after joining closes

Deployed tournament pages keep a Copy tournament link action in the header while active, refund-claimable, finished, or cancelled. The action copies the canonical public URL and announces success or failure accessibly without printing the full URL on the page. The QR and wallet controls remain in the join card and disappear when joining closes.

## Issue #265 — Show settlement deadlines in local time

Tournament detail pages keep the exact UTC settlement deadline visible without JavaScript and add the viewer's local date and time, including its timezone abbreviation or offset, after hydration. Browser timezone conversion handles date rollover and daylight saving; the stored and on-chain UTC deadline is unchanged. The creation form labels its date-time input as local time, explains the UTC storage behavior, and rejects skipped or repeated local times around daylight-saving changes before submission.

## Issue #219 — Generalize escrow payouts to 1–10 winners

The escrow constructor now accepts 1–10 positive basis-point entries totaling 10,000. Referee-only `finalize_results` accepts an equal-length ranked winner vector, rejecting empty, oversized, mismatched, duplicate, and unregistered vectors before transfers. Checked arithmetic divides the actual escrow token balance, assigns rounding dust to rank one, and stores exact payouts for `get_reward`. New `get_players` and `get_tournament` contract reads expose registration order and a stable, bounded tournament summary. The generated TypeScript binding uses the new vector ABI; the current three-winner web builder reads each instance's executable WASM hash and retains the legacy three-address call for older contracts. App-side N-winner forms, persistence, validation, API, and subscriber handling remain in #224. The #219 app and WASM hash must not be deployed until #224 adds subscriber support for the new finalized-event vectors. Contract tests cover N=1 through N=10, the 100-player helper boundary, and a specified five-winner payout. The #219 WASM is uploaded and its Testnet `ContractCode` bytes verified; no contract instance or live payout has been tested. See `docs/verification/issue-219-payout-evidence.md`.

## Issue #220 — Add the escrow TTL lifecycle policy

Successful constructor, join, finalization, cancellation, and refund calls keep both the contract instance and code available through a bounded `extend_ttl_with_limits` policy. Current Testnet settings checked on 2026-09-15 report a five-second target ledger close, a 7-day minimum persistent TTL, and a 180-day maximum entry TTL. The contract uses a 90-day threshold (`1,555,200` ledgers) and a 120-day target (`2,073,600` ledgers), covering #215's maximum settlement horizon with a 30-day margin while staying below the network ceiling. Exactly at the threshold no extension occurs; one ledger below it triggers the bump, and one call can add at most 120 days. Read-only calls do not extend TTL, and TTL remains independent of authorization and the inclusive settlement deadline. Archived instance or code entries must be restored by transaction simulation before invocation. Contract tests advance ledger sequence and timestamp together to cover both entry types, threshold boundaries, successful mutations, failed-call rollback, reads without extension, and a refund at the maximum deadline.

The pinned #220 artifact was uploaded to Testnet and its `ContractCode` bytes verified without deploying a contract instance. The app recognizes both the #219 and #220 vector-finalization hashes; Railway remains on the legacy hash until #224 subscriber support is deployed. See `docs/verification/issue-220-ttl-evidence.md`.

## Issue #221 — Deliverable 2 regression matrix

Completed the final Deliverable 2 regression matrix without changing contract behavior. The contract suite now asserts exact authorization trees for constructor, registration (including its nested token transfer), finalization, and cancellation; proves refunds require no caller authorization and pay only the registered player; and verifies failed entry-fee and refund transfers roll back without partial state. Existing coverage supplies atomic construction, deadline/refund boundaries, terminal races, TTL lifecycle, 1–10 winner validation, payout conservation with first-rank dust, exact events, and both read helpers. Local and live Testnet evidence are distinguished in `docs/verification/issue-221-regression-evidence.md`.

## PostHog product analytics

The web app supports optional, consent-gated PostHog product analytics and masked session replay. PostHog starts opted out, the consent banner appears only when a public project token is configured, and declining does not limit the app. Successful registration and sign-in events attach the authenticated account identity only after consent; signing out resets that analytics identity. The app and homepage privacy policies disclose the processing, and the content security policy permits the PostHog ingestion, script, and replay-worker endpoints.

Connected public wallet addresses are captured as `wallet_connected` event properties only after analytics consent and successful wallet/network validation. Wallet addresses do not replace the authenticated account ID, re-checks do not duplicate connection events, and session replay continues to mask all text and element attributes.

Wallet connection and successful transaction events include `role` (`PLAYER`, `ORGANIZER`, or `REFEREE`), `network`, and `tournament_id` when available. `role` describes the wallet's current flow, independently of the signed-in account's permissions; connecting in a referee panel does not prove referee authorization. Connections without a known flow use `UNKNOWN`. Successful transaction roles follow the action: joins/refunds are player actions, settlement is a referee action, and deployment/cancellation/prize funding/sponsorship returns are organizer actions. Network values are `Stellar Testnet`, `Stellar Public Network`, or `the configured Stellar network` for a custom passphrase. The create form has no tournament ID at connection time; successful deployment events obtain it from the submission endpoint.

Successful wallet transactions emit `wallet_transaction_succeeded` with `wallet_address`, `tx_hash`, and `transaction_type`. Successful tournament joins also include `email`, `username` (the participant name entered in the join form), and `contact_number` from that submission when its wallet matches the signing wallet. These details are event properties, are sent only after analytics consent and a successful submission response, and are not persisted in browser storage or added to person profiles. Failed, rejected, or pending submissions do not emit the success event; other transaction flows include wallet and flow metadata without participant contact details. PostHog supplies the event timestamp. The join notice, analytics banner, and privacy policies disclose the additional fields.

To update an existing PostHog wallet dashboard, use `docs/analytics/wallet-overview.sql` and `docs/analytics/wallet-transactions.sql` as SQL insights with table visualization, save them, and add them to the existing dashboard. Replace the old wallet table with the overview only after checking the new results. The queries read event properties from both wallet events rather than person properties or connection events alone; `{filters}` applies the insight/dashboard date range and property filters ([PostHog SQL documentation](https://posthog.com/docs/sql)). Set an initial date range such as the last 30 days, refresh, and verify an opted-in connection and successful join against the activity feed. The overview groups by wallet, network, and flow role, counts distinct successful transaction hashes within each group, and shows the latest available join contact details in the selected range. One wallet may have multiple roles; these rows are not a count of unique people. The transaction table retains the details attached to each submission, including its tournament. Both tables show at most the latest 1,000 rows. An account username or person-profile role must not substitute for participant name or wallet flow role.

Existing transaction roles can be inferred by the queries from their recorded transaction type. Older connections without a recorded role remain `UNKNOWN`; missing historical network, tournament ID, or participant contact details cannot be recovered from PostHog alone. Details from joins before those fields were tracked, or outside the selected date range, remain empty. New event properties require deployment of the tracking changes and analytics consent. Dashboard queries must still be applied and checked in the target PostHog project; they have not been executed against production data as part of the repository checks.

## Issue #262 — Reflect confirmed refund lifecycle in tournament badges

Tournament detail and organizer-list badges now distinguish `ACTIVE`, `REFUNDS OPEN`, and `REFUNDED` using the confirmed settlement deadline, registered-player count, and persisted `REFUND_CLAIMED` events. Empty pools never imply a full refund, while cancelled and finished tournaments retain their terminal history. Refundable and cancelled views also show confirmed claim progress.

## Issue #288 — Reconcile organizer-list prize-pool totals

Organizer tournament rows now subtract confirmed payouts and refunds from total entry fees to show the remaining escrow pool. Each row labels the remaining pool, total collected, total paid out, and total refunded separately so settled funds are never presented as funds still held by the contract.

## Issue #286 — Show participant app join times

Confirmed joins now preserve the server timestamp from the signed app submission instead of using the later subscriber/event time. The participant log identifies these as app join times and renders them in the viewer's local timezone with a visible timezone indicator; exact ISO timestamps remain available to assistive technology.

## Issue #292 — Public homepage analytics

The static homepage includes an aggregate-only App pageviews metric for the last 30 days, defined as the number of PostHog `$pageview` events. It reads a rate-limited public endpoint hosted by the web app, cached for five minutes; that endpoint queries PostHog using server-only credentials and exposes neither a PostHog key nor user-level data. Cross-origin access is limited to `ggg.quest` and the dedicated `PUBLIC_ANALYTICS_ALLOWED_ORIGINS` setting, without expanding the app's CSRF trust list. Missing, delayed, empty, malformed, or unavailable upstream data is not cached and leaves the homepage working with a temporary-unavailability message.

## Issue #222 — Publishable escrow SDK package and bindings

Added `@goodgameguild/escrow-sdk@0.1.0` as a public MIT-licensed workspace package with a built root entry point, a separate generated-contract export, declarations, and a restricted publication tarball. The finalized constructor, 1–10 winner vector, read helpers, deadline, and refund ABI now live in the SDK; the web app imports those bindings from the workspace package. CI checks the binding against freshly built contract WASM, and package tests cover the current ABI. Higher-level transaction APIs and app migration remain tracked in #223 and #224; npm publication remains in #226.
## Issue #348 - Contextual platform guidelines

The organizer, player, referee, and refund interfaces now include a shared
keyboard-accessible Guidelines modal. Each entry point offers concise,
role-specific steps, a link to the relevant full GitBook guide, Escape-to-close,
and focus management that returns people to the control that opened the modal.

## Issue #362 - Organizer preparation, preview, and post-create guidance

Tournament creation now includes payout-rank presets backed by the existing distribution calculations and a pre-deployment review of the public title, game, entry fee, deadline, referee, payout ranks, and cover status. Browser draft guidance makes clear that only non-wallet public fields are restored; organizer and referee wallets, uploaded covers, and secret data are not persisted. After deployment confirmation, organizers receive a concise checklist and safe links to the public tournament and organizer dashboard instead of being redirected before they can review the next steps.

## Issue #387 — Configurable tournament capacity

New tournaments default to 100 places and accept a cap from the payout-rank count through 100. The cap is restored with public drafts, reviewed before signing, persisted in a forward migration, and signed into the escrow constructor. Contract registration checks capacity before collecting any fee; full tournaments still support settlement, cancellation, and deadline refunds. Confirmed SSE events refresh the public snapshot and unique roster; public and organizer views show confirmed count, cap, remaining places, and registration closure. Historical rows keep a null cap and unsupported contracts stay explicitly read-only.

Bindings were regenerated from the locally built cap ABI (WASM hash `0cd46bf10a89710f85997f81297626af9efc0041a40b448d14f84296d6e85d27`). Uploading that artifact and changing a deployed environment are separate operations; no existing contract or deployment was changed. Apply the new database migration before rollout. Roll back app and contract configuration together; retain the additive nullable column.

## Issue #389 — Free entry and organizer-sponsored prizes

Creation and restored drafts support Paid/Free entry and an optional organizer prize in the selected XLM/USDC asset, using exact seven-decimal conversion and bounded integer units. Free entrants authenticate and occupy one place without an entry-fee transfer. Initial sponsorship is part of the organizer-signed constructor; later top-ups and sponsorship returns use simulated, organizer-signed transactions with owner checks and exact prepared-XDR validation. Uncertain broadcasts retain a hash and must be checked before another attempt. Confirmed contract events reconcile funding and returns idempotently, separately from participant fees, refunds, and payouts; the public pool reads the actual on-chain balance. No-prize tournaments record ranked winners without zero-value token transfers.

The contract locks sponsorship during play. Before successful settlement, cancellation or inclusive deadline expiry allows one organizer-only return of sponsored principal, including when nobody joined. Paid players reclaim only their own entry fees; free players have no entry-fee refund. Settlement is atomic, including failure of a later payout: no partial payouts persist. See [the sponsorship policy](sponsored-prizes.md). Existing paid/legacy deployments retain their ABI and explicit read-only behavior; the subscriber continues reconciling their events.

Apply both additive migrations before rollout. The final sponsorship bindings were regenerated from WASM `769455b00dc273b8a9fcdcd7fedaf136738448e08eca90bd32d3371580259ae9`; upload/configuration and any funded network tests require separate authorization and were not performed. Deploy the SDK, app, and subscriber together against that configured artifact. Roll back those components/configuration together; retain the additive migration and continue reconciling already deployed contracts.
## Issue #388 — Referee-assisted random winners

The referee settlement console offers secure browser sampling without replacement for 1–10 distinct confirmed participants. Rejection sampling avoids modulo bias. An existing selection is replaced only after explicit confirmation; manual editing remains available and labels the selection manual. Drawing and the new ranked-address/share/amount review never broadcast a transaction. Signing uses the reviewed ordered addresses, and a rejected or retried signature retains that list. The SDK revalidates the referee, confirmed on-chain players, payout count, deadline, and lifecycle before preparing finalization; the contract remains the authority for settlement.

This is a referee-assisted draw, not independently verifiable raffle randomness. The referee can redraw or manually edit before review. A settled receipt is still reconciled from on-chain results. No contract ABI change is required. Rollback restores manual selection using the existing settlement API.

## Deadline refund reconciliation

Refund availability and the remaining pool now reconcile against confirmed escrow instance storage, including refunds missed by the event subscriber. An already paid player receives a clear conflict and the wallet action refreshes and disables instead of reporting a wrong asset. Generic simulation failures no longer imply an asset mismatch. The known paid and participant-cap escrow versions retain individual refund build/submission support with exact prepared-XDR validation; other actions and unknown versions keep their existing ABI restrictions. No contract change, migration, or funded transaction is required.
