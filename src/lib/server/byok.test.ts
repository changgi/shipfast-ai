import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ByokError,
  decryptApiKey,
  encryptApiKey,
  last4Of,
  maskKey,
  parseEncryptionKey,
} from "./byok";

const KEY = randomBytes(32).toString("base64");
const OTHER_KEY = randomBytes(32).toString("base64");
const PLAIN = "sk-test-1234567890abcdefWXYZ";

function errorCode(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    return error instanceof ByokError ? error.code : "other";
  }
}

describe("BYOK AES-256-GCM", () => {
  it("round-trips a plaintext key", () => {
    const record = encryptApiKey(PLAIN, KEY);
    expect(record.last4).toBe("WXYZ");
    expect(record.ciphertext).not.toContain(PLAIN);
    expect(Buffer.from(record.iv, "base64")).toHaveLength(12);
    expect(Buffer.from(record.tag, "base64")).toHaveLength(16);
    expect(decryptApiKey(record, KEY)).toBe(PLAIN);
  });

  it("produces a different iv/ciphertext on every encryption", () => {
    const a = encryptApiKey(PLAIN, KEY);
    const b = encryptApiKey(PLAIN, KEY);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(decryptApiKey(b, KEY)).toBe(PLAIN);
  });

  it("fails when the ciphertext is tampered", () => {
    const record = encryptApiKey(PLAIN, KEY);
    const bytes = Buffer.from(record.ciphertext, "base64");
    bytes[0] ^= 0xff;
    const tampered = { ...record, ciphertext: bytes.toString("base64") };
    expect(errorCode(() => decryptApiKey(tampered, KEY))).toBe("decrypt_failed");
  });

  it("fails when the auth tag or iv is tampered", () => {
    const record = encryptApiKey(PLAIN, KEY);
    const tagBytes = Buffer.from(record.tag, "base64");
    tagBytes[0] ^= 0xff;
    expect(
      errorCode(() => decryptApiKey({ ...record, tag: tagBytes.toString("base64") }, KEY)),
    ).toBe("decrypt_failed");

    const ivBytes = Buffer.from(record.iv, "base64");
    ivBytes[0] ^= 0xff;
    expect(
      errorCode(() => decryptApiKey({ ...record, iv: ivBytes.toString("base64") }, KEY)),
    ).toBe("decrypt_failed");
  });

  it("fails to decrypt with a different key", () => {
    const record = encryptApiKey(PLAIN, KEY);
    expect(errorCode(() => decryptApiKey(record, OTHER_KEY))).toBe("decrypt_failed");
  });

  it("rejects keys that are not 32 bytes or not base64", () => {
    expect(errorCode(() => parseEncryptionKey(randomBytes(16).toString("base64")))).toBe(
      "invalid_key_length",
    );
    expect(errorCode(() => parseEncryptionKey("not-base64!!!"))).toBe("invalid_key_length");
    expect(errorCode(() => parseEncryptionKey(""))).toBe("missing_key");
    expect(errorCode(() => parseEncryptionKey(undefined))).toBe("missing_key");
    expect(parseEncryptionKey(KEY)).toHaveLength(32);
  });

  it("rejects empty plaintext and malformed records", () => {
    expect(errorCode(() => encryptApiKey("   ", KEY))).toBe("empty_plaintext");
    expect(
      errorCode(() => decryptApiKey({ ciphertext: "", iv: "", tag: "" }, KEY)),
    ).toBe("malformed_record");
  });

  it("computes last4 and masks keys for display", () => {
    expect(last4Of(PLAIN)).toBe("WXYZ");
    expect(maskKey("WXYZ")).toBe("••••••••WXYZ");
    expect(maskKey("WXYZ")).not.toContain(PLAIN);
  });

  it("never includes the plaintext in the encrypted record", () => {
    const record = encryptApiKey(PLAIN, KEY);
    const serialized = JSON.stringify(record);
    expect(serialized).not.toContain(PLAIN);
    expect(serialized).not.toContain(PLAIN.slice(0, 12));
  });
});
