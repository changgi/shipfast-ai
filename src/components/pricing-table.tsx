import { formatMoney } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { CheckoutButton } from "./checkout-button";

export function PricingTable() {
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {PLANS.map((plan) => {
        const highlighted = Boolean(plan.highlighted);
        return (
          <article
            key={plan.id}
            className={`relative flex flex-col p-7 lg:p-8 ${
              highlighted
                ? "bg-paper text-ink"
                : "panel text-paper"
            }`}
          >
            {plan.badge ? (
              <span
                className={`absolute right-5 top-0 -translate-y-1/2 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] ${
                  highlighted
                    ? "bg-flare text-ink"
                    : "border border-ink-line bg-ink text-paper-dim"
                }`}
              >
                {plan.badge}
              </span>
            ) : null}

            <div className="flex items-baseline justify-between gap-4">
              <h3 className="font-mono text-xs font-medium uppercase tracking-[0.24em]">
                {plan.name}
              </h3>
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.14em] ${
                  highlighted ? "text-ink/60" : "text-paper-muted"
                }`}
              >
                one-time
              </span>
            </div>

            <p
              className={`mt-6 font-serif text-[4.2rem] leading-none tracking-[-0.02em] ${
                highlighted ? "text-ink" : "text-paper"
              }`}
            >
              {formatMoney(plan.price, plan.currency)}
            </p>
            <p
              className={`mt-2 text-sm ${
                highlighted ? "text-ink/70" : "text-paper-dim"
              }`}
            >
              {plan.tagline}
            </p>

            <hr
              className={`my-6 border-0 border-t ${
                highlighted ? "border-ink/15" : "border-ink-line"
              }`}
            />

            <p
              className={`font-mono text-[10px] uppercase tracking-[0.16em] ${
                highlighted ? "text-ink/60" : "text-paper-muted"
              }`}
            >
              For
            </p>
            <p
              className={`mt-1.5 text-sm ${
                highlighted ? "text-ink/80" : "text-paper-dim"
              }`}
            >
              {plan.audience}
            </p>

            <ul className="mt-6 flex-1 space-y-3">
              {plan.features.map((feature) => (
                <li
                  key={feature}
                  className={`flex gap-2.5 text-sm leading-snug ${
                    highlighted ? "text-ink/85" : "text-paper-dim"
                  }`}
                >
                  <span className="mt-0.5 font-mono text-flare">→</span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8">
              <CheckoutButton
                planId={plan.id}
                label={`Get ${plan.name} — ${formatMoney(plan.price, plan.currency)}`}
                className={
                  highlighted
                    ? "inline-flex w-full items-center justify-center gap-2 bg-ink px-5 py-3 font-mono text-xs font-medium uppercase tracking-[0.16em] text-paper transition-colors hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-50"
                    : "btn-primary w-full"
                }
                errorClassName={
                  highlighted
                    ? "mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-flare"
                    : "mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-flare"
                }
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
