import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client for trusted server tasks only (Polar webhook,
 * credit ledger writes, chat persistence). RLS is bypassed by this client, so
 * never hand it to a request-scoped path that accepts user-supplied table
 * filters and never import it from a client component.
 *
 * Returns null when NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is
 * missing, so routes can answer with a typed 503 instead of throwing.
 */
export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

let cachedClient: SupabaseClient | null = null;
let cachedKey: string | null = null;

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseAdminConfigured()) return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const cacheKey = `${url}:${serviceKey.slice(-8)}`;

  if (!cachedClient || cachedKey !== cacheKey) {
    cachedClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { "X-Client-Info": "shipfast-ai-admin" } },
    });
    cachedKey = cacheKey;
  }

  return cachedClient;
}
