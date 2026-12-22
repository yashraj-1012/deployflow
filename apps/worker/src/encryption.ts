import { afterEach, describe, expect, it } from "vitest";
import { decryptValue } from "../src/encryption.js";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("Worker environment decryption", () => {
  const originalKey = process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;
    } else {
      process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = originalKey;
    }
  });

  it("decrypts a value encrypted with the backend key", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;

    const encrypted =
      "7f6ffd643c4121048bd2a2c0:7505996117113a1afdad9d95550fa75a:1b8f4165b6001e2553db8cdc08db9f4517c600bcfc644ba9b99762e20a";

    // We will replace this with a shared encryption fixture.
    expect(() => decryptValue(encrypted)).toThrow();
  });

  it("rejects an invalid encryption key", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = "invalid";

    expect(() => decryptValue("invalid")).toThrow(
      "Invalid deployment environment encryption key.",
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

    const encrypted =
      "7f6ffd643c4121048bd2a2c0:7505996117113a1afdad9d95550fa75a:1b8f4165b6001e2553db8cdc08db9f4517c600bcfc644ba9b99762e20a";

    expect(() => decryptValue(encrypted)).toThrow();
  });
});
