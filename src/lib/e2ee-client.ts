"use client";

import { bytesToBase64Url, decodeBase64Url } from "@/lib/e2ee-crypto";
import { loadBaharMlsModule } from "@/lib/e2ee-mls";

const DB_NAME = "bahar-e2ee-device-v1";
const STORE_NAME = "device-keys";
const STATE_STORE = "group-state";
const CURSOR_STORE = "conversation-cursors";
const OUTBOX_STORE = "encrypted-outbox";

type StoredDeviceKey = {
  deviceId: string;
  userId: string;
  label: string;
  signingPublicKey: string;
  mlsIdentity: string;
  stateKey: CryptoKey;
  createdAt: number;
};

function openKeyDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("ذخیره‌سازی امن دستگاه در این مرورگر در دسترس نیست."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 4);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "deviceId" });
      }
      if (!database.objectStoreNames.contains(STATE_STORE)) {
        database.createObjectStore(STATE_STORE, { keyPath: "deviceId" });
      }
      if (!database.objectStoreNames.contains(CURSOR_STORE)) {
        database.createObjectStore(CURSOR_STORE, { keyPath: "key" });
      }
      if (!database.objectStoreNames.contains(OUTBOX_STORE)) {
        database.createObjectStore(OUTBOX_STORE, { keyPath: "key" });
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

async function requestJson<T>(path: string, method: "GET" | "POST" | "DELETE", body?: unknown): Promise<T> {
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
 * Creates the device identity inside OpenMLS itself. The public key registered
 * with the server is therefore the exact signing key embedded in MLS credentials.
 * The private key remains in the encrypted local OpenMLS storage snapshot.
 */
export async function registerE2EEDevice(userId: string, label = "این دستگاه") {
  if (!globalThis.isSecureContext || !crypto?.subtle) {
    throw new Error("ثبت دستگاه امن فقط در اتصال HTTPS و مرورگر سازگار امکان‌پذیر است.");
  }

  const stateKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const mls = await loadBaharMlsModule();
  const provider = new mls.Provider();
  const mlsIdentity = `${userId}:${crypto.randomUUID()}`;
  const identity = new mls.Identity(provider, mlsIdentity);
  const signingPublicKey = bytesToBase64Url(identity.publicKey());

  const challengeResult = await requestJson<{ challenge: { id: string; nonce: string } }>(
    "/api/e2ee/devices/challenge",
    "POST"
  );
  const challenge = challengeResult.challenge;
  if (!challenge?.id || !challenge.nonce) throw new Error("پاسخ چالش دستگاه نامعتبر است.");

  const signedPayload = `bahar-e2ee-device-v1:${userId}:${challenge.nonce}:${signingPublicKey}`;
  const proofSignature = bytesToBase64Url(identity.signProof(new TextEncoder().encode(signedPayload)));

  const registration = await requestJson<{ device: { id: string; label: string; createdAt: string } }>(
    "/api/e2ee/devices",
    "POST",
    { challengeId: challenge.id, nonce: challenge.nonce, label, signingPublicKey, mlsIdentity, proofSignature }
  );
  const device = registration.device;
  if (!device?.id) throw new Error("سرور شناسه دستگاه را برنگرداند.");

  try {
    await putStoredDevice({
      deviceId: device.id,
      userId,
      label: device.label,
      signingPublicKey,
      mlsIdentity,
      stateKey,
      createdAt: Date.now(),
    });
    await saveE2EEProviderState(device.id, provider.exportStorage());
  } catch (error) {
    try {
      await requestJson(`/api/e2ee/devices?id=${encodeURIComponent(device.id)}`, "DELETE");
      await deleteStoredDevice(device.id);
    } catch {
      // Preserve the original storage error; cleanup is retried by device management.
    }
    throw error;
  }

  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistence permission is best-effort; the private key is still encrypted in IndexedDB.
  }

  return device;
}


type StoredGroupState = {
  deviceId: string;
  iv: string;
  ciphertext: string;
  updatedAt: number;
};

type StoredConversationCursor = {
  key: string;
  deviceId: string;
  conversationId: string;
  lastMessageId: string;
};

type StoredOutboxMessage = {
  key: string;
  deviceId: string;
  conversationId: string;
  clientMessageId: string;
  epoch: number;
  ciphertext: string;
  createdAt: number;
};

async function putGroupState(record: StoredGroupState, cursor?: StoredConversationCursor, outbox?: StoredOutboxMessage): Promise<void> {
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        cursor && outbox ? [STATE_STORE, CURSOR_STORE, OUTBOX_STORE] : cursor ? [STATE_STORE, CURSOR_STORE] : outbox ? [STATE_STORE, OUTBOX_STORE] : [STATE_STORE],
        "readwrite"
      );
      transaction.objectStore(STATE_STORE).put(record);
      if (cursor) transaction.objectStore(CURSOR_STORE).put(cursor);
      if (outbox) transaction.objectStore(OUTBOX_STORE).put(outbox);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("ذخیره وضعیت رمزگذاری‌شده گفتگو ناموفق بود."));
      transaction.onabort = () => reject(transaction.error ?? new Error("ذخیره وضعیت گفتگو لغو شد."));
    });
  } finally {
    database.close();
  }
}

export async function getE2EEConversationCursor(deviceId: string, conversationId: string): Promise<string> {
  const database = await openKeyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const key = `${deviceId}:${conversationId}`;
      const request = database.transaction(CURSOR_STORE, "readonly").objectStore(CURSOR_STORE).get(key);
      request.onsuccess = () => resolve((request.result as StoredConversationCursor | undefined)?.lastMessageId ?? "");
      request.onerror = () => reject(request.error ?? new Error("نشانگر پیام‌های دریافت‌شده خوانده نشد."));
    });
  } finally {
    database.close();
  }
}

/** Encrypts the OpenMLS storage snapshot locally before it reaches IndexedDB. */
export async function saveE2EEProviderState(deviceId: string, snapshot: Uint8Array, cursor?: { conversationId: string; lastMessageId: string }, outbox?: StoredOutboxMessage): Promise<void> {
  const device = await getLocalE2EEDevice(deviceId);
  if (!device) throw new Error("کلید محلی این دستگاه پیدا نشد.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(`bahar-e2ee-local-state-v1:${deviceId}`);
  try {
    const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new Uint8Array(aad).buffer }, device.stateKey, new Uint8Array(snapshot).buffer);
    await putGroupState({
      deviceId,
      iv: bytesToBase64Url(iv),
      ciphertext: bytesToBase64Url(new Uint8Array(encrypted)),
      updatedAt: Date.now(),
    }, cursor ? {
      key: `${deviceId}:${cursor.conversationId}`,
      deviceId,
      conversationId: cursor.conversationId,
      lastMessageId: cursor.lastMessageId,
    } : undefined, outbox);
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
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(iv).buffer, additionalData: new Uint8Array(aad).buffer }, device.stateKey, new Uint8Array(ciphertext).buffer);
    return new Uint8Array(plaintext);
  } catch {
    throw new Error("تأیید اصالت وضعیت محلی MLS ناموفق بود؛ داده دستکاری شده یا کلید دستگاه متفاوت است.");
  }
}

export async function loadE2EEDeviceRuntime(deviceId: string) {
  const localDevice = await getLocalE2EEDevice(deviceId);
  if (!localDevice) throw new Error("کلید محلی این دستگاه پیدا نشد.");
  const snapshot = await loadE2EEProviderState(deviceId);
  if (!snapshot) throw new Error("وضعیت رمزنگاری محلی هنوز ذخیره نشده است.");
  const mls = await loadBaharMlsModule();
  try {
    const provider = mls.Provider.fromStorage(snapshot);
    const publicKey = decodeBase64Url(localDevice.signingPublicKey, 32);
    if (!publicKey) throw new Error("کلید عمومی دستگاه خراب است.");
    const identity = mls.Identity.load(provider, localDevice.mlsIdentity, publicKey);
    return {
      provider,
      identity,
      localDevice: { mlsIdentity: localDevice.mlsIdentity, signingPublicKey: localDevice.signingPublicKey },
      save: () => saveE2EEProviderState(deviceId, provider.exportStorage()),
      saveCursor: (conversationId: string, lastMessageId: string) =>
        saveE2EEProviderState(deviceId, provider.exportStorage(), { conversationId, lastMessageId }),
    };
  } finally {
    snapshot.fill(0);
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


/** Publishes one signed MLS KeyPackage for this device; the private key stays local. */
export async function publishE2EEKeyPackage(deviceId: string): Promise<{ id: string; expiresAt: string }> {
  const runtime = await loadE2EEDeviceRuntime(deviceId);
  const keyPackage = runtime.identity.createKeyPackage(runtime.provider);
  const bytes = keyPackage.toBytes();
  try {
    await runtime.save();
    const result = await requestJson<{ keyPackage: { id: string; expiresAt: string } }>(
      `/api/e2ee/devices/${encodeURIComponent(deviceId)}/key-packages`,
      "POST",
      {
        keyPackage: bytesToBase64Url(bytes),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
      }
    );
    return result.keyPackage;
  } finally {
    bytes.fill(0);
  }
}

function verifyMlsGroupMembers(
  group: Awaited<ReturnType<typeof loadBaharMlsModule>>["Group"] extends { load: (...args: never[]) => infer T } ? T : never,
  expected: Array<{ mlsIdentity: string; signingPublicKey: string }>
): void {
  const actual = JSON.parse(group.membersJson()) as Array<{ identity: string; signaturePublicKey: string }>;
  const toHex = (value: string) => {
    const bytes = decodeBase64Url(value, 32);
    if (!bytes) throw new Error("کلید عمومی دستگاه در فهرست اعتماد معتبر نیست.");
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  };
  const expectedMap = new Map(expected.map((item) => [item.mlsIdentity, toHex(item.signingPublicKey)]));
  if (actual.length !== expectedMap.size || actual.some((member) => expectedMap.get(member.identity) !== member.signaturePublicKey)) {
    throw new Error("هویت یا کلید امضای یکی از اعضای MLS با فهرست دستگاه‌های تأییدشده سرور مطابقت ندارد؛ گفتگو متوقف شد.");
  }
}

/**
 * Creates a one-to-one MLS conversation. The current backend deliberately
 * requires exactly one active device per participant until multi-device
 * Welcome fan-out and synchronized rekey commits are implemented.
 */
export async function createE2EEDirectConversation(
  userId: string,
  deviceId: string,
  recipientUserId: string
): Promise<{ id: string; mlsGroupId: string }> {
  if (!recipientUserId || recipientUserId === userId) throw new Error("گیرنده گفتگوی امن معتبر نیست.");
  return withE2EEDeviceLock(deviceId, async () => {
    const runtime = await loadE2EEDeviceRuntime(deviceId);
    const mls = await loadBaharMlsModule();
    const claimed = await requestJson<{ keyPackages: Array<{ keyPackageId: string; deviceId: string; mlsIdentity: string; signingPublicKey: string; keyPackage: string }> }>(
      "/api/e2ee/key-packages/claim",
      "POST",
      { userId: recipientUserId }
    );
    if (claimed.keyPackages.length !== 1) {
      throw new Error("برای گفتگوی امن، مخاطب باید دقیقاً یک دستگاه رمزگذاری‌شده فعال و دارای بسته کلید داشته باشد.");
    }

    const claimedPackage = claimed.keyPackages[0];
    const packageBytes = decodeBase64Url(claimedPackage.keyPackage);
    if (!packageBytes) throw new Error("بسته کلید مخاطب خراب است.");
    const groupId = crypto.getRandomValues(new Uint8Array(32));
    const group = mls.Group.createNew(runtime.provider, runtime.identity, groupId);
    try {
      const keyPackage = mls.KeyPackage.fromBytes(runtime.provider, packageBytes);
      if (keyPackage.credentialIdentity() !== claimedPackage.mlsIdentity ||
          bytesToBase64Url(keyPackage.signaturePublicKey()) !== claimedPackage.signingPublicKey) {
        throw new Error("هویت یا کلید امضای بسته کلید مخاطب با فهرست دستگاه‌های تأییدشده سرور مطابقت ندارد.");
      }
      const added = group.addMember(runtime.provider, runtime.identity, keyPackage);
      verifyMlsGroupMembers(group, [
        runtime.localDevice,
        { mlsIdentity: claimedPackage.mlsIdentity, signingPublicKey: claimedPackage.signingPublicKey },
      ]);
      const welcomeEnvelope = JSON.stringify({
        version: 1,
        welcome: bytesToBase64Url(added.welcome),
        ratchetTree: bytesToBase64Url(group.exportRatchetTree()),
      });
      const conversationResult = await requestJson<{ conversation: { id: string; mlsGroupId: string } }>(
        "/api/e2ee/conversations",
        "POST",
        {
          kind: "DIRECT",
          mlsGroupId: bytesToBase64Url(groupId),
          creatorDeviceId: deviceId,
          memberUserIds: [userId, recipientUserId],
          welcomeMessages: [{
            deviceId: claimedPackage.deviceId,
            keyPackageId: claimedPackage.keyPackageId,
            ciphertext: bytesToBase64Url(new TextEncoder().encode(welcomeEnvelope)),
          }],
        }
      );
      await runtime.save();
      return conversationResult.conversation;
    } finally {
      packageBytes.fill(0);
      groupId.fill(0);
    }
  });
}

/** Accepts pending MLS Welcome invites and persists the joined group before acknowledging them. */
export async function acceptE2EEInvites(deviceId: string): Promise<number> {
  return withE2EEDeviceLock(deviceId, async () => {
    const runtime = await loadE2EEDeviceRuntime(deviceId);
    const mls = await loadBaharMlsModule();
    const result = await requestJson<{ invites: Array<{
      id: string;
      conversation: {
        id: string;
        mlsGroupId: string;
        members: Array<{ userId: string; device: { id: string; mlsIdentity: string | null; signingPublicKey: string; status: string } }>;
      };
      welcomeCiphertext: string;
    }> }>(`/api/e2ee/invites?deviceId=${encodeURIComponent(deviceId)}`, "GET");
    let accepted = 0;
    for (const invite of result.invites) {
      const groupId = decodeBase64Url(invite.conversation.mlsGroupId, 32);
      const envelopeBytes = decodeBase64Url(invite.welcomeCiphertext);
      if (!groupId || !envelopeBytes) throw new Error("دعوت رمزگذاری‌شده قالب معتبری ندارد.");
      let envelope: { version?: number; welcome?: string; ratchetTree?: string };
      try {
        envelope = JSON.parse(new TextDecoder().decode(envelopeBytes));
      } catch {
        throw new Error("ساختار دعوت رمزگذاری‌شده قابل خواندن نیست.");
      }
      if (envelope.version !== 1 || !envelope.welcome || !envelope.ratchetTree) {
        throw new Error("نسخه یا محتوای دعوت MLS پشتیبانی نمی‌شود.");
      }
      const welcome = decodeBase64Url(envelope.welcome);
      const ratchetTree = decodeBase64Url(envelope.ratchetTree);
      if (!welcome || !ratchetTree) throw new Error("داده Welcome یا درخت MLS خراب است.");
      let group;
      try {
        group = mls.Group.load(runtime.provider, groupId);
      } catch {
        group = mls.Group.join(runtime.provider, welcome, ratchetTree);
      }
      const expectedMembers = invite.conversation.members.map((member) => {
        if (!member.device.mlsIdentity || member.device.status !== "ACTIVE") {
          throw new Error("یکی از اعضای دعوت‌شده هویت MLS تأییدشده ندارد.");
        }
        return { mlsIdentity: member.device.mlsIdentity, signingPublicKey: member.device.signingPublicKey };
      });
      verifyMlsGroupMembers(group, expectedMembers);
      await runtime.save();
      await requestJson("/api/e2ee/invites", "POST", { inviteId: invite.id, deviceId });
      accepted += 1;
    }
    return accepted;
  });
}

async function flushStoredOutboxMessage(message: StoredOutboxMessage): Promise<{ id: string; createdAt: string }> {
  const response = await requestJson<{ message: { id: string; createdAt: string } }>(
    `/api/e2ee/conversations/${encodeURIComponent(message.conversationId)}/messages`,
    "POST",
    {
      deviceId: message.deviceId,
      clientMessageId: message.clientMessageId,
      epoch: message.epoch,
      wireFormat: "MLS_PRIVATE_MESSAGE",
      ciphertext: message.ciphertext,
    }
  );
  const database = await openKeyDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(OUTBOX_STORE, "readwrite");
      transaction.objectStore(OUTBOX_STORE).delete(message.key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("پاک‌کردن پیام ارسال‌شده از صف محلی ناموفق بود."));
    });
  } finally {
    database.close();
  }
  return response.message;
}

export async function flushE2EEOutbox(deviceId: string, conversationId?: string): Promise<number> {
  const database = await openKeyDatabase();
  let pending: StoredOutboxMessage[];
  try {
    pending = await new Promise((resolve, reject) => {
      const request = database.transaction(OUTBOX_STORE, "readonly").objectStore(OUTBOX_STORE).getAll();
      request.onsuccess = () => resolve((request.result as StoredOutboxMessage[]).filter((item) =>
        item.deviceId === deviceId && (!conversationId || item.conversationId === conversationId)
      ));
      request.onerror = () => reject(request.error ?? new Error("خواندن صف پیام‌های رمزگذاری‌شده ناموفق بود."));
    });
  } finally {
    database.close();
  }
  let sent = 0;
  for (const message of pending.sort((a, b) => a.createdAt - b.createdAt)) {
    await flushStoredOutboxMessage(message);
    sent += 1;
  }
  return sent;
}

/** Encrypts, atomically persists the advanced MLS state and ciphertext outbox, then sends idempotently. */
export async function sendE2EEMessage(
  deviceId: string,
  conversationId: string,
  mlsGroupId: string,
  plaintext: string
): Promise<{ id: string; createdAt: string }> {
  if (!plaintext.trim() || new TextEncoder().encode(plaintext).length > 64 * 1024) {
    throw new Error("متن پیام خالی یا بیش از اندازه مجاز است.");
  }
  return withE2EEDeviceLock(deviceId, async () => {
    await flushE2EEOutbox(deviceId, conversationId);
    const runtime = await loadE2EEDeviceRuntime(deviceId);
    const mls = await loadBaharMlsModule();
    const groupId = decodeBase64Url(mlsGroupId, 32);
    if (!groupId) throw new Error("شناسه گروه MLS نامعتبر است.");
    const group = mls.Group.load(runtime.provider, groupId);
    const epoch = group.epoch;
    const plaintextBytes = new TextEncoder().encode(plaintext);
    const ciphertext = group.createMessage(runtime.provider, runtime.identity, plaintextBytes);
    plaintextBytes.fill(0);
    const clientMessageId = crypto.randomUUID().replace(/-/g, "");
    const encodedCiphertext = bytesToBase64Url(ciphertext);
    ciphertext.fill(0);
    const outbox: StoredOutboxMessage = {
      key: `${deviceId}:${conversationId}:${clientMessageId}`,
      deviceId,
      conversationId,
      clientMessageId,
      epoch,
      ciphertext: encodedCiphertext,
      createdAt: Date.now(),
    };
    await saveE2EEProviderState(deviceId, runtime.provider.exportStorage(), undefined, outbox);
    return flushStoredOutboxMessage(outbox);
  });
}

/** Decrypts newly fetched ciphertexts locally; the server never receives plaintext. */
export async function decryptE2EEMessages(
  deviceId: string,
  mlsGroupId: string,
  conversationId: string,
  expectedMembers: Array<{ mlsIdentity: string; signingPublicKey: string }>,
  ciphertexts: Array<{ id: string; ciphertext: string; senderUserId: string; createdAt: string }>
): Promise<Array<{ id: string; senderUserId: string; createdAt: string; body: string }>> {
  return withE2EEDeviceLock(deviceId, async () => {
    const runtime = await loadE2EEDeviceRuntime(deviceId);
    const mls = await loadBaharMlsModule();
    const groupId = decodeBase64Url(mlsGroupId, 32);
    if (!groupId) throw new Error("شناسه گروه MLS نامعتبر است.");
    const group = mls.Group.load(runtime.provider, groupId);
    verifyMlsGroupMembers(group, expectedMembers);
    const output: Array<{ id: string; senderUserId: string; createdAt: string; body: string }> = [];
    for (const item of ciphertexts) {
      const bytes = decodeBase64Url(item.ciphertext);
      if (!bytes) throw new Error("پیام رمزگذاری‌شده خراب است.");
      const plaintext = group.processMessage(runtime.provider, bytes);
      bytes.fill(0);
      if (plaintext) {
        try {
          output.push({
            id: item.id,
            senderUserId: item.senderUserId,
            createdAt: item.createdAt,
            body: new TextDecoder("utf-8", { fatal: true }).decode(plaintext),
          });
        } finally {
          plaintext.fill(0);
        }
      }
      await runtime.saveCursor(conversationId, item.id);
    }
    return output;
  });
}


export async function listLocalE2EEDevices(): Promise<Array<Pick<StoredDeviceKey, "deviceId" | "userId" | "label" | "createdAt">>> {
  const database = await openKeyDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as StoredDeviceKey[]).map(({ deviceId, userId, label, createdAt }) => ({ deviceId, userId, label, createdAt })));
      request.onerror = () => reject(request.error ?? new Error("فهرست دستگاه‌های محلی خوانده نشد."));
    });
  } finally {
    database.close();
  }
}

export async function listE2EEConversations(deviceId: string): Promise<Array<{
  id: string;
  mlsGroupId: string;
  kind: "DIRECT" | "GROUP";
  members: Array<{
    userId: string;
    user: { firstName: string; lastName: string; role: string };
    device: { id: string; mlsIdentity: string | null; signingPublicKey: string; status: string };
  }>;
  updatedAt: string;
}>> {
  const result = await requestJson<{ conversations: Array<{
    id: string;
    mlsGroupId: string;
    kind: "DIRECT" | "GROUP";
    members: Array<{
      userId: string;
      user: { firstName: string; lastName: string; role: string };
      device: { id: string; mlsIdentity: string | null; signingPublicKey: string; status: string };
    }>;
    updatedAt: string;
  }> }>(`/api/e2ee/conversations?deviceId=${encodeURIComponent(deviceId)}`, "GET");
  return result.conversations;
}

export async function fetchE2EEMessages(
  deviceId: string,
  conversationId: string,
  afterId?: string
): Promise<Array<{ id: string; ciphertext: string; senderUserId: string; createdAt: string }>> {
  const query = new URLSearchParams({ deviceId, limit: "100" });
  if (afterId) query.set("afterId", afterId);
  const result = await requestJson<{ messages: Array<{ id: string; ciphertext: string; senderUserId: string; createdAt: string }> }>(
    `/api/e2ee/conversations/${encodeURIComponent(conversationId)}/messages?${query.toString()}`,
    "GET"
  );
  return result.messages;
}
