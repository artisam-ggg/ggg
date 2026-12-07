ALTER TYPE "EventType" ADD VALUE 'PRIZE_FUNDED';
ALTER TYPE "EventType" ADD VALUE 'SPONSOR_REFUNDED';
ALTER TABLE "Tournament" ADD COLUMN "sponsoredPrize" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Tournament" ADD CONSTRAINT "Tournament_sponsoredPrize_check" CHECK ("sponsoredPrize" >= 0);
