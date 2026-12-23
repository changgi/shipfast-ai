# Changelog

## 0.5.0 — 2026-12-24 (P5: Supabase Auth·DB and Polar checkout live on Vercel)

### Live infrastructure
- **Supabase project `oxmahiukcsptjjrufuaz`** (`shipfast-ai`, org `changgigo` Free,
  Northeast Asia (Seoul) `ap-northeast-2`). Migrations `0001_init.sql` →
  `0002_credits_rpc.sql` → `0003_email_welcome.sql` applied in order through the
  Management API. Verified: 8 tables in `public` all with RLS, 21 policies,
  `on_auth_user_created` trigger on `auth.users`, `spend_credits` / `monthly_reset`
  executable by `service_role` only, `profiles.welcomed_at` present.
- **Supabase Auth URL configuration:** Site URL `https://shipfast-ai-nine.vercel.app`,
  redirect URLs `https://shipfast-ai-nine.vercel.app/auth/callback` and
  `http://localhost:3000/auth/callback`.
- **Vercel (team `changgis-projects-22902153`, project `shipfast-ai`)** environment variables:
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key, All Environments),
  and Production secrets `SUPABASE_SERVICE_ROLE_KEY` (secret key), `POLAR_ACCESS_TOKEN`
  (Polar org token scoped to `checkouts:write`, 30-day expiry), `POLAR_WEBHOOK_SECRET`.
  Production deployment `shipfast-ly2moih99-changgis-projects-22902153.vercel.app`
  (commit `c9a862b`, 2026-12-24 06:46 KST, Ready) carries these variables.
- **Polar (org `Korea Archive 43`):** webhook endpoint
  `https://shipfast-ai-nine.vercel.app/api/webhook/polar` (id `a5fd08da-3af8-4169-b9bc-da4fe3d036ff`,
  Raw format, API version 2026-10) subscribed to `order.paid`, `subscription.created`,
  `subscription.active`, `subscription.updated`, `subscription.canceled`,
  `subscription.revoked`, `subscription.past_due`.

### Verified on the live site (https://shipfast-ai-nine.vercel.app)
- `/login` no longer shows the "Auth stub" notice; the login form talks to Supabase Auth.
- Magic link to `warpies@gmail.com` → `/auth/callback` → `/dashboard` shows
  "Welcome back, warpies@gmail.com" with live 0-credit balance; session survives reload.
  `auth.users` (1, confirmed) and the trigger-created `profiles` row were checked in the DB.
- Anonymous `/dashboard` → 307 to `/login?next=%2Fdashboard`; anonymous `/api/keys` and
  `/api/chat` → 401 `unauthenticated` (proxy is live).
- `/pricing` → **Get EARLY — $49** → Polar checkout page `ShipFast AI — EARLY` $49 (live mode,
  email prefilled from the session); `POST /api/checkout {"plan":"early"}` → 200 `{ url }`.
  **No payment was made.**
- `POST /api/webhook/polar` without a signature → 401 `invalid_signature` (secret is wired).

### Changed
- `README.md`, `README.ko.md`, `SPEC.md`, `docs/deploy.md`: demo URL corrected to
  `https://shipfast-ai-nine.vercel.app`, module table moved to v0.5 (P5) with live status,
  roadmap P5 marked done; `src/lib/site.ts` fallback URL updated.

### Not configured yet
- Google OAuth provider in Supabase (no Google Cloud OAuth client).
- `RESEND_API_KEY`, `BYOK_ENCRYPTION_KEY`, `OPENAI_API_KEY` — welcome/receipt email, BYOK vault
  and platform chat stay inactive until set.
- No paid order has reached the webhook yet; pg_cron schedule for `monthly_reset()` not created.
- Promo copy not published; streaming chat history UI still pending.

## 0.4.0 — 2026-12-23 (P4: docs site, Korean README, launch copy)

### Added
- `docs/`: 9 English guides — `getting-started`, `supabase`, `polar`, `credits`, `byok`,
  `mcp`, `email` (expanded), `deploy`, `faq` — plus a `docs/README.md` index. Every route,
  env name, limit and SQL function matches the code; stubs and unverified items are
  labelled as such.
- `docs/ko/`: Korean summaries of the six core guides (`getting-started`, `supabase`,
  `polar`, `credits`, `byok`, `mcp`) and an index; `README.ko.md` at the repo root is a
  Korean-first guide written for Korean readers, not a translation of the README.
- Static docs routes: `src/app/docs/page.tsx` (index), `src/app/docs/ko/page.tsx` (Korean
  index) and `src/app/docs/[...slug]/page.tsx` (15 static doc pages) rendered from
  `docs/**/*.md` by a dependency-free Markdown renderer (`src/lib/markdown.ts`) and a doc
  registry (`src/lib/docs.ts`). Headings get GitHub-style ids, relative links resolve to
  the matching `/docs` route or to GitHub blob/tree URLs, and tables, code fences, lists
  and blockquotes render in `.doc-prose` (styles in `globals.css`).
- `scripts/check-doc-links.mjs` + `npm run check:links`: checks every relative link and
  heading anchor in `README.md`, `README.ko.md` and `docs/**/*.md` (19 files, 213 links,
  8 anchors).
- Header nav now includes **Docs**; the footer Docs column links `/docs`, `/docs/ko`,
  `README.ko.md`, `AGENTS.md`, `SPEC.md`, Polar docs; `/docs`, `/docs/ko` and every doc
  page are in `sitemap.ts`.
- Tests: `src/lib/markdown.test.ts` (12) and `src/lib/docs.test.ts` (10) — renderer
  blocks/inline/links, registry coverage of every docs file, link rewriting, and a
  full relative-link + anchor check of README/docs. **203 tests in 15 files** (was 181).
- Launch copy drafts (outside the app repo, in `deliverables/shipfast-ai/marketing/`):
  `LAUNCH_COPY.md` (3 headlines, one paragraph, 8 features, pricing table, FAQ),
  `linkedin_en.md` (804 chars), `x_thread.md` (10 posts, each ≤ 280 chars), `cardnews.md`
  (8-slide outline), `product_hunt.md` (tagline + first comment) and a `README.md` with
  the source of every number. **Drafts only — nothing was posted.**

### Changed
- `README.md`: documentation section, `/docs` row in the module table (heading is now
  `Module status (v0.4, P4 — 2026-12-23)`), routes, scripts, project structure and
  roadmap (P4 done, P5 launch next); removed a duplicated `SUPABASE_SERVICE_ROLE_KEY` row.
- Landing FAQ (`src/lib/faq.ts`), two feature descriptions (`src/components/feature-grid.tsx`)
  and one blog sentence (`src/lib/posts.ts`) corrected to match the P3 code — no more
  "auth/payments/credits/chat are stubs" claim, no sample MCP server, no React email
  templates.
- `SPEC.md`: module table (203 tests, docs row) and roadmap (P4 done, P5 next).
- 3D hero verified on a 390×844 mobile viewport with Playwright (all three stage copies
  visible, no horizontal overflow, touch swipes snap 120px back / 300px forward, step
  buttons jump): no code change was needed.

### Still stubbed / next (P5)
- Migrations 0001–0003 not yet applied to a live Supabase project; Polar sandbox webhook
  untested; real MCP server e2e untested; real email delivery untested.
- Vercel deploy + live demo, Polar products / store listing, publishing the promo copy,
  streaming chat history UI.

## 0.3.0 — 2026-12-23 (P3: BYOK API · MCP · atomic credits RPC · Resend · proxy)

### Added
- BYOK key API: `GET /api/keys` (provider, last4, created_at only — never plaintext
  or ciphertext), `POST /api/keys` (zod: provider `openai` | `anthropic`, apiKey →
  AES-256-GCM → upsert = save/rotate), `DELETE /api/keys?provider=`; all require a
  Supabase session and touch only the caller's rows (`src/lib/server/keys.ts`,
  `src/app/api/keys/route.ts`).
- Dashboard BYOK card (`src/components/byok-card.tsx`): save/rotate, masked `last4`,
  delete for OpenAI and Anthropic keys.
- Anthropic BYOK in `/api/chat` via `@ai-sdk/anthropic`; key priority is BYOK OpenAI →
  BYOK Anthropic → platform `OPENAI_API_KEY` (optional `provider` body field tried
  first) — `src/lib/server/chat-provider.ts`.
- MCP bridge (`src/lib/server/mcp.ts`): `GET/POST/DELETE /api/mcp` CRUD (max 5 servers),
  SSRF guard (http(s) only, no credentials, localhost/internal hostnames blocked,
  IPv4/IPv6 private/loopback/link-local/CGNAT ranges blocked, DNS resolution checked,
  redirects refused), MCP SDK Streamable HTTP + SSE client, tools/list → AI SDK tools
  (12 tools, 4 calls/request, `MCP_TIMEOUT_MS` default 3s) attached to `streamText`;
  timeouts/errors let chat continue tool-less. Dashboard MCP card
  (`src/components/mcp-card.tsx`).
- `supabase/migrations/0002_credits_rpc.sql`: `spend_credits(p_user_id, p_amount,
  p_reason, p_ref)` — plpgsql, `security definer`, pinned `search_path`,
  `service_role` only, per-user `pg_advisory_xact_lock`, balance check + insert in one
  transaction, idempotent on `(user_id, ref)`; `plan_monthly_credits` and
  `monthly_reset(p_period)` grant active subscribers their plan allowance on the 1st
  (pg_cron snippet in comments only).
- `spendCredits` in the Supabase credit store now calls the `spend_credits` RPC
  (non-atomic fallback only when the migration is missing).
- `MONTHLY_CREDIT_CAP` env (0/unset = unlimited) caps credits per UTC month; `/api/chat`
  402 responses (`insufficient_credits`, `monthly_cap_reached`) include `balance`,
  `remaining`, `monthlyCap`, `monthlySpent`, `monthlyRemaining`. Dashboard shows the
  monthly cap usage.
- Resend transactional email (`src/lib/server/email.ts`): `sendWelcomeEmailOnce` from
  `/auth/callback` on the first sign-in (stamps `profiles.welcomed_at`, migration
  `0003_email_welcome.sql`) and `sendPurchaseReceipt` after a granted Polar
  `order.paid` webhook; skips silently with an info log when `RESEND_API_KEY` is unset;
  HTML escaping, masked log addresses; `docs/email.md` setup guide.
- Tests: 117 new Vitest tests (181 total) covering keys API, chat key resolution,
  SSRF guard, MCP CRUD/tool conversion/loadMcpTools (mocked, no network), credits RPC
  + monthly cap + SQL parser for 0002/0003, email templates/send/triggers, and the
  proxy.

### Changed
- `src/middleware.ts` → `src/proxy.ts` (Next 16 proxy convention; named `proxy`
  export) — same session refresh + guards, matcher now also covers `/api/keys` and
  `/api/mcp`; the Next 16 deprecation warning is gone.
- New dependencies: `@ai-sdk/anthropic`, `@modelcontextprotocol/sdk`.
- `.env.example`: `MONTHLY_CREDIT_CAP`, `ANTHROPIC_MODEL`, `MCP_TIMEOUT_MS`.
- README module table (Working/Stub), routes, structure, env vars and roadmap updated.

### Still stubbed / next (P4)
- Migrations 0001–0003 not yet applied to a live Supabase project; Polar sandbox webhook
  untested; real MCP server e2e untested (connector paths tested with mocks).
- Vercel deploy + live demo, docs site, Polar products / store listing, promo kit,
  streaming chat history UI.

## 0.2.0 — 2026-12-23 (P2: Supabase schema · RLS · credits · BYOK)

### Added
- `supabase/migrations/0001_init.sql` — profiles, subscriptions, credit_ledger, chats,
  messages, api_keys, mcp_servers, polar_events; RLS on every table with `auth.uid()`
  owner policies; `on_auth_user_created` trigger; ledger `(user_id, ref)` unique index.
- Polar webhook event handling (`src/lib/server/polar-grants.ts` + `polar-store.ts`):
  `order.paid`, `subscription.created`, `subscription.active` grant EARLY 500 /
  STARTER 1,000 / PRO 2,500 credits by `POLAR_PRODUCT_ID_*`; idempotent on
  `polar_events.event_id`; unknown products ignored; subscription state upserted.
- Credit ledger (`src/lib/server/credits.ts`): 1,000 tokens = 1 credit (minimum 1),
  `getBalance` / `addCredits` / `spendCredits`, Supabase and in-memory stores.
- BYOK AES-256-GCM (`src/lib/server/byok.ts`): `encryptApiKey`, `decryptApiKey`,
  last4 masking, 32-byte key validation, tamper detection.
- `/api/chat`: session check (401), credit gate (402), BYOK-first key resolution,
  `onEnd` credit charge + chat/message persistence.
- `src/middleware.ts`: Supabase cookie refresh and protection for `/dashboard/*` and
  `/api/chat`, pass-through when Supabase env is unset.
- `/auth/callback` error handling and `/login?next=` return path.
- Dashboard reads the real session email, credit balance, ledger and BYOK status.
- 52 new Vitest tests (64 total).

### Changed
- `/api/checkout` adds `metadata.user_id` for signed-in buyers so webhook grants can
  resolve the account.
- `@supabase/supabase-js` is now a direct dependency.

### Still stubbed / next (P3–P4)
- Migration not yet applied to a live Supabase project; webhook untested against Polar sandbox.
- `spendCredits` read-then-insert (needs Postgres RPC for concurrency); no monthly reset.
- BYOK save/rotate/delete route + dashboard form; MCP bridge; Resend email.
