/**
 * Formatting helpers shared by marketing pages and the dashboard.
 * House rule (AGENTS.md): money always carries thousands separators in the
 * currency of the plan.
 */

const DEFAULT_LOCALE = "en-US";

/** Format a money amount, e.g. formatMoney(1299) -> "$1,299". */
export function formatMoney(
  amount: number,
  currency = "USD",
  locale = DEFAULT_LOCALE,
): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError("formatMoney: amount must be a finite number");
  }

  const hasFraction = Math.abs(amount % 1) > Number.EPSILON;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(amount);
}

/** Format an integer with thousands separators, e.g. 8420 -> "8,420". */
export function formatNumber(value: number, locale = DEFAULT_LOCALE): string {
  if (!Number.isFinite(value)) {
    throw new RangeError("formatNumber: value must be a finite number");
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    value,
  );
}

/** "8,420 / 10,000 credits" — the label used on the dashboard balance card. */
export function formatCredits(
  remaining: number,
  total: number,
  locale = DEFAULT_LOCALE,
): string {
  return `${formatNumber(Math.max(0, remaining), locale)} / ${formatNumber(
    Math.max(0, total),
    locale,
  )} credits`;
}

/** Clamp a ratio to 0–100 for progress bars. */
export function percentOf(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}
