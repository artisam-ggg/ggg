# Migration Conventions

Prisma 7 migrations live in `apps/web/prisma/migrations`. Never edit an applied migration — add a new one. Money columns are `BigInt` (token smallest unit). Timestamps default to `now()`; `updatedAt` uses `@updatedAt`.

`20261022000000_add_participant_email` adds nullable email columns to join submissions and participants so existing registrations remain valid. New registrations require an email address, which is exposed only in the tournament owner's participant roster. Apply with `pnpm --filter web exec prisma migrate deploy` before releasing the updated app and subscriber, and regenerate the Prisma client with `pnpm --filter web db:generate`.
