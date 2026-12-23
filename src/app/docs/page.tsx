import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { EN_DOCS, KO_DOCS, REPO_BLOB_BASE, docHref } from "@/lib/docs";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Guides for ShipFast AI: getting started, Supabase, Polar.sh, credits, BYOK, MCP, email, deploy and FAQ — in English, with Korean summaries.",
  alternates: { canonical: "/docs" },
};

export default function DocsIndexPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <section className="border-b border-ink-line bg-ink">
          <div className="mx-auto max-w-8xl px-6 pb-16 pt-20 lg:px-10 lg:pb-20 lg:pt-28">
            <p className="eyebrow">Documentation</p>
            <h1 className="mt-4 font-serif text-[clamp(3rem,7vw,5.8rem)] leading-[0.9] tracking-[-0.02em] text-paper">
              Read the <em className="italic text-flare">manual</em>.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-paper-dim">
              Nine English guides and six Korean summaries for what is actually in the
              repository — what runs today, what waits for your keys, and how each
              module is wired. They are the same Markdown files as{" "}
              <code className="font-mono text-sm text-paper">docs/</code>.
            </p>
          </div>
        </section>

        <section className="bg-ink">
          <div className="mx-auto grid max-w-8xl gap-14 px-6 py-14 lg:grid-cols-12 lg:gap-10 lg:px-10 lg:py-20">
            <div className="lg:col-span-7">
              <p className="eyebrow">English · {EN_DOCS.length} guides</p>
              <ol className="mt-6 border-t border-ink-line">
                {EN_DOCS.map((doc, index) => (
                  <li key={doc.slug} className="border-b border-ink-line">
                    <Link
                      href={docHref(doc)}
                      className="group grid gap-3 py-6 sm:grid-cols-12 sm:gap-6"
                    >
                      <span className="num sm:col-span-1">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="sm:col-span-11">
                        <span className="flex items-baseline justify-between gap-4">
                          <span className="font-serif text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight tracking-[-0.01em] text-paper transition-colors group-hover:text-flare">
                            {doc.title}
                          </span>
                          <span
                            aria-hidden="true"
                            className="font-mono text-sm text-paper-muted transition-transform group-hover:translate-x-1 group-hover:text-flare"
                          >
                            →
                          </span>
                        </span>
                        <span className="mt-2 block max-w-2xl text-sm leading-relaxed text-paper-dim">
                          {doc.description}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>

            <div className="lg:col-span-5">
              <p className="eyebrow">한국어 · {KO_DOCS.length}편 요약</p>
              <ol className="mt-6 border-t border-ink-line">
                {KO_DOCS.map((doc) => (
                  <li key={doc.slug} className="border-b border-ink-line">
                    <Link href={docHref(doc)} className="group block py-5">
                      <span className="flex items-baseline justify-between gap-4">
                        <span className="text-lg font-medium tracking-tight text-paper transition-colors group-hover:text-flare">
                          {doc.title}
                        </span>
                        <span
                          aria-hidden="true"
                          className="font-mono text-sm text-paper-muted transition-transform group-hover:translate-x-1 group-hover:text-flare"
                        >
                          →
                        </span>
                      </span>
                      <span className="mt-1.5 block text-sm leading-relaxed text-paper-dim">
                        {doc.description}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/docs/ko/getting-started" className="btn-primary !px-4 !py-2.5">
                  한국어로 시작하기
                </Link>
                <a
                  href={`${REPO_BLOB_BASE}/README.ko.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost !px-4 !py-2.5"
                >
                  README.ko.md
                </a>
              </div>
              <p className="mt-5 text-xs leading-relaxed text-paper-muted">
                These Korean pages are summaries written for Korean readers, not a
                sentence-by-sentence translation. The English guides are the source of
                record.
              </p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
