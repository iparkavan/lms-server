-- Keep the earliest copy if the old webhook handler already logged a delivery twice.
DELETE FROM "WebhookLog" AS duplicate
USING "WebhookLog" AS original
WHERE duplicate."eventId" IS NOT NULL
  AND duplicate."eventId" = original."eventId"
  AND (duplicate."createdAt", duplicate."id") > (original."createdAt", original."id");

CREATE UNIQUE INDEX "WebhookLog_eventId_key" ON "WebhookLog"("eventId");
