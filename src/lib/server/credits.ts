import type { SupabaseClient } from "@supabase/supabase-js";

/* -------------------------------------------------------------------------- */
/* Token → credit conversion                                                   */
/* -------------------------------------------------------------------------- */

/** 1,000 tokens = 1 credit; any non-zero usage costs at least 1 credit. */
export const TOKENS_PER_CREDIT = 1_000;

export function tokensToCredits(tokens: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return 0;
  return Math.max(1, Math.ceil(tokens / TOKENS_PER_CREDIT));
}

export type UsageLike = {
  totalTokens?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
};

/** Compute the tokens and credits for one chat completion. */
export function chargeForUsage(usage: UsageLike | null | undefined): {
  tokens: number;
  credits: number;
} {
  if (!usage) return { tokens: 0, credits: 0 };
  const input = Math.max(0, usage.inputTokens ?? 0);
  const output = Math.max(0, usage.outputTokens ?? 0);
  const total =
    typeof usage.totalTokens === "number" && usage.totalTokens > 0
      ? usage.totalTokens
      : input + output;
  return { tokens: total, credits: tokensToCredits(total) };
}

/* -------------------------------------------------------------------------- */
/* Ledger store                                                                */
/* -------------------------------------------------------------------------- */

export type CreditLedgerRow = {
  id?: string;
  user_id?: string;
  amount: number;
  reason: string;
  ref?: string | null;
  created_at?: string;
};

export type CreditStore = {
  /** Current balance = sum(credit_ledger.amount) for the user. */
  getBalance(userId: string): Promise<number>;
  listLedger(userId: string, limit?: number): Promise<CreditLedgerRow[]>;
  /** Credits spent (sum of negative entries, as a positive number) since `since`. */
  getSpentSince(userId: string, since: Date): Promise<number>;
  /** Idempotent on (userId, ref). Returns "duplicate" when the ref exists. */
  addCredits(
    userId: string,
    amount: number,
    reason: string,
    ref?: string,
  ): Promise<"added" | "duplicate">;
  /** Returns false (and writes nothing) when the balance is below amount. */
  spendCredits(
    userId: string,
    amount: number,
    reason: string,
    ref?: string,
  ): Promise<boolean>;
};

function assertPositiveInteger(amount: number, label: string): void {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new RangeError(`${label} must be a positive integer`);
  }
}

/** In-memory ledger for unit tests and local demos. */
export function createMemoryCreditStore(
  seed: CreditLedgerRow[] = [],
): CreditStore & { entries: CreditLedgerRow[] } {
  const entries: CreditLedgerRow[] = seed.map((row) => ({ ...row }));
  const balanceOf = (userId: string) =>
    entries
      .filter((row) => row.user_id === userId)
      .reduce((sum, row) => sum + row.amount, 0);

  return {
    entries,
    async getBalance(userId) {
      return balanceOf(userId);
    },
    async getSpentSince(userId, since) {
      const cutoff = since.getTime();
      return entries
        .filter(
          (row) =>
            row.user_id === userId &&
            row.amount < 0 &&
            (row.created_at ? new Date(row.created_at).getTime() >= cutoff : true),
        )
        .reduce((sum, row) => sum + Math.abs(row.amount), 0);
    },
    async listLedger(userId, limit = 20) {
      return entries
        .filter((row) => row.user_id === userId)
        .slice(-limit)
        .reverse();
    },
    async addCredits(userId, amount, reason, ref) {
      assertPositiveInteger(amount, "amount");
      if (ref && entries.some((row) => row.user_id === userId && row.ref === ref)) {
        return "duplicate";
      }
      entries.push({ user_id: userId, amount, reason, ref: ref ?? null });
      return "added";
    },
    async spendCredits(userId, amount, reason, ref) {
      assertPositiveInteger(amount, "amount");
      if (ref && entries.some((row) => row.user_id === userId && row.ref === ref)) {
        return true; // same charge retried — already booked
      }
      if (balanceOf(userId) < amount) return false;
      entries.push({ user_id: userId, amount: -amount, reason, ref: ref ?? null });
      return true;
    },
  };
}

const UNIQUE_VIOLATION = "23505";

/**
 * Supabase-backed ledger (pass the service-role client: credit_ledger is
 * select-only for users under RLS). Balance is always sum(amount).
 *
 * spendCredits calls the atomic `spend_credits` Postgres function
 * (supabase/migrations/0002_credits_rpc.sql). When that migration has not been
 * applied yet it falls back to a non-atomic read-then-insert with a warning.
 */
export function createSupabaseCreditStore(supabase: SupabaseClient): CreditStore {
  return {
    async getBalance(userId) {
      const { data, error } = await supabase
        .from("credit_ledger")
        .select("amount")
        .eq("user_id", userId);
      if (error) throw new Error(`credit_ledger select failed: ${error.code ?? "unknown"}`);
      return ((data as { amount: number }[] | null) ?? []).reduce(
        (sum, row) => sum + row.amount,
        0,
      );
    },

    async getSpentSince(userId, since) {
      const { data, error } = await supabase
        .from("credit_ledger")
        .select("amount, created_at")
        .eq("user_id", userId)
        .lt("amount", 0)
        .gte("created_at", since.toISOString());
      if (error) throw new Error(`credit_ledger select failed: ${error.code ?? "unknown"}`);
      return ((data as { amount: number }[] | null) ?? []).reduce(
        (sum, row) => sum + Math.abs(row.amount),
        0,
      );
    },

    async listLedger(userId, limit = 10) {
      const { data, error } = await supabase
        .from("credit_ledger")
        .select("id, amount, reason, ref, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`credit_ledger select failed: ${error.code ?? "unknown"}`);
      return ((data as CreditLedgerRow[] | null) ?? []).map((row) => ({
        ...row,
        user_id: userId,
      }));
    },

    async addCredits(userId, amount, reason, ref) {
      assertPositiveInteger(amount, "amount");
      const { error } = await supabase.from("credit_ledger").insert({
        user_id: userId,
        amount,
        reason,
        ref: ref ?? null,
      });
      if (error?.code === UNIQUE_VIOLATION) return "duplicate";
      if (error) throw new Error(`credit_ledger insert failed: ${error.code ?? "unknown"}`);
      return "added";
    },

    async spendCredits(userId, amount, reason, ref) {
      assertPositiveInteger(amount, "amount");

      // Preferred path: atomic Postgres function (migration 0002_credits_rpc.sql).
      // It locks per user, re-checks the balance and inserts the debit in one
      // transaction, idempotent on (user_id, ref).
      const { data, error } = await supabase.rpc("spend_credits", {
        p_user_id: userId,
        p_amount: amount,
        p_reason: reason,
        p_ref: ref ?? null,
      });

      if (!error) return data === true;
      if (!isMissingFunction(error)) {
        throw new Error(`spend_credits rpc failed: ${error.code ?? "unknown"}`);
      }

      // Migration not applied yet: fall back to read-then-insert so an
      // un-migrated database keeps working (still non-atomic).
      console.warn(
        "[credits] spend_credits RPC is missing — apply supabase/migrations/0002_credits_rpc.sql; using non-atomic fallback.",
      );
      const balance = await this.getBalance(userId);
      if (balance < amount) return false;
      const { error: insertError } = await supabase.from("credit_ledger").insert({
        user_id: userId,
        amount: -amount,
        reason,
        ref: ref ?? null,
      });
      if (insertError?.code === UNIQUE_VIOLATION) return true; // charge already booked
      if (insertError) {
        throw new Error(`credit_ledger insert failed: ${insertError.code ?? "unknown"}`);
      }
      return true;
    },
  };
}

function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /could not find the function/i.test(error.message ?? "")
  );
}

/* -------------------------------------------------------------------------- */
/* Monthly cap                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * MONTHLY_CREDIT_CAP — maximum credits one user may spend per UTC calendar
 * month. 0 / unset means unlimited.
 */
export function monthlyCreditCap(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number.parseInt(env.MONTHLY_CREDIT_CAP ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Start of the UTC month that contains `now` (cap window). */
export function monthlyPeriodStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Start of the next UTC month (monthly_reset runs on this date). */
export function nextMonthlyReset(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export type CreditGate =
  | { ok: true; balance: number; monthlyCap: number; monthlySpent: number; monthlyRemaining: number | null }
  | {
      ok: false;
      code: "insufficient_credits" | "monthly_cap_reached";
      message: string;
      balance: number;
      monthlyCap: number;
      monthlySpent: number;
      monthlyRemaining: number;
    };

/**
 * Decide whether a chat may start. The 402 payload always carries the remaining
 * balance so the client can show it next to the "You are out of credits" copy.
 */
export function evaluateCreditGate(input: {
  balance: number;
  monthlySpent: number;
  monthlyCap: number;
}): CreditGate {
  const { balance, monthlySpent, monthlyCap } = input;
  const monthlyRemaining = monthlyCap > 0 ? Math.max(0, monthlyCap - monthlySpent) : null;

  if (balance < 1) {
    return {
      ok: false,
      code: "insufficient_credits",
      message: "You are out of credits.",
      balance,
      monthlyCap,
      monthlySpent,
      monthlyRemaining: monthlyRemaining ?? 0,
    };
  }

  if (monthlyCap > 0 && monthlySpent >= monthlyCap) {
    return {
      ok: false,
      code: "monthly_cap_reached",
      message: `You have reached this month's credit cap (${monthlyCap}).`,
      balance,
      monthlyCap,
      monthlySpent,
      monthlyRemaining: 0,
    };
  }

  return { ok: true, balance, monthlyCap, monthlySpent, monthlyRemaining };
}
