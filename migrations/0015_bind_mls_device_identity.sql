-- Bind each MLS BasicCredential identity to the authenticated device directory.
-- Nullable for safe migration of any pre-existing records; new registrations require it.
ALTER TABLE "MessageDevice" ADD COLUMN "mlsIdentity" TEXT;

CREATE UNIQUE INDEX "MessageDevice_mlsIdentity_key"
ON "MessageDevice"("mlsIdentity");
