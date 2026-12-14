-- Month 2 #439: Listed/Unlisted discovery choice and organizer public name.
-- Existing tournaments default to UNLISTED, so nothing becomes discoverable
-- without the organizer opting in. Reverse with down.sql in this folder.

-- CreateEnum
CREATE TYPE "TournamentVisibility" AS ENUM ('LISTED', 'UNLISTED');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "organizerPublicName" TEXT,
ADD COLUMN     "visibility" "TournamentVisibility" NOT NULL DEFAULT 'UNLISTED';
