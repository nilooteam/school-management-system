-- A claimed MLS KeyPackage is single-use. The welcome creation path marks it
-- consumed so it cannot be replayed into another conversation.
ALTER TABLE "MessageKeyPackage" ADD COLUMN "usedAt" DATETIME;
CREATE INDEX "MessageKeyPackage_deviceId_usedAt_expiresAt_idx"
  ON "MessageKeyPackage"("deviceId", "usedAt", "expiresAt");
