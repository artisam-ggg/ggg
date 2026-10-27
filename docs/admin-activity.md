# Admin activity

Sign in with an existing `ADMIN` account, open `/admin`, and select **View activity**.
The activity page is `/admin/activity`; the corresponding read API is `/api/admin/activity`.
Deploy the `20261023000000_wallet_signups` migration with `pnpm --filter web exec prisma migrate deploy` before starting the updated application. It adds the reported-wallet table and a participant lookup index.

- **Wallet signups:** one profile per unique public wallet address, across networks and repeated connections. Includes first/last activity, observed flow roles and networks, latest provided registration name/email/contact, and latest recorded transaction hash. The dashboard displays wallet signups, wallets with confirmed activity, and account registrations separately. Missing profile data is shown as a dash.
- **Registrations:** stored participant name, wallet, email, contact number, join transaction hash, and current tournament status. Search by any of those identifiers.
- **Join submissions:** submitted registration details, explicitly marked `SUBMITTED`. These can belong to pending or failed transactions and are not proof of registration.
- **Contract events:** recorded registrations, finalizations, cancellations, prize funding, and refunds, including transaction hashes and ledger numbers. Search by tournament name, tournament ID, or hash.
- **PostHog activity:** product events, including wallet connections, successful transaction reports, sign-ins, and registrations. Select a time range of 1–365 days. Only properties that were captured are available; absent information is shown as a dash. Events depend on consent and PostHog retention and are not authoritative transaction records.

Account roles and tournament management remain under `/admin/users` and `/admin/tournaments`.
Each admin tournament detail page also shows deployment hashes (including unconfirmed deployments), participant contact details, and individual payout amounts and hashes.
Player names come from tournament registration; they do not establish a link between a wallet and an authenticated account.
The `PLAYER`, `REFEREE`, and `ORGANIZER` labels on activity describe a wallet's role in a flow and grant no account permissions.

## Wallet signup tracking

`POST /api/wallet-signups` records an explicitly connected Freighter address after the wallet and network checks succeed. The endpoint validates Stellar public-key checksums, allows only known flow roles and networks, enforces same-origin requests and rate limits, and accepts no names, contacts, account IDs, or privileged account roles. An atomic upsert deduplicates concurrent requests and preserves observed roles/networks. Tracking failure never blocks the wallet flow.

Wallet reporting also reads existing participant, confirmed deployment, finalized referee, and contract-event records. Historical and future confirmed activity contributes without a backfill or dependency on the event subscriber writing a second identity table. Repeated records for a wallet count once. Different wallet addresses can belong to the same person; a reported connection is not proof of wallet ownership or an authenticated account.

The latest nonempty contact/name values come from confirmed participant registrations. Organizer usernames come from the tournament's account association. Reports do not invent missing email/contact data or link a connected wallet to an account based on a client claim. Submitted and failed registration details remain available in the separate submissions tab.

Wallet signup storage is operational and works without PostHog or optional analytics consent. After the server reports a new signup, the client captures `wallet_signed_up` with `signup_method: wallet`, address, flow role, and available context only if optional analytics consent is accepted. Repeated connections and wallets already represented in confirmed records do not emit another signup. The existing `user_registered` event continues to represent password-based account registrations.

## Filters and selected values

Use **From date (UTC)** and **Through date (UTC)** to include both calendar days in a date range. Wallet signup dates use the wallet's first-seen timestamp; other sources use the record time shown in the table. Either date can be left blank. PostHog uses its rolling 1–365 day window only when neither date is selected.

Expand **Status**, **Role**, or **Activity** to check multiple values, then select **Apply filters**. Values within one filter match any selection; separate filters and search must all match. Available choices follow the selected source. Selected-filter chips show the applied values: remove a chip to remove that value immediately, or use **Clear all filters** to reset the current source. Applying or removing filters restarts pagination; source navigation, refresh, and older-record links retain the selected values.

The activity and export APIs accept `startDate=YYYY-MM-DD`, `endDate=YYYY-MM-DD`, and repeated `status`, `role`, and `activity` parameters, for example `source=events&role=PLAYER&role=REFEREE&activity=REGISTERED&activity=FINALIZED`. Invalid dates, reversed date ranges, and unknown roles are rejected before reading data. Activity roles describe wallet flows, not account permissions.

## PDF and XLSX reports

Use **Export PDF** or **Export XLSX** on the overview or activity page. Exports follow the selected source, search, date range, statuses, roles, activities, and applicable analytics window and collect all matching pages, starting from the beginning. Applied filters are listed in the PDF header and XLSX summary. XLSX opens on the detailed Activity sheet, with an explicit message when no records match. The display page cursor and row count do not limit the exported records. Reports above 1,000 matching rows are rejected with a request to narrow the filters; reports are never silently truncated. An unavailable PostHog source returns an error instead of a misleading empty report.

The private download endpoint is `/api/admin/reports/export?format=pdf|xlsx&source=...`. It rechecks the admin session/current database role, allows five exports per admin per minute, applies private no-store headers, and sends attachments without saving reports to public storage. The PDF uses embedded open-license Latin and CJK fonts, wrapping, page numbering, and an attachment containing the original report data; uncommon unsupported glyphs use explicit Unicode escapes. The XLSX contains a summary and detailed activity sheet with a frozen header. User fields, phone numbers, addresses, hashes, and base-unit amounts are exported as literal text, preserving precision and preventing formulas or injected links.

## Public messaging

Shared navigation has no admin links, including when viewed by an admin. The public privacy page no longer suggests that visitors can register an admin account. Administration navigation appears only inside the protected `/admin` layout. These rules apply on `develop` and other branches; access control does not depend on a branch name. Operational setup instructions remain in repository documentation.

## Access and privacy

Pages, the API, and the activity service require a valid, unrevoked admin session. Privileged checks also read the current database role, so a stale JWT cannot preserve access after demotion or account deletion. Public registration always creates an `ORGANIZER`; it cannot create an admin.

Admin responses use `private, no-store` and `noindex` headers. The admin page tree is blocked from PostHog autocapture and replay; analytics events on admin URLs are dropped. PostHog responses are projected onto named activity fields; raw event properties, error bodies, API keys, password hashes, signed transactions, and XDR are never returned by the activity API.

The existing `/api/public-analytics` endpoint continues to return only aggregate pageview metrics.
Participant emails and contacts remain outside public tournament responses. Existing tournament organizer access to their participants is unchanged.

## Setup

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in the web service's deployment environment. The configured Railway pre-deploy command runs migrations and `prisma db seed` automatically. The seed creates or promotes that username to `ADMIN` and synchronizes its password with the environment. Username rules match login (3-64 letters, digits, `_`, `.`, or `-`; surrounding whitespace is trimmed); passwords must be 10-200 characters and are not trimmed. Changed credentials or role promotion revoke the account's previous sessions. Unchanged credentials preserve the existing hash and sessions. A revocation failure rolls back the credential change and fails the seed so it can be retried safely.

For manual recovery from a stored-password mismatch, deploy this version, confirm the variables are on the web service and correct Railway environment, and redeploy. Look for `Configured credentials synchronized; previous sessions revoked.` or `Configured credentials already synchronized.` in pre-deploy logs. Then sign in with the configured credentials. The seed can also be run from that service environment with `pnpm --filter web db:seed`. No password or password hash is printed. Other accounts are unaffected; password resets to the configured account itself will be replaced by its environment password when seeding next runs.

The database tabs work without PostHog. For the PostHog tab, set the existing server environment variables:

```dotenv
POSTHOG_PERSONAL_API_KEY=<project-scoped personal API key with Query Read permission>
POSTHOG_PROJECT_ID=<project ID>
POSTHOG_API_HOST=https://us.posthog.com
```

Use the appropriate private API host for the project's region. Keep these credentials in deployment secrets and out of `NEXT_PUBLIC_*` variables. The browser's `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` is a public ingestion token and does not authorize reading analytics. The admin integration uses the [PostHog Query API](https://posthog.com/docs/api/queries), bounded queries, timestamp/UUID pagination, a ten-second timeout, and a per-admin rate limit shared by the page and API.
