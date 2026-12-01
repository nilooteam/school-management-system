import { db } from "@/lib/db";

export type E2EEActor = {
  id: string;
  role: string;
  schoolId: string | null;
};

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
    const key = await crypto.subtle.importKey(
      "raw",
      publicKey,
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify(
      { name: "Ed25519" },
      key,
      signature,
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

/** Mirrors the current school messaging policy; it does not grant message-content access. */
export async function canE2EEUsersCommunicate(actor: E2EEActor, recipientId: string): Promise<boolean> {
  if (actor.id === recipientId) return false;
  const recipient = await db.user.findUnique({
    where: { id: recipientId },
    select: { id: true, role: true, schoolId: true, isActive: true },
  });
  if (!recipient?.isActive) return false;

  if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") return true;
  if (!actor.schoolId || recipient.schoolId !== actor.schoolId) return false;

  if (actor.role === "STUDENT" && recipient.role === "STUDENT") return false;

  if (actor.role === "PARENT" && recipient.role === "STUDENT") {
    const link = await db.studentParent.findFirst({
      where: { parentUserId: actor.id, student: { userId: recipient.id } },
      select: { id: true },
    });
    return Boolean(link);
  }

  if (actor.role === "STUDENT" && recipient.role === "PARENT") {
    const link = await db.studentParent.findFirst({
      where: { parentUserId: recipient.id, student: { userId: actor.id } },
      select: { id: true },
    });
    return Boolean(link);
  }

  return true;
}

export function validOpaquePayload(value: unknown, maxBytes: number): value is string {
  if (typeof value !== "string" || value.length < 16 || value.length > maxBytes * 2) return false;
  const decoded = decodeBase64Url(value);
  return Boolean(decoded && decoded.length <= maxBytes);
}
