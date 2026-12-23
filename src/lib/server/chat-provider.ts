/**
 * Chat provider key resolution (P3).
 *
 * Priority: BYOK OpenAI → BYOK Anthropic → platform OPENAI_API_KEY.
 * A caller may pass an explicit preferred provider; it is tried first and the
 * remaining providers are still used as fallback.
 */

export const CHAT_PROVIDERS = ["openai", "anthropic"] as const;
export type ChatProvider = (typeof CHAT_PROVIDERS)[number];
export type ChatKeySource = "byok" | "platform";

export type ResolvedChatKey = {
  provider: ChatProvider;
  apiKey: string;
  keySource: ChatKeySource;
  model: string;
};

export function modelForProvider(
  provider: ChatProvider,
  env: Record<string, string | undefined> = process.env,
): string {
  if (provider === "anthropic") {
    return env.ANTHROPIC_MODEL?.trim() || "claude-haiku-4-5";
  }
  return env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
}

export function resolveChatKey(input: {
  byokKeys: Partial<Record<ChatProvider, string | null | undefined>>;
  platformOpenAIKey?: string | null;
  preferredProvider?: ChatProvider;
  env?: Record<string, string | undefined>;
}): ResolvedChatKey | null {
  const env = input.env ?? process.env;
  const order: ChatProvider[] = input.preferredProvider
    ? [input.preferredProvider, ...CHAT_PROVIDERS.filter((p) => p !== input.preferredProvider)]
    : [...CHAT_PROVIDERS];

  for (const provider of order) {
    const key = input.byokKeys[provider];
    if (key && key.trim().length > 0) {
      return {
        provider,
        apiKey: key,
        keySource: "byok",
        model: modelForProvider(provider, env),
      };
    }
  }

  const platform = input.platformOpenAIKey ?? null;
  if (platform && platform.trim().length > 0) {
    return {
      provider: "openai",
      apiKey: platform,
      keySource: "platform",
      model: modelForProvider("openai", env),
    };
  }

  return null;
}
