import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
  const rawKey = process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;

  if (!rawKey || !/^[a-f0-9]{64}$/i.test(rawKey)) {
    throw new Error(
      "DEPLOYFLOW_ENV_ENCRYPTION_KEY must be a 64-character hexadecimal key.",
    );
  }

  return Buffer.from(rawKey, "hex");
}

export function encryptValue(value: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getEncryptionKey(), iv);

  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString("hex"),
    authTag.toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

export function decryptValue(payload: string): string {
  const parts = payload.split(":");

  if (parts.length !== 3) {
    throw new Error("Invalid encrypted environment-variable format.");
  }

  const [ivHex, authTagHex, encryptedHex] = parts;

  if (
    !/^[a-f0-9]{24}$/i.test(ivHex) ||
    !/^[a-f0-9]{32}$/i.test(authTagHex) ||
    !/^(?:[a-f0-9]{2})*$/i.test(encryptedHex)
  ) {
    throw new Error("Invalid encrypted environment-variable data.");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    Buffer.from(ivHex, "hex"),
  );

  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
