import { describe, expect, it } from "vitest";
import { modelForProvider, resolveChatKey } from "./chat-provider";

describe("resolveChatKey", () => {
  const openai = "sk-byok-openai";
  const anthropic = "sk-ant-byok";
  const platform = "sk-platform";

  it("prefers BYOK OpenAI, then BYOK Anthropic, then the platform key", () => {
    expect(
      resolveChatKey({
        byokKeys: { openai, anthropic },
        platformOpenAIKey: platform,
      }),
    ).toMatchObject({ provider: "openai", apiKey: openai, keySource: "byok" });

    expect(
      resolveChatKey({
        byokKeys: { anthropic },
        platformOpenAIKey: platform,
      }),
    ).toMatchObject({ provider: "anthropic", apiKey: anthropic, keySource: "byok" });

    expect(
      resolveChatKey({
        byokKeys: {},
        platformOpenAIKey: platform,
      }),
    ).toMatchObject({ provider: "openai", apiKey: platform, keySource: "platform" });
  });

  it("returns null when no key is available at all", () => {
    expect(resolveChatKey({ byokKeys: {}, platformOpenAIKey: null })).toBeNull();
    expect(
      resolveChatKey({ byokKeys: { openai: "   ", anthropic: "" }, platformOpenAIKey: "" }),
    ).toBeNull();
  });

  it("honours an explicit preferred provider, then falls back in order", () => {
    expect(
      resolveChatKey({
        byokKeys: { openai, anthropic },
        platformOpenAIKey: platform,
        preferredProvider: "anthropic",
      }),
    ).toMatchObject({ provider: "anthropic", apiKey: anthropic, keySource: "byok" });

    expect(
      resolveChatKey({
        byokKeys: { openai },
        platformOpenAIKey: platform,
        preferredProvider: "anthropic",
      }),
    ).toMatchObject({ provider: "openai", apiKey: openai, keySource: "byok" });

    expect(
      resolveChatKey({
        byokKeys: {},
        platformOpenAIKey: platform,
        preferredProvider: "anthropic",
      }),
    ).toMatchObject({ provider: "openai", apiKey: platform, keySource: "platform" });
  });

  it("picks the default model per provider and honours env overrides", () => {
    expect(modelForProvider("openai", {})).toBe("gpt-4o-mini");
    expect(modelForProvider("anthropic", {})).toBe("claude-haiku-4-5");
    expect(
      modelForProvider("openai", { OPENAI_MODEL: "gpt-5-mini" }),
    ).toBe("gpt-5-mini");
    expect(
      modelForProvider("anthropic", { ANTHROPIC_MODEL: "claude-sonnet-4-5" }),
    ).toBe("claude-sonnet-4-5");

    expect(
      resolveChatKey({
        byokKeys: { anthropic },
        env: { ANTHROPIC_MODEL: "claude-sonnet-4-5" },
      }),
    ).toMatchObject({ provider: "anthropic", model: "claude-sonnet-4-5" });
  });
});
