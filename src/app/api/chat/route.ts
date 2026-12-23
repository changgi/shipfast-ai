import { createOpenAI } from "@ai-sdk/openai";
import {
  createTextStreamResponse,
  streamText,
  toTextStream,
  type ModelMessage,
} from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";

const messageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().trim().min(1).max(8000),
});

const bodySchema = z.object({
  messages: z.array(messageSchema).min(1).max(40),
});

const SYSTEM_PROMPT =
  "You are the ShipFast AI assistant, a concise guide for indie developers evaluating an AI-native SaaS boilerplate. Answer in the language the user writes in. Keep replies under 120 words unless the user asks for code.";

/**
 * POST /api/chat — streaming chat stub.
 *
 * - Validates the request with zod (400 on bad input).
 * - Returns a typed 503 when OPENAI_API_KEY is missing so the UI stays honest.
 * - Streams plain text via the Vercel AI SDK (ai v7 + @ai-sdk/openai).
 *
 * TODO(P3/P4): verify the Supabase session, deduct credits from the ledger,
 * persist messages, and route to the user's BYOK key when present.
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "invalid_json",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "invalid_body",
          message:
            "Send { messages: [{ role: 'user' | 'assistant' | 'system', content: string }] }.",
          details: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error: {
          code: "ai_not_configured",
          message:
            "AI chat is a stub until OPENAI_API_KEY is set. Add it to .env.local and restart the server.",
        },
      },
      { status: 503 },
    );
  }

  const openai = createOpenAI({ apiKey });
  const messages: ModelMessage[] = parsed.data.messages.map((message) => ({
    role: message.role,
    content: message.content,
  })) as ModelMessage[];

  const result = streamText({
    model: openai(process.env.OPENAI_MODEL ?? "gpt-4o-mini"),
    system: SYSTEM_PROMPT,
    messages,
    abortSignal: request.signal,
  });

  return createTextStreamResponse({
    stream: toTextStream({ stream: result.stream }),
  });
}
