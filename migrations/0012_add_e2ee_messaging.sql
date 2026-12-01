-- E2EE messaging foundation.
-- All private message payloads in SecureMessage are opaque MLS ciphertext.
-- Legacy Message rows are intentionally preserved; no plaintext is silently
-- migrated or deleted by this schema change.

CREATE TABLE "MessageDeviceChallenge" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "nonce" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MessageDeviceChallenge_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MessageDeviceChallenge_nonce_key" ON "MessageDeviceChallenge"("nonce");
CREATE INDEX "MessageDeviceChallenge_userId_expiresAt_idx" ON "MessageDeviceChallenge"("userId", "expiresAt");

CREATE TABLE "MessageDevice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "signingPublicKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" DATETIME,
  "revokedAt" DATETIME,
  CONSTRAINT "MessageDevice_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MessageDevice_userId_signingPublicKey_key" ON "MessageDevice"("userId", "signingPublicKey");
CREATE INDEX "MessageDevice_userId_status_idx" ON "MessageDevice"("userId", "status");

CREATE TABLE "MessageKeyPackage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "deviceId" TEXT NOT NULL,
  "package" TEXT NOT NULL,
  "packageHash" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "claimedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MessageKeyPackage_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "MessageDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MessageKeyPackage_packageHash_key" ON "MessageKeyPackage"("packageHash");
CREATE INDEX "MessageKeyPackage_deviceId_claimedAt_expiresAt_idx" ON "MessageKeyPackage"("deviceId", "claimedAt", "expiresAt");

CREATE TABLE "SecureConversation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "kind" TEXT NOT NULL DEFAULT 'DIRECT',
  "createdById" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "SecureConversation_createdById_updatedAt_idx" ON "SecureConversation"("createdById", "updatedAt");

CREATE TABLE "SecureConversationMember" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leftAt" DATETIME,
  CONSTRAINT "SecureConversationMember_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "SecureConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureConversationMember_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureConversationMember_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "MessageDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SecureConversationMember_conversationId_deviceId_key" ON "SecureConversationMember"("conversationId", "deviceId");
CREATE INDEX "SecureConversationMember_userId_leftAt_idx" ON "SecureConversationMember"("userId", "leftAt");
CREATE INDEX "SecureConversationMember_deviceId_leftAt_idx" ON "SecureConversationMember"("deviceId", "leftAt");

CREATE TABLE "SecureMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "conversationId" TEXT NOT NULL,
  "senderUserId" TEXT NOT NULL,
  "senderDeviceId" TEXT NOT NULL,
  "clientMessageId" TEXT NOT NULL,
  "epoch" INTEGER NOT NULL,
  "wireFormat" TEXT NOT NULL DEFAULT 'MLS_PRIVATE_MESSAGE',
  "ciphertext" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SecureMessage_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "SecureConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureMessage_senderUserId_fkey"
    FOREIGN KEY ("senderUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureMessage_senderDeviceId_fkey"
    FOREIGN KEY ("senderDeviceId") REFERENCES "MessageDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SecureMessage_senderDeviceId_clientMessageId_key" ON "SecureMessage"("senderDeviceId", "clientMessageId");
CREATE INDEX "SecureMessage_conversationId_createdAt_idx" ON "SecureMessage"("conversationId", "createdAt");

CREATE TABLE "SecureMessageReceipt" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "messageId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "deliveredAt" DATETIME,
  "readAt" DATETIME,
  CONSTRAINT "SecureMessageReceipt_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "SecureMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SecureMessageReceipt_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "MessageDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SecureMessageReceipt_messageId_deviceId_key" ON "SecureMessageReceipt"("messageId", "deviceId");
CREATE INDEX "SecureMessageReceipt_deviceId_readAt_idx" ON "SecureMessageReceipt"("deviceId", "readAt");
