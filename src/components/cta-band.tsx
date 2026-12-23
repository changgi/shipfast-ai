import Link from "next/link";
import { site } from "@/lib/site";

export function CtaBand() {
  return (
    <section className="border-b border-ink-line bg-ink-800">
      <div className="mx-auto max-w-8xl px-6 py-20 lg:px-10 lg:py-24">
        <div className="grid items-end gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <p className="eyebrow">Last word</p>
            <p className="mt-4 font-serif text-[clamp(2.8rem,6.4vw,5.6rem)] leading-[0.92] tracking-[-0.015em] text-paper">
              Stop starting <em className="italic text-flare">from zero.</em>
            </p>
          </div>
          <div className="flex flex-col gap-3 lg:col-span-4">
            <Link href="/pricing" className="btn-primary w-full">
              Get the kit — $49
            </Link>
            <a
              href={site.github}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost w-full"
            >
              Read the README
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
