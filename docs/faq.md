# FAQ — licence, refunds, updates and what you actually get

The short answers buyers ask before paying. The longer ones are in the [README](../README.md)
and the module status table there is kept honest: **Working** means code you can run
today, **Stub** means a typed contract waiting for your keys or the next milestone.

## What is ShipFast AI?

A one-time-purchase starter kit for AI SaaS: a Next.js 16 App Router repository with auth,
database (Supabase + RLS), payments (Polar.sh), credits with a ledger, streaming AI chat
(Vercel AI SDK), a BYOK key vault (AES-256-GCM), an MCP tool bridge, transactional email
(Resend), SEO, a blog and CI — already wired together.

It is a **boilerplate**, not a framework: the code is yours, there is no runtime package
to upgrade and no abstraction layer to learn. Delete what you do not need.

## Plans and prices

One-time licence, paid through Polar.sh (Merchant of Record — Polar handles VAT, invoices
and global tax). Prices and features are defined in
[`src/lib/plans.ts`](../src/lib/plans.ts).

| | EARLY | STARTER | PRO |
| --- | --- | --- | --- |
| Price | **$49** | **$99** | **$199** |
| Full source — every module in the box | ✓ | ✓ | ✓ |
| Lifetime updates | v1 | Including new AI modules | Including new AI modules |
| Personal projects | 1 developer, unlimited | Unlimited | Unlimited |
| Client projects | — | ✓ | ✓ |
| Team seats | 1 | 1 | Up to 5 |
| Reskinning / commercial client work | — | — | ✓ |
| Commercial-use docs | — | — | ✓ |
| Priority email support | — | ✓ | ✓ |
| Invoice billing on request | — | — | ✓ |
| Badge | First 100 founders | The standard kit | Teams & agencies |

Notes:

- All three tiers include the full source — the AI modules (chat, credits, BYOK, MCP)
  are not a paid add-on.
- EARLY is the early-bird price with a "First 100 founders" badge. The kit has no built-in
  seat counter; honour the limit at checkout if you resell it unchanged.

## "How finished is it?"

The repository is at **v0.6 (P6, 2026-12-24) and live at https://shipfast.archives.ai.kr** (the original `https://shipfast-ai-nine.vercel.app` still serves the same deployment). What that means in practice:

- **Verified live on the deployed demo (2026-12-24):** Supabase migrations `0001`–`0003`
  applied with RLS, trigger and RPCs checked; magic-link and Google OAuth sign-in →
  `/dashboard`; the first-sign-in welcome email delivered through Resend; `POST /api/checkout`
  → Polar checkout URL (no payment was made) and a registered Polar webhook (unsigned POST →
  401); BYOK save/mask/delete and decrypt; one streamed `/api/chat` reply with credit
  deduction.
- **Working in code and covered by tests** (run locally; none of them need a network):
  landing, pricing, blog, docs, SEO files, health check, auth flow (`/login`,
  `/auth/callback`, proxy protection), Polar webhook verification and idempotent credit
  grants, credit ledger with the atomic `spend_credits` RPC and monthly cap, `/api/chat`
  streaming with BYOK OpenAI/Anthropic resolution, `/api/keys` BYOK vault, `/api/mcp` CRUD,
  SSRF guard and MCP client, Resend welcome and receipt emails.
- **Not yet exercised against live services:** the first real paid order (webhook credit
  grant + purchase receipt email), a real external MCP server end to end, Anthropic BYOK
  with a real key, and delivery to addresses other than the Resend account owner (no
  sending domain is verified yet). The status table in the
  [README](../README.md#module-status-v06-p6--2026-12-24) marks each row.

## Do I need my own API keys?

Yes — the kit ships no keys. You connect Supabase (auth + database), Polar.sh (payments),
an OpenAI key for platform-credit chat (and optionally Anthropic for BYOK) and Resend
(email). Everything runs with none of them set (preview mode), and switches on module by
module as you add keys.

## Is payment one-time or a subscription?

The **kit** is one-time: pay once, keep the updates for v1. Your own product's pricing is
up to you — the Polar integration handles one-time products, and the webhook also
maintains subscription state for teams that sell recurring plans.

## Refund policy

- **Full refund within 14 days** if you have **not** cloned the repository (nothing was
  taken).
- Once repository access is granted, the source is delivered and **non-refundable** as
  digital goods.
- Statutory withdrawal rights in the EU and UK still apply.
- Polar.sh is the Merchant of Record and handles VAT and invoices.

## Can I use it for client work?

- **STARTER** covers unlimited personal and client projects for one developer.
- **PRO** adds a team licence for up to 5 seats, commercial client work and reskinning,
  and the commercial-use docs.
- **EARLY** is a single developer's licence for personal projects.

## What updates do I get?

- **EARLY:** lifetime updates **for v1** (bug fixes and security patches in the v1 line).
- **STARTER / PRO:** lifetime updates including **new AI modules**.
- Releases are recorded in [`CHANGELOG.md`](../CHANGELOG.md); pulling is
  `git pull` on your fork, or copy the files you want from a fresh clone — the code is
  yours to modify, so updates are manual by design.

## Which stack will I be maintaining?

Next.js 16 (App Router) · React 19 · strict TypeScript · Tailwind CSS 3 · Supabase
(Postgres + RLS + Auth) · Polar.sh · Vercel AI SDK (`ai`, `@ai-sdk/openai`,
`@ai-sdk/anthropic`) · MCP (`@modelcontextprotocol/sdk`) · Resend (REST, no SDK) · Vercel.
Tests run on Vitest; lint on ESLint 9 with `eslint-config-next` 16.

## How do I deploy it?

Import the repository into Vercel, paste the environment variables, and set the Supabase
redirect URL and Polar webhook URL. The full list and checklist are in
[deploy.md](./deploy.md).

## Where is the documentation?

- In the repo: [`docs/`](./README.md) (English, this set of guides) and
  [`docs/ko/`](./ko/README.md) (Korean summaries), plus [`README.ko.md`](../README.ko.md).
- On the web app at `/docs` once deployed.

## I found a bug. What now?

STARTER and PRO include priority email support. For anything security related (the BYOK
vault, the MCP SSRF guard, the webhook signature check), please report it privately rather
than in a public issue.

## See also

- [getting-started.md](./getting-started.md) — run it in five minutes
- [polar.md](./polar.md) — products and webhook
- [supabase.md](./supabase.md) — schema, RLS, auth
- [README](../README.md) — the honest module status table
