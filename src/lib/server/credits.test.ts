import { describe, expect, it } from "vitest";
import {
  TOKENS_PER_CREDIT,
  chargeForUsage,
  createMemoryCreditStore,
  tokensToCredits,
} from "./credits";
import { formatLedgerWhen, labelForReason, summarizeLedger, toLedgerView } from "./ledger-view";

describe("tokensToCredits", () => {
  it("converts 1,000 tokens to 1 credit", () => {
    expect(TOKENS_PER_CREDIT).toBe(1_000);
    expect(tokensToCredits(1_000)).toBe(1);
    expect(tokensToCredits(2_000)).toBe(2);
    expect(tokensToCredits(1_840)).toBe(2);
    expect(tokensToCredits(500)).toBe(1); // minimum 1
    expect(tokensToCredits(1)).toBe(1);
  });

  it("charges nothing for zero or invalid usage", () => {
    expect(tokensToCredits(0)).toBe(0);
    expect(tokensToCredits(-5)).toBe(0);
    expect(tokensToCredits(Number.NaN)).toBe(0);
  });

  it("derives total from input + output when totalTokens is missing", () => {
    expect(chargeForUsage({ inputTokens: 400, outputTokens: 600 })).toEqual({
      tokens: 1_000,
      credits: 1,
    });
    expect(chargeForUsage({ totalTokens: 2_500, inputTokens: 1, outputTokens: 1 })).toEqual({
      tokens: 2_500,
      credits: 3,
    });
    expect(chargeForUsage(null)).toEqual({ tokens: 0, credits: 0 });
  });
});

describe("credit ledger store", () => {
  it("starts at zero and adds credits", async () => {
    const store = createMemoryCreditStore();
    expect(await store.getBalance("u1")).toBe(0);
    expect(await store.addCredits("u1", 1_000, "polar_order:starter", "polar:order:1")).toBe(
      "added",
    );
    expect(await store.getBalance("u1")).toBe(1_000);
  });

  it("addCredits is idempotent per ref", async () => {
    const store = createMemoryCreditStore();
    await store.addCredits("u1", 500, "polar_order:early", "polar:order:1");
    expect(await store.addCredits("u1", 500, "polar_order:early", "polar:order:1")).toBe(
      "duplicate",
    );
    expect(await store.getBalance("u1")).toBe(500);
  });

  it("spends credits and refuses when the balance is too low", async () => {
    const store = createMemoryCreditStore();
    await store.addCredits("u1", 3, "polar_order:early", "ref-1");

    expect(await store.spendCredits("u1", 2, "chat", "chat-1")).toBe(true);
    expect(await store.getBalance("u1")).toBe(1);

    expect(await store.spendCredits("u1", 2, "chat", "chat-2")).toBe(false);
    expect(await store.getBalance("u1")).toBe(1);
    expect(store.entries.filter((row) => row.amount < 0)).toHaveLength(1);
  });

  it("keeps ledgers separate per user", async () => {
    const store = createMemoryCreditStore();
    await store.addCredits("u1", 500, "polar_order:early", "ref-u1");
    await store.addCredits("u2", 2_500, "polar_order:pro", "ref-u2");
    expect(await store.getBalance("u1")).toBe(500);
    expect(await store.getBalance("u2")).toBe(2_500);
    expect(await store.spendCredits("u2", 500, "chat", "c")).toBe(true);
    expect(await store.getBalance("u1")).toBe(500);
    expect(await store.getBalance("u2")).toBe(2_000);
  });

  it("replaying a charge ref does not double-charge", async () => {
    const store = createMemoryCreditStore();
    await store.addCredits("u1", 10, "seed", "seed");
    expect(await store.spendCredits("u1", 3, "chat", "chat-dup")).toBe(true);
    expect(await store.spendCredits("u1", 3, "chat", "chat-dup")).toBe(true);
    expect(await store.getBalance("u1")).toBe(7);
  });

  it("rejects non-positive or fractional amounts", async () => {
    const store = createMemoryCreditStore();
    await expect(store.addCredits("u1", 0, "x")).rejects.toThrow(RangeError);
    await expect(store.addCredits("u1", 1.5, "x")).rejects.toThrow(RangeError);
    await expect(store.spendCredits("u1", -1, "x")).rejects.toThrow(RangeError);
  });

  it("lists the newest ledger rows first", async () => {
    const store = createMemoryCreditStore();
    await store.addCredits("u1", 500, "polar_order:early", "a");
    await store.spendCredits("u1", 1, "chat", "b");
    const rows = await store.listLedger("u1");
    expect(rows[0].reason).toBe("chat");
    expect(rows[1].amount).toBe(500);
  });
});

describe("ledger view helpers", () => {
  it("summarizes balance and total granted", () => {
    expect(
      summarizeLedger([{ amount: 1_000 }, { amount: -64 }, { amount: -128 }, { amount: 500 }]),
    ).toEqual({ remaining: 1_308, total: 1_500 });
    expect(summarizeLedger([])).toEqual({ remaining: 0, total: 0 });
  });

  it("labels reasons and formats UTC timestamps", () => {
    expect(labelForReason("polar_order:early")).toBe("Polar purchase");
    expect(labelForReason("polar_subscription:pro")).toBe("Subscription credits");
    expect(labelForReason("chat")).toBe("Streaming chat");
    expect(labelForReason("chat:byok")).toBe("Streaming chat · BYOK");
    expect(labelForReason("manual")).toBe("manual");
    expect(formatLedgerWhen("2026-12-23T09:05:00.000Z")).toBe("2026-12-23 09:05 UTC");
    expect(formatLedgerWhen(null)).toBe("—");
  });

  it("maps ledger rows for the dashboard table", () => {
    expect(
      toLedgerView([
        {
          amount: 1_000,
          reason: "polar_order:starter",
          ref: "polar:order:1",
          created_at: "2026-12-23T09:05:00.000Z",
        },
      ]),
    ).toEqual([
      {
        label: "Polar purchase",
        detail: "polar:order:1",
        delta: 1_000,
        when: "2026-12-23 09:05 UTC",
      },
    ]);
  });
});
