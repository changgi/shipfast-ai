"use client";

import { useState } from "react";

type Provider = "openai" | "anthropic";

type SavedKey = {
  provider: Provider;
  last4: string;
  created_at: string | null;
};

const PROVIDERS: { id: Provider; label: string; placeholder: string }[] = [
  { id: "openai", label: "OpenAI", placeholder: "sk-proj-…" },
  { id: "anthropic", label: "Anthropic", placeholder: "sk-ant-…" },
];

function mask(last4: string): string {
  return `••••••••${last4}`;
}

/**
 * BYOK key vault card — save (or rotate), mask and delete OpenAI / Anthropic
 * keys through /api/keys. The plaintext key only travels in the POST body and
 * is never displayed again; only the last 4 characters come back.
 */
export function ByokCard({
  initialKeys,
  preview,
}: {
  initialKeys: SavedKey[];
  preview: boolean;
}) {
  const [keys, setKeys] = useState<SavedKey[]>(initialKeys);
  const [provider, setProvider] = useState<Provider>("openai");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<Provider | "form" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const keyFor = (id: Provider) => keys.find((key) => key.provider === id) ?? null;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = apiKey.trim();
    if (!trimmed || busy) return;

    if (preview) {
      setError("Connect Supabase to save BYOK keys.");
      return;
    }

    setError(null);
    setNotice(null);
    setBusy("form");

    try {
      const response = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as {
        key?: SavedKey;
        error?: { message?: string };
      } | null;

      if (!response.ok || !data?.key) {
        setError(data?.error?.message ?? `Could not save the key (HTTP ${response.status}).`);
        return;
      }

      const saved = data.key;
      setKeys((previous) => [
        saved,
        ...previous.filter((key) => key.provider !== saved.provider),
      ]);
      setApiKey("");
      setNotice(`Saved ${provider === "openai" ? "OpenAI" : "Anthropic"} key · ${mask(saved.last4)}`);
    } catch {
      setError("Network error — could not reach /api/keys.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(target: Provider) {
    if (busy) return;

    if (preview) {
      setError("Connect Supabase to delete BYOK keys.");
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(target);

    try {
      const response = await fetch(`/api/keys?provider=${target}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(data?.error?.message ?? `Could not delete the key (HTTP ${response.status}).`);
        return;
      }

      setKeys((previous) => previous.filter((key) => key.provider !== target));
      setNotice(`Deleted ${target === "openai" ? "OpenAI" : "Anthropic"} key`);
    } catch {
      setError("Network error — could not reach /api/keys.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">BYOK keys</p>
        <span className="border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-paper-muted">
          {keys.length > 0 ? `${keys.length} saved` : "No key saved"}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-paper-dim">
        Bring your own OpenAI or Anthropic key. Encrypted at rest with
        AES-256-GCM (ciphertext + iv + auth tag only), decrypted per request,
        never logged or returned. Chat uses BYOK OpenAI → BYOK Anthropic →
        platform key.
      </p>

      <ul className="mt-4 space-y-2">
        {PROVIDERS.map((item) => {
          const saved = keyFor(item.id);
          return (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 border border-ink-line bg-ink px-3 py-2.5 font-mono text-[11px] text-paper-muted"
            >
              <span>{saved ? mask(saved.last4) : item.id === "openai" ? "sk-••••••••••••••••" : "sk-ant-••••••••••••"}</span>
              <span className="flex items-center gap-2">
                <span className="text-[9px] uppercase tracking-[0.12em]">
                  {item.label} · {saved ? "active" : "not set"}
                </span>
                {saved ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    disabled={busy !== null}
                    className="border border-ink-line px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-paper-dim transition-colors hover:border-paper hover:text-paper disabled:opacity-50"
                    aria-label={`Delete ${item.label} key`}
                  >
                    {busy === item.id ? "…" : "Delete"}
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>

      <form onSubmit={handleSave} className="mt-4 space-y-2">
        <div className="flex gap-2">
          <label htmlFor="byok-provider" className="sr-only">
            Provider
          </label>
          <select
            id="byok-provider"
            value={provider}
            onChange={(event) => setProvider(event.target.value as Provider)}
            disabled={preview || busy !== null}
            className="border border-ink-line bg-ink px-2 py-2 font-mono text-[11px] text-paper focus:border-paper focus:outline-none disabled:opacity-60"
          >
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
          <label htmlFor="byok-key" className="sr-only">
            API key
          </label>
          <input
            id="byok-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            disabled={preview || busy !== null}
            placeholder={provider === "openai" ? "sk-proj-…" : "sk-ant-…"}
            className="min-w-0 flex-1 border border-ink-line bg-ink px-3 py-2 font-mono text-[11px] text-paper placeholder:text-paper-muted/70 focus:border-paper focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={preview || busy !== null || apiKey.trim().length === 0}
          className="btn-primary w-full !py-2 !text-[11px]"
        >
          {busy === "form" ? "Encrypting…" : keyFor(provider) ? "Rotate key" : "Save key"}
        </button>
      </form>

      <p
        role="status"
        aria-live="polite"
        className={`mt-3 min-h-[1rem] font-mono text-[10px] uppercase tracking-[0.12em] ${
          error ? "text-flare" : "text-paper-muted"
        }`}
      >
        {error ?? notice ?? (preview ? "Preview mode · connect Supabase to save keys" : "")}
      </p>
    </section>
  );
}
