"use client";

import { bytesToBase64Url } from "@/lib/e2ee-crypto";

const DB_NAME = "bahar-e2ee-device-v1";
const STORE_NAME = "device-keys";

type StoredDeviceKey = {
  deviceId: string;
  userId: string;
  label: string;
  signingPublicKey: string;
  privateKey: CryptoKey;
  createdAt: number;
};

function openKeyDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("ذخیره‌سازی امن دستگاه در این مرورگر در دسترس نیست."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "deviceId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("باز کردن مخزن کلید دستگاه ناموفق بود."));
    request.onblocked = () => reject(new Error("به‌روزرسانی مخزن کلید توسط یک زبانه دیگر مسدود شده است."));
  });
}

async function putStoredDevice(record: StoredDeviceKey): Promise<void> {
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("ذخیره کلید دستگاه ناموفق بود."));
      transaction.onabort = () => reject(transaction.error ?? new Error("ذخیره کلید دستگاه لغو شد."));
    });
  } finally {
    database.close();
  }
}

async function deleteStoredDevice(deviceId: string): Promise<void> {
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(deviceId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("حذف کلید دستگاه ناموفق بود."));
    });
  } finally {
    database.close();
  }
}

export async function getLocalE2EEDevice(deviceId: string): Promise<StoredDeviceKey | null> {
  const database = await openKeyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(deviceId);
      request.onsuccess = () => resolve((request.result as StoredDeviceKey | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("خواندن کلید دستگاه ناموفق بود."));
    });
  } finally {
    database.close();
  }
}

async function requestJson<T>(path: string, method: "POST" | "DELETE", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const result = await response.json().catch(() => null) as { error?: { message?: string }; [key: string]: unknown } | null;
  if (!response.ok) throw new Error(result?.error?.message ?? "درخواست پیام‌رسان امن ناموفق بود.");
  return result as T;
}

/**
 * Generates a non-extractable Ed25519 device key, proves possession to the
 * server, then persists the private CryptoKey in IndexedDB. If local key
 * persistence fails, the just-created server device is immediately revoked.
 */
export async function registerE2EEDevice(userId: string, label = "این دستگاه") {
  if (!globalThis.isSecureContext || !crypto?.subtle) {
    throw new Error("ثبت دستگاه امن فقط در اتصال HTTPS و مرورگر سازگار امکان‌پذیر است.");
  }

  const keyPair = await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
  const publicKeyBytes = new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey));
  const signingPublicKey = bytesToBase64Url(publicKeyBytes);

  const challengeResult = await requestJson<{ challenge: { id: string; nonce: string } }>(
    "/api/e2ee/devices/challenge",
    "POST"
  );
  const challenge = challengeResult.challenge;
  if (!challenge?.id || !challenge.nonce) throw new Error("پاسخ چالش دستگاه نامعتبر است.");

  const signedPayload = `bahar-e2ee-device-v1:${userId}:${challenge.nonce}:${signingPublicKey}`;
  const proofSignature = bytesToBase64Url(new Uint8Array(
    await crypto.subtle.sign({ name: "Ed25519" }, keyPair.privateKey, new TextEncoder().encode(signedPayload))
  ));

  const registration = await requestJson<{ device: { id: string; label: string; createdAt: string } }>(
    "/api/e2ee/devices",
    "POST",
    { challengeId: challenge.id, nonce: challenge.nonce, label, signingPublicKey, proofSignature }
  );
  const device = registration.device;
  if (!device?.id) throw new Error("سرور شناسه دستگاه را برنگرداند.");

  try {
    await putStoredDevice({
      deviceId: device.id,
      userId,
      label: device.label,
      signingPublicKey,
      privateKey: keyPair.privateKey,
      createdAt: Date.now(),
    });
  } catch (error) {
    try {
      await requestJson(`/api/e2ee/devices?id=${encodeURIComponent(device.id)}`, "DELETE");
    } catch {
      // Preserve the original storage error; the server-side device is revoked
      // by the cleanup request when connectivity is available.
    }
    throw error;
  }

  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistence permission is best-effort; the private key remains in IndexedDB.
  }

  return device;
}

export async function revokeE2EEDevice(deviceId: string): Promise<void> {
  await requestJson(`/api/e2ee/devices?id=${encodeURIComponent(deviceId)}`, "DELETE");
  await deleteStoredDevice(deviceId);
}
