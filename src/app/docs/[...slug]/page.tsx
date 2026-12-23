import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ALL_DOCS,
  docGithubUrl,
  docHref,
  docsForLang,
  findDoc,
  getDoc,
  renderDocHtml,
} from "@/lib/docs";

type PageProps = { params: Promise<{ slug: string[] }> };

export const dynamicParams = false;

export function generateStaticParams(): { slug: string[] }[] {
  return ALL_DOCS.map((doc) => ({ slug: doc.segments }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const doc = findDoc(slug);
  if (!doc) return { title: "Document not found" };

  const languages: Record<string, string> = {};
  const en = getDoc("en", doc.slug);
  const ko = getDoc("ko", doc.slug);
  if (en) languages.en = docHref(en);
  if (ko) languages.ko = docHref(ko);

  return {
    title: doc.lang === "ko" ? `${doc.title} (한국어)` : doc.title,
    description: doc.description,
    alternates: { canonical: docHref(doc), languages },
    openGraph: {
      type: "article",
      title: `${doc.title} — ShipFast AI docs`,
      description: doc.description,
      url: docHref(doc),
    },
  };
}

export default async function DocPage({ params }: PageProps) {
  const { slug } = await params;
  const doc = findDoc(slug);
  if (!doc) notFound();

  const html = renderDocHtml(doc);
  const siblings = docsForLang(doc.lang);
  const other = doc.lang === "en" ? getDoc("ko", doc.slug) : getDoc("en", doc.slug);
  const indexHref = doc.lang === "ko" ? "/docs/ko" : "/docs";

  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <div className="bg-ink">
          <div className="mx-auto grid max-w-8xl gap-10 px-6 py-12 lg:grid-cols-12 lg:gap-12 lg:px-10 lg:py-16">
            <aside className="lg:col-span-3">
              <Link
                href={indexHref}
                className="font-mono text-[11px] uppercase tracking-[0.18em] text-paper-muted transition-colors hover:text-paper"
              >
                {doc.lang === "ko" ? "← 한국어 문서" : "← All docs"}
              </Link>

              {/* Mobile: compact links only — the full list lives below lg. */}
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm lg:hidden">
                {other ? (
                  <Link
                    href={docHref(other)}
                    className="text-paper-dim underline decoration-flare underline-offset-4 transition-colors hover:text-paper"
                  >
                    {other.lang === "ko" ? "한국어 요약 보기" : "Read in English"}
                  </Link>
                ) : null}
                <a
                  href={docGithubUrl(doc)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-paper-dim underline decoration-flare underline-offset-4 transition-colors hover:text-paper"
                >
                  GitHub ↗
                </a>
              </div>

              <div className="hidden lg:block">
                <p className="eyebrow mt-8">
                  {doc.lang === "ko" ? "한국어 문서" : "Documentation"}
                </p>
                <nav aria-label="Documentation" className="mt-3">
                  <ul className="border-l border-ink-line">
                    {siblings.map((sibling) => {
                      const active = sibling.slug === doc.slug;
                      return (
                        <li key={sibling.slug}>
                          <Link
                            href={docHref(sibling)}
                            aria-current={active ? "page" : undefined}
                            className={`-ml-px block border-l-2 py-2 pl-4 text-sm transition-colors ${
                              active
                                ? "border-flare text-paper"
                                : "border-transparent text-paper-dim hover:text-paper"
                            }`}
                          >
                            {sibling.title}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </nav>

                <div className="mt-8 space-y-2 text-sm">
                  {other ? (
                    <Link
                      href={docHref(other)}
                      className="block text-paper-dim underline decoration-flare underline-offset-4 transition-colors hover:text-paper"
                    >
                      {other.lang === "ko" ? "한국어 요약 보기" : "Read in English"}
                    </Link>
                  ) : null}
                  <a
                    href={docGithubUrl(doc)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-paper-dim underline decoration-flare underline-offset-4 transition-colors hover:text-paper"
                  >
                    View source on GitHub ↗
                  </a>
                </div>
              </div>
            </aside>

            <article
              lang={doc.lang}
              className="min-w-0 lg:col-span-9"
              aria-label={doc.title}
            >
              <p className="mb-6 font-mono text-[11px] uppercase tracking-[0.18em] text-flare">
                {doc.file}
              </p>
              {/* Rendered from our own docs/*.md by src/lib/markdown.ts (HTML-escaped). */}
              <div
                className="doc-prose"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </article>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
