import { describe, expect, it } from "bun:test";
import {
  bytesToBase64Url,
  decodeBase64Url,
  sha256Base64Url,
  validOpaquePayload,
  verifyEd25519Proof,
} from "../../src/lib/e2ee-crypto";

describe("Bahar E2EE device proof primitives", () => {
  it("encodes and decodes canonical base64url without padding", () => {
    const input = crypto.getRandomValues(new Uint8Array(32));
    const encoded = bytesToBase64Url(input);
    expect(encoded.includes("=")).toBe(false);
    expect(decodeBase64Url(encoded, 32)).toEqual(input);
  });

  it("rejects malformed, padded, and wrong-length key encodings", () => {
    expect(decodeBase64Url("not base64!")).toBeNull();
    expect(decodeBase64Url("abcd=")).toBeNull();
    expect(decodeBase64Url(bytesToBase64Url(new Uint8Array(31)), 32)).toBeNull();
  });

  it("verifies an Ed25519 proof and rejects replay under a different challenge", async () => {
    const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const payload = "bahar-e2ee-device-v1:user-1:nonce-1:public-key";
    const signature = new Uint8Array(await crypto.subtle.sign("Ed25519", pair.privateKey, new TextEncoder().encode(payload)));

    expect(await verifyEd25519Proof(publicKey, payload, signature)).toBe(true);
    expect(await verifyEd25519Proof(publicKey, payload + ":changed", signature)).toBe(false);
  });

  it("hashes the same package consistently", async () => {
    expect(await sha256Base64Url("opaque-key-package")).toBe(await sha256Base64Url("opaque-key-package"));
    expect(await sha256Base64Url("opaque-key-package")).not.toBe(await sha256Base64Url("different-package"));
  });

  it("accepts only bounded non-empty opaque payloads", () => {
    const payload = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(48)));
    expect(validOpaquePayload(payload, 64)).toBe(true);
    expect(validOpaquePayload(payload, 32)).toBe(false);
    expect(validOpaquePayload("plaintext body", 64)).toBe(false);
  });
});
