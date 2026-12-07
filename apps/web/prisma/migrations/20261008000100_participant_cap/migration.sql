ALTER TABLE "Tournament" ADD COLUMN "maxParticipants" INTEGER;
ALTER TABLE "Tournament" ADD CONSTRAINT "Tournament_maxParticipants_check"
  CHECK ("maxParticipants" IS NULL OR "maxParticipants" BETWEEN 1 AND 100);
