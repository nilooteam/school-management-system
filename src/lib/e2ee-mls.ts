"use client";

export type BaharMlsProvider = {
  exportStorage(): Uint8Array;
};
export type BaharMlsIdentity = {
  publicKey(): Uint8Array;
  signProof(payload: Uint8Array): Uint8Array;
  readonly identity: string;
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
