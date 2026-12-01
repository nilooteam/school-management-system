const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function decodeBase64Url(value: unknown, expectedBytes?: number): Uint8Array | null {
  if (typeof value !== "string" || !value || !BASE64URL.test(value)) return null;
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (bytesToBase64Url(bytes) !== value) return null;
    if (expectedBytes !== undefined && bytes.length !== expectedBytes) return null;
    return bytes;
  } catch {
    return null;
  }
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export async function verifyEd25519Proof(
  publicKey: Uint8Array,
  message: string,
  signature: Uint8Array
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey("raw", new Uint8Array(publicKey).buffer, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, new Uint8Array(signature).buffer, new TextEncoder().encode(message).buffer);
  } catch {
    return false;
  }
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value).buffer);
  return bytesToBase64Url(new Uint8Array(digest));
}

export function validOpaquePayload(value: unknown, maxBytes: number): value is string {
  if (typeof value !== "string" || value.length < 16 || value.length > Math.ceil(maxBytes * 4 / 3) + 4) return false;
  const decoded = decodeBase64Url(value);
  return Boolean(decoded && decoded.length > 0 && decoded.length <= maxBytes);
}
