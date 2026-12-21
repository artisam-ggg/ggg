-- AlterEnum
ALTER TYPE "LifecycleNoticeStatus" ADD VALUE 'SKIPPED';

-- AlterTable
ALTER TABLE "Participant" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "LifecycleNotice" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastErrorCode" TEXT,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT;

-- CreateIndex
CREATE INDEX "LifecycleNotice_status_nextAttemptAt_idx" ON "LifecycleNotice"("status", "nextAttemptAt");
