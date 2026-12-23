import Link from "next/link";
import { site } from "@/lib/site";
import { LogoMark } from "./logo-mark";

const COLUMNS: {
  title: string;
  links: { href: string; label: string; external?: boolean }[];
}[] = [
  {
    title: "Product",
    links: [
      { href: "/#features", label: "Features" },
      { href: "/pricing", label: "Pricing" },
      { href: "/blog", label: "Blog" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "Kit",
    links: [
      { href: "/login", label: "Log in" },
      { href: "/dashboard", label: "Dashboard" },
      { href: "/api/health", label: "Health check" },
      { href: site.github, label: "GitHub", external: true },
    ],
  },
  {
    title: "Docs",
    links: [
      { href: "/docs", label: "Documentation" },
      { href: "/docs/ko", label: "한국어 문서" },
      { href: `${site.github}/blob/main/README.ko.md`, label: "README.ko.md", external: true },
      { href: `${site.github}/blob/main/AGENTS.md`, label: "AGENTS.md", external: true },
      { href: `${site.github}/blob/main/SPEC.md`, label: "SPEC.md", external: true },
      { href: "https://docs.polar.sh", label: "Polar docs", external: true },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-ink-line bg-ink">
      <div className="mx-auto max-w-8xl px-6 py-14 lg:px-10">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <LogoMark className="h-6 w-6 text-paper" />
              <span className="font-mono text-[13px] font-medium uppercase tracking-[0.22em] text-paper">
                ShipFast<span className="text-flare">/</span>AI
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-paper-muted">
              The AI-native SaaS boilerplate. Next.js 16, Supabase, Polar.sh,
              streaming AI chat, credits, BYOK keys and MCP — already wired.
            </p>
          </div>
          {COLUMNS.map((column) => (
            <div key={column.title} className="md:col-span-2">
              <p className="eyebrow">{column.title}</p>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-paper-dim transition-colors hover:text-paper"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className="text-sm text-paper-dim transition-colors hover:text-paper"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-hidden border-t border-ink-line">
        <p
          aria-hidden="true"
          className="select-none whitespace-nowrap px-6 pt-2 font-serif text-[clamp(4rem,15vw,13rem)] leading-[0.8] tracking-[-0.03em] text-paper/[0.07] lg:px-10"
        >
          ShipFast AI
        </p>
      </div>

      <div className="border-t border-ink-line">
        <div className="mx-auto flex max-w-8xl flex-col gap-2 px-6 py-5 font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <p>© 2026 ShipFast AI. One-time licence.</p>
          <p>
            Built by{" "}
            <a
              href={`https://github.com/${site.author}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-paper-dim hover:text-paper"
            >
              {site.author}
            </a>{" "}
            · v0.1
          </p>
        </div>
      </div>
    </footer>
  );
}
