"use client";

export type BaharMlsProvider = {
  exportStorage(): Uint8Array;
};
export type BaharMlsIdentity = {
  publicKey(): Uint8Array;
  signProof(payload: Uint8Array): Uint8Array;
  createKeyPackage(provider: BaharMlsProvider): BaharMlsKeyPackage;
  readonly identity: string;
};
export type BaharMlsKeyPackage = { toBytes(): Uint8Array; credentialIdentity(): string; signaturePublicKey(): Uint8Array };
export type BaharMlsGroup = {
  exportRatchetTree(): Uint8Array;
  addMember(provider: BaharMlsProvider, sender: BaharMlsIdentity, keyPackage: BaharMlsKeyPackage): { readonly welcome: Uint8Array; readonly commit: Uint8Array };
  createMessage(provider: BaharMlsProvider, sender: BaharMlsIdentity, plaintext: Uint8Array): Uint8Array;
  processMessage(provider: BaharMlsProvider, bytes: Uint8Array): Uint8Array | undefined;
  groupId(): Uint8Array;
  membersJson(): string;
  readonly epoch: number;
};
export type BaharMlsModule = {
  default(input?: unknown): Promise<unknown>;
  Provider: {
    new (): BaharMlsProvider;
    fromStorage(bytes: Uint8Array): BaharMlsProvider;
  };
  Identity: {
    new (provider: BaharMlsProvider, identity: string): BaharMlsIdentity;
    load(provider: BaharMlsProvider, identity: string, publicKey: Uint8Array): BaharMlsIdentity;
  };
  KeyPackage: {
    fromBytes(provider: BaharMlsProvider, bytes: Uint8Array): BaharMlsKeyPackage;
  };
  Group: {
    createNew(provider: BaharMlsProvider, founder: BaharMlsIdentity, groupId: Uint8Array): BaharMlsGroup;
    load(provider: BaharMlsProvider, groupId: Uint8Array): BaharMlsGroup;
    join(provider: BaharMlsProvider, welcome: Uint8Array, ratchetTree: Uint8Array): BaharMlsGroup;
  };
};

let modulePromise: Promise<BaharMlsModule> | null = null;

/** Loads the generated same-origin WASM glue from public/wasm/e2ee. */
export function loadBaharMlsModule(): Promise<BaharMlsModule> {
  if (!modulePromise) {
    const modulePath: string = "/wasm/e2ee/bahar_e2ee_mls.js";
    modulePromise = import(/* webpackIgnore: true */ modulePath)
      .then(async (loaded) => {
        const module = loaded as unknown as BaharMlsModule;
        await module.default();
        return module;
      })
      .catch((error) => {
        modulePromise = null;
        throw new Error("موتور رمزنگاری پیام‌رسان بارگذاری نشد؛ نسخه WASM در این انتشار موجود نیست.", { cause: error });
      });
  }
  return modulePromise;
}
