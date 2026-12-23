import { randomUUID } from "node:crypto";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  createTextStreamResponse,
  stepCountIs,
  streamText,
  toTextStream,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptApiKey } from "@/lib/server/byok";
import {
  CHAT_PROVIDERS,
  resolveChatKey,
  type ChatProvider,
} from "@/lib/server/chat-provider";
import {
  chargeForUsage,
  createSupabaseCreditStore,
  evaluateCreditGate,
  monthlyCreditCap,
  monthlyPeriodStart,
} from "@/lib/server/credits";
import {
  MAX_MCP_SERVERS_PER_USER,
  MAX_MCP_TOOL_CALLS,
  loadMcpTools,
  type LoadedMcpTools,
  type McpServerConfig,
  type McpTransport,
} from "@/lib/server/mcp";
import { getSupabaseAdminClient } from "@/lib/server/supabase-admin";
import { getSupabaseServerClient } from "@/lib/server/supabase";

const messageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().trim().min(1).max(8000),
});

const bodySchema = z.object({
  messages: z.array(messageSchema).min(1).max(40),
  chatId: z.uuid().optional(),
  /** Optional explicit provider preference; falls back through the normal order. */
  provider: z.enum(CHAT_PROVIDERS).optional(),
});

const SYSTEM_PROMPT =
  "You are the ShipFast AI assistant, a concise guide for indie developers evaluating an AI-native SaaS boilerplate. Answer in the language the user writes in. Keep replies under 120 words unless the user asks for code.";

function jsonError(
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

function buildChatTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > 60 ? `${cleaned.slice(0, 57)}...` : cleaned || "New chat";
}

/**
 * POST /api/chat — streaming chat with credits, BYOK (OpenAI / Anthropic) and
 * MCP tools.
 *
 * - Validates the body with zod (400 on bad input).
 * - When Supabase is configured: requires a signed-in session (401 otherwise),
 *   checks the credit balance and the monthly cap (402 with the remaining
 *   balance), and charges ceil(tokens / 1,000) credits (minimum 1) on
 *   completion.
 * - Resolves the model key in order: BYOK OpenAI → BYOK Anthropic → platform
 *   OPENAI_API_KEY (an explicit body.provider is tried first). No key → 503.
 * - Loads the user's enabled MCP servers as streamText tools; a timeout or
 *   error just continues without tools.
 * - Persists the chat + both messages (chats/messages) when signed in.
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return jsonError(
      400,
      "invalid_body",
      "Send { messages: [{ role: 'user' | 'assistant' | 'system', content: string }] }.",
      { details: parsed.error.flatten().fieldErrors },
    );
  }

  // --- Session + credit gate (only enforced when Supabase is configured) ---
  const supabase = await getSupabaseServerClient();
  let userId: string | null = null;
  let admin: ReturnType<typeof getSupabaseAdminClient> = null;
  let creditStore: ReturnType<typeof createSupabaseCreditStore> | null = null;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return jsonError(401, "unauthenticated", "Sign in to use chat.");
    }
    userId = user.id;

    admin = getSupabaseAdminClient();
    if (!admin) {
      return jsonError(
        503,
        "credits_not_configured",
        "Set SUPABASE_SERVICE_ROLE_KEY so chat credits can be charged.",
      );
    }
    creditStore = createSupabaseCreditStore(admin);

    const balance = await creditStore.getBalance(userId);
    const monthlyCap = monthlyCreditCap();
    const monthlySpent =
      monthlyCap > 0
        ? await creditStore.getSpentSince(userId, monthlyPeriodStart())
        : 0;
    const gate = evaluateCreditGate({ balance, monthlySpent, monthlyCap });

    if (!gate.ok) {
      return jsonError(402, gate.code, gate.message, {
        balance: gate.balance,
        remaining: gate.balance,
        monthlyCap: gate.monthlyCap,
        monthlySpent: gate.monthlySpent,
        monthlyRemaining: gate.monthlyRemaining,
      });
    }
  }

  // --- Resolve API key: BYOK OpenAI → BYOK Anthropic → platform key --------
  const byokKeys: Partial<Record<ChatProvider, string>> = {};

  if (userId && supabase && process.env.BYOK_ENCRYPTION_KEY) {
    const { data: keyRows } = await supabase
      .from("api_keys")
      .select("provider, ciphertext, iv, tag")
      .eq("user_id", userId)
      .in("provider", [...CHAT_PROVIDERS]);

    for (const row of (keyRows ?? []) as {
      provider?: string;
      ciphertext?: string;
      iv?: string;
      tag?: string;
    }[]) {
      if (
        (row.provider !== "openai" && row.provider !== "anthropic") ||
        !row.ciphertext ||
        !row.iv ||
        !row.tag
      ) {
        continue;
      }
      try {
        byokKeys[row.provider] = decryptApiKey(
          { ciphertext: row.ciphertext, iv: row.iv, tag: row.tag },
          process.env.BYOK_ENCRYPTION_KEY,
        );
      } catch {
        // Corrupt or wrong-key record: skip it and fall through.
      }
    }
  }

  const resolved = resolveChatKey({
    byokKeys,
    platformOpenAIKey: process.env.OPENAI_API_KEY,
    preferredProvider: parsed.data.provider,
  });

  if (!resolved) {
    return jsonError(
      503,
      "ai_not_configured",
      "AI chat is a stub until OPENAI_API_KEY or a BYOK key is saved. Add one and restart the server.",
    );
  }

  const model: LanguageModel =
    resolved.provider === "anthropic"
      ? createAnthropic({ apiKey: resolved.apiKey })(resolved.model)
      : createOpenAI({ apiKey: resolved.apiKey })(resolved.model);

  const messages: ModelMessage[] = parsed.data.messages.map((message) => ({
    role: message.role,
    content: message.content,
  })) as ModelMessage[];

  const lastUserMessage = [...parsed.data.messages]
    .reverse()
    .find((message) => message.role === "user")?.content;

  // --- MCP tools (best effort: failures leave chat tool-less) --------------
  let mcp: LoadedMcpTools | null = null;
  if (userId && supabase) {
    try {
      const { data: serverRows } = await supabase
        .from("mcp_servers")
        .select("id, name, url, transport, enabled")
        .eq("user_id", userId)
        .eq("enabled", true)
        .limit(MAX_MCP_SERVERS_PER_USER);

      const servers: McpServerConfig[] = (
        (serverRows ?? []) as {
          id?: string;
          name?: string;
          url?: string;
          transport?: string;
          enabled?: boolean;
        }[]
      )
        .filter((row) => typeof row.name === "string" && typeof row.url === "string")
        .map((row) => ({
          id: row.id,
          name: row.name as string,
          url: row.url as string,
          transport: (row.transport === "sse" ? "sse" : "http") as McpTransport,
          enabled: row.enabled !== false,
        }));

      if (servers.length > 0) {
        mcp = await loadMcpTools({ servers });
      }
    } catch (error) {
      console.warn(
        "[chat] MCP tools unavailable:",
        error instanceof Error ? error.message : "unknown error",
      );
      mcp = null;
    }
  }

  const hasTools = Boolean(mcp && Object.keys(mcp.tools).length > 0);

  const result = streamText({
    model,
    system: SYSTEM_PROMPT,
    messages,
    tools: hasTools ? mcp!.tools : undefined,
    stopWhen: hasTools ? stepCountIs(MAX_MCP_TOOL_CALLS + 1) : undefined,
    abortSignal: request.signal,
    onEnd: async (event) => {
      try {
        if (!userId || !creditStore || !admin) return;

        try {
          const { tokens, credits } = chargeForUsage(event.usage);
          const assistantText = event.text || "";

          // Ensure the chat exists and belongs to the user.
          let chatId = parsed.data.chatId ?? null;
          if (chatId) {
            const { data: existing } = await admin
              .from("chats")
              .select("id")
              .eq("id", chatId)
              .eq("user_id", userId)
              .maybeSingle();
            if (!existing) chatId = null;
          }
          if (!chatId) {
            const { data: created, error: chatError } = await admin
              .from("chats")
              .insert({
                user_id: userId,
                title: buildChatTitle(lastUserMessage ?? "New chat"),
              })
              .select("id")
              .single();
            if (chatError) {
              console.error(`[chat] could not save chat: ${chatError.code ?? "unknown"}`);
            }
            chatId = (created as { id?: string } | null)?.id ?? null;
          }

          if (chatId) {
            const rows = [];
            if (lastUserMessage) {
              rows.push({
                chat_id: chatId,
                role: "user",
                content: lastUserMessage,
                tokens: 0,
                credits: 0,
              });
            }
            rows.push({
              chat_id: chatId,
              role: "assistant",
              content: assistantText,
              tokens,
              credits,
            });
            const { error: messageError } = await admin.from("messages").insert(rows);
            if (messageError) {
              console.error(`[chat] could not save messages: ${messageError.code ?? "unknown"}`);
            }
          }

          if (credits > 0) {
            await creditStore.spendCredits(
              userId,
              credits,
              resolved.keySource === "byok" ? "chat:byok" : "chat",
              `chat:${randomUUID()}`,
            );
          }
        } catch (error) {
          console.error(
            "[chat] post-completion bookkeeping failed:",
            error instanceof Error ? error.message : "unknown error",
          );
        }
      } finally {
        if (mcp) {
          await mcp.close().catch(() => undefined);
        }
      }
    },
  });

  return createTextStreamResponse({
    stream: toTextStream({ stream: result.stream }),
  });
}
