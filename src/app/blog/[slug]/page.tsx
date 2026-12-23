import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  formatPostDate,
  getPost,
  POSTS,
  type PostBlock,
} from "@/lib/posts";

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return { title: "Post not found" };

  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.description,
      url: `/blog/${post.slug}`,
      publishedTime: post.date,
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.description,
    },
  };
}

function Block({ block }: { block: PostBlock }) {
  if (block.type === "h2") {
    return (
      <h2 className="mt-14 font-serif text-[clamp(1.8rem,3.2vw,2.5rem)] leading-[1.05] tracking-[-0.01em] text-paper">
        {block.text}
      </h2>
    );
  }

  if (block.type === "quote") {
    return (
      <blockquote className="my-10 border-l-2 border-flare pl-5 font-serif text-[clamp(1.4rem,2.4vw,1.9rem)] italic leading-snug text-paper">
        {block.text}
      </blockquote>
    );
  }

  if (block.type === "ul") {
    return (
      <ul className="mt-6 space-y-3">
        {block.items.map((item) => (
          <li
            key={item}
            className="flex gap-3 text-base leading-relaxed text-paper-dim"
          >
            <span
              aria-hidden="true"
              className="mt-2.5 block h-1.5 w-1.5 shrink-0 bg-flare"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <p className="mt-5 text-[1.02rem] leading-[1.85] text-paper-dim">
      {block.text}
    </p>
  );
}

export default async function BlogPostPage({ params }: PageProps) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();

  return (
    <>
      <SiteHeader />
      <main id="main" className="pt-16">
        <article className="bg-ink">
          <header className="border-b border-ink-line">
            <div className="mx-auto max-w-3xl px-6 pb-12 pt-16 lg:pt-24">
              <Link
                href="/blog"
                className="font-mono text-[11px] uppercase tracking-[0.18em] text-paper-muted transition-colors hover:text-paper"
              >
                ← All essays
              </Link>
              <p className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em]">
                <span className="text-flare">{post.kicker}</span>
                <span className="text-paper-muted">
                  {formatPostDate(post.date)}
                </span>
                <span className="text-paper-muted">
                  {post.readingMinutes} min read
                </span>
              </p>
              <h1 className="mt-4 font-serif text-[clamp(2.6rem,6vw,4.8rem)] leading-[0.94] tracking-[-0.02em] text-paper">
                {post.title}
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-paper-dim">
                {post.description}
              </p>
            </div>
          </header>

          <div className="mx-auto max-w-3xl px-6 pb-16 pt-10 lg:pb-24">
            {post.blocks.map((block, index) => (
              <Block key={index} block={block} />
            ))}

            <div className="mt-16 border border-ink-line bg-ink-800 p-7">
              <p className="eyebrow">The kit</p>
              <p className="mt-3 font-serif text-[clamp(1.7rem,3vw,2.4rem)] leading-tight text-paper">
                Clone it, add keys,{" "}
                <em className="italic text-flare">ship it.</em>
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/pricing" className="btn-primary">
                  See pricing — from $49
                </Link>
                <Link href="/" className="btn-ghost">
                  Back to the landing
                </Link>
              </div>
            </div>
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
