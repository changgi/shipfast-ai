import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { KO_DOCS, REPO_BLOB_BASE, docHref } from "@/lib/docs";

export const metadata: Metadata = {
  title: "한국어 문서",
  description:
    "쉽패스트 AI(ShipFast AI) 한국어 요약 문서 — 시작하기, Supabase, Polar.sh, 크레딧, BYOK, MCP.",
  alternates: { canonical: "/docs/ko" },
};

export default function KoreanDocsIndexPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <section className="border-b border-ink-line bg-ink">
          <div className="mx-auto max-w-8xl px-6 pb-16 pt-20 lg:px-10 lg:pb-20 lg:pt-24">
            <p className="eyebrow">한국어 문서</p>
            <h1 className="mt-4 font-serif text-[clamp(2.8rem,6.5vw,5.4rem)] leading-[0.95] tracking-[-0.02em] text-paper">
              여섯 편<span className="text-flare">.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-paper-dim">
              영문 문서 전체를 번역한 것이 아니라, 한국어 독자를 위해 핵심 사실·절차·환경변수
              이름만 정확히 추린 요약입니다. 자세한 내용은 각 문서가 링크하는 영문 원문을
              보세요.
            </p>
          </div>
        </section>

        <section className="bg-ink">
          <div className="mx-auto max-w-8xl px-6 py-12 lg:px-10 lg:py-16">
            <ol className="border-t border-ink-line">
              {KO_DOCS.map((doc, index) => (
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
                        <span className="font-serif text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight text-paper transition-colors group-hover:text-flare">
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

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/docs" className="btn-ghost !px-4 !py-2.5">
                ← All docs (English)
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
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
