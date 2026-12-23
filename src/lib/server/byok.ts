import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * BYOK vault — AES-256-GCM encryption for user-supplied provider API keys.
 *
 * Storage format (api_keys table): base64 ciphertext, base64 12-byte iv,
 * base64 16-byte GCM auth tag, and the last 4 characters for display.
 * The plaintext key is never logged, returned to a client, or persisted.
 */

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export class ByokError extends Error {
  readonly code:
    | "missing_key"
    | "invalid_key_length"
    | "empty_plaintext"
    | "malformed_record"
    | "decrypt_failed";

  constructor(code: ByokError["code"], message: string) {
    super(message);
    this.name = "ByokError";
    this.code = code;
  }
}

export type EncryptedApiKey = {
  ciphertext: string;
  iv: string;
  tag: string;
  last4: string;
};

/** Decode BYOK_ENCRYPTION_KEY (base64) and require exactly 32 bytes. */
export function parseEncryptionKey(keyBase64: string | undefined | null): Buffer {
  if (!keyBase64 || keyBase64.trim().length === 0) {
    throw new ByokError(
      "missing_key",
      "BYOK_ENCRYPTION_KEY is not set. Generate one with: openssl rand -base64 32",
    );
  }
  const trimmed = keyBase64.trim();
  const decoded = Buffer.from(trimmed, "base64");
  // Reject strings that are not canonical base64 (Buffer.from is lenient).
  const roundTrip = decoded.toString("base64").replace(/=+$/, "");
  if (
    decoded.length !== KEY_BYTES ||
    roundTrip !== trimmed.replace(/=+$/, "")
  ) {
    throw new ByokError(
      "invalid_key_length",
      `BYOK_ENCRYPTION_KEY must be a base64-encoded ${KEY_BYTES}-byte key (got ${decoded.length} bytes).`,
    );
  }
  return decoded;
}

function resolveKey(keyBase64?: string | null): Buffer {
  return parseEncryptionKey(keyBase64 ?? process.env.BYOK_ENCRYPTION_KEY);
}

/** Last 4 characters for masked display (e.g. "••••abcd"). */
export function last4Of(plaintext: string): string {
  return plaintext.slice(-4);
}

export function maskKey(last4: string): string {
  return `••••••••${last4}`;
}

/**
 * Encrypt a plaintext provider key.
 * Throws ByokError when the key is missing/mis-sized or the plaintext is empty.
 */
export function encryptApiKey(
  plaintext: string,
  keyBase64?: string | null,
): EncryptedApiKey {
  const key = resolveKey(keyBase64);
  const trimmed = plaintext.trim();
  if (trimmed.length === 0) {
    throw new ByokError("empty_plaintext", "API key must not be empty.");
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_BYTES,
  });
  const ciphertext = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    last4: last4Of(trimmed),
  };
}

/**
 * Decrypt a stored record. Any tampering (ciphertext, iv, or tag) makes GCM
 * authentication fail and throws ByokError("decrypt_failed").
 */
export function decryptApiKey(
  record: Pick<EncryptedApiKey, "ciphertext" | "iv" | "tag">,
  keyBase64?: string | null,
): string {
  const key = resolveKey(keyBase64);

  const iv = Buffer.from(record.iv ?? "", "base64");
  const tag = Buffer.from(record.tag ?? "", "base64");
  const ciphertext = Buffer.from(record.ciphertext ?? "", "base64");

  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES || ciphertext.length === 0) {
    throw new ByokError("malformed_record", "Encrypted key record is malformed.");
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new ByokError(
      "decrypt_failed",
      "Could not decrypt stored API key (wrong key or tampered record).",
    );
  }
}

/** Constant-time string comparison for secrets (helper for auth checks). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}
