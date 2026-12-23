import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/login-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to ShipFast AI with Google or a magic link.",
  alternates: { canonical: "/login" },
  robots: { index: false, follow: false },
};

const CALLBACK_ERRORS: Record<string, string> = {
  supabase_not_configured:
    "Supabase isn't configured in this environment, so sign-in cannot finish.",
  exchange_failed: "That sign-in link could not be exchanged. Try again.",
  otp_failed: "That magic link is invalid or has expired. Request a new one.",
  missing_code: "The sign-in callback was missing its code. Start again.",
  callback_failed: "Sign-in failed. Please try again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string; error?: string }>;
}) {
  const configured = isSupabaseConfigured();
  const resolved = (await searchParams) ?? {};
  const next =
    typeof resolved.next === "string" &&
    resolved.next.startsWith("/") &&
    !resolved.next.startsWith("//")
      ? resolved.next
      : "/dashboard";
  const initialError =
    typeof resolved.error === "string"
      ? (CALLBACK_ERRORS[resolved.error] ?? "Sign-in failed. Please try again.")
      : null;

  return (
    <>
      <SiteHeader />
      <main
        id="main"
        className="flex min-h-svh items-center bg-ink pb-16 pt-28"
      >
        <div className="mx-auto grid w-full max-w-8xl gap-12 px-6 lg:grid-cols-12 lg:px-10">
          <div className="lg:col-span-6">
            <p className="eyebrow">Welcome back</p>
            <h1 className="mt-4 font-serif text-[clamp(3rem,7vw,5.6rem)] leading-[0.9] tracking-[-0.02em] text-paper">
              Log in and <em className="italic text-flare">keep shipping.</em>
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-paper-dim">
              Sessions are cookie-based and handled by Supabase Auth. Google
              OAuth and magic links both land on <code className="font-mono text-sm text-paper">/dashboard</code>,
              and the proxy (`src/proxy.ts`) refreshes the cookie on every visit.
            </p>
            <p className="mt-8 max-w-md text-xs leading-relaxed text-paper-muted">
              Just looking around?{" "}
              <Link
                href="/dashboard"
                className="text-paper underline decoration-flare underline-offset-4 hover:text-flare"
              >
                Open the dashboard preview
              </Link>{" "}
              — it renders with sample data while Supabase is unset.
            </p>
          </div>

          <div className="lg:col-span-5 lg:col-start-8">
            <div className="panel p-7 lg:p-8">
              <p className="eyebrow">Sign in</p>
              <h2 className="mt-2 text-2xl font-medium tracking-tight text-paper">
                Access your kit
              </h2>
              <div className="mt-6">
                <LoginForm
                  configured={configured}
                  next={next}
                  initialError={initialError}
                />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-paper-muted">
                By continuing you agree to the licence terms. We only store
                what Supabase Auth needs to keep you signed in.
              </p>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
