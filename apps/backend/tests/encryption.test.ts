import { afterEach, describe, expect, it } from "vitest";
import { decryptValue, encryptValue } from "../src/lib/encryption.js";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("Environment variable encryption", () => {
  const originalKey = process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;
    } else {
      process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = originalKey;
    }
  });

  it("encrypts and decrypts a value correctly", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;

    const plaintext = "my-test-secret-value";
    const encrypted = encryptValue(plaintext);

    expect(encrypted).not.toContain(plaintext);
    expect(decryptValue(encrypted)).toBe(plaintext);
  });

  it("uses a different IV when encrypting the same value twice", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;

    const first = encryptValue("same-secret");
    const second = encryptValue("same-secret");

    expect(first).not.toBe(second);
    expect(decryptValue(first)).toBe("same-secret");
    expect(decryptValue(second)).toBe("same-secret");
  });

  it("rejects an invalid encryption key", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = "invalid-key";

    expect(() => encryptValue("secret")).toThrow(
      "DEPLOYFLOW_ENV_ENCRYPTION_KEY must be a 64-character hexadecimal key.",
    );
  });

  it("rejects malformed encrypted data", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;

    expect(() => decryptValue("invalid-payload")).toThrow(
      "Invalid encrypted environment-variable format.",
    );
  });

  it("detects ciphertext tampering", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;

    const encrypted = encryptValue("sensitive-value");
    const [iv, tag, ciphertext] = encrypted.split(":");

    const changedCiphertext =
      ciphertext.length > 0
        ? `${ciphertext.slice(0, -2)}${ciphertext.endsWith("00") ? "01" : "00"}`
        : "00";

    const tampered = `${iv}:${tag}:${changedCiphertext}`;

    expect(() => decryptValue(tampered)).toThrow();
  });
});
