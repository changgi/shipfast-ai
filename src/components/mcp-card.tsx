"use client";

import { useState } from "react";

type McpServer = {
  id: string;
  name: string;
  url: string;
  transport: "http" | "sse";
  enabled: boolean;
  created_at: string | null;
};

/**
 * MCP servers card — register / list / remove Streamable HTTP (or SSE) MCP
 * servers through /api/mcp. URLs pass the server-side SSRF guard (public
 * http(s) only, DNS-checked); chat exposes up to 12 tools with a 4-call cap.
 */
export function McpCard({
  initialServers,
  preview,
}: {
  initialServers: McpServer[];
  preview: boolean;
}) {
  const [servers, setServers] = useState<McpServer[]>(initialServers);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [transport, setTransport] = useState<"http" | "sse">("http");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !url.trim() || busy) return;

    if (preview) {
      setError("Connect Supabase to add MCP servers.");
      return;
    }

    setError(null);
    setNotice(null);
    setBusy("form");

    try {
      const response = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), url: url.trim(), transport }),
      });
      const data = (await response.json().catch(() => null)) as {
        server?: McpServer;
        error?: { message?: string };
      } | null;

      if (!response.ok || !data?.server) {
        setError(data?.error?.message ?? `Could not add the server (HTTP ${response.status}).`);
        return;
      }

      setServers((previous) => [data.server as McpServer, ...previous]);
      setName("");
      setUrl("");
      setNotice(`Added ${data.server.name}`);
    } catch {
      setError("Network error — could not reach /api/mcp.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(target: McpServer) {
    if (busy) return;

    if (preview) {
      setError("Connect Supabase to delete MCP servers.");
      return;
    }

    setError(null);
    setNotice(null);
    setBusy(target.id);

    try {
      const response = await fetch(`/api/mcp?id=${encodeURIComponent(target.id)}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(data?.error?.message ?? `Could not delete the server (HTTP ${response.status}).`);
        return;
      }

      setServers((previous) => previous.filter((server) => server.id !== target.id));
      setNotice(`Removed ${target.name}`);
    } catch {
      setError("Network error — could not reach /api/mcp.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">MCP tools</p>
        <span className="border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-paper-muted">
          {servers.length > 0 ? `${servers.length} server${servers.length === 1 ? "" : "s"}` : "None yet"}
        </span>
      </div>

      {servers.length === 0 ? (
        <p className="mt-4 text-xs leading-relaxed text-paper-muted">
          Register a Streamable HTTP (or SSE) MCP server and its tools become
          available in chat.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {servers.map((server) => (
            <li
              key={server.id}
              className="flex items-center justify-between gap-3 border border-ink-line bg-ink px-3 py-2.5"
            >
              <span className="min-w-0">
                <span className="block truncate font-mono text-[11px] text-paper">
                  {server.name}
                </span>
                <span className="block truncate font-mono text-[9px] uppercase tracking-[0.12em] text-paper-muted">
                  {server.transport.toUpperCase()} · {server.url}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleDelete(server)}
                disabled={busy !== null}
                className="shrink-0 border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-paper-dim transition-colors hover:border-paper hover:text-paper disabled:opacity-50"
                aria-label={`Delete ${server.name}`}
              >
                {busy === server.id ? "…" : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleAdd} className="mt-4 space-y-2">
        <label htmlFor="mcp-name" className="sr-only">
          Server name
        </label>
        <input
          id="mcp-name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={preview || busy !== null}
          placeholder="Server name (e.g. docs-search)"
          className="w-full border border-ink-line bg-ink px-3 py-2 font-mono text-[11px] text-paper placeholder:text-paper-muted/70 focus:border-paper focus:outline-none disabled:opacity-60"
        />
        <label htmlFor="mcp-url" className="sr-only">
          Server URL
        </label>
        <input
          id="mcp-url"
          type="url"
          inputMode="url"
          spellCheck={false}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          disabled={preview || busy !== null}
          placeholder="https://mcp.example.com/mcp"
          className="w-full border border-ink-line bg-ink px-3 py-2 font-mono text-[11px] text-paper placeholder:text-paper-muted/70 focus:border-paper focus:outline-none disabled:opacity-60"
        />
        <div className="flex gap-2">
          <label htmlFor="mcp-transport" className="sr-only">
            Transport
          </label>
          <select
            id="mcp-transport"
            value={transport}
            onChange={(event) => setTransport(event.target.value as "http" | "sse")}
            disabled={preview || busy !== null}
            className="border border-ink-line bg-ink px-2 py-2 font-mono text-[11px] text-paper focus:border-paper focus:outline-none disabled:opacity-60"
          >
            <option value="http">HTTP</option>
            <option value="sse">SSE</option>
          </select>
          <button
            type="submit"
            disabled={preview || busy !== null || name.trim().length === 0 || url.trim().length === 0}
            className="btn-primary flex-1 !py-2 !text-[11px]"
          >
            {busy === "form" ? "Checking URL…" : "Add server"}
          </button>
        </div>
      </form>

      <p
        role="status"
        aria-live="polite"
        className={`mt-3 min-h-[1rem] font-mono text-[10px] uppercase tracking-[0.12em] ${
          error ? "text-flare" : "text-paper-muted"
        }`}
      >
        {error ?? notice ?? (preview ? "Preview mode · connect Supabase to add servers" : "")}
      </p>
      <p className="mt-1 text-[10px] leading-relaxed text-paper-muted">
        Public http(s) URLs only — localhost and private IPs are blocked.
        Timeouts or errors never stop chat; it simply runs without tools.
      </p>
    </section>
  );
}
