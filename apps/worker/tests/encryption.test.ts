import { afterEach, describe, expect, it } from "vitest";
import { decryptValue } from "../src/encryption.js";
import { createEnvFileContent } from "../src/runner.js";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ENCRYPTED_FIXTURE =
  "7f6ffd643c4121048bd2a2c0:7505996117113a1afdad9d95550fa75a:1b8f4165b6001e2553db8cdc08db9f4517c600bcfc644ba9b99762e20a";

describe("Worker environment decryption", () => {
  const originalKey = process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY;
    } else {
      process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = originalKey;
    }
  });

  it("decrypts a value encrypted by the backend", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = TEST_KEY;
    expect(decryptValue(ENCRYPTED_FIXTURE)).toBe(
      "deployflow-worker-test-secret",
    );
  });

  it("rejects an invalid encryption key", () => {
    process.env.DEPLOYFLOW_ENV_ENCRYPTION_KEY = "invalid";
    expect(() => decryptValue(ENCRYPTED_FIXTURE)).toThrow(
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
    const [iv, tag, ciphertext] = ENCRYPTED_FIXTURE.split(":");
    const replacement = ciphertext.endsWith("00") ? "01" : "00";
    const tampered = `${iv}:${tag}:${ciphertext.slice(0, -2)}${replacement}`;
    expect(() => decryptValue(tampered)).toThrow();
  });
});

describe("Deployment environment file formatting", () => {
  it("formats valid environment variables", () => {
    expect(
      createEnvFileContent({ NODE_ENV: "production", API_URL: "https://example.test" }),
    ).toBe("NODE_ENV=production\nAPI_URL=https://example.test");
  });

  it("supports an empty environment", () => {
    expect(createEnvFileContent({})).toBe("");
  });

  it("rejects invalid environment variable names", () => {
    expect(() => createEnvFileContent({ "INVALID-NAME": "value" })).toThrow(
      "Invalid environment variable name: INVALID-NAME",
    );
  });

  it.each(["line1\nline2", "line1\rline2", "value\0"])(
    "rejects unsupported control characters",
    (value) => {
      expect(() => createEnvFileContent({ APP_VALUE: value })).toThrow(
        "contains unsupported line breaks or null characters.",
      );
    },
  );
});
