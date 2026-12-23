"use client";

import Link from "next/link";
import { useState } from "react";
import { NAV_LINKS } from "@/lib/site";
import { LogoMark } from "./logo-mark";

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-ink-line/80 bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-8xl items-center justify-between gap-4 px-6 lg:px-10">
        <Link
          href="/"
          className="group flex items-center gap-2.5"
          aria-label="ShipFast AI — home"
          onClick={() => setOpen(false)}
        >
          <LogoMark className="h-6 w-6 text-paper transition-transform duration-300 group-hover:rotate-[24deg]" />
          <span className="font-mono text-[13px] font-medium uppercase tracking-[0.22em] text-paper">
            ShipFast<span className="text-flare">/</span>AI
          </span>
        </Link>

        <nav
          className="hidden items-center gap-8 md:flex"
          aria-label="Primary"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="font-mono text-[11px] uppercase tracking-[0.18em] text-paper-dim transition-colors hover:text-paper"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-4 md:flex">
          <Link
            href="/login"
            className="font-mono text-[11px] uppercase tracking-[0.18em] text-paper-dim transition-colors hover:text-paper"
          >
            Log in
          </Link>
          <Link href="/pricing" className="btn-primary !px-4 !py-2">
            Get the kit
          </Link>
        </div>

        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center border border-ink-line text-paper md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          <span className="relative block h-3 w-5" aria-hidden="true">
            <span
              className={`absolute left-0 top-0 h-px w-5 bg-current transition-transform ${
                open ? "translate-y-[5.5px] rotate-45" : ""
              }`}
            />
            <span
              className={`absolute bottom-0 left-0 h-px w-5 bg-current transition-transform ${
                open ? "-translate-y-[5.5px] -rotate-45" : ""
              }`}
            />
          </span>
        </button>
      </div>

      {open ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          className="border-t border-ink-line bg-ink px-6 py-5 md:hidden"
        >
          <ul className="flex flex-col gap-4">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="font-mono text-xs uppercase tracking-[0.18em] text-paper-dim hover:text-paper"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="font-mono text-xs uppercase tracking-[0.18em] text-paper-dim hover:text-paper"
              >
                Log in
              </Link>
            </li>
            <li className="pt-1">
              <Link
                href="/pricing"
                onClick={() => setOpen(false)}
                className="btn-primary w-full"
              >
                Get the kit
              </Link>
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
