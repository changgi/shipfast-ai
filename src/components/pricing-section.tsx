import { PricingTable } from "./pricing-table";

export function PricingSection({
  id = "pricing",
  eyebrow = "03 — Pricing",
}: {
  id?: string;
  eyebrow?: string;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-16 border-b border-ink-line bg-ink"
    >
      <div className="mx-auto max-w-8xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="mt-4 font-serif text-[clamp(2.6rem,5.6vw,4.8rem)] leading-[0.95] tracking-[-0.015em] text-paper">
              Pay once.
              <br />
              <em className="italic text-flare">Ship for years.</em>
            </h2>
          </div>
          <div className="flex items-end lg:col-span-5">
            <p className="max-w-md text-base leading-relaxed text-paper-dim">
              No subscription, no seat maths, no &ldquo;talk to sales&rdquo;.
              Pick the licence that fits the work you are shipping. Every plan
              gets the same source code and the same lifetime v1 updates.
            </p>
          </div>
        </div>

        <div className="mt-14">
          <PricingTable />
        </div>

        <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-2 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted">
          <li>One-time payment</li>
          <li>Lifetime v1 updates</li>
          <li>14-day refund before you clone</li>
          <li>VAT &amp; invoices handled by Polar.sh</li>
        </ul>
      </div>
    </section>
  );
}
