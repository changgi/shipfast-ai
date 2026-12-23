import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/server/supabase";

/** Typed JSON error shape shared by every route handler. */
export function apiError(
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    { error: { code, message, ...extra } },
    { status },
  );
}

export type AuthedSupabase = { supabase: SupabaseClient; user: User };

export type AuthResult =
  | ({ ok: true } & AuthedSupabase)
  | { ok: false; response: NextResponse };

/**
 * Require a signed-in Supabase user for a route handler.
 *  - Supabase env missing (preview mode) → 503 supabase_not_configured
 *  - No session → 401 unauthenticated
 */
export async function requireSupabaseUser(feature: string): Promise<AuthResult> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return {
      ok: false,
      response: apiError(
        503,
        "supabase_not_configured",
        `Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to use ${feature}.`,
      ),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: apiError(401, "unauthenticated", "Sign in to call this endpoint."),
    };
  }

  return { ok: true, supabase, user };
}
