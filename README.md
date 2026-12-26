# ShipFast AI — the AI-native SaaS boilerplate

> **ShipFast's skeleton, with the AI pipes already fitted.**  
> Next.js 16 · React 19 · TypeScript · Tailwind CSS · Supabase · Polar.sh · Vercel AI SDK · MCP · Resend

ShipFast AI is a one-time-purchase starter kit for indie developers building AI SaaS:
auth, payments, credits, streaming chat, a BYOK key vault, MCP tools, email and SEO —
all wired into one repository, so you start from a working product instead of a blank page.

- **Landing / demo:** https://shipfast.archives.ai.kr *(live since 2026-12-24, P5; custom domain since 2026-12-26 — the original `https://shipfast-ai-nine.vercel.app` still serves the same deployment)*
- **Source:** https://github.com/changgi/shipfast-ai
- **Docs:** [`docs/README.md`](./docs/README.md) — 9 guides, also served at `/docs` in the app
- **한국어:** [`README.ko.md`](./README.ko.md) · [`docs/ko/`](./docs/ko/README.md) — 한국어 요약 6편
- **Spec / roadmap:** [`SPEC.md`](./SPEC.md) · **Agent rules:** [`AGENTS.md`](./AGENTS.md)
- **Principles:** [`docs/PRODUCT.md`](./docs/PRODUCT.md) · [`DESIGN.md`](./DESIGN.md) · [`docs/SECURITY.md`](./docs/SECURITY.md) · **verify:** [`.claude/skills/verify/SKILL.md`](./.claude/skills/verify/SKILL.md)

---

## Documentation

| Guide | What it covers |
| --- | --- |
| [Getting started](./docs/getting-started.md) | 5-minute setup, what works without keys, connect the services in order |
| [Supabase](./docs/supabase.md) | Migrations `0001`–`0003`, Auth (Google + magic link), RLS, `src/proxy.ts` |
| [Polar.sh](./docs/polar.md) | Products, env vars, webhook events, credit mapping, sandbox testing |
| [Credits](./docs/credits.md) | Token → credit, ledger, `spend_credits` RPC, monthly cap, `monthly_reset` |
| [BYOK](./docs/byok.md) | AES-256-GCM vault, `/api/keys`, key rotation, policies |
| [MCP](./docs/mcp.md) | Server registration, SSRF guard, tool/call limits, failure behaviour |
| [Email](./docs/email.md) | Resend welcome + purchase receipt setup |
| [Deploy](./docs/deploy.md) | Vercel, environment variables, domain, redirect URLs |
| [FAQ](./docs/faq.md) | Licence, refunds, updates, buyer questions |

The same Markdown is rendered as static pages at `/docs` (`/docs/<slug>`) and
`/docs/ko` (`/docs/ko/<slug>`) with a dependency-free renderer (`src/lib/markdown.ts`,
`src/lib/docs.ts`). Korean summaries: [`docs/ko/README.md`](./docs/ko/README.md).
`npm run check:links` verifies every relative link and heading anchor in this README,
`README.ko.md` and `docs/`.

---

## 5-minute setup

### 1. Clone and install

```bash
git clone https://github.com/changgi/shipfast-ai.git
cd shipfast-ai
npm install
cp .env.example .env.local
```

Requires **Node 22+** and npm.

### 2. Run it

```bash
npm run dev
# → http://localhost:3000
```

Every page renders without any keys: `/dashboard` shows a clearly-labelled preview,
`/api/chat` and `/api/checkout` answer with typed `503` messages telling you what is missing.

### 3. Supabase (auth + database)

1. Create a project at [supabase.com](https://supabase.com) → **Project Settings → API**.
2. Put `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY` into `.env.local`.
3. Apply the migrations **in order** — `supabase/migrations/0001_init.sql`, `0002_credits_rpc.sql`,
   `0003_email_welcome.sql` — in the SQL editor (or `supabase db push`). They create every
   table, enable RLS with owner policies and the `on_auth_user_created` trigger, add the
   atomic `spend_credits` / `monthly_reset` functions (service-role only) and
   `profiles.welcomed_at` for the one-time welcome email. Optionally schedule
   `select public.monthly_reset();` on the 1st of each month (pg_cron snippet is in the SQL
   comments).
4. **Authentication → URL Configuration** → add:
   - Site URL: `http://localhost:3000` (later your Vercel URL)
   - Redirect URL: `http://localhost:3000/auth/callback`
5. **Authentication → Providers** → enable **Google** (paste Google OAuth client id/secret)
   and keep **Email → Magic link** on.

Now `/login` signs in with Google or a magic link, and `/dashboard` redirects
anonymous visitors to `/login`.

### 4. Polar.sh (payments)

1. Create three one-time products in [Polar.sh](https://polar.sh): `EARLY $49`,
   `STARTER $99`, `PRO $199` and copy their product ids into
   `POLAR_PRODUCT_ID_EARLY`, `POLAR_PRODUCT_ID_STARTER`, `POLAR_PRODUCT_ID_PRO`.
2. Create an organization access token → `POLAR_ACCESS_TOKEN`.
3. Add a webhook endpoint `https://<your-domain>/api/webhook/polar` with a secret →
   `POLAR_WEBHOOK_SECRET`. Subscribe to `order.paid` and `subscription.*`.

`/api/checkout` then returns a real Polar checkout URL, and `/api/webhook/polar`
verifies every delivery with Standard-Webhooks HMAC-SHA256.

### 5. AI chat (OpenAI / Anthropic BYOK / MCP)

Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`, default `gpt-4o-mini`) for
platform-credits mode. `/api/chat` resolves the model key in this order: **BYOK OpenAI →
BYOK Anthropic → platform `OPENAI_API_KEY`** (an optional `provider` field in the request
body is tried first). Without any key it returns a typed `503`.

Saved MCP servers (Streamable HTTP / SSE) are attached to `streamText` as tools with a
timeout and a per-request call cap; a failing server simply leaves chat tool-less.
Set `MONTHLY_CREDIT_CAP` (default `0` = unlimited) to cap credits spent per UTC month —
`/api/chat` answers `402` with `{ balance, remaining, monthlyCap, monthlySpent,
monthlyRemaining }`. Email (Resend) setup lives in [`docs/email.md`](./docs/email.md).

### 6. Deploy to Vercel

1. Push the repo to GitHub (already done) → **Vercel → Add New Project → Import**.
2. Paste the environment variables from `.env.example` into Vercel.
3. Set `NEXT_PUBLIC_APP_URL` to the production URL and add
   `https://<your-domain>/auth/callback` to Supabase redirect URLs.

No extra build settings are needed — Vercel detects Next.js automatically.

---

## Module status (v0.6, P6 — 2026-12-24)

We keep this table honest: **Working** = real code you can exercise today,
**Stub** = typed contract with a wired UI, waiting for the next milestone / your keys.

| Module | Status | What works today | What is stubbed / needs keys |
| --- | --- | --- | --- |
| Landing `/` | **Working** | Dark editorial landing, scroll-driven CSS 3D hero (3 stages, snap, rotation), features, pricing, FAQ, footer, mobile nav | — |
| SEO | **Working** | Metadata + Open Graph, `sitemap.ts`, `robots.ts`, canonical URLs, per-post metadata | OG image card is generated by Next defaults |
| Blog `/blog` | **Working** | Static post "Why AI SaaS needs a boilerplate" rendered from typed blocks, index page, SSG | No MDX pipeline yet (posts live in `src/lib/posts.ts`) |
| Docs `/docs` | **Working** | `docs/*.md` (9 English guides) and `docs/ko/*.md` (6 Korean summaries) rendered as static pages: `/docs`, `/docs/<slug>`, `/docs/ko`, `/docs/ko/<slug>`; dependency-free Markdown renderer (`src/lib/markdown.ts`) and registry (`src/lib/docs.ts`); linked from the header, footer and sitemap | Add a new doc to the registry in `src/lib/docs.ts`; relative links are checked by `npm run check:links` and `docs.test.ts` |
| Login `/login` | **Live (Google + magic link)** | Google OAuth + magic link (`signInWithOAuth` / `signInWithOtp`), `?next=` return path, `/auth/callback` exchanges `code` or `token_hash`, sends the welcome email once, redirects to `/dashboard` with typed error codes; `src/proxy.ts` (Next 16 proxy, formerly middleware) refreshes the cookie and protects `/dashboard` + `/api/chat` + `/api/keys` + `/api/mcp` (pass-through when env is unset). **Verified live 2026-12-24:** magic link to `warpies@gmail.com` → `/auth/callback` → `/dashboard` session, survives reload; **Google OAuth** `Continue with Google` → Google consent → `/auth/callback` → `/dashboard` (Google identity linked to the same user, `auth.identities` = `email,google`); anonymous `/dashboard` → 307 `/login?next=%2Fdashboard`, anonymous `/api/keys` + `/api/chat` → 401 | — (Google OAuth client "ShipFast AI" in GCP project `ai100-512712`, redirect URI `https://oxmahiukcsptjjrufuaz.supabase.co/auth/v1/callback`, provider enabled in Supabase Auth) |
| Dashboard `/dashboard` | **Live** | Login-protected: session email, live credit balance, total granted, monthly cap usage, last 10 ledger rows, **BYOK card** (save/rotate OpenAI & Anthropic keys, masked `last4`, delete), **MCP card** (add/list/delete servers). Preview mode with sample data when Supabase is unset | — |
| Credits + ledger | **Live** | `src/lib/server/credits.ts`: `getBalance`/`listLedger`/`getSpentSince`/`addCredits`/`spendCredits` over `credit_ledger` (balance = sum), 1,000 tokens = 1 credit (minimum 1), idempotent per `ref`; Supabase store calls the atomic `spend_credits` Postgres RPC (`0002_credits_rpc.sql`: advisory lock per user, balance check + insert in one transaction, service-role only) and falls back to read-then-insert only if the migration is missing; `monthly_reset()` grants active subscribers their plan allowance on the 1st; `MONTHLY_CREDIT_CAP` env caps spending per UTC month (0 = unlimited); memory store for tests. **Verified live 2026-12-24:** a chat turn wrote the `-1` ledger row through `spend_credits` (balance 10 → 9) | `monthly_reset()` needs a pg_cron / cron trigger; credits come from a paid order (or a manual grant) |
| AI chat `/api/chat` | **Live (platform credits)** | Zod-validated POST; session required (401), credit + monthly-cap gate (402 `insufficient_credits` / `monthly_cap_reached` with remaining `balance`), `streamText` streaming, `onEnd` books `ceil(tokens/1,000)` credits and saves chat + both messages; resolves BYOK OpenAI → BYOK Anthropic (`@ai-sdk/anthropic`) → platform `OPENAI_API_KEY`; attaches the user's enabled MCP servers as tools (best effort); 503 when no key at all. **Verified live 2026-12-24:** signed-in message → streamed `gpt-4o-mini` reply → assistant message 148 tokens / 1 credit, ledger `−1` (10 → 9) | Chat still needs credits (balance 0 without a plan or grant); streaming client shows the sample conversation until the first message is sent |
| BYOK vault | **Live** | `src/lib/server/byok.ts` AES-256-GCM (ciphertext/iv/tag/last4, tamper/wrong-key fails) + `GET/POST/DELETE /api/keys` (session required, own rows only, list returns provider/last4/created_at — never plaintext or ciphertext, upsert = save/rotate) + dashboard BYOK card; chat decrypts per request. **Verified live 2026-12-24:** test key saved → masked `••••••••abcd`, `api_keys` row held ciphertext/iv/tag + last4 only, AES-256-GCM decrypt with `BYOK_ENCRYPTION_KEY` reproduced the key, delete removed the row (no more 503 `byok_not_configured`) | — |
| MCP | **Working (needs Supabase keys + a public MCP server)** | `src/lib/server/mcp.ts`: `GET/POST/DELETE /api/mcp`, SSRF guard (http(s) only, no credentials, localhost/internal hostnames blocked, IPv4/IPv6 private ranges blocked, DNS resolution checked, redirects refused), Streamable HTTP (and SSE) MCP client via `@modelcontextprotocol/sdk`, tools/list → AI SDK tools with 12-tool / 4-call caps and 3s timeout (`MCP_TIMEOUT_MS`), chat continues tool-less on any error; dashboard MCP card | Tested with mocked connectors — connect a real MCP server to verify end to end |
| Payments `/api/checkout` | **Live** | Zod-validated POST, Polar checkout API call with `metadata: { plan, user_id }` for signed-in buyers, 503 with the exact missing env var, pricing buttons wired. **Verified live 2026-12-24:** pricing → `Get EARLY — $49` → Polar checkout `ShipFast AI — EARLY $49` (live mode, email prefilled); `POST /api/checkout {"plan":"early"}` → 200 `{ url }` | No real payment was made — the paid-order → credit path waits for the first sale; `POLAR_ACCESS_TOKEN` is an org token scoped to `checkouts:write` (30-day expiry) |
| Polar webhook `/api/webhook/polar` | **Live (awaiting first order)** | Signature check (5-min replay window) → `handlePolarEvent`: `order.paid` / `subscription.created` / `subscription.active` grant EARLY 500 · STARTER 1,000 · PRO 2,500 credits by `POLAR_PRODUCT_ID_*`, idempotent via `polar_events.event_id` + ledger `ref`; subscription state upserts; after a granted `order.paid` emails the receipt via Resend; unknown products ignored; 503 when secret or service-role env is missing. **Endpoint registered 2026-12-24** in Polar (Korea Archive 43) for `order.paid`, `subscription.created/active/updated/canceled/revoked/past_due`, API version 2026-10, secret in `POLAR_WEBHOOK_SECRET`; unsigned POST returns 401 `invalid_signature` (not 503) | No paid order has arrived yet, so the grant path and the purchase-receipt email are verified only by unit tests |
| Email (Resend) | **Live** | `src/lib/server/email.ts`: `sendWelcomeEmailOnce` (first `/auth/callback` sign-in, stamps `profiles.welcomed_at`) and `sendPurchaseReceipt` (after granted `order.paid`) via Resend REST API; HTML + text templates, HTML escaping, masked logs; **skips silently (info log) when `RESEND_API_KEY` is unset**. **Verified live 2026-12-24:** first Google sign-in → welcome email delivered to `warpies@gmail.com` from `ShipFast AI <onboarding@resend.dev>`, `profiles.welcomed_at` stamped | Sending domain not verified yet — `onboarding@resend.dev` only delivers to the account owner; the purchase receipt awaits the first paid order; see [`docs/email.md`](./docs/email.md) |
| Health `/api/health` | **Working** | `200 { status: "ok", service: "shipfast-ai", version: "0.1.0", time }` | — |
| Database | **Applied (live)** | `0001_init.sql`: tables, RLS, owner policies, `on_auth_user_created` trigger, ledger `ref` unique index; `0002_credits_rpc.sql`: `spend_credits` (atomic, security definer, pinned search_path, service_role only) + `monthly_reset` + `plan_monthly_credits`; `0003_email_welcome.sql`: `profiles.welcomed_at`; SQL parser tests assert all of it. **Applied 2026-12-24** to Supabase project `oxmahiukcsptjjrufuaz` (org `changgigo`, Northeast Asia (Seoul) `ap-northeast-2`) via the Management API in order 0001 → 0002 → 0003; verified 8 tables with RLS, 21 policies, the trigger, service-role-only RPCs and `welcomed_at`; the first magic-link sign-up created `auth.users` + a trigger-made `profiles` row | `monthly_reset()` has no pg_cron schedule yet; migrations were run as SQL rather than `supabase db push`, so there are no `supabase_migrations.schema_migrations` history rows |

---

## Pages, routes & API

| Route | Type | Notes |
| --- | --- | --- |
| `/` | Static | Landing: 3-stage 3D scroll showcase, features, ledger, pricing, FAQ |
| `/pricing` | Static | Pricing table + billing FAQ + CTA |
| `/blog` | Static | Essay index |
| `/blog/why-ai-saas-needs-a-boilerplate` | SSG | First post |
| `/docs`, `/docs/ko` | Static | Documentation index (English) and Korean summary index |
| `/docs/<slug>`, `/docs/ko/<slug>` | SSG | 9 English guides and 6 Korean summaries rendered from `docs/**/*.md` |
| `/login` | Dynamic | Supabase Auth (Google OAuth + magic link), `?next=` return path, callback error messages |
| `/dashboard` | Dynamic | Protected by the proxy; live email, credits balance, monthly cap, ledger, BYOK card (save/rotate/delete), MCP card (add/delete); preview mode when Supabase is unset |
| `/auth/callback` | Route handler | Exchanges OAuth `code` or email `token_hash` for a cookie session, sends the welcome email once, redirects to `next` or `/login?error=…` |
| `proxy` (`src/proxy.ts`) | Next 16 proxy | Refreshes the Supabase cookie; guards `/dashboard/*`, `/api/chat`, `/api/keys`, `/api/mcp` (401 JSON for anonymous API calls, pass-through without env) |
| `GET /api/health` | Route handler | `200` JSON |
| `POST /api/checkout` | Route handler | Body `{ "plan": "early" \| "starter" \| "pro" }` → `{ url }` or typed error |
| `POST /api/webhook/polar` | Route handler | Verifies HMAC signature, idempotent event id, grants plan credits (500 / 1,000 / 2,500) + subscription state |
| `POST /api/chat` | Route handler | Body `{ "messages": [{ "role", "content" }], "chatId"?, "provider"? }` → text stream; 401 / 402 / 503 typed errors; BYOK OpenAI → Anthropic → platform key; MCP tools attached best-effort; charges credits and saves chat on finish |
| `GET/POST/DELETE /api/keys` | Route handler | BYOK keys: list `{ provider, last4, created_at }`, save/rotate `{ provider, apiKey }` (AES-256-GCM), delete `?provider=`; session required, own rows only |
| `GET/POST/DELETE /api/mcp` | Route handler | MCP servers: list, add `{ name, url, transport }` (SSRF-guarded, max 5), delete `?id=<uuid>`; session required, own rows only |
| `/sitemap.xml`, `/robots.txt` | Generated | From `src/app/sitemap.ts`, `robots.ts` |

---

## Scripts

```bash
npm run dev        # next dev (Turbopack)
npm run build      # next build
npm run start      # next start
npm run lint       # eslint .  (flat config via eslint-config-next 16)
npm run typecheck  # tsc --noEmit
npm test           # vitest run
npm run check:links # relative link + heading anchor check for README / docs
```

CI runs, on every push to `main` and every PR:

```bash
npm ci && npm run lint && npm run typecheck && npm test && npm run build
```

---

## Project structure

```
src/
├─ app/
│  ├─ page.tsx                  # landing
│  ├─ pricing/, blog/, docs/, login/, dashboard/
│  ├─ docs/[...slug]/page.tsx   # rendered docs (EN + KO), docs/ko/page.tsx index
│  ├─ auth/callback/route.ts    # Supabase OAuth / magic-link exchange + welcome email
│  ├─ api/health|checkout|chat|webhook/polar|keys|mcp/route.ts
│  ├─ sitemap.ts, robots.ts, layout.tsx, globals.css
├─ components/                  # hero-showcase (3D scroll), pricing-table, login-form, dashboard-chat, byok-card, mcp-card, …
└─ lib/
   ├─ format.ts (+ format.test.ts)   # formatMoney / formatCredits / percentOf
   ├─ plans.ts, faq.ts, posts.ts, site.ts, env.ts
   ├─ docs.ts (+ docs.test.ts)       # docs registry, fs reader, link rewriting
   ├─ markdown.ts (+ markdown.test.ts) # dependency-free Markdown → HTML renderer
   ├─ supabase/client.ts              # browser client (@supabase/ssr)
   └─ server/
      ├─ supabase.ts                  # cookie server client (never import from client)
      ├─ supabase-admin.ts            # service-role client (webhook, credits, chat)
      ├─ api-auth.ts                  # shared route auth + typed JSON errors
      ├─ polar.ts (+ polar.test.ts)   # webhook verification + checkout
      ├─ polar-grants.ts (+ .test)    # pure webhook → plan/credits handler
      ├─ polar-store.ts               # Supabase implementation of the grant store
      ├─ credits.ts (+ .test, credits-rpc.test.ts) # token→credit, ledger, RPC spend, monthly cap
      ├─ byok.ts (+ .test)            # AES-256-GCM encrypt/decrypt
      ├─ keys.ts (+ keys.test.ts)     # BYOK list/upsert/delete helpers
      ├─ chat-provider.ts (+ .test)   # BYOK OpenAI → Anthropic → platform key resolution
      ├─ mcp.ts (+ mcp.test.ts, mcp-route.test.ts) # SSRF guard, CRUD, MCP client, tool conversion
      ├─ email.ts (+ email.test.ts)   # Resend welcome + receipt
      ├─ ledger-view.ts (+ credits.test.ts) # dashboard ledger labels/summary
      ├─ test-fakes.ts                # in-memory Supabase fake for tests
      └─ schema.test.ts               # parses supabase/migrations/0001_init.sql
src/proxy.ts                          # Next 16 proxy: session refresh + guards (+ proxy.test.ts)
docs/                                 # README + 9 English guides; docs/ko/ = 6 Korean summaries
scripts/check-doc-links.mjs           # npm run check:links
supabase/migrations/0001_init.sql     # tables, RLS policies, new-user trigger
supabase/migrations/0002_credits_rpc.sql # spend_credits, monthly_reset, plan_monthly_credits
supabase/migrations/0003_email_welcome.sql # profiles.welcomed_at
```
House rules live in [`AGENTS.md`](./AGENTS.md) — copy them into your own project.
`src/lib/server/*` is server-only; client components never import it.

---

## Environment variables

| Variable | Required for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | SEO, checkout redirect | `http://localhost:3000` in dev |
| `NEXT_PUBLIC_SUPABASE_URL` | Auth, dashboard | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Auth, dashboard | public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | P2 server tasks | **secret** — server only |
| `POLAR_ACCESS_TOKEN` | Checkout | Polar organization access token |
| `POLAR_WEBHOOK_SECRET` | Webhook verification | `polar_whs_…` from the webhook endpoint |
| `POLAR_PRODUCT_ID_EARLY` / `_STARTER` / `_PRO` | Checkout | one product per plan |
| `POLAR_API_BASE` | Optional | defaults to `https://api.polar.sh` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email | Resend — key omitted = sends skipped; see [`docs/email.md`](./docs/email.md) |
| `BYOK_ENCRYPTION_KEY` | BYOK save + decrypt in `/api/chat` | base64 32 bytes — `openssl rand -base64 32` |
| `MONTHLY_CREDIT_CAP` | Optional | max credits spent per UTC month per user; `0` / unset = unlimited |
| `ANTHROPIC_MODEL` | Optional | defaults to `claude-haiku-4-5` (used when a BYOK Anthropic key resolves the chat) |
| `MCP_TIMEOUT_MS` | Optional | MCP connect / tools/list timeout, defaults to `3000` |
| `OPENAI_API_KEY` | `/api/chat` streaming | platform-credits mode |
| `OPENAI_MODEL` | Optional | defaults to `gpt-4o-mini` |

Never commit `.env*` — only `.env.example` is tracked.

---

## How the 3D hero works

`src/components/hero-showcase.tsx` is a client component with no 3D dependencies.
A 300svh section holds a 100svh sticky stage, so the page's own scroll drives
progress `0→1` (no nested scroll container and no scroll trap). A scroll listener
maps `scrollY` to progress, lerps it in a `requestAnimationFrame` loop (instant
under `prefers-reduced-motion`), and writes `rotateX / rotateY / scale` onto a CSS
`preserve-3d` cube made of six styled faces, two orbit rings and a floor glow.
Progress interpolates across three orientations, and the displayed stage
(`Scaffold. → Stream. → Ship.`) swaps copy and floating module chips.

Snapping is a small directional settle after scroll idle: moving down, a third of
a stage commits to the next one; moving up, the symmetric rule applies. The step
controls and “Next move” button call `scrollTo` on real buttons with
`aria-pressed`, the three stage texts are exposed in an `sr-only` list for screen
readers, and an `IntersectionObserver` pauses the orbit animations while the hero
is out of view.

---

## Roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| **P1 — Skeleton** | Repo, Next.js 16 + TS + Tailwind, CI, landing, SEO, blog, API contracts, tests | **Done (2026-12-23)** |
| **P2 — Auth + DB + credits** | `0001_init.sql` schema + RLS + trigger, Polar webhook → credit grants (idempotent), BYOK AES-256-GCM, credit ledger + `/api/chat` deduction, middleware + live dashboard | **Done (2026-12-23)** |
| **P3 — BYOK · MCP · credits RPC · email · proxy** | `GET/POST/DELETE /api/keys` + BYOK dashboard card, Anthropic BYOK in chat (OpenAI → Anthropic → platform), `GET/POST/DELETE /api/mcp` + SSRF guard + MCP client/tools in chat, `0002_credits_rpc.sql` (`spend_credits` atomic RPC, `monthly_reset`), `MONTHLY_CREDIT_CAP`, Resend welcome + receipt (`0003_email_welcome.sql`), `middleware.ts` → `src/proxy.ts` | **Done (2026-12-23)** |
| **P4 — Docs, Korean README, launch copy** | Docs site content (`docs/` 9 guides), Korean summaries (`docs/ko/` 6) + `README.ko.md`, static `/docs` + `/docs/ko` routes with a dependency-free Markdown renderer, link check (`npm run check:links` + tests), mobile hero check, draft launch copy in `../marketing/` (not posted) | **Done (2026-12-23)** |
| **P5 — Launch (live wiring)** | Live Supabase project `oxmahiukcsptjjrufuaz` + migrations 0001–0003 applied, Supabase/Vercel env wired (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`), magic-link sign-in verified live on https://shipfast-ai-nine.vercel.app (custom domain https://shipfast.archives.ai.kr added 2026-12-26), Polar webhook endpoint registered, `/api/checkout` → Polar checkout verified (no payment made) | **Done (2026-12-24)** — still open: first real paid order, publishing the promo copy, streaming chat history UI |
| **P6 — Keys wired (BYOK · Resend · Google OAuth · OpenAI)** | `BYOK_ENCRYPTION_KEY` generated into the vault (openssl), Resend API key `shipfast-ai` (Sending access), Google OAuth client "ShipFast AI" (GCP `ai100-512712`) → Supabase Auth provider Google enabled, OpenAI key in org `changgi` → Vercel env `BYOK_ENCRYPTION_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `OPENAI_API_KEY` and redeploy (`ea18b5b`, `c1bd1c3`); verified live: Google sign-in, welcome email delivered, BYOK save/mask/delete + decrypt, one streamed chat with credit deduction | **Done (2026-12-24)** — still open: first real paid order, Resend sending domain, promo copy, streaming chat history UI |
| **P7 — Custom domain** | `shipfast.archives.ai.kr` (Cloudflare CNAME → Vercel, DNS only, Let's Encrypt cert), `NEXT_PUBLIC_APP_URL` → new domain + redeploy, Supabase Site URL / redirect URLs (`https://shipfast.archives.ai.kr/**`), GCP OAuth JavaScript origin, magic-link + Google sign-in verified live on the new domain (2026-12-26) | **Done (2026-12-26)** |

---

## Licence & refunds

One-time licence (EARLY $49 / STARTER $99 / PRO $199). See `SPEC.md` for plan scope.
Refunds: full refund within 14 days if the repository has not been cloned; once access is
granted the source is non-refundable digital goods. Statutory EU/UK withdrawal rights still apply.
Polar.sh acts as Merchant of Record and handles VAT and invoices.
