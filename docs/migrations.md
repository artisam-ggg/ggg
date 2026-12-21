# Migration Conventions

Prisma 7 migrations live in `apps/web/prisma/migrations`. Never edit an applied migration — add a new one. Money columns are `BigInt` (token smallest unit). Timestamps default to `now()`; `updatedAt` uses `@updatedAt`.

`20261022000000_add_participant_email` adds nullable email columns to join submissions and participants so existing registrations remain valid. New registrations require an email address, which is exposed only in the tournament owner's participant roster. Apply with `pnpm --filter web exec prisma migrate deploy` before releasing the updated app and subscriber, and regenerate the Prisma client with `pnpm --filter web db:generate`.

`20261202000000_email_delivery` (Month 2, #429) adds the `EmailDelivery` table and the `EmailDeliveryKind` / `EmailDeliveryStatus` enums. It is additive only, so existing rows are unaffected and rolling back the app code is safe without a database restore. Each outbound email records provider acceptance separately from observed inbox receipt. See `docs/month-2/baseline.md` §5.

`20261221000000_notice_delivery` (Month 2, #444 and #445) adds `Participant.emailVerifiedAt`, the retry and review columns on `LifecycleNotice`, and the `SKIPPED` notice status. It is additive only. Existing participants keep `emailVerifiedAt = NULL` and receive no notices, because their proof was not recorded. Apply it before releasing the updated app and subscriber.

`20261221010000_skip_notices_before_launch` (Month 2, #444) changes data only. It marks every notice still `PENDING` as `SKIPPED` (`QUEUED_BEFORE_LAUNCH`), so past events are not emailed when sending starts. Notices queued after it runs are sent normally, so set the subscriber's email variables in the same release.
