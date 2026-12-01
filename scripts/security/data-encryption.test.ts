import { afterEach, describe, expect, it } from "bun:test";
import crypto from "node:crypto";
import {
  decryptSensitive,
  encryptSensitive,
  isSensitiveValueEncrypted,
  reencryptSensitive,
} from "../../src/lib/data-encryption";

const previousKeys = process.env.DATA_ENCRYPTION_KEYS;
const previousActive = process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID;

function setKeyring(entries: Record<string, string>, active: string) {
  process.env.DATA_ENCRYPTION_KEYS = JSON.stringify(entries);
  process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID = active;
}

function randomKey() {
  return crypto.randomBytes(32).toString("base64");
}

afterEach(() => {
  if (previousKeys === undefined) delete process.env.DATA_ENCRYPTION_KEYS;
  else process.env.DATA_ENCRYPTION_KEYS = previousKeys;
  if (previousActive === undefined) delete process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID;
  else process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID = previousActive;
});

describe("Bahar field encryption", () => {
  it("round-trips UTF-8 data and stores no plaintext", () => {
    setKeyring({ k1: randomKey() }, "k1");
    const plaintext = "اطلاعات محرمانه هنرستان";
    const encrypted = encryptSensitive(plaintext, "User.address");

    expect(isSensitiveValueEncrypted(encrypted)).toBe(true);
    expect(encrypted).not.toContain(plaintext);
    expect(decryptSensitive(encrypted, "User.address")).toBe(plaintext);
  });

  it("supports empty optional values", () => {
    setKeyring({ k1: randomKey() }, "k1");
    const encrypted = encryptSensitive("", "User.phone");
    expect(decryptSensitive(encrypted, "User.phone")).toBe("");
  });

  it("rejects ciphertext used in a different field context", () => {
    setKeyring({ k1: randomKey() }, "k1");
    const encrypted = encryptSensitive("09120000000", "User.phone");
    expect(() => decryptSensitive(encrypted, "User.address")).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    setKeyring({ k1: randomKey() }, "k1");
    const encrypted = encryptSensitive("sensitive", "User.email");
    const parts = encrypted.split(":");
    parts[4] = `${parts[4].slice(0, -1)}${parts[4].endsWith("A") ? "B" : "A"}`;
    expect(() => decryptSensitive(parts.join(":"), "User.email")).toThrow();
  });

  it("decrypts with a retained old key and re-encrypts with the active key", () => {
    const oldKey = randomKey();
    const newKey = randomKey();
    setKeyring({ old: oldKey }, "old");
    const oldEnvelope = encryptSensitive("1234567890", "User.nationalId");

    setKeyring({ old: oldKey, current: newKey }, "current");
    const rotated = reencryptSensitive(oldEnvelope, "User.nationalId");

    expect(decryptSensitive(oldEnvelope, "User.nationalId")).toBe("1234567890");
    expect(decryptSensitive(rotated, "User.nationalId")).toBe("1234567890");
    expect(rotated.split(":")[1]).toBe("current");
  });

  it("fails closed when the keyring is missing or malformed", () => {
    delete process.env.DATA_ENCRYPTION_KEYS;
    delete process.env.DATA_ENCRYPTION_ACTIVE_KEY_ID;
    expect(() => encryptSensitive("secret", "User.phone")).toThrow();
    setKeyring({ k1: "not-a-key" }, "k1");
    expect(() => encryptSensitive("secret", "User.phone")).toThrow();
  });
});
