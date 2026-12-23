import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/server/supabase";

/**
 * OAuth / magic-link callback.
 *  - OAuth + PKCE magic links arrive with `?code=...` -> exchangeCodeForSession
 *  - Email templates using token_hash arrive with `?token_hash=...&type=...`
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const rawNext = url.searchParams.get("next") ?? "/dashboard";
  const next = rawNext.startsWith("/") ? rawNext : "/dashboard";

  const supabase = await getSupabaseServerClient();

  if (supabase) {
    if (code) {
      await supabase.auth.exchangeCodeForSession(code);
    } else if (tokenHash && type) {
      await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as EmailOtpType,
      });
    }
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
