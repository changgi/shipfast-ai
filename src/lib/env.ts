/**
 * Client-safe environment checks. NEXT_PUBLIC_* values are inlined into the
 * browser bundle by Next.js only when accessed as static property lookups,
 * so keep them written out literally like this.
 */

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function getPublicAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}
