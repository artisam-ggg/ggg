ALTER TABLE "JoinSubmission" ADD COLUMN "submissionStartedAt" TIMESTAMP(3);

CREATE INDEX "JoinSubmission_tournamentId_submissionStartedAt_idx"
  ON "JoinSubmission" ("tournamentId", "submissionStartedAt");
