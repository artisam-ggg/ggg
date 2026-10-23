CREATE TABLE "WalletSignup" (
    "walletAddress" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "roles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "networks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    CONSTRAINT "WalletSignup_pkey" PRIMARY KEY ("walletAddress")
);

CREATE INDEX "WalletSignup_firstSeenAt_idx" ON "WalletSignup"("firstSeenAt");
CREATE INDEX "Participant_playerAddr_joinedAt_idx" ON "Participant"("playerAddr", "joinedAt");
