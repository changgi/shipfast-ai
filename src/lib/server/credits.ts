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
 * Note: spendCredits does a read-then-insert. Two concurrent chats can both
 * pass the balance check; the P3 hardening step moves the check inside a
 * Postgres function / row lock.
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
      const balance = await this.getBalance(userId);
      if (balance < amount) return false;
      const { error } = await supabase.from("credit_ledger").insert({
        user_id: userId,
        amount: -amount,
        reason,
        ref: ref ?? null,
      });
      if (error?.code === UNIQUE_VIOLATION) return true; // charge already booked
      if (error) throw new Error(`credit_ledger insert failed: ${error.code ?? "unknown"}`);
      return true;
    },
  };
}
