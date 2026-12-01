import crypto from "node:crypto";

const keyId = `k-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex")}`;
const key = crypto.randomBytes(32).toString("base64");
const keyring = { [keyId]: key };

process.stdout.write(
  [
    "Create these as platform secrets. Do not paste them into GitHub, source files, chat, or logs.",
    `DATA_ENCRYPTION_KEYS='${JSON.stringify(keyring)}'`,
    `DATA_ENCRYPTION_ACTIVE_KEY_ID='${keyId}'`,
    "",
    "Keep an offline, access-controlled copy of the keyring. Loss of all decryption keys means permanent loss of encrypted data.",
    "",
  ].join("\n")
);
