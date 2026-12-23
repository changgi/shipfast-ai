import type { FaqItem } from "@/lib/faq";

export function FaqSection({
  items,
  id = "faq",
  eyebrow = "Questions, answered",
}: {
  items: readonly FaqItem[];
  id?: string;
  eyebrow?: string;
}) {
  return (
    <section id={id} className="scroll-mt-16 border-b border-ink-line bg-ink">
      <div className="mx-auto max-w-8xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="mt-4 font-serif text-[clamp(2.4rem,4.4vw,3.6rem)] leading-[0.98] tracking-[-0.012em] text-paper">
              Before you <em className="italic text-flare">checkout</em>.
            </h2>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-paper-muted">
              Still unsure? The whole kit is one repo — read the source before
              you buy, not after.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="border-t border-ink-line">
              {items.map((item) => (
                <details
                  key={item.question}
                  className="group border-b border-ink-line"
                >
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-base font-medium text-paper transition-colors hover:text-flare [&::-webkit-details-marker]:hidden">
                    <span>{item.question}</span>
                    <span
                      aria-hidden="true"
                      className="relative mt-1 block h-3 w-3 shrink-0 transition-transform group-open:rotate-45"
                    >
                      <span className="absolute left-0 top-1/2 block h-px w-3 -translate-y-1/2 bg-current" />
                      <span className="absolute left-1/2 top-0 block h-3 w-px -translate-x-1/2 bg-current" />
                    </span>
                  </summary>
                  <p className="max-w-2xl pb-6 text-sm leading-relaxed text-paper-dim">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
