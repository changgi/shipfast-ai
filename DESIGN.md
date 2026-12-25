# ShipFast AI — Design Rules (DESIGN.md)

> Every screen's colour, type, spacing and components come from the tokens below.
> Source of truth: `tailwind.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`.
> Last updated: 2026-12-25

## Color (색)

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#0b0b0d` | page background; text on flare |
| `ink-800` | `#111114` | panels and alternating bands (`.panel`) |
| `ink-700` / `ink-600` | `#17171b` / `#1f1f25` | raised surfaces |
| `ink-line` | `#2a2a31` | every border (`.rule`, `.panel`, section dividers) |
| `paper` | `#f2efe6` | primary text |
| `paper-dim` | `#c4c0b4` | secondary body text |
| `paper-muted` | `#8e8a80` | eyebrows and meta text |
| `flare` | `#ff5a1f` | the single accent: CTA, numbers, focus ring |
| `flare-soft` | `#ff7a47` | hover state of flare buttons |

- Dark theme only (`color-scheme: dark`). One accent per page — add a token before adding a colour.
- Text selection is flare on ink. The hard shadow `shadow-stamp` is `6px 6px 0 0 rgba(255,90,31,0.9)`.
- A subtle SVG paper grain sits over the page at 4.5% opacity (`body::after`, `pointer-events: none`).

## Font (글꼴)

- **Sans** — Inter (`--font-inter`), fallback Pretendard, system-ui; body copy.
- **Serif** — Instrument Serif (`--font-instrument-serif`), italic for emphasis in display headings.
- **Mono** — JetBrains Mono (`--font-jetbrains-mono`); `.eyebrow` (11px, uppercase, tracking 0.22em), labels, code.
- Loaded with `next/font/google` and `display: swap` in `src/app/layout.tsx`.
- Display headings use `clamp()` sizes (for example `clamp(2.6rem, 5.6vw, 4.8rem)`) with
  tight leading (0.92–0.95) and slightly negative tracking.

## Spacing (간격)

- Tailwind 4px scale (`1` = 4px, `4` = 16px); layout padding uses the scale, not arbitrary pixels.
- Page container: `mx-auto max-w-8xl px-6 lg:px-10` (`max-w-8xl` = 88rem).
- Section rhythm: `py-20 lg:py-28` (CTA band `py-20 lg:py-24`); sections split with
  `border-b border-ink-line`; grids use `gap-8` / `gap-10`.
- Anchored sections under the sticky header use `scroll-mt-16`.

## Component (컴포넌트)

- `.btn-primary` — flare background, ink text, `px-5 py-3`, mono 12px uppercase, tracking 0.16em;
  hover `flare-soft`; disabled at 50% opacity with no pointer.
- `.btn-ghost` — 1px `paper/25` border; hover fills paper with ink text.
- `.panel` — 1px `ink-line` border on `ink-800`. `.rule` — 1px full-width line.
  `.num` — mono 11px flare.
- Buttons are square-cornered (no radius). State changes are colour only, never size.
- Pricing: three plan cards — EARLY $49, STARTER $99 (highlighted), PRO $199 — and prices are
  always formatted with thousands separators (`formatMoney` in `src/lib/format.ts`).
- Errors and async state: inline `role="status"` / `aria-live="polite"` text, never `alert()`.

## Accessibility (접근성)

Measured contrast (WCAG 2.1; `ink` #0b0b0d background unless noted):

| Pair | Ratio | Verdict |
| --- | --- | --- |
| paper on ink | 17.10:1 | AAA |
| paper-dim on ink | 10.81:1 | AAA |
| paper-muted on ink (5.47:1 on ink-800) | 5.71:1 | AA |
| ink on flare (primary button) | 6.31:1 | AA |

- `:focus-visible` is a 2px flare outline with 3px offset, applied globally.
- The skip link "Skip to content" is the first focusable element; one `<main id="main">` per page.
- The 3D hero is `aria-hidden` decoration with an `sr-only` heading and ordered list as the text
  alternative; its animation pauses under `prefers-reduced-motion: reduce`.
- Chat, BYOK and ledger status use `aria-live="polite"`; every input has a label (`sr-only` when visual).
- Mobile-first: 390px width is checked (single-column grid, no horizontal scroll).
