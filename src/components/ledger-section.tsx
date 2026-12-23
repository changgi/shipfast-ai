const ROWS: { area: string; scratch: string; box: string }[] = [
  {
    area: "Auth & sessions",
    scratch: "Pick libraries, wire cookies, debug redirect loops.",
    box: "Supabase Auth + @supabase/ssr, protected /dashboard.",
  },
  {
    area: "Billing & tax",
    scratch: "Checkout, webhook retries, VAT and invoice edge cases.",
    box: "Polar.sh checkout + verified webhook route.",
  },
  {
    area: "AI streaming",
    scratch: "Parse chunks, handle aborts, build the chat UI again.",
    box: "AI SDK /api/chat route + streaming chat panel.",
  },
  {
    area: "Credits & limits",
    scratch: "Design a ledger and stop runaway loops before 3 a.m.",
    box: "Credits card, ledger schema, monthly allowance.",
  },
  {
    area: "Discovery",
    scratch: "Metadata, Open Graph, sitemap, robots, a blog.",
    box: "All five, generated from the repo.",
  },
];

export function LedgerSection() {
  return (
    <section className="border-b border-ink-line bg-ink-800">
      <div className="mx-auto max-w-8xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="max-w-4xl">
          <p className="eyebrow">02 — The blank-page tax</p>
          <p className="mt-5 font-serif text-[clamp(2.2rem,4.6vw,3.9rem)] leading-[1.02] tracking-[-0.012em] text-paper">
            Three things stop an AI product from shipping:{" "}
            <em className="italic text-flare">auth, billing</em> and{" "}
            <em className="italic text-flare">metering</em>. It is the same three
            every time.
          </p>
        </div>

        <div className="mt-14 overflow-hidden border border-ink-line bg-ink">
          <div className="hidden grid-cols-12 gap-4 border-b border-ink-line px-6 py-3 md:grid">
            <span className="eyebrow col-span-3">Area</span>
            <span className="eyebrow col-span-5">
              Starting from create-next-app
            </span>
            <span className="eyebrow col-span-4 text-paper">
              Starting from ShipFast AI
            </span>
          </div>

          {ROWS.map((row, index) => (
            <div
              key={row.area}
              className={`grid grid-cols-1 gap-2 px-6 py-5 md:grid-cols-12 md:gap-4 ${
                index < ROWS.length - 1 ? "border-b border-ink-line" : ""
              }`}
            >
              <div className="md:col-span-3">
                <span className="num mr-3 md:hidden">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="font-medium text-paper">{row.area}</span>
              </div>
              <p className="text-sm leading-relaxed text-paper-muted md:col-span-5">
                {row.scratch}
              </p>
              <p className="flex gap-2 text-sm leading-relaxed text-paper-dim md:col-span-4">
                <span className="mt-0.5 block h-1.5 w-1.5 shrink-0 bg-flare" aria-hidden="true" />
                <span>{row.box}</span>
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
