"use client";

import { bytesToBase64Url, decodeBase64Url } from "@/lib/e2ee-crypto";

const DB_NAME = "bahar-e2ee-device-v1";
const STORE_NAME = "device-keys";
const STATE_STORE = "group-state";

type StoredDeviceKey = {
  deviceId: string;
  userId: string;
  label: string;
  signingPublicKey: string;
  privateKey: CryptoKey;
  stateKey: CryptoKey;
  createdAt: number;
};

function openKeyDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("ذخیره‌سازی امن دستگاه در این مرورگر در دسترس نیست."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "deviceId" });
      }
      if (!database.objectStoreNames.contains(STATE_STORE)) {
        database.createObjectStore(STATE_STORE, { keyPath: "deviceId" });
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
      const transaction = database.transaction([STORE_NAME, STATE_STORE], "readwrite");
      transaction.objectStore(STORE_NAME).delete(deviceId);
      transaction.objectStore(STATE_STORE).delete(deviceId);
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
  const stateKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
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
      stateKey,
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


type StoredGroupState = {
  deviceId: string;
  iv: string;
  ciphertext: string;
  updatedAt: number;
};

async function putGroupState(record: StoredGroupState): Promise<void> {
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STATE_STORE, "readwrite");
      transaction.objectStore(STATE_STORE).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("ذخیره وضعیت رمزگذاری‌شده گفتگو ناموفق بود."));
      transaction.onabort = () => reject(transaction.error ?? new Error("ذخیره وضعیت گفتگو لغو شد."));
    });
  } finally {
    database.close();
  }
}

/** Encrypts the OpenMLS storage snapshot locally before it reaches IndexedDB. */
export async function saveE2EEProviderState(deviceId: string, snapshot: Uint8Array): Promise<void> {
  const device = await getLocalE2EEDevice(deviceId);
  if (!device) throw new Error("کلید محلی این دستگاه پیدا نشد.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(`bahar-e2ee-local-state-v1:${deviceId}`);
  try {
    const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, device.stateKey, snapshot);
    await putGroupState({
      deviceId,
      iv: bytesToBase64Url(iv),
      ciphertext: bytesToBase64Url(new Uint8Array(encrypted)),
      updatedAt: Date.now(),
    });
  } finally {
    snapshot.fill(0);
  }
}

/** Returns decrypted MLS state; callers must zero the returned buffer after restoring the WASM provider. */
export async function loadE2EEProviderState(deviceId: string): Promise<Uint8Array | null> {
  const device = await getLocalE2EEDevice(deviceId);
  if (!device) throw new Error("کلید محلی این دستگاه پیدا نشد.");
  const database = await openKeyDatabase();
  let stored: StoredGroupState | undefined;
  try {
    stored = await new Promise((resolve, reject) => {
      const request = database.transaction(STATE_STORE, "readonly").objectStore(STATE_STORE).get(deviceId);
      request.onsuccess = () => resolve(request.result as StoredGroupState | undefined);
      request.onerror = () => reject(request.error ?? new Error("خواندن وضعیت رمزگذاری‌شده گفتگو ناموفق بود."));
    });
  } finally {
    database.close();
  }
  if (!stored) return null;
  const iv = decodeBase64Url(stored.iv, 12);
  const ciphertext = decodeBase64Url(stored.ciphertext);
  if (!iv || !ciphertext) throw new Error("ذخیره وضعیت رمزگذاری‌شده خراب است.");
  const aad = new TextEncoder().encode(`bahar-e2ee-local-state-v1:${deviceId}`);
  try {
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad }, device.stateKey, ciphertext);
    return new Uint8Array(plaintext);
  } catch {
    throw new Error("تأیید اصالت وضعیت محلی MLS ناموفق بود؛ داده دستکاری شده یا کلید دستگاه متفاوت است.");
  }
}


/**
 * Serialize access to a device's MLS ratchet state across browser tabs.
 * The Web Locks API is required; falling back to an unsafe localStorage lock
 * could reuse sender ratchet state and is deliberately not allowed.
 */
export async function withE2EEDeviceLock<T>(deviceId: string, operation: () => Promise<T>): Promise<T> {
  if (!navigator.locks?.request) {
    throw new Error("این مرورگر قفل بین‌زبانه‌ای امن ندارد؛ پیام‌رسان رمزگذاری‌شده در این مرورگر فعال نمی‌شود.");
  }
  return navigator.locks.request(`bahar-e2ee-device:${deviceId}`, { mode: "exclusive" }, operation);
}

export async function revokeE2EEDevice(deviceId: string): Promise<void> {
  await requestJson(`/api/e2ee/devices?id=${encodeURIComponent(deviceId)}`, "DELETE");
  await deleteStoredDevice(deviceId);
}
