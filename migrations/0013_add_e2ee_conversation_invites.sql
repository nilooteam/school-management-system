-- Store the public MLS group identifier and per-device HPKE Welcome payloads.
-- Welcome payloads are opaque and can only be opened by the invited device's
-- one-time private key, which never leaves that device.

ALTER TABLE "SecureConversation"
  ADD COLUMN "mlsGroupId" TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX "SecureConversation_mlsGroupId_key"
  ON "SecureConversation"("mlsGroupId");

CREATE TABLE "SecureConversationInvite" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "conversationId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "welcomeCiphertext" TEXT NOT NULL,
  "claimedAt" DATETIME,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SecureConversationInvite_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "SecureConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureConversationInvite_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "MessageDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SecureConversationInvite_conversationId_deviceId_key"
  ON "SecureConversationInvite"("conversationId", "deviceId");
CREATE INDEX "SecureConversationInvite_deviceId_consumedAt_idx"
  ON "SecureConversationInvite"("deviceId", "consumedAt");
