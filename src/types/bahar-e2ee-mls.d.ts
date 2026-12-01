declare module "/wasm/e2ee/bahar_e2ee_mls.js" {
  const initialize: (input?: unknown) => Promise<unknown>;
  export default initialize;

  export class Provider {
    constructor();
    static fromStorage(bytes: Uint8Array): Provider;
    exportStorage(): Uint8Array;
  }

  export class Identity {
    constructor(provider: Provider, identity: string);
    static load(provider: Provider, identity: string, publicKey: Uint8Array): Identity;
    publicKey(): Uint8Array;
    signProof(payload: Uint8Array): Uint8Array;
    readonly identity: string;
  }
}
