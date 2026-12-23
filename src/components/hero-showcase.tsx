"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Stage = {
  n: string;
  word: string;
  kicker: string;
  body: string;
  chips: string[];
};

const STAGES: Stage[] = [
  {
    n: "01",
    word: "Scaffold.",
    kicker: "The boring part, already done",
    body: "Auth, Postgres, payments, email, blog, SEO and CI arrive wired together. You open the repo and the foundation is already standing.",
    chips: ["Auth", "Supabase", "Polar", "SEO", "Blog"],
  },
  {
    n: "02",
    word: "Stream.",
    kicker: "AI is in the box, not on the roadmap",
    body: "Token streaming, monthly credits, a BYOK key vault and an MCP tool bridge ship as first-class modules — typed, documented and ready to wire.",
    chips: ["AI Chat", "Credits", "BYOK", "MCP"],
  },
  {
    n: "03",
    word: "Ship.",
    kicker: "From repo to paid customer",
    body: "Checkout, webhooks and receipts turn a working app into a business. Deploy to Vercel, flip the switch, and launch before lunch.",
    chips: ["Checkout", "Webhooks", "Resend", "Vercel"],
  },
];

/** Cube orientation at each stage: rotateX, rotateY, scale. */
const ROTATIONS = [
  { rx: -18, ry: -28, scale: 1 },
  { rx: 12, ry: 48, scale: 1.06 },
  { rx: -8, ry: 312, scale: 0.96 },
];

/** 2D overlay slots for the floating module chips around the scene. */
const CHIP_SLOTS = [
  "left-[-2%] top-[12%]",
  "right-[-5%] top-[22%]",
  "left-[0%] bottom-[22%]",
  "right-[2%] bottom-[10%]",
  "right-[20%] top-[-3%]",
];

const MODULES = [
  "Auth",
  "Payments",
  "Credits",
  "AI Chat",
  "BYOK",
  "MCP",
  "Email",
  "SEO",
];

const SNAP_IDLE_MS = 140;
/** Moving down, a third of a stage is enough to commit to the next snap. */
const SNAP_FORWARD_THRESHOLD = 0.3;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Scroll-driven 3D showcase.
 *
 * Layout: a 300svh section holds a 100svh sticky stage, so the page scroll
 * itself drives progress 0→1 (no nested scroll container, no scroll trap).
 * CSS 3D transforms rotate the cube; scroll progress swaps the three copies;
 * when scrolling idles, a small JS snap settles the page onto the nearest
 * stage (directional so a couple of wheel notches are enough to advance).
 * IntersectionObserver pauses the orbit animation while the hero is offscreen.
 */
export function HeroShowcase() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);

  const [activeStage, setActiveStage] = useState(0);
  const [inView, setInView] = useState(true);

  const targetRef = useRef(0);
  const currentRef = useRef(0);
  const stageRefNum = useRef(0);
  const rafRef = useRef(0);
  const snapTimerRef = useRef<number | null>(null);
  const lastScrollYRef = useRef(0);
  const directionRef = useRef<1 | -1>(1);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const scene = sceneRef.current;
    if (!section || !stage || !scene) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const applyTransform = (p: number) => {
      const clamped = clamp01(p);
      const segments = ROTATIONS.length - 1;
      const position = clamped * segments;
      const index = Math.min(segments - 1, Math.floor(position));
      const t = position - index;
      const a = ROTATIONS[index];
      const b = ROTATIONS[index + 1];

      const rx = a.rx + (b.rx - a.rx) * t;
      const ry = a.ry + (b.ry - a.ry) * t;
      const scale = a.scale + (b.scale - a.scale) * t;

      scene.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(
        2,
      )}deg) scale3d(${scale}, ${scale}, ${scale})`;

      const next = Math.round(clamped * (STAGES.length - 1));
      if (next !== stageRefNum.current) {
        stageRefNum.current = next;
        setActiveStage(next);
      }
    };

    const readProgress = () => {
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, section.offsetHeight - stage.offsetHeight);
      const scrolled = Math.min(Math.max(-rect.top, 0), travel);
      return scrolled / travel;
    };

    const tick = () => {
      rafRef.current = 0;
      const target = targetRef.current;
      const factor = reduceMotion ? 1 : 0.16;

      currentRef.current += (target - currentRef.current) * factor;
      if (Math.abs(target - currentRef.current) < 0.0004) {
        currentRef.current = target;
      }
      applyTransform(currentRef.current);

      if (!reduceMotion && currentRef.current !== target) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (!rafRef.current) rafRef.current = requestAnimationFrame(tick);
    };

    const settle = () => {
      snapTimerRef.current = null;

      const rect = section.getBoundingClientRect();
      const step = stage.offsetHeight;
      const sectionTop = window.scrollY + rect.top;
      const offset = window.scrollY - sectionTop;
      const travel = step * (STAGES.length - 1);

      // Only snap while the page is parked inside the hero's scroll range.
      if (offset < -4 || offset > travel + 4) return;

      const raw = Math.min(STAGES.length - 1, Math.max(0, offset / step));
      const floor = Math.floor(raw);
      const fraction = raw - floor;
      let target: number;

      if (directionRef.current > 0) {
        target =
          fraction > SNAP_FORWARD_THRESHOLD
            ? Math.min(STAGES.length - 1, floor + 1)
            : floor;
      } else {
        target = fraction < 1 - SNAP_FORWARD_THRESHOLD ? floor : floor + 1;
      }

      const desired = sectionTop + target * step;
      if (Math.abs(window.scrollY - desired) > 2) {
        window.scrollTo({
          top: desired,
          behavior: reduceMotion ? "auto" : "smooth",
        });
      }
    };

    const onScroll = () => {
      const y = window.scrollY;
      if (y !== lastScrollYRef.current) {
        directionRef.current = y > lastScrollYRef.current ? 1 : -1;
        lastScrollYRef.current = y;
      }

      const rect = section.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight) {
        targetRef.current = readProgress();
        scheduleTick();
      }

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      snapTimerRef.current = window.setTimeout(settle, SNAP_IDLE_MS);
    };

    // First paint
    lastScrollYRef.current = window.scrollY;
    targetRef.current = readProgress();
    currentRef.current = targetRef.current;
    applyTransform(currentRef.current);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { threshold: 0.2 },
    );
    observer.observe(section);

    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const goToStage = useCallback((index: number) => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    if (!section || !stage) return;

    const rect = section.getBoundingClientRect();
    const sectionTop = window.scrollY + rect.top;
    const clamped = Math.min(STAGES.length - 1, Math.max(0, index));
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    window.scrollTo({
      top: sectionTop + clamped * stage.offsetHeight,
      behavior: reduce ? "auto" : "smooth",
    });
  }, []);

  return (
    <section
      ref={sectionRef}
      id="showcase"
      aria-label="ShipFast AI in three moves"
      data-in-view={inView ? "true" : "false"}
      className="relative h-[300svh] border-b border-ink-line bg-ink"
    >
      {/* Sticky stage ------------------------------------------------ */}
      <div
        ref={stageRef}
        className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_45%,rgba(255,90,31,0.11),transparent_58%)]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-16 h-px bg-ink-line/60"
        />

        <h1 className="sr-only">
          ShipFast AI — the AI-native SaaS boilerplate: scaffold, stream, ship.
        </h1>

        <div className="relative mx-auto flex h-full w-full max-w-8xl flex-col justify-center px-6 pb-16 pt-20 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12 lg:gap-10">
            {/* Copy ---------------------------------------------------- */}
            <div className="relative z-20 lg:col-span-7">
              <div className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 bg-flare" aria-hidden="true" />
                <p className="eyebrow text-paper-dim">
                  The AI-native SaaS boilerplate — in three moves
                </p>
              </div>

              <div className="mt-5 grid lg:mt-7">
                {STAGES.map((stage, index) => {
                  const active = index === activeStage;
                  return (
                    <div
                      key={stage.n}
                      aria-hidden={!active}
                      className={`col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-out ${
                        active
                          ? "translate-y-0 opacity-100"
                          : "pointer-events-none translate-y-4 opacity-0"
                      }`}
                    >
                      <p className="eyebrow !text-flare">
                        Move {stage.n} — {stage.kicker}
                      </p>
                      <p className="mt-3 font-serif text-[clamp(3.4rem,10vw,7.4rem)] leading-[0.86] tracking-[-0.02em] text-paper">
                        {stage.word}
                      </p>
                      <p className="mt-5 max-w-lg text-base leading-relaxed text-paper-dim sm:text-lg">
                        {stage.body}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/pricing" className="btn-primary">
                  Get the kit — $49
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    goToStage(
                      activeStage < STAGES.length - 1 ? activeStage + 1 : 0,
                    )
                  }
                  className="btn-ghost"
                  aria-label={
                    activeStage < STAGES.length - 1
                      ? "Next move"
                      : "Back to the first move"
                  }
                >
                  {activeStage < STAGES.length - 1 ? "Next move" : "Replay"}
                </button>
              </div>

              <ol className="sr-only">
                {STAGES.map((stage) => (
                  <li
                    key={stage.n}
                  >{`Step ${stage.n}, ${stage.word} ${stage.body}`}</li>
                ))}
              </ol>
            </div>

            {/* 3D scene ------------------------------------------------ */}
            <div className="pointer-events-none relative z-10 mx-auto mt-1 w-full max-w-[230px] sm:col-span-5 sm:mt-0 sm:max-w-[440px]">
              <div className="scene-shell relative aspect-square w-full">
                <div ref={sceneRef} className="scene">
                  <div className="orbit" aria-hidden="true" />
                  <div className="orbit orbit-b" aria-hidden="true" />

                  <div className="cube" aria-hidden="true">
                    {/* Front: terminal */}
                    <div className="cube-face face-front">
                      <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.18em] text-paper-muted">
                        <span className="flex items-center gap-1">
                          <span className="block h-1.5 w-1.5 rounded-full bg-flare" />
                          <span className="block h-1.5 w-1.5 rounded-full bg-paper/30" />
                          <span className="block h-1.5 w-1.5 rounded-full bg-paper/30" />
                        </span>
                        <span>zsh</span>
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-[8.5px] leading-[1.65] text-paper sm:text-[10px]">
                        {`$ npx shipfast-ai init
✓ auth      ✓ polar
✓ credits   ✓ ai chat
✓ byok      ✓ mcp
→ ready in 4.2s`}
                      </pre>
                    </div>

                    {/* Right: module list */}
                    <div className="cube-face face-right">
                      <span className="eyebrow !text-[8px]">In the box</span>
                      <ul className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[8px] uppercase tracking-[0.1em] text-paper-dim sm:text-[9px]">
                        {MODULES.map((module) => (
                          <li
                            key={module}
                            className="flex items-center gap-1.5"
                          >
                            <span className="block h-1 w-1 bg-flare" />
                            {module}
                          </li>
                        ))}
                      </ul>
                      <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-paper-muted">
                        v0.1 · 2026
                      </span>
                    </div>

                    {/* Left: ledger */}
                    <div className="cube-face face-left">
                      <span className="eyebrow !text-[8px]">Ledger</span>
                      <p className="font-serif text-[2.6rem] leading-none text-paper">
                        8
                        <span className="text-lg text-paper-muted"> / 1</span>
                      </p>
                      <div className="space-y-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-paper-dim sm:text-[8.5px]">
                        <p>08 modules</p>
                        <p>01 repo</p>
                        <p>00 blank pages</p>
                      </div>
                      <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-flare">
                        ship / fast
                      </span>
                    </div>

                    {/* Top: wordmark */}
                    <div className="cube-face face-top">
                      <span className="eyebrow !text-[8px]">The kit</span>
                      <p className="font-serif text-[1.9rem] leading-none text-paper">
                        ShipFast
                      </p>
                      <p className="font-mono text-[9px] uppercase tracking-[0.32em] text-flare">
                        AI
                      </p>
                    </div>

                    {/* Back: closing line */}
                    <div className="cube-face face-back">
                      <span className="eyebrow !text-[8px]">Move 03</span>
                      <p className="font-serif text-[1.8rem] leading-[0.95] text-paper">
                        Ship before
                        <br />
                        <em className="italic text-flare">lunch.</em>
                      </p>
                      <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-paper-muted">
                        one repo · one weekend
                      </span>
                    </div>

                    {/* Bottom */}
                    <div className="cube-face face-bottom">
                      <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-paper-muted">
                        ShipFast AI — 2026
                      </span>
                    </div>
                  </div>
                </div>

                {/* Floor glow */}
                <div
                  aria-hidden="true"
                  className="absolute bottom-[2%] left-1/2 h-4 w-[62%] -translate-x-1/2 rounded-full bg-flare/25 blur-2xl"
                />

                {/* Floating module chips (2D overlay) */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 hidden sm:block"
                >
                  {STAGES[activeStage].chips.map((chip, index) => (
                    <span
                      key={`${activeStage}-${chip}`}
                      className={`chip absolute ${
                        CHIP_SLOTS[index % CHIP_SLOTS.length]
                      }`}
                      style={{ animationDelay: `${index * 70}ms` }}
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom bar: scroll hint + step controls ------------------------ */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30">
          <div className="mx-auto flex max-w-8xl items-end justify-between gap-4 px-6 pb-4 lg:px-10">
            <div className="hidden items-center gap-3 sm:flex">
              <span className="eyebrow">Scroll</span>
              <span className="relative block h-px w-16 overflow-hidden bg-ink-line">
                <span className="absolute inset-y-0 left-0 w-1/2 animate-[scroll-hint_2.2s_ease-in-out_infinite] bg-flare" />
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-1 border border-ink-line bg-ink/85 p-1 backdrop-blur">
              {STAGES.map((stage, index) => (
                <button
                  key={stage.n}
                  type="button"
                  onClick={() => goToStage(index)}
                  aria-label={`Go to step ${index + 1}: ${stage.word.replace(
                    ".",
                    "",
                  )}`}
                  aria-pressed={index === activeStage}
                  className={`flex items-center gap-2 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] transition-colors ${
                    index === activeStage
                      ? "bg-paper text-ink"
                      : "text-paper-muted hover:text-paper"
                  }`}
                >
                  <span>{stage.n}</span>
                  <span className="hidden sm:inline">
                    {stage.word.replace(".", "")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
