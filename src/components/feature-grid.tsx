type Feature = {
  n: string;
  title: string;
  tag: string;
  description: string;
};

const FEATURES: Feature[] = [
  {
    n: "01",
    title: "Auth",
    tag: "Supabase Auth",
    description:
      "Google OAuth and magic links through Supabase Auth. Cookie sessions via @supabase/ssr, with /dashboard protected from the first commit.",
  },
  {
    n: "02",
    title: "Payments",
    tag: "Polar.sh",
    description:
      "One-time or subscription checkout through Polar.sh. As Merchant of Record it handles VAT, receipts and global tax so you do not have to.",
  },
  {
    n: "03",
    title: "Credits",
    tag: "Usage metering",
    description:
      "Every token maps to credits: a monthly allowance, a ledger, and a balance that greets users at the top of the app before they hit a limit.",
  },
  {
    n: "04",
    title: "AI Chat",
    tag: "Vercel AI SDK",
    description:
      "A streaming /api/chat route with typed request validation, graceful 503s when no key is set, and a message list that feels instant.",
  },
  {
    n: "05",
    title: "BYOK",
    tag: "AES-256-GCM vault",
    description:
      "Users bring their own OpenAI or Anthropic key. Encrypted at rest, decrypted only per request on the server, never logged and never echoed back.",
  },
  {
    n: "06",
    title: "MCP",
    tag: "Tool servers",
    description:
      "Register up to 5 public HTTP/SSE MCP servers per user. Their tools attach to chat with a 12-tool / 4-call cap and a 3-second timeout, behind an SSRF guard — and a failing server leaves chat running without tools.",
  },
  {
    n: "07",
    title: "Email",
    tag: "Resend",
    description:
      "Welcome and purchase-receipt emails through the Resend REST API — HTML and text templates built in code, escaped and masked in logs, and skipped quietly when no key is set.",
  },
  {
    n: "08",
    title: "SEO",
    tag: "Metadata · sitemap · blog",
    description:
      "Metadata, Open Graph, sitemap.ts, robots.ts and a static blog. Google can find you while you sleep, which is the only time you are not shipping.",
  },
];

export function FeatureGrid() {
  return (
    <section
      id="features"
      className="scroll-mt-16 border-b border-ink-line bg-ink"
    >
      <div className="mx-auto max-w-8xl px-6 py-20 lg:px-10 lg:py-28">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow">01 — What is in the box</p>
            <h2 className="mt-4 font-serif text-[clamp(2.6rem,5.6vw,4.8rem)] leading-[0.95] tracking-[-0.015em] text-paper">
              Eight modules.
              <br />
              One repo.
              <br />
              <em className="italic text-flare">Zero blank pages.</em>
            </h2>
          </div>
          <div className="flex items-end lg:col-span-5">
            <p className="max-w-md text-base leading-relaxed text-paper-dim">
              The ShipFast skeleton, rebuilt for products that call an LLM. Every
              module below is part of the kit — no add-ons, no &ldquo;contact us
              for pricing&rdquo;.
            </p>
          </div>
        </div>

        <div className="mt-14 grid border-t border-ink-line sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <article
              key={feature.n}
              className="group relative border-b border-ink-line p-6 transition-colors hover:bg-ink-800 sm:odd:border-r sm:odd:pr-10 sm:even:pl-10 lg:p-8"
            >
              <div className="flex items-center justify-between gap-4">
                <span className="num">{feature.n}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                  {feature.tag}
                </span>
              </div>
              <h3 className="mt-5 text-2xl font-medium tracking-tight text-paper">
                {feature.title}
              </h3>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-paper-dim">
                {feature.description}
              </p>
              <span
                aria-hidden="true"
                className="mt-6 block h-px w-8 bg-flare transition-all duration-300 group-hover:w-16"
              />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
