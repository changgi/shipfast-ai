import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main
        id="main"
        className="flex min-h-[80svh] items-center bg-ink pt-16"
      >
        <div className="mx-auto w-full max-w-8xl px-6 py-20 lg:px-10">
          <p className="eyebrow">404 — Page not found</p>
          <h1 className="mt-4 max-w-3xl font-serif text-[clamp(3.4rem,9vw,7.4rem)] leading-[0.88] tracking-[-0.02em] text-paper">
            This page <em className="italic text-flare">shipped</em> elsewhere.
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-paper-dim">
            The link is broken or the page moved. Head back to the landing, or
            check the journal.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/" className="btn-primary">
              Back to the landing
            </Link>
            <Link href="/blog" className="btn-ghost">
              Read the blog
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
