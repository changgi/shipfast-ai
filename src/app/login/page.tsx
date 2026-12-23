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

export default function LoginPage() {
  const configured = isSupabaseConfigured();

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
              OAuth and magic links both land on <code className="font-mono text-sm text-paper">/dashboard</code>.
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
                <LoginForm configured={configured} />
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
