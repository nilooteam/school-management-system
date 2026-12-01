import crypto from "crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const ENVELOPE_PREFIX = "bahar.enc.v1";
const KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const CONTEXT_PATTERN = /^[A-Za-z0-9_.:-]{1,200}$/;

type DataEncryptionConfig = {
  activeKeyId: string;
  keys: Map<string, Buffer>;
};

type DataEncryptionEnv = {
  DATA_ENCRYPTION_KEYS?: unknown;
  DATA_ENCRYPTION_ACTIVE_KEY_ID?: unknown;
};

/**
 * Resolve the field-encryption keyring from Cloudflare Worker secrets or
 * local environment variables. DATA_ENCRYPTION_KEYS must be a JSON object
 * mapping key IDs to canonical base64-encoded 32-byte AES keys.
 *
 * Example (never commit actual values):
 *   DATA_ENCRYPTION_KEYS='{"2026-01":"<base64-32-byte-key>"}'
 *   DATA_ENCRYPTION_ACTIVE_KEY_ID='2026-01'
 *
 * Keep old key IDs in the keyring during rotation so existing ciphertext
 * remains decryptable. Never derive this key from SESSION_SECRET.
 */
function getConfig(): DataEncryptionConfig {
  let env: DataEncryptionEnv = {};
  try {
    env = getCloudflareContext().env as DataEncryptionEnv;
  } catch {
    // Local Node.js execution falls back to process.env.
  }

  const rawKeyring =
    (typeof env.DATA_ENCRYPTION_KEYS === "string" && env.DATA_ENCRYPTION_KEYS) ||
    process.env.DATA_ENCRYPTION_KEYS ||
    "";
  const activeKeyId =
    (typeof env.DATA_ENCRYPTION_ACTIVE_KEY_ID === "string" && env.DATA_ENCRYPTION_ACTIVE_KEY_ID) ||
    process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID ||
    "";

  if (!rawKeyring || !activeKeyId) {
    throw new Error(
      "Data encryption is not configured. Set DATA_ENCRYPTION_KEYS and DATA_ENCRYPTION_ACTIVE_KEY_ID as secrets before enabling encrypted fields."
    );
  }
  if (!KEY_ID_PATTERN.test(activeKeyId)) {
    throw new Error("DATA_ENCRYPTION_ACTIVE_KEY_ID has an invalid format.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawKeyring);
  } catch {
    throw new Error("DATA_ENCRYPTION_KEYS must contain a valid JSON keyring.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("DATA_ENCRYPTION_KEYS must be a JSON object keyed by key ID.");
  }

  const keys = new Map<string, Buffer>();
  for (const [keyId, encoded] of Object.entries(parsed as Record<string, unknown>)) {
    if (!KEY_ID_PATTERN.test(keyId) || typeof encoded !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
      throw new Error("DATA_ENCRYPTION_KEYS contains an invalid key entry.");
    }
    const key = Buffer.from(encoded, "base64");
    if (key.length !== 32 || key.toString("base64") !== encoded) {
      throw new Error(`Encryption key "${keyId}" must be canonical base64 for exactly 32 random bytes.`);
    }
    keys.set(keyId, key);
  }

  if (!keys.has(activeKeyId)) {
    throw new Error("The active data-encryption key ID is missing from DATA_ENCRYPTION_KEYS.");
  }

  return { activeKeyId, keys };
}

function aadFor(keyId: string, context: string): Buffer {
  if (!CONTEXT_PATTERN.test(context)) {
    throw new Error("Encryption context must be a stable field identifier (1-200 safe characters).");
  }
  return Buffer.from(`${ENVELOPE_PREFIX}:${keyId}:${context}`, "utf8");
}

function encode(value: Buffer): string {
  return value.toString("base64url");
}

function decode(value: string, expectedBytes?: number): Buffer {
  if (value !== "" && !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Encrypted value has an invalid base64url component.");
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.toString("base64url") !== value || (expectedBytes !== undefined && decoded.length !== expectedBytes)) {
    throw new Error("Encrypted value has an invalid component length or encoding.");
  }
  return decoded;
}

/**
 * Encrypt a sensitive field using AES-256-GCM.
 * The context must identify the exact model and field, e.g. "User.phone".
 * A fresh 96-bit nonce is generated for every value.
 */
export function encryptSensitive(plaintext: string, context: string): string {
  if (typeof plaintext !== "string") throw new TypeError("Sensitive plaintext must be a string.");
  if (plaintext.startsWith(`${ENVELOPE_PREFIX}:`)) {
    throw new Error("Refusing to encrypt an already encrypted value.");
  }

  const { activeKeyId, keys } = getConfig();
  const key = keys.get(activeKeyId)!;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aadFor(activeKeyId, context));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    ENVELOPE_PREFIX,
    activeKeyId,
    encode(iv),
    encode(tag),
    encode(ciphertext),
  ].join(":");
}

/**
 * Decrypt a value only when its version, key ID, encoding, GCM tag, and
 * model/field context all validate. There is deliberately no plaintext
 * fallback: callers must explicitly handle legacy values during migration.
 */
export function decryptSensitive(envelope: string, context: string): string {
  if (typeof envelope !== "string") throw new TypeError("Encrypted value must be a string.");
  const parts = envelope.split(":");
  if (parts.length !== 5 || parts[0] !== ENVELOPE_PREFIX) {
    throw new Error("Value is not a supported Bahar encrypted-field envelope.");
  }

  const [, keyId, encodedIv, encodedTag, encodedCiphertext] = parts;
  if (!KEY_ID_PATTERN.test(keyId)) throw new Error("Encrypted value has an invalid key ID.");

  const { keys } = getConfig();
  const key = keys.get(keyId);
  if (!key) throw new Error(`Encryption key "${keyId}" is not present in the configured keyring.`);

  const iv = decode(encodedIv, 12);
  const tag = decode(encodedTag, 16);
  const ciphertext = decode(encodedCiphertext);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aadFor(keyId, context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Re-encrypt a field with the currently active key (for controlled rotation). */
export function reencryptSensitive(envelope: string, context: string): string {
  return encryptSensitive(decryptSensitive(envelope, context), context);
}

/** Detect this service's versioned envelope without attempting decryption. */
export function isSensitiveValueEncrypted(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(`${ENVELOPE_PREFIX}:`);
}
