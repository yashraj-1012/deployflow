import { createDecipheriv } from "node:crypto";

const ALGORITHM = "aes-256-gcm";

export function decryptValue(payload: string): string {
  const key = process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;

  if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
    throw new Error("Invalid deployment environment encryption key.");
  }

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
    Buffer.from(key, "hex"),
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
