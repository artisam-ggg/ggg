-- CreateEnum
CREATE TYPE "NoticeRecipientRole" AS ENUM ('ORGANIZER', 'PLAYER');

-- CreateEnum
CREATE TYPE "LifecycleNoticeStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "LifecycleNotice" (
    "id" TEXT NOT NULL,
    "contractEventId" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "eventType" "EventType" NOT NULL,
    "recipient" TEXT NOT NULL,
    "recipientRole" "NoticeRecipientRole" NOT NULL,
    "status" "LifecycleNoticeStatus" NOT NULL DEFAULT 'PENDING',
    "emailDeliveryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LifecycleNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LifecycleNotice_emailDeliveryId_key" ON "LifecycleNotice"("emailDeliveryId");

-- CreateIndex
CREATE INDEX "LifecycleNotice_status_createdAt_idx" ON "LifecycleNotice"("status", "createdAt");

-- CreateIndex
CREATE INDEX "LifecycleNotice_tournamentId_createdAt_idx" ON "LifecycleNotice"("tournamentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LifecycleNotice_contractEventId_recipient_key" ON "LifecycleNotice"("contractEventId", "recipient");

-- AddForeignKey
ALTER TABLE "LifecycleNotice" ADD CONSTRAINT "LifecycleNotice_contractEventId_fkey" FOREIGN KEY ("contractEventId") REFERENCES "ContractEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LifecycleNotice" ADD CONSTRAINT "LifecycleNotice_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
