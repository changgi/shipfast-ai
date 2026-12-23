"use client";

import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Notice = { tone: "ok" | "error" | "info"; text: string } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm({
  configured,
  next = "/dashboard",
  initialError = null,
}: {
  configured: boolean;
  next?: string;
  initialError?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<Notice>(
    initialError ? { tone: "error", text: initialError } : null,
  );
  const [busy, setBusy] = useState<"google" | "email" | null>(null);

  function callbackUrl() {
    const safeNext = next.startsWith("/") ? next : "/dashboard";
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
  }

  function handleMissingConfig() {
    setNotice({
      tone: "info",
      text: "Supabase isn't connected yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart the dev server.",
    });
  }

  async function handleGoogle() {
    if (!configured) {
      handleMissingConfig();
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      handleMissingConfig();
      return;
    }

    setBusy("google");
    setNotice(null);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });

    if (error) {
      setNotice({ tone: "error", text: error.message });
      setBusy(null);
    }
  }

  async function handleMagicLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!configured) {
      handleMissingConfig();
      return;
    }

    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setNotice({ tone: "error", text: "Enter a valid email address." });
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      handleMissingConfig();
      return;
    }

    setBusy("email");
    setNotice(null);

    const { error } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: { emailRedirectTo: callbackUrl() },
    });

    setBusy(null);

    if (error) {
      setNotice({ tone: "error", text: error.message });
      return;
    }

    setNotice({
      tone: "ok",
      text: `Magic link sent to ${trimmed}. Open it on this device to finish signing in.`,
    });
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <p
          id="supabase-setup-note"
          className="border-l-2 border-flare bg-ink-800 px-4 py-3 text-xs leading-relaxed text-paper-dim"
        >
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-flare">
            Auth stub ·{" "}
          </span>
          Supabase keys are not configured in this environment. The form below
          renders and validates, but sign-in turns on once{" "}
          <code className="font-mono text-paper">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
          and{" "}
          <code className="font-mono text-paper">
            NEXT_PUBLIC_SUPABASE_ANON_KEY
          </code>{" "}
          are set.
        </p>
      ) : null}

      <button
        type="button"
        onClick={handleGoogle}
        disabled={busy !== null}
        aria-describedby={!configured ? "supabase-setup-note" : undefined}
        className="btn-ghost w-full"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path
            fill="currentColor"
            d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c1.9-1.8 2.9-4.4 2.9-7.3Z"
          />
          <path
            fill="currentColor"
            opacity=".7"
            d="M12 22c2.7 0 5-.9 6.7-2.5l-3.3-2.5c-.9.6-2.1 1-3.4 1-2.6 0-4.8-1.8-5.6-4.2H3v2.6A10 10 0 0 0 12 22Z"
          />
          <path
            fill="currentColor"
            opacity=".45"
            d="M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3a10 10 0 0 0 0 8.8l3.4-2.6Z"
          />
          <path
            fill="currentColor"
            opacity=".85"
            d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3 7.6l3.4 2.6C7.2 7.7 9.4 5.9 12 5.9Z"
          />
        </svg>
        {busy === "google" ? "Redirecting…" : "Continue with Google"}
      </button>

      <div className="flex items-center gap-4">
        <span className="h-px flex-1 bg-ink-line" />
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-paper-muted">
          or with email
        </span>
        <span className="h-px flex-1 bg-ink-line" />
      </div>

      <form onSubmit={handleMagicLink} className="space-y-3">
        <label
          htmlFor="login-email"
          className="block font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted"
        >
          Email address
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="w-full border border-ink-line bg-ink px-4 py-3 text-sm text-paper placeholder:text-paper-muted/70 focus:border-paper focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy !== null}
          className="btn-primary w-full"
        >
          {busy === "email" ? "Sending…" : "Send magic link"}
        </button>
      </form>

      <p
        role="status"
        aria-live="polite"
        className={`min-h-[1.25rem] text-xs leading-relaxed ${
          notice?.tone === "error"
            ? "text-flare"
            : notice?.tone === "ok"
              ? "text-paper"
              : "text-paper-muted"
        }`}
      >
        {notice?.text ?? ""}
      </p>
    </div>
  );
}
