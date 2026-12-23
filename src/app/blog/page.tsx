import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { formatPostDate, POSTS } from "@/lib/posts";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Essays on shipping AI products: boilerplates, credits, streaming, billing and the unglamorous middle of SaaS.",
  alternates: { canonical: "/blog" },
};

export default function BlogIndexPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <section className="border-b border-ink-line bg-ink">
          <div className="mx-auto max-w-8xl px-6 pb-16 pt-20 lg:px-10 lg:pb-20 lg:pt-28">
            <p className="eyebrow">The journal</p>
            <h1 className="mt-4 font-serif text-[clamp(3rem,7vw,5.8rem)] leading-[0.9] tracking-[-0.02em] text-paper">
              Notes on <em className="italic text-flare">shipping</em>.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-paper-dim">
              Short essays about the unglamorous middle of AI products — from
              the people building ShipFast AI.
            </p>
          </div>
        </section>

        <section className="bg-ink">
          <div className="mx-auto max-w-8xl px-6 lg:px-10">
            {POSTS.map((post) => (
              <article key={post.slug} className="border-b border-ink-line">
                <Link
                  href={`/blog/${post.slug}`}
                  className="group grid gap-4 py-10 lg:grid-cols-12 lg:gap-8 lg:py-14"
                >
                  <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-paper-muted lg:col-span-3">
                    <p className="text-flare">{post.kicker}</p>
                    <p className="mt-2">{formatPostDate(post.date)}</p>
                    <p className="mt-1">{post.readingMinutes} min read</p>
                  </div>
                  <div className="lg:col-span-9">
                    <h2 className="max-w-3xl font-serif text-[clamp(2rem,4.2vw,3.4rem)] leading-[1] tracking-[-0.012em] text-paper transition-colors group-hover:text-flare">
                      {post.title}
                    </h2>
                    <p className="mt-4 max-w-2xl text-sm leading-relaxed text-paper-dim sm:text-base">
                      {post.description}
                    </p>
                    <span className="mt-6 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-paper">
                      Read the essay
                      <span
                        aria-hidden="true"
                        className="transition-transform group-hover:translate-x-1"
                      >
                        →
                      </span>
                    </span>
                  </div>
                </Link>
              </article>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
