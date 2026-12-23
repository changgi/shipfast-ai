import type { CreditLedgerRow } from "./credits";

export type LedgerViewEntry = {
  label: string;
  detail: string;
  delta: number;
  when: string;
};

/** Human label for a credit_ledger.reason value. */
export function labelForReason(reason: string): string {
  if (reason.startsWith("polar_order")) return "Polar purchase";
  if (reason.startsWith("polar_subscription")) return "Subscription credits";
  if (reason === "chat:byok") return "Streaming chat · BYOK";
  if (reason === "chat") return "Streaming chat";
  return reason;
}

/** Deterministic UTC timestamp for server-rendered ledger rows. */
export function formatLedgerWhen(iso: string | undefined | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)} UTC`;
}

/** remaining = sum(all), total = sum(positive grants). */
export function summarizeLedger(rows: Pick<CreditLedgerRow, "amount">[]): {
  remaining: number;
  total: number;
} {
  let remaining = 0;
  let total = 0;
  for (const row of rows) {
    remaining += row.amount;
    if (row.amount > 0) total += row.amount;
  }
  return { remaining, total };
}

export function toLedgerView(rows: CreditLedgerRow[]): LedgerViewEntry[] {
  return rows.map((row) => ({
    label: labelForReason(row.reason),
    detail: row.ref ? row.ref : "—",
    delta: row.amount,
    when: formatLedgerWhen(row.created_at),
  }));
}
