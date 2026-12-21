-- Notices queued before sending was switched on describe past events, so they are
-- closed instead of being emailed late. Sent and failed notices are unchanged.
UPDATE "LifecycleNotice"
SET "status" = 'SKIPPED', "lastErrorCode" = 'QUEUED_BEFORE_LAUNCH', "updatedAt" = CURRENT_TIMESTAMP
WHERE "status" = 'PENDING';
