import { randomUUID } from "node:crypto";
import { createOpenAI } from "@ai-sdk/openai";
import {
  createTextStreamResponse,
  streamText,
  toTextStream,
  type ModelMessage,
} from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptApiKey } from "@/lib/server/byok";
import { chargeForUsage, createSupabaseCreditStore } from "@/lib/server/credits";
import { getSupabaseAdminClient } from "@/lib/server/supabase-admin";
import { getSupabaseServerClient } from "@/lib/server/supabase";

const messageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().trim().min(1).max(8000),
});

const bodySchema = z.object({
  messages: z.array(messageSchema).min(1).max(40),
  chatId: z.uuid().optional(),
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
 * POST /api/chat — streaming chat with credits and BYOK.
 *
 * - Validates the body with zod (400 on bad input).
 * - When Supabase is configured: requires a signed-in session (401 otherwise),
 *   checks the credit balance (402 when 0), and charges
 *   ceil(tokens / 1,000) credits (minimum 1) on completion.
 * - Uses the user's encrypted BYOK OpenAI key when present; otherwise the
 *   platform OPENAI_API_KEY. Without either → 503.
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
    if (balance < 1) {
      return jsonError(402, "insufficient_credits", "You are out of credits.", {
        balance,
      });
    }
  }

  // --- Resolve API key: user's BYOK key first, then the platform key -------
  let apiKey: string | null = null;
  let keySource: "byok" | "platform" = "platform";

  if (userId && supabase && process.env.BYOK_ENCRYPTION_KEY) {
    const { data: keyRow } = await supabase
      .from("api_keys")
      .select("ciphertext, iv, tag, last4")
      .eq("user_id", userId)
      .eq("provider", "openai")
      .maybeSingle();

    if (keyRow) {
      try {
        apiKey = decryptApiKey(
          keyRow as { ciphertext: string; iv: string; tag: string },
          process.env.BYOK_ENCRYPTION_KEY,
        );
        keySource = "byok";
      } catch {
        // Corrupt or wrong-key record: fall through to the platform key.
        apiKey = null;
      }
    }
  }

  if (!apiKey) {
    apiKey = process.env.OPENAI_API_KEY ?? null;
    keySource = "platform";
  }

  if (!apiKey) {
    return jsonError(
      503,
      "ai_not_configured",
      "AI chat is a stub until OPENAI_API_KEY is set. Add it to .env.local and restart the server.",
    );
  }

  const openai = createOpenAI({ apiKey });
  const messages: ModelMessage[] = parsed.data.messages.map((message) => ({
    role: message.role,
    content: message.content,
  })) as ModelMessage[];

  const lastUserMessage = [...parsed.data.messages]
    .reverse()
    .find((message) => message.role === "user")?.content;

  const result = streamText({
    model: openai(process.env.OPENAI_MODEL ?? "gpt-4o-mini"),
    system: SYSTEM_PROMPT,
    messages,
    abortSignal: request.signal,
    onEnd: async (event) => {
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
            keySource === "byok" ? "chat:byok" : "chat",
            `chat:${randomUUID()}`,
          );
        }
      } catch (error) {
        console.error(
          "[chat] post-completion bookkeeping failed:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    },
  });

  return createTextStreamResponse({
    stream: toTextStream({ stream: result.stream }),
  });
}
