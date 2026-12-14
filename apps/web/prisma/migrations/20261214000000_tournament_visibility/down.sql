-- Reverses migration.sql (Month 2 #439). Prisma does not run this file; apply
-- it by hand (e.g. `prisma db execute --file`) and then mark the migration
-- rolled back with `prisma migrate resolve --rolled-back 20261214000000_tournament_visibility`.

-- AlterTable
ALTER TABLE "Tournament" DROP COLUMN "visibility",
DROP COLUMN "organizerPublicName";

-- DropEnum
DROP TYPE "TournamentVisibility";
