"use client";

import { useEffect, useRef, useState } from "react";

type ChatMessage = { role: "user" | "assistant"; content: string };

const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    role: "assistant",
    content:
      "You are in the dashboard preview. Once OPENAI_API_KEY is set, this panel streams real answers from /api/chat.",
  },
  { role: "user", content: "What's included in the kit?" },
  {
    role: "assistant",
    content:
      "Auth, payments, credits, streaming chat, a BYOK vault and an MCP bridge — plus the SEO, blog and CI you never want to write again.",
  },
];

export function ChatPanel({ aiConfigured }: { aiConfigured: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>(SAMPLE_MESSAGES);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;

    if (!aiConfigured) {
      setError("Chat is a stub until OPENAI_API_KEY is set in .env.local.");
      return;
    }

    setError(null);
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: text },
    ];
    setMessages(nextMessages);
    setInput("");
    setStreaming(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
        }),
      });

      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(
          data?.error?.message ??
            `Chat request failed (HTTP ${response.status}).`,
        );
        setStreaming(false);
        return;
      }

      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: "" },
      ]);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantText = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        assistantText += decoder.decode(value, { stream: true });
        setMessages((previous) => {
          const copy = [...previous];
          copy[copy.length - 1] = {
            role: "assistant",
            content: assistantText,
          };
          return copy;
        });
      }

      assistantText += decoder.decode();
      setMessages((previous) => {
        const copy = [...previous];
        copy[copy.length - 1] = { role: "assistant", content: assistantText };
        return copy;
      });
    } catch {
      setError("Network error — could not reach /api/chat.");
    } finally {
      setStreaming(false);
    }
  }

  return (
    <section className="panel flex h-full min-h-[30rem] w-full min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink-line px-6 py-4">
        <div>
          <p className="eyebrow">AI chat</p>
          <h2 className="mt-1 text-lg font-medium tracking-tight text-paper">
            Streaming chat
          </h2>
        </div>
        <span
          className={`border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] ${
            aiConfigured
              ? "border-flare/60 text-flare"
              : "border-ink-line text-paper-muted"
          }`}
        >
          {aiConfigured ? "Ready · /api/chat" : "Stub · add OPENAI_API_KEY"}
        </span>
      </div>

      <div
        ref={listRef}
        className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
        aria-live="polite"
        aria-label="Chat messages"
      >
        {!aiConfigured ? (
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted">
            Sample conversation — not from a model yet
          </p>
        ) : null}

        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}-${message.content.slice(0, 12)}`}
            className={`flex ${
              message.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[85%] break-words px-4 py-3 text-sm leading-relaxed ${
                message.role === "user"
                  ? "bg-paper text-ink"
                  : "border border-ink-line bg-ink text-paper-dim"
              }`}
            >
              <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.18em] opacity-60">
                {message.role === "user" ? "You" : "ShipFast AI"}
              </span>
              <p className="whitespace-pre-wrap">
                {message.content || (streaming ? "…" : "")}
              </p>
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-ink-line px-6 py-4"
      >
        <label htmlFor="dashboard-chat-input" className="sr-only">
          Message
        </label>
        <div className="flex gap-2">
          <input
            id="dashboard-chat-input"
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={!aiConfigured || streaming}
            placeholder={
              aiConfigured
                ? "Ask about credits, Polar, MCP…"
                : "Add OPENAI_API_KEY to enable streaming"
            }
            className="min-w-0 flex-1 border border-ink-line bg-ink px-4 py-3 text-sm text-paper placeholder:text-paper-muted/70 focus:border-paper focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!aiConfigured || streaming || input.trim().length === 0}
            className="btn-primary shrink-0 !px-4 !py-3"
          >
            {streaming ? "…" : "Send"}
          </button>
        </div>
        <p
          role="status"
          aria-live="polite"
          className="mt-2 min-h-[1rem] font-mono text-[10px] uppercase tracking-[0.12em] text-flare"
        >
          {error ?? ""}
        </p>
      </form>
    </section>
  );
}
