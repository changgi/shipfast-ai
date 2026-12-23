import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createMemoryCreditStore,
  createSupabaseCreditStore,
  evaluateCreditGate,
  monthlyCreditCap,
  monthlyPeriodStart,
  nextMonthlyReset,
} from "./credits";
import { createFakeSupabase } from "./test-fakes";

describe("spendCredits via Postgres RPC (Supabase store)", () => {
  it("calls spend_credits with snake_case params and returns its boolean", async () => {
    const fake = createFakeSupabase();
    fake.setRpcHandler(() => ({ data: true, error: null }));
    const store = createSupabaseCreditStore(fake.client);

    await expect(store.spendCredits("u1", 3, "chat", "chat:1")).resolves.toBe(true);
    expect(fake.rpcCalls).toEqual([
      {
        fn: "spend_credits",
        params: { p_user_id: "u1", p_amount: 3, p_reason: "chat", p_ref: "chat:1" },
      },
    ]);
    expect(fake.tables.credit_ledger).toHaveLength(0);
  });

  it("returns false when the RPC reports an insufficient balance", async () => {
    const fake = createFakeSupabase();
    fake.setRpcHandler(() => ({ data: false, error: null }));
    const store = createSupabaseCreditStore(fake.client);

    await expect(store.spendCredits("u1", 50, "chat", "chat:2")).resolves.toBe(false);
  });

  it("passes a null ref through and validates the amount first", async () => {
    const fake = createFakeSupabase();
    fake.setRpcHandler(() => ({ data: true, error: null }));
    const store = createSupabaseCreditStore(fake.client);

    await expect(store.spendCredits("u1", 1, "chat")).resolves.toBe(true);
    expect(fake.rpcCalls[0].params.p_ref).toBeNull();
    await expect(store.spendCredits("u1", 0, "chat")).rejects.toThrow(RangeError);
    expect(fake.rpcCalls).toHaveLength(1);
  });

  it("throws on unexpected RPC errors", async () => {
    const fake = createFakeSupabase();
    fake.setRpcHandler(() => ({
      data: null,
      error: { code: "42501", message: "permission denied for function spend_credits" },
    }));
    const store = createSupabaseCreditStore(fake.client);

    await expect(store.spendCredits("u1", 1, "chat", "c")).rejects.toThrow(/spend_credits rpc failed/);
  });

  it("falls back to read-then-insert when migration 0002 is not applied", async () => {
    const fake = createFakeSupabase({
      credit_ledger: [{ user_id: "u1", amount: 10, reason: "seed", ref: "seed" }],
    });
    // Default RPC behavior: PGRST202 "Could not find the function".
    const store = createSupabaseCreditStore(fake.client);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(store.spendCredits("u1", 4, "chat", "chat:fallback")).resolves.toBe(true);
    expect(fake.tables.credit_ledger.some((row) => row.ref === "chat:fallback" && row.amount === -4)).toBe(
      true,
    );

    await expect(store.spendCredits("u1", 100, "chat", "chat:too-big")).resolves.toBe(false);
    warn.mockRestore();
  });

  it("getSpentSince sums negative ledger rows since the given date", async () => {
    const fake = createFakeSupabase({
      credit_ledger: [
        { user_id: "u1", amount: -5, reason: "chat", created_at: "2026-12-02T00:00:00.000Z" },
        { user_id: "u1", amount: -7, reason: "chat", created_at: "2026-12-10T00:00:00.000Z" },
        { user_id: "u1", amount: 500, reason: "polar_order:early", created_at: "2026-12-11T00:00:00.000Z" },
        { user_id: "u1", amount: -99, reason: "chat", created_at: "2026-11-30T00:00:00.000Z" },
        { user_id: "u2", amount: -50, reason: "chat", created_at: "2026-12-10T00:00:00.000Z" },
      ],
    });
    const store = createSupabaseCreditStore(fake.client);

    await expect(store.getSpentSince("u1", new Date("2026-12-01T00:00:00.000Z"))).resolves.toBe(12);
  });
});

describe("monthly cap helpers", () => {
  it("memory store tracks spending since a date", async () => {
    const store = createMemoryCreditStore([
      { user_id: "u1", amount: -4, reason: "chat", created_at: "2026-12-05T00:00:00.000Z" },
      { user_id: "u1", amount: -6, reason: "chat", created_at: "2026-11-05T00:00:00.000Z" },
      { user_id: "u1", amount: 100, reason: "seed", created_at: "2026-12-01T00:00:00.000Z" },
    ]);
    await expect(store.getSpentSince("u1", new Date("2026-12-01T00:00:00.000Z"))).resolves.toBe(4);
  });

  it("reads MONTHLY_CREDIT_CAP with 0 meaning unlimited", () => {
    expect(monthlyCreditCap({})).toBe(0);
    expect(monthlyCreditCap({ MONTHLY_CREDIT_CAP: "" })).toBe(0);
    expect(monthlyCreditCap({ MONTHLY_CREDIT_CAP: "0" })).toBe(0);
    expect(monthlyCreditCap({ MONTHLY_CREDIT_CAP: "-10" })).toBe(0);
    expect(monthlyCreditCap({ MONTHLY_CREDIT_CAP: "abc" })).toBe(0);
    expect(monthlyCreditCap({ MONTHLY_CREDIT_CAP: "2500" })).toBe(2_500);
  });

  it("computes the UTC month window", () => {
    expect(monthlyPeriodStart(new Date("2026-12-23T15:00:00.000Z")).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
    expect(nextMonthlyReset(new Date("2026-12-23T15:00:00.000Z")).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("allows chat when balance and monthly cap are fine", () => {
    const gate = evaluateCreditGate({ balance: 100, monthlySpent: 40, monthlyCap: 50 });
    expect(gate).toEqual({
      ok: true,
      balance: 100,
      monthlyCap: 50,
      monthlySpent: 40,
      monthlyRemaining: 10,
    });
  });

  it("rejects with insufficient_credits and includes the remaining balance", () => {
    const gate = evaluateCreditGate({ balance: 0, monthlySpent: 0, monthlyCap: 0 });
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.code).toBe("insufficient_credits");
      expect(gate.balance).toBe(0);
      expect(gate.monthlyRemaining).toBe(0);
    }
  });

  it("rejects with monthly_cap_reached once the cap is spent (even with balance left)", () => {
    const gate = evaluateCreditGate({ balance: 900, monthlySpent: 50, monthlyCap: 50 });
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.code).toBe("monthly_cap_reached");
      expect(gate.balance).toBe(900);
      expect(gate.monthlyCap).toBe(50);
      expect(gate.monthlySpent).toBe(50);
      expect(gate.monthlyRemaining).toBe(0);
    }
  });

  it("treats cap 0 as unlimited", () => {
    const gate = evaluateCreditGate({ balance: 10, monthlySpent: 999_999, monthlyCap: 0 });
    expect(gate.ok).toBe(true);
    if (gate.ok) expect(gate.monthlyRemaining).toBeNull();
  });
});

describe("supabase/migrations/0002_credits_rpc.sql", () => {
  const sql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0002_credits_rpc.sql"),
    "utf8",
  );

  function functionBlock(name: string): string {
    const start = sql.search(new RegExp(`create or replace function public\\.${name}\\s*\\(`, "i"));
    expect(start, `function ${name}`).toBeGreaterThan(-1);
    return sql.slice(start, sql.indexOf("$$;", start) + 3);
  }

  it("defines spend_credits returning boolean as security definer with pinned search_path", () => {
    const block = functionBlock("spend_credits");
    expect(block).toMatch(/returns boolean/i);
    expect(block).toMatch(/security definer/i);
    expect(block).toMatch(/set search_path = public, pg_temp/i);
    expect(block).toMatch(/pg_advisory_xact_lock/i);
    expect(block).toMatch(/if v_balance < p_amount then\s+return false/i);
    expect(block).toMatch(/insert into public\.credit_ledger/i);
    expect(block).toMatch(/exception when unique_violation then\s+return true/i);
    expect(block).toMatch(/p_amount <= 0/i);
  });

  it("locks spend_credits and monthly_reset down to service_role only", () => {
    expect(sql).toMatch(
      /revoke all on function public\.spend_credits\(uuid, integer, text, text\) from public;/i,
    );
    expect(sql).toMatch(
      /revoke all on function public\.spend_credits\(uuid, integer, text, text\) from anon;/i,
    );
    expect(sql).toMatch(
      /revoke all on function public\.spend_credits\(uuid, integer, text, text\) from authenticated;/i,
    );
    expect(sql).toMatch(
      /grant execute on function public\.spend_credits\(uuid, integer, text, text\) to service_role;/i,
    );
    expect(sql).toMatch(/grant execute on function public\.monthly_reset\(text\) to service_role;/i);
    expect(sql).toMatch(/revoke all on function public\.monthly_reset\(text\) from authenticated;/i);
  });

  it("monthly_reset grants active subscribers their plan allowance idempotently", () => {
    const block = functionBlock("monthly_reset");
    expect(block).toMatch(/returns integer/i);
    expect(block).toMatch(/security definer/i);
    expect(block).toMatch(/set search_path = public, pg_temp/i);
    expect(block).toMatch(/where s\.status = 'active'/i);
    expect(block).toMatch(/plan_monthly_credits/i);
    expect(block).toMatch(/'monthly:' \|\| v_period \|\| ':' \|\| v_row\.user_id::text/i);
    expect(block).toMatch(/exception when unique_violation/i);
  });

  it("maps plans to monthly credits (EARLY 500 · STARTER 1,000 · PRO 2,500)", () => {
    const block = functionBlock("plan_monthly_credits");
    expect(block).toMatch(/when 'early' then 500/i);
    expect(block).toMatch(/when 'starter' then 1000/i);
    expect(block).toMatch(/when 'pro' then 2500/i);
  });

  it("documents the pg_cron schedule in a comment only", () => {
    expect(sql).toMatch(/--[\s\S]*cron\.schedule/);
    expect(sql).not.toMatch(/^[^-\n]*select cron\.schedule/m);
  });
});

describe("supabase/migrations/0003_email_welcome.sql", () => {
  const sql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0003_email_welcome.sql"),
    "utf8",
  );

  it("adds profiles.welcomed_at idempotently", () => {
    expect(sql).toMatch(/alter table public\.profiles/i);
    expect(sql).toMatch(/add column if not exists welcomed_at timestamptz/i);
  });
});
