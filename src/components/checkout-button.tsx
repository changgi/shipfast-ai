"use client";

import { useState } from "react";

type ButtonState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string };

export function CheckoutButton({
  planId,
  label,
  className = "btn-primary w-full",
  errorClassName = "mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-flare",
}: {
  planId: string;
  label: string;
  className?: string;
  errorClassName?: string;
}) {
  const [state, setState] = useState<ButtonState>({ status: "idle" });

  async function handleCheckout() {
    setState({ status: "loading" });

    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId }),
      });

      const data = (await response.json().catch(() => null)) as {
        url?: string;
        error?: { message?: string };
      } | null;

      if (response.ok && data?.url) {
        window.location.assign(data.url);
        return;
      }

      setState({
        status: "error",
        message:
          data?.error?.message ??
          `Checkout is not available right now (HTTP ${response.status}).`,
      });
    } catch {
      setState({
        status: "error",
        message: "Network error — could not reach /api/checkout.",
      });
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleCheckout}
        disabled={state.status === "loading"}
        className={className}
      >
        {state.status === "loading" ? "Opening checkout…" : label}
      </button>
      <p role="status" aria-live="polite" className={errorClassName}>
        {state.status === "error" ? state.message : ""}
      </p>
    </div>
  );
}
