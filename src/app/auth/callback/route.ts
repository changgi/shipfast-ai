import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sendWelcomeEmailOnce } from "@/lib/server/email";
import { getSupabaseServerClient } from "@/lib/server/supabase";

/**
 * OAuth / magic-link callback.
 *  - OAuth + PKCE magic links arrive with `?code=...` → exchangeCodeForSession
 *  - Email templates using token_hash arrive with `?token_hash=...&type=...`
 * On success: redirect to `next` (default /dashboard). On failure: back to
 * /login with a machine-readable `error` query so the form can explain it.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const rawNext = url.searchParams.get("next") ?? "/dashboard";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?error=supabase_not_configured", url.origin));
  }

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return NextResponse.redirect(new URL("/login?error=exchange_failed", url.origin));
      }
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as EmailOtpType,
      });
      if (error) {
        return NextResponse.redirect(new URL("/login?error=otp_failed", url.origin));
      }
    } else {
      return NextResponse.redirect(new URL("/login?error=missing_code", url.origin));
    }
  } catch {
    return NextResponse.redirect(new URL("/login?error=callback_failed", url.origin));
  }

  // First successful sign-in → send the welcome email once (Resend).
  // Never block or fail the redirect because of email.
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.email) {
      const metadata = (user.user_metadata ?? {}) as {
        full_name?: string;
        name?: string;
      };
      await sendWelcomeEmailOnce({
        supabase,
        userId: user.id,
        to: user.email,
        name: metadata.full_name ?? metadata.name ?? null,
      });
    }
  } catch (error) {
    console.warn(
      "[auth/callback] welcome email failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
