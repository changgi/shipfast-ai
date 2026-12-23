import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { encryptApiKey, type EncryptedApiKey } from "./byok";

/**
 * BYOK key management (P3).
 *
 * The api_keys table only ever stores AES-256-GCM ciphertext + iv + tag and
 * the last 4 characters. These helpers are the only read path for the client:
 * `listApiKeys` selects provider, last4 and created_at and strips anything
 * else, so ciphertext can never be returned by the API.
 */

export const BYOK_PROVIDERS = ["openai", "anthropic"] as const;
export type ByokProvider = (typeof BYOK_PROVIDERS)[number];

export const apiKeyBodySchema = z.object({
  provider: z.enum(BYOK_PROVIDERS),
  apiKey: z
    .string()
    .trim()
    .min(20, "API key looks too short.")
    .max(512, "API key is too long.")
    .regex(/^\S+$/, "API key must not contain whitespace."),
});

export type ApiKeyInput = z.infer<typeof apiKeyBodySchema>;

export const providerQuerySchema = z.object({
  provider: z.enum(BYOK_PROVIDERS),
});

/** Safe, client-facing summary of a saved key (never plaintext/ciphertext). */
export type ApiKeySummary = {
  provider: ByokProvider;
  last4: string;
  created_at: string | null;
};

export function toApiKeySummary(row: {
  provider?: string | null;
  last4?: string | null;
  created_at?: string | null;
}): ApiKeySummary | null {
  if (
    row.provider !== "openai" &&
    row.provider !== "anthropic"
  ) {
    return null;
  }
  if (typeof row.last4 !== "string") return null;
  return {
    provider: row.provider,
    last4: row.last4,
    created_at: typeof row.created_at === "string" ? row.created_at : null,
  };
}

/** List the caller's keys — provider, last4, created_at only. */
export async function listApiKeys(
  supabase: SupabaseClient,
  userId: string,
): Promise<ApiKeySummary[]> {
  const { data, error } = await supabase
    .from("api_keys")
    .select("provider, last4, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`api_keys select failed: ${error.code ?? "unknown"}`);

  return ((data as Record<string, unknown>[] | null) ?? [])
    .map((row) => toApiKeySummary(row as { provider?: string; last4?: string; created_at?: string }))
    .filter((row): row is ApiKeySummary => row !== null);
}

/**
 * Encrypt and upsert (save or rotate) one provider key.
 * The returned summary is built from the encrypted record — the plaintext key
 * is not kept anywhere after this call.
 */
export async function upsertApiKey(
  supabase: SupabaseClient,
  userId: string,
  input: ApiKeyInput,
  encryptionKey?: string | null,
): Promise<ApiKeySummary> {
  const encrypted: EncryptedApiKey = encryptApiKey(input.apiKey, encryptionKey);
  const createdAt = new Date().toISOString();

  const { error } = await supabase.from("api_keys").upsert(
    {
      user_id: userId,
      provider: input.provider,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      tag: encrypted.tag,
      last4: encrypted.last4,
      created_at: createdAt,
    },
    { onConflict: "user_id,provider" },
  );

  if (error) throw new Error(`api_keys upsert failed: ${error.code ?? "unknown"}`);

  return { provider: input.provider, last4: encrypted.last4, created_at: createdAt };
}

/** Delete the caller's key for one provider (idempotent). */
export async function deleteApiKey(
  supabase: SupabaseClient,
  userId: string,
  provider: ByokProvider,
): Promise<void> {
  const { error } = await supabase
    .from("api_keys")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider);

  if (error) throw new Error(`api_keys delete failed: ${error.code ?? "unknown"}`);
}
